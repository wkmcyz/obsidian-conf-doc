import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {launch} from './host.mjs';

const note = `# 任务

| 分组 | 待办 | 备注 |
| --- | --- | --- |
| 后台 |  |  |
| 运营 |  |  |

表格之后的正文`;

export async function testKeyboard(page) {
  const setup = text => page.evaluate(source => window.setup(source), text);
  const doc = () => page.evaluate(() => window.docText());
  const cell = (r, c) => page.locator(`.dtf-root .dtf-cell[data-r="${r}"][data-c="${c}"]`);
  const input = page.locator('.dtf-root .cm-content.dtf-input[contenteditable="true"]');
  const press = key => page.keyboard.press(key);
  const type = text => page.keyboard.insertText(text);
  const expectEdit = async (r, c, text) => {
    const actual = await page.evaluate(() => {
      const el = document.activeElement;
      const box = el.closest('.dtf-cell');
      const {doc, selection} = window.cellView(el).state;
      return {
        cell: box && [+box.dataset.r, +box.dataset.c],
        editing: el.matches('.cm-content.dtf-input[contenteditable="true"]'),
        value: doc.toString(),
        selection: [selection.main.from, selection.main.to],
      };
    });
    assert.deepEqual(actual, {cell: [r, c], editing: true, value: text, selection: [text.length, text.length]});
  };
  const assertClean = async () => assert.deepEqual(await page.evaluate(() => window.notices), []);
  const escape = async () => {
    await press('Escape');
    assert.equal(await input.count(), 0, 'Esc closes the cell input');
    await assertClean();
  };

  await setup(note);
  await cell(2, 1).click();
  await expectEdit(2, 1, '');
  await page.keyboard.type('[]');
  await press('Space');
  await expectEdit(2, 1, '- [ ] ');
  await type('小红书账号');
  await press('Control+l');
  const first = '- [x] 小红书账号';
  await expectEdit(2, 1, first);
  await press('Enter');
  await expectEdit(2, 1, first + '\n- [ ] ');
  await type('aa');
  await press('Shift+Enter');
  const items = first + '\n- [ ] aa\n- [ ] ';
  await expectEdit(2, 1, items);
  await press('Shift+Enter');
  await expectEdit(2, 1, items + '\n- [ ] ');
  await press('Enter');
  await expectEdit(2, 1, items + '\n');
  await type('备注');
  await expectEdit(2, 1, items + '\n备注');

  const beforeIME = await doc();
  const consumed = await input.evaluate(el => {
    const enter = init => !el.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', code: 'Enter', bubbles: true, cancelable: true, ...init,
    }));
    const standalone = enter({isComposing:true});
    el.dispatchEvent(new CompositionEvent('compositionstart', {bubbles:true}));
    const during = enter({});
    el.dispatchEvent(new CompositionEvent('compositionend', {bubbles:true}));
    return [standalone, during];
  });
  assert.deepEqual(consumed, [false, false], 'Chinese IME Enter must stay available to the input method');
  assert.equal(await doc(), beforeIME);
  await expectEdit(2, 1, items + '\n备注');
  await escape();
  const stored = note.replace('| 运营 |  |  |', '| 运营 | - [x] 小红书账号<br>- [ ] aa<br>- [ ] <br>备注 |  |');
  assert.equal(await doc(), stored);
  assert.deepEqual(await cell(2, 1).locator('input[type=checkbox]').evaluateAll(boxes => boxes.map(b => b.checked)), [true,false,false]);

  // Reopening the note forces Markdown to be parsed afresh.
  await setup(stored);
  await cell(1, 1).click();
  await press('Control+l');
  await expectEdit(1, 1, '- [ ] ');
  await type('发布');
  await press('Tab');
  await expectEdit(1, 2, '');
  await type('09. 第一项');
  await press('Enter');
  await expectEdit(1, 2, '09. 第一项\n10. ');
  await type('第二项');
  await press('Shift+Tab');
  await expectEdit(1, 1, '- [ ] 发布');
  await escape();
  await cell(2, 2).click();
  await type('正文');
  await press('Enter');
  await expectEdit(2, 2, '正文\n');
  await type('第二行');
  await press('Shift+Enter');
  await expectEdit(2, 2, '正文\n第二行\n');
  await type('第三行');
  await press('Tab');
  await expectEdit(3, 0, '');
  assert.equal(await page.locator('.dtf-root .dtf-cell').count(), 12, 'Tab appended exactly one row');
  await type('App');
  await escape();
  assert.equal(await doc(), stored
    .replace('| 后台 |  |  |', '| 后台 | - [ ] 发布 | 09. 第一项<br>10. 第二项 |')
    .replace('备注 |  |', '备注 | 正文<br>第二行<br>第三行 |\n| App |  |  |'));

  // Begin with a pre-existing task, so cell undo cannot coalesce the
  // inserted newline and the text used to seed the test into a single edit.
  const seeded = note.replace('| 后台 |  |  |', '| 后台 | - [ ] 复盘 |  |');
  await setup(seeded);
  await cell(1, 1).click();
  await expectEdit(1, 1, '- [ ] 复盘');
  await press('Enter');
  await expectEdit(1, 1, '- [ ] 复盘\n- [ ] ');
  const changed = await doc();
  assert.notEqual(changed, seeded);
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  await press(mod + '+z');
  await expectEdit(1, 1, '- [ ] 复盘');
  assert.equal(await doc(), seeded);
  await press(mod + '+Shift+z');
  await expectEdit(1, 1, '- [ ] 复盘\n- [ ] ');
  assert.equal(await doc(), changed);
  await escape();

  await setup(seeded);
  await page.evaluate(() => { window.plugin.prefs.taskOnShift = false; });
  await cell(1, 1).click();
  await press('Shift+Enter');
  await expectEdit(1, 1, '- [ ] 复盘\n');
  await type('补充说明');
  await escape();
  assert.equal(await doc(), seeded.replace('复盘', '复盘<br>补充说明'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const {browser, page, errors} = await launch();
  try {
    await testKeyboard(page);
    assert.deepEqual(errors, []);
    console.log('PASS keyboard editing, IME, navigation, undo/redo and Markdown persistence');
  } finally {
    await browser.close();
  }
}
