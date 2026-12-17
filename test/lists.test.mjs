import test from "node:test";
import assert from "node:assert/strict";
import {editList, matchTask} from "../src/lists.js";

function edit(text, action, start = text.length, end = start) {
  return editList(text, start, end, action);
}
function expectCaret(change, text, caret = text.length) {
  assert.deepEqual(change, {value: text, start: caret, end: caret});
}

test("checked and unchecked task offsets point to the bracket content", () => {
  assert.deepEqual(matchTask("  +  [X]  小红书账号"), {checked: true, text: "小红书账号", index: 6});
  assert.deepEqual(matchTask("- [ ]"), {checked: false, text: "", index: 3});
  assert.deepEqual(matchTask("* [x] 🔍"), {checked: true, text: "🔍", index: 3});
  for (const s of ["正文 - [x] aaa", "- [x]link", "1. [ ] 示例", "- [ ](url)", "[]"]) {
    assert.equal(matchTask(s), null);
  }
});

test("Enter and Shift+Enter continue tasks as unchecked, preserving indentation", () => {
  for (const action of ["enter", "shift"]) {
    expectCaret(edit("标题\n  - [X] 发布", action), "标题\n  - [X] 发布\n  - [ ] ");
    expectCaret(edit("\t+ [ ] 待办", action), "\t+ [ ] 待办\n\t+ [ ] ");
    expectCaret(edit("说明", action), "说明\n");
  }
  expectCaret(edit("- [ ] ", "shift"), "- [ ] \n- [ ] ");
  expectCaret(edit("- [ ] 说明", "break"), "- [ ] 说明\n");
});

test("only Enter exits empty items and leaves a blank line for text", () => {
  for (const marker of ["- [ ] ", "- [ ]", "+ [X]   ", "* ", "2. ", "009) "]) {
    expectCaret(edit("工作\n" + marker, "enter"), "工作\n");
  }
  expectCaret(edit("- [ ] \n说明", "enter", 6), "\n说明", 0);
  expectCaret(edit("  - [ ] ", "enter"), "  ");
});

test("lists continue on Enter and break on Shift+Enter", () => {
  for (const [s, next] of [["009. 发布", "010. "], ["  2) 启动", "  3) "], ["\t* 明细", "\t* "]]) {
    expectCaret(edit(s, "enter"), s + "\n" + next);
    expectCaret(edit(s, "shift"), s + "\n");
  }
  expectCaret(edit("123.45", "enter"), "123.45\n");
});

test("split and replace inside text by editor offsets", () => {
  expectCaret(edit("- [ ] 😀文案", "enter", 9), "- [ ] 😀文\n- [ ] 案", 16);
  expectCaret(edit("- [ ] 运营中", "enter", 7, 8), "- [ ] 运\n- [ ] 中", 14);
  expectCaret(edit("- [ ] 运营中", "shift", 6), "- [ ] \n- [ ] 运营中", 13);
  expectCaret(edit("一\n二\n三", "enter", 1, 4), "一\n三", 2);
});

test("space after a complete shortcut only", () => {
  for (const shortcut of ["[]", "[ ]", "/todo", "/待办", "/action", "/TODO"]) {
    expectCaret(edit("标题\n  " + shortcut, "space"), "标题\n  - [ ] ");
  }
  expectCaret(edit("/todo项目", "space", 5), "- [ ] 项目", 6);
  assert.equal(edit("[]项目", "space", 2, 3), null);
  for (const s of ["普通 []", " ", "/todo ", "已完成 /action", "- [ ]"]) assert.equal(edit(s, "space"), null);
  assert.equal(edit("示例", "unknown"), null);
});

test("Cmd+L creates or toggles the current item and keeps the caret in place", () => {
  expectCaret(edit("", "toggle"), "- [ ] ");
  expectCaret(edit("  发布", "toggle", 3), "  - [ ] 发布", 9);
  expectCaret(edit("- [ ] 发布", "toggle", 7), "- [x] 发布", 7);
  expectCaret(edit("  *  [X]  发布", "toggle"), "  *  [ ]  发布");
  expectCaret(edit("[x] 发布", "toggle"), "- [x] 发布");
  expectCaret(edit("[]", "toggle"), "- [ ] ");
  expectCaret(edit("- 待办", "toggle"), "- [ ] 待办");
});

test("toolbar changes list type and strips repeated markers", () => {
  expectCaret(edit("  - [ ] 发布", "task"), "  发布");
  expectCaret(edit("  - [ ] 发布", "bullet"), "  - 发布");
  expectCaret(edit("  - [ ] 发布", "number"), "  1. 发布");
  expectCaret(edit("  1. 发布", "task"), "  - [ ] 发布");
  expectCaret(edit("1. 发布", "number"), "发布");
  expectCaret(edit("- 发布", "bullet"), "发布");
});

test("a multiline selection excludes the next row boundary and remains selected", () => {
  const from = "标题\n";
  const section = "- [X] 上线\n- [ ] 复盘\n草稿";
  const after = "\n不修改";
  const selected = from + section + after;
  for (const [cmd, expected] of [
    ["task", "- [X] 上线\n- [ ] 复盘\n- [ ] 草稿"],
    ["toggle", "- [ ] 上线\n- [x] 复盘\n- [ ] 草稿"],
    ["bullet", "- 上线\n- 复盘\n- 草稿"],
    ["number", "1. 上线\n2. 复盘\n3. 草稿"],
  ]) {
    assert.deepEqual(edit(selected, cmd, from.length, from.length + section.length + 1), {
      value: from + expected + after, start: from.length, end: from.length + expected.length,
    });
  }
});
