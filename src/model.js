// Pure table model. Keep Markdown per-cell, so editing one box does not
// reformat other rows, hand-padded cells, or original <br /> spellings.
const MAX_ROWS = 1000, MAX_COLS = 64, MAX_CELLS = 12000;
export const MAX_LENGTH = 1048576;
const range = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
export const dimensions = (h, w) => range(h, 1, MAX_ROWS) && range(w, 1, MAX_COLS) && h * w <= MAX_CELLS;
const blankRow = w => Array(w).fill("");

export function makeTable(rows, cols) {
  if (!dimensions(rows, cols)) throw new RangeError("Invalid table size");
  return {
    cells: Array.from({length: rows}, () => blankRow(cols)),
    widths: Array(cols).fill(0), align: blankRow(cols), colors: {}, merges: []
  };
}

// An odd number of backslashes escapes a pipe. An even number leaves the
// separator intact. Do not interpret Markdown escapes unrelated to pipes.
function split(line) {
  if (!line.includes("|") || /^(?: {4}|\t| {0,3}>)/.test(line)) return null;
  const fields = [];
  let start = 0, slashes = 0;
  for (let i = 0; i < line.length; ++i) {
    const ch = line[i];
    if (ch === "|" && slashes % 2 === 0) {
      fields.push(line.slice(start, i));
      if (fields.length > MAX_COLS + 1) return null;
      start = i + 1;
    }
    slashes = ch === "\\" ? slashes + 1 : 0;
  }
  if (!start) return null;
  fields.push(line.slice(start));
  const left = fields[0].trim() === "" ? fields.shift() + "|" : "";
  const right = fields.length && fields.at(-1).trim() === "" ? "|" + fields.pop() : "";
  if (!fields.length || (fields.length === 1 && !(left && right))) return null;
  return {left, fields, right};
}

