// Pure cell text operations. All offsets, including the checkbox index, use UTF-16.
// A greater-than sign in a value such as ">10" is literal data, not a quote.
const LEAD = /^([ \t]*(?:>[ \t]+)*)/;
const prefix = re => new RegExp(LEAD.source + re.source, re.flags);
const TASK = prefix(/([-+*])[ \t]+\[([ xX])\](?:[ \t]+|$)/);
const BULLET = prefix(/([-+*])[ \t]+/);
const NUMBER = prefix(/(\d{1,9})([.)])[ \t]+/);
const SHORTCUT = prefix(/(?:\[ ?\]|\/action|\/todo|\/待办)$/i);

export const lineLead = line => LEAD.exec(line)[0];

export function matchTask(line) {
  const match = TASK.exec(line);
  return match && {
    checked: match[3] !== " ",
    text: line.slice(match[0].length),
    index: line.indexOf("[") + 1,
  };
}

function parse(line) {
  const m = TASK.exec(line) || NUMBER.exec(line) || BULLET.exec(line);
  if (!m) {
    const indent = lineLead(line);
    return {line, indent, text: line.slice(indent.length), kind: "", next: ""};
  }
  const [prefix, indent, marker, tail] = m;
  const text = line.slice(prefix.length);
  if (tail === "." || tail === ")") {
    const n = String(Number(marker) + 1).padStart(marker.length, "0");
    return {line, indent, text, kind: "number", next: indent + n + tail + " "};
  }
  if (tail != null) return {line, indent, text, kind: "task", next: indent + marker + " [ ] "};
  return {line, indent, text, kind: "bullet", next: indent + marker + " "};
}

function replace(value, from, to, text) {
  const caret = from + text.length;
  return {value: value.slice(0, from) + text + value.slice(to), start: caret, end: caret};
}

function format(row, action, remove, index) {
  const {line, indent, text, kind} = row;
  if (remove) return indent + text;
  if (action === "bullet") return indent + "- " + text;
  if (action === "number") return indent + (index + 1) + ". " + text;
  if (kind === "task") {
    if (action === "task") return line; // Mixed selection: keep existing completion states.
    const box = matchTask(line);
    return line.slice(0, box.index) + (box.checked ? " " : "x") + line.slice(box.index + 1);
  }
  // Normalize a bare checkbox without nesting another one inside it.
  const bare = /^\[([ xX]?)\](?:[ \t]+|$)/.exec(text);
  if (bare) return indent + "- [" + (bare[1] || " ") + "] " + text.slice(bare[0].length);
  return indent + "- [ ] " + text;
}

export function editList(value, start, end, action) {
  const from = value.slice(0, start).lastIndexOf("\n") + 1;
  const left = value.slice(from, start);
  if (action === "space") {
    const shortcut = start === end && SHORTCUT.exec(left);
    return shortcut ? replace(value, from, end, shortcut[1] + "- [ ] ") : null;
  }
  if (action === "break") return replace(value, start, end, "\n");

  // A selection ending at the start of another line excludes that line.
  const last = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const newline = value.indexOf("\n", last);
  const to = newline < 0 ? value.length : newline;
  if (action === "enter" || action === "shift") {
    const item = parse(left);
    if (action === "enter" && start === end && item.kind &&
        !item.text.trim() && !value.slice(start, to).trim()) {
      return replace(value, from, to, item.indent);
    }
    const next = action === "enter" || item.kind === "task" ? item.next : "";
    return replace(value, start, end, "\n" + next);
  }

  if (!["task", "bullet", "number", "toggle"].includes(action)) return null;
  const rows = value.slice(from, to).split("\n").map(parse);
  const remove = rows.every(row => row.kind === action);
  const result = rows.map((row, i) => format(row, action, remove, i)).join("\n");
  const change = replace(value, from, to, result);
  // Checking existing tasks changes only the bracket contents. Keep the
  // original caret or selection, including positions in the marker itself.
  if (action==="toggle" && rows.every(row=>row.kind==="task")) {
    return {value:change.value,start,end};
  }
  if (rows.length > 1 || end > start) change.start = from;
  else {
    // Keep a caret in the body anchored to the same character after a prefix edit.
    const delta = result.length - (to - from);
    const body = from + result.length - parse(result).text.length;
    change.start = change.end = Math.min(change.end, Math.max(body, start + delta));
  }
  return change;
}
