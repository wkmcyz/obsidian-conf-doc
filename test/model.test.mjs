import test from "node:test";
import assert from "node:assert/strict";
import {makeTable, parseTable, serializeTable, findTables, mutate, merge, unmerge} from "../src/model.js";

const example = "| 分组 | 工作 |\n| --- | --- |\n| 运营 | - [ ] 小红书账号<br>- [x] 发布文章 |";
const bare = "A | B\n:--- | ---:\nx | y";
function roundTrip(m) {
  const md = serializeTable(m);
  const found = findTables(md);
  assert.equal(found.length, 1, md);
  assert.equal(found[0].from, 0);
  assert.equal(found[0].to, md.length);
  const next = found[0].model;
  for (const k of ["cells", "align", "colors", "merges", "widths"]) assert.deepEqual(next[k], m[k], md);
  assert.equal(serializeTable(next), md, "stable formatting");
  return next;
}

test("plain Markdown survives edits, including links, alignment, padding and CRLF", () => {
  const md = "|A| B  |标题|\r\n|:-- |:---:|---:|\r\n|甲| [[Note\\|alias]]<BR />a\\|b   | 坑 |\r\n|任务|- [ ] 执行<br />- [X] 收尾| |";
  const m = parseTable(md);
  assert.deepEqual(m.align, ["left", "center", "right"]);
  assert.equal(m.cells[1][1], "[[Note|alias]]\na|b");
  assert.equal(m.cells[2][1], "- [ ] 执行\n- [X] 收尾");
  assert.equal(serializeTable(m), md);
  m.cells[2][2] = "合并|测试";
  assert.equal(serializeTable(m), md.replace("收尾| |", "收尾| 合并\\|测试 |"));
  roundTrip(m);
});

test("typed delimiters, literal tags, edge spaces and an unfinished checkbox round-trip", () => {
  const m = makeTable(2, 2);
  m.cells[1][0] = "  第一条  \n\n\t- [ ] ";
  m.cells[1][1] = "C:\\tmp | [[测试页|标题]]\na\\|b \\\\| c\\\\\\|d\nliteral <br> &lt;br> &#32; &amp;#9;";
  roundTrip(m);
  assert.equal(serializeTable(m).includes("dtf:"), false);
});

test("bare cells never become headings, lists or quotes after changes", () => {
  assert.equal(serializeTable(parseTable(bare)), bare);
  for (const x of ["", " ", "\n", "\t", "> quote", "---", "# 标题", "%%", "<!--", "<pre>", "~~~", "\x60\x60\x60", "- [ ] ", "1. item", "\\", "|", "[[a|b]]", "a\\|b", "]]\\"]) {
    for (const [r,c] of [[0,0], [0,1], [1,0], [1,1]]) {
      const m = parseTable(bare);
      m.cells[r][c] = x;
      roundTrip(m);
    }
  }
  const tight = parseTable("A|B\n---|---\nx|y");
  tight.cells[1][0] = "C:\\";
  roundTrip(tight);
});

test("scan preserves UTF-16 offsets and ignores fenced code, YAML, comments, math and HTML", () => {
  const code = "\x60".repeat(4);
  const hidden = [
    "---\n" + example + "\n---", code + "md\n" + example + "\n" + code.slice(1) + "\n" + example + "\n" + code,
    "~~~\n" + example + "\n~~~", "<!--\n" + example + "\n-->", "%%\n" + example + "\n%%",
    "<pre>\n" + example + "\n</pre>", "$$\n" + example + "\n$$",
    example.replace(/^/gm, "> "), example.replace(/^/gm, "    ")
  ].join("\n\n");
  const md = (hidden + "\n\n📁\n\n" + example + "\n\n第二个\n\n" + bare + "\n末尾文字").replace(/\n/g, "\r\n");
  const found = findTables(md);
  assert.deepEqual(found.map(({from,to}) => md.slice(from,to)), [example,bare].map(t=>t.replace(/\n/g,"\r\n")));
});