const marker = {left: ":---", right: "---:", center: ":---:", "": "---"};
function alignment(field) {
  const s = field.trim();
  if (!/^:?-+:?$/.test(s)) return null;
  return s.startsWith(":") ? s.endsWith(":") ? "center" : "left" : s.endsWith(":") ? "right" : "";
}
// Strip table padding, not literal non-breaking spaces. Scan each edge once
// even if a pasted cell contains a very long internal run of spaces.
function edges(field) {
  let a=0, b=field.length;
  while (a<b && (field[a]===" " || field[a]==="\t")) ++a;
  while (b>a && (field[b-1]===" " || field[b-1]==="\t")) --b;
  return [a,b];
}
function decode(field) {
  const [a,b] = edges(field);
  return field.slice(a,b)
    .replace(/\\+\|?/g, s => s.endsWith("|") ? "\\".repeat((s.length - 2) / 2) + "|" : s)
    .replace(/<br[ \t]*\/?>/gi, "\n")
    .replace(/&#(32|9);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&lt;(?=br[ \t]*\/?>)/gi, "<")
    .replace(/&amp;(?=(?:amp;)*(?:#(?:32|9);|lt;br[ \t]*\/?>))/gi, "&");
}
function encode(value) {
  // Encode edge spaces so even a half-written "- [ ] " survives a reload.
  return value.replace(/\\+\|?|\|/g, s => s.endsWith("|") ? "\\".repeat(s.length * 2 - 1) + "|" : s)
    .replace(/&(?=(?:amp;)*(?:#(?:32|9);|lt;br[ \t]*\/?>))/gi, "&amp;")
    .replace(/<(?=br[ \t]*\/?>)/gi, "&lt;")
    .replace(/\r\n?|\n/g, "<br>")
    .replace(/^[ \t]|[ \t]$/g, ch => ch === " " ? "&#32;" : "&#9;");
}

function validRect(m, box) {
  if (!box) return false;
  const {r, c, rs, cs} = box, h = m.cells.length, w = m.align.length;
  return range(r, 0, h-1) && range(c, 0, w-1) && range(rs, 1, h-r) &&
    range(cs, 1, w-c) && (r !== 0 || rs === 1) && rs * cs > 1;
}
function metadata(m) {
  const meta = {};
  if (m.widths.some(Boolean)) meta.widths = m.widths;
  if (Object.keys(m.colors).length) meta.colors = m.colors;
  if (m.merges.length) meta.merges = m.merges;
  return Object.keys(meta).length ? JSON.stringify(meta) : "";
}
function restoreMetadata(m, line) {
  const match = /^\s*<!--\s*dtf:v1\s+(\{.*\})\s*-->\s*$/.exec(line);
  if (!match) return false;
  let data;
  try { data = JSON.parse(match[1]); } catch { return false; }
  if (Object.keys(data).some(k => !["widths", "colors", "merges"].includes(k))) return false;
  const {widths = m.widths, colors = {}, merges = []} = data, w = m.align.length;
  if (!Array.isArray(widths) || widths.length !== w || !widths.every(n => Number.isFinite(n) && n >= 0 && n <= 4096)) return false;
  if (!colors || typeof colors !== "object" || Array.isArray(colors)) return false;
  for (const [key, color] of Object.entries(colors)) {
    const [r,c] = key.split(":").map(Number);
    if (key !== r + ":" + c || !range(r, 0, m.cells.length-1) || !range(c, 0, w-1) ||
        typeof color !== "string" || !/^(?:[a-zA-Z][\w-]{0,31}|#[\da-fA-F]{3,8})$/.test(color)) return false;
  }
  if (!Array.isArray(merges)) return false;
  const covered = new Set();
  for (const box of merges) {
    if (!validRect(m, box) || Object.keys(box).length !== 4) return false;
    const {r,c,rs,cs} = box;
    for (let y=r; y<r+rs; ++y) for (let x=c; x<c+cs; ++x) {
      const id = y*w+x;
      if (covered.has(id)) return false;
      covered.add(id);
    }
  }
  Object.assign(m, {widths, colors, merges});
  m.source.meta = {value:metadata(m), line};
  return true;
}

export function parseTable(raw) {
  if (!raw || raw.length > MAX_LENGTH) return null;
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  const meta = /^\s*<!--/.test(lines.at(-1)) ? lines.pop() : null;
  if (lines.length < 2) return null;
  const sep = split(lines.splice(1, 1)[0]);
  if (!sep || !dimensions(lines.length, sep.fields.length)) return null;
  const align = sep.fields.map(alignment);
  if (align.includes(null)) return null;
  const rows = [];
  for (const line of lines) {
    const row = split(line);
    if (!row || row.fields.length !== align.length) return null;
    rows.push(row);
  }
  const m = {
    cells: rows.map(row => row.fields.map(decode)),
    align, widths: Array(align.length).fill(0), colors: {}, merges: [],
    source: {rows, sep, eol}
  };
  if (meta && !restoreMetadata(m, meta)) return null;
  return m;
}

function printRow(values, row, divider = false) {
  const fields = values.map((value, i) => {
    const old = row?.fields[i];
    if (old != null && value === (divider ? alignment(old) : decode(old))) return old;
    const raw = divider ? marker[value] : encode(value);
    if (!old?.trim()) return " " + raw + " ";
    const [a,b] = edges(old);
    const leading = old.slice(0,a), trailing = old.slice(b);
    // An unpadded trailing backslash must never escape the closing pipe.
    return leading + raw + (trailing || (raw.endsWith("\\") ? " " : ""));
  });
  // A previously bare row may now start with a quote, heading, list,
  // indentation or code fence. Make the boundary explicit where needed.
  const special = /^(?: {4}|\t)/.test(fields[0]) ||
    (!divider && /^ {0,3}(?:[>~<\x60#$%]|(?:\d+[.)]|[+*-])\s)/.test(fields[0]));
  const left = row?.left || (!row || values.length === 1 || !fields[0].trim() ||
    special || fields.some(f => /<!--|%%/.test(f)) ? "|" : "");
  const right = row?.right || (!row || values.length === 1 || !fields.at(-1).trim() ? "|" : "");
  return left + fields.join("|") + right;
}
export function serializeTable(m) {
  const old = m.source;
  const lines = m.cells.map((row, i) => printRow(row, old?.rows[i]));
  lines.splice(1, 0, printRow(m.align, old?.sep, true));
  const meta = metadata(m);
  if (meta) lines.push(meta === old?.meta?.value ? old.meta.line : "<!-- dtf:v1 " + meta + " -->");
  return lines.join(old?.eol || "\n");
}

const startsFence = /^ {0,3}([\x60]{3,}|~{3,})/;
// A named metadata comment can refer to row and column coordinates. Include
// it in validation so unknown formats are left to their original editor.
const metaLine = /^\s*<!--\s*[\w.-]+:/;
const looksLikeDivider = /^[ \t|:-]+$/;
function possibleRow(line) {
  return line.includes("|") && !/^(?: {4}|\t| {0,3}(?:>|<!--|%%|#{1,6}\s))/.test(line) && !startsFence.test(line);
}

// CM offsets are UTF-16 string offsets. Outside text (including the newline
// following a table) never belongs to a replacement.
export function findTables(text,protectedRanges) {
  const lines = text.split("\n"), start = [], tables = [];
  let offset = 0;
  for (let i=0; i<lines.length; ++i) {
    start.push(offset);
    offset += lines[i].length + 1;
    if (lines[i].endsWith("\r")) lines[i] = lines[i].slice(0, -1);
  }
  let endBlock = null;
  const skip=(i,j=i)=>protectedRanges?.push({from:start[i],to:start[j]+lines[j].length});
  for (let i=0; i<lines.length; ++i) {
    const line = lines[i];
    if (endBlock) {
      skip(i);
      if (endBlock.test(line)) endBlock = null;
      continue;
    }
    if (!i && /^\uFEFF?---\s*$/.test(line)) { skip(i); endBlock = /^(?:---|\.\.\.)\s*$/; continue; }
    const fence = startsFence.exec(line)?.[1];
    if (fence) { skip(i); endBlock = new RegExp("^ {0,3}" + fence[0] + "{" + fence.length + ",}\\s*$"); continue; }
    const html = /^ {0,3}<(pre|script|style|textarea|table|code)(?=[\s>])/i.exec(line);
    if (html) {
      skip(i);
      const end = new RegExp("</" + html[1] + "\\s*>", "i");
      if (!end.test(line)) endBlock = end;
      continue;
    }
    if (!/^ {0,3}\|/.test(line)) {
      if (line.lastIndexOf("<!--") > line.lastIndexOf("-->")) { skip(i); endBlock = /-->/; continue; }
      if (line.includes("%%") && line.split("%%").length % 2 === 0) { skip(i); endBlock = /%%/; continue; }
    }
    if (/^\s*\$\$\s*$/.test(line)) { skip(i); endBlock = /\$\$/; continue; }
    if (!lines[i+1]?.includes("-") || !looksLikeDivider.test(lines[i+1]) || !possibleRow(line) || !possibleRow(lines[i+1])) continue;
    let last = i+1;
    while (last+1 < lines.length && possibleRow(lines[last+1])) ++last;
    if (metaLine.test(lines[last+1])) ++last;
    const from = start[i], to = start[last] + lines[last].length;
    const model = parseTable(text.slice(from, to));
    if (!model) skip(i,last);
    if (model) tables.push({from, to, model});
    // Skip invalid blocks as a whole. Never render a smaller table inside
    // a malformed/oversized one or rescan the same rows quadratically.
    i = last;
  }
  return tables;
}

// Paste one rectangular range in a single history step. Only grow at the
// bottom/right, so existing column settings and merge coordinates stay put.
export function pasteRange(m,r,c,rows) {
  if(!rows.length||!rows[0].length||rows.some(row=>row.length!==rows[0].length)||
    !range(r,0,m.cells.length-1)||!range(c,0,m.align.length-1))return false;
  const bottom=r+rows.length, right=c+rows[0].length;
  const h=Math.max(m.cells.length,bottom),w=Math.max(m.align.length,right);
  if(!dimensions(h,w)||m.merges.some(box=>
    box.r<bottom&&box.r+box.rs>r&&box.c<right&&box.c+box.cs>c))return false;
  const extra=w-m.align.length;
  if(extra){
    m.widths.push(...Array(extra).fill(0));
    m.align.push(...blankRow(extra));
    for(const row of m.cells)row.push(...blankRow(extra));
    if(m.source)for(const row of [...m.source.rows,m.source.sep])
      row?.fields.push(...Array(extra).fill(null));
  }
  while(m.cells.length<h){
    m.cells.push(blankRow(w));
    m.source?.rows.push(null);
  }
  rows.forEach((row,i)=>m.cells[r+i].splice(c,row.length,...row));
  return true;
}

export function merge(m, r1, c1, r2, c2) {
  const box = {r:r1, c:c1, rs:r2-r1+1, cs:c2-c1+1};
  if (!validRect(m, box) || m.merges.some(({r,c,rs,cs}) =>
    r<=r2 && c<=c2 && r+rs>r1 && c+cs>c1)) return false;
  m.merges.push(box);
  return true;
}
export function unmerge(m, r, c) {
  const i = m.merges.findIndex(b => r>=b.r && r<b.r+b.rs && c>=b.c && c<b.c+b.cs);
  if (i < 0) return false;
  m.merges.splice(i, 1);
  return true;
}

// Build a permutation before changing anything. Hidden cells still have
// independent Markdown values and reappear when a merge is split.
export function mutate(m, op, index, target) {
  if (!/^(insert|delete|move)(Row|Col)$/.test(op)) return false;
  const row = op.endsWith("Row"), insert = op.startsWith("insert"), move = op.startsWith("move");
  const h = m.cells.length, w = m.align.length, count = row ? h : w;
  if (!range(index, row ? 1 : 0, insert ? count : count-1)) return false;
  const order = Array.from({length:count}, (_, i) => i);
  if (insert) order.splice(index, 0, -1);
  else {
    order.splice(index, 1);
    if (move) {
      if (!range(target, row ? 1 : 0, count-1) || target === index) return false;
      order.splice(target, 0, index);
    }
  }
  if (!dimensions(row ? order.length : h, row ? w : order.length)) return false;
  const map = Array(count).fill(-1);
  order.forEach((old,i) => { if (old >= 0) map[old] = i; });
  const axis = row ? "r" : "c", span = row ? "rs" : "cs";
  for (const box of m.merges) {
    const old = box[axis];
    if (map[old] < 0) return false;
    for (let k=1; k<box[span]; ++k) if (map[old+k] !== map[old]+k) return false;
  }

  const apply = (values, empty) => order.map(old => old < 0 ? empty : values[old]);
  if (row) {
    m.cells = apply(m.cells, blankRow(w));
    if (m.source) m.source.rows = apply(m.source.rows, null);
  } else {
    m.cells = m.cells.map(cols => apply(cols, ""));
    m.widths = apply(m.widths, 0);
    m.align = apply(m.align, "");
    if (m.source) for (const orig of [...m.source.rows, m.source.sep]) {
      if (orig) orig.fields = apply(orig.fields, null);
    }
  }
  for (const box of m.merges) box[axis] = map[box[axis]];
  const colors = {};
  for (const [key, color] of Object.entries(m.colors)) {
    let [r,c] = key.split(":").map(Number);
    if (row) r = map[r]; else c = map[c];
    if (r >= 0 && c >= 0) colors[r + ":" + c] = color;
  }
  m.colors = colors;
  return true;
}