test("ragged or unsafe tables and foreign metadata remain untouched", () => {
  for (const md of [
    "", "| --- |\n|bad|", example + "\n| 只有一格 |", bare + "\nX | Y | Z",
    example + "\n<!-- gogoga-table: {} -->", example + "\n<!-- TBLFM: x -->",
    example + "\n<!-- unknown-editor: {} -->",
    example + "\n<!-- dtf:v2 {} -->", example + "\n<!-- dtf:v1 { -->",
    example + '\n<!-- dtf:v1 {"colors":{"2:0":"blue"}} -->',
    example + '\n<!-- dtf:v1 {"colors":{"1:0":"url(https://invalid)"}} -->',
    example + '\n<!-- dtf:v1 {"widths":[100]} -->',
    example + '\n<!-- dtf:v1 {"merges":[{"r":0,"c":0,"rs":2,"cs":1}]} -->',
    example + '\n<!-- dtf:v1 {"merges":[{"r":1,"c":0,"rs":1,"cs":2},{"r":1,"c":0,"rs":1,"cs":2}]} -->',
  ]) {
    assert.equal(parseTable(md), null, md);
    assert.equal(findTables(md).length, 0, md);
  }
});

test("styles and merges travel with columns and rows, including formerly hidden cells", () => {
  let m = makeTable(4,4);
  m.cells = m.cells.map((row,r) => row.map((_,c) => r + ":" + c));
  m.widths = [0,150,220,0];
  m.align = ["left", "", "right", "center"];
  m.colors = {"2:2":"blue","3:0":"#bada55"};
  assert.equal(merge(m,1,1,2,2), true);
  m = roundTrip(m);
  for (const args of [["moveCol",1,0], ["insertRow",2], ["moveRow",3,2], ["deleteRow",1], ["deleteCol",2], ["moveRow",0,2]]) {
    const before = structuredClone(m);
    assert.equal(mutate(m,...args), false);
    assert.deepEqual(m, before);
  }
  assert.ok(mutate(m, "moveCol", 0, 3));
  assert.ok(mutate(m, "moveRow", 3, 1));
  assert.deepEqual(m.merges, [{r:2,c:0,rs:2,cs:2}]);
  assert.deepEqual(m.colors, {"3:1":"blue","1:3":"#bada55"});
  assert.deepEqual(m.align, ["", "right", "center", "left"]);
  assert.deepEqual(m.widths, [150,220,0,0]);
  assert.ok(mutate(m, "insertRow", 2));
  assert.ok(mutate(m, "insertCol", 0));
  m = roundTrip(m);
  assert.ok(unmerge(m,4,2));
  assert.equal(m.cells[4][2],"2:2");
  assert.equal(m.cells[3][1],"1:1");
  assert.ok(mutate(m, "deleteRow", 1));
  assert.deepEqual(m.colors, {"3:2":"blue"});
  assert.ok(mutate(m, "deleteCol", 2));
  assert.deepEqual(m.colors, {});
  roundTrip(m);
});

test("header is fixed, only disjoint rectangles can merge, final column is protected", () => {
  const m = parseTable(bare);
  assert.equal(merge(m,0,0,1,1),false);
  assert.equal(merge(m,0,0,0,0),false);
  assert.equal(merge(m,0,0,0,1),true);
  assert.equal(merge(m,0,0,0,1),false);
  assert.equal(merge(m,1,0,1,1),true);
  assert.ok(unmerge(m,0,1));
  assert.ok(unmerge(m,1,0));
  assert.equal(mutate(m, "insertRow",0),false);
  assert.equal(mutate(m, "deleteRow",0),false);
  assert.ok(mutate(m, "deleteCol",1));
  assert.equal(mutate(m, "deleteCol",0),false);
  roundTrip(m);
  assert.ok(mutate(m, "deleteRow",1));
  roundTrip(m);
  assert.ok(mutate(m, "insertRow",1));
  assert.ok(mutate(m, "insertCol",1));
  roundTrip(m);
});

test("bounded sizes, structural failures leave model unchanged", () => {
  const m = makeTable(1000,12);
  assert.equal(mutate(m,"insertRow",m.cells.length),false);
  assert.equal(mutate(m,"insertCol",m.align.length),false);
  assert.throws(() => makeTable(0,4), RangeError);
  assert.throws(() => makeTable(1000,13), RangeError);
  assert.equal(findTables("|---|---|\n".repeat(6000)).length,0);
});
