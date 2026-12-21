import assert from 'node:assert/strict';

export async function testLiveFormat(page) {
  const note='整格编辑测试\n\n| 分组 | 待办 |\n| --- | --- |\n| 运营 | - [ ] 小红书账号<br>- [x] 提交**方案**<br>- [ ] 关联 [[排期\\|计划]] 和 \x60App\x60<br>~~旧安排~~ |\n\n保留正文';
  const setup=text=>page.evaluate(s=>setup(s),text);
  const read=()=>page.evaluate(()=>docText());
  const cell=page.locator('.dtf-cell[data-r="1"][data-c="1"]');
  const edit=cell.locator('.dtf-input');
  const boxes=cell.locator('.dtf-box');
  const press=k=>page.keyboard.press(k);
  const type=t=>page.keyboard.insertText(t);
  const mod=process.platform==='darwin'?'Meta':'Control';
  const shape=()=>cell.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const boxes=[...el.querySelectorAll('input[type=checkbox]')];
    return {
      height:rect.height,
      boxes:boxes.map(b=>{
        const r=b.getBoundingClientRect();
        return [Math.round(r.x-rect.x),Math.round(r.y-rect.y),Math.round(r.width),Math.round(r.height),b.checked];
      })
    };
  });
  const visible=async states=>{
    assert.deepEqual(await boxes.evaluateAll(all=>all.map(b=>b.checked)),states);
    assert.equal(await edit.evaluate(el=>el===document.activeElement),true,'Cell keeps focus');
    assert.doesNotMatch(await edit.innerText(),/[-*+] \[[ xX]\]/);
    for(const box of await boxes.all())assert.ok(await box.isVisible());
  };
  await setup(note);
  const initial=await shape();
  await cell.locator('.dtf-text').first().click();
  assert.deepEqual(await shape(),initial,'Checkmarks and row height stay in place during editing');
  await visible([false,true,false]);
  assert.equal(await edit.locator('strong').innerText(),'方案');
  assert.equal(await edit.locator('code').innerText(),'App');
  assert.equal(await edit.locator('s').innerText(),'旧安排');
  assert.equal(await edit.locator('.dtf-live-link').innerText(),'计划');
  assert.ok(await edit.locator('.dtf-done').evaluate(el=>getComputedStyle(el).textDecorationLine.includes('line-through')));
  assert.equal(await read(),note,'Focus alone does not edit the file');
  await press('End');await type('认证');
  await boxes.nth(2).click();await visible([false,true,true]);
  await press(mod+'+z');await visible([false,true,false]);
  await press(mod+'+Shift+z');await visible([false,true,true]);
  await type('流程');
  assert.equal(await read(),note.replace('账号','账号认证流程').replace('[ ] 关联','[x] 关联'));
  await press('Enter');await visible([false,false,true,true]);
  await type('整理素材');await press('Shift+Enter');await type('排版');
  await visible([false,false,false,true,true]);
  await boxes.nth(3).click();await visible([false,false,false,false,true]);
  assert.ok((await read()).includes('- [ ] 排版<br>- [ ] 提交**方案**<br>- [x] 关联'));
  await press('Escape');
  const saved=await read();await setup(saved);
  await cell.locator('.dtf-text').first().click();await visible([false,false,false,false,true]);
  assert.equal(await read(),saved);
  await setup('| 分组 | 待办 |\n| --- | --- |\n| App |  |');
  await cell.click();
  await page.keyboard.type('- [ ] ');await visible([false]);
  await type('原型');await press('Enter');await visible([false,false]);
  await press('Backspace');await visible([false]);
  await page.keyboard.type('[]');await press('Space');await type('设计');
  await visible([false,false]);
  await press('Home');await press('Backspace');
  assert.equal(await edit.locator('.cm-line').last().innerText(),'设计');
  await press(mod+'+z');await visible([false,false]);
  await page.locator('.dtf-fixed [data-action="task"]').click();await visible([false]);
  await page.locator('.dtf-fixed [data-action="task"]').click();await visible([false,false]);
  await setup('| 分组 | 待办 |\n| --- | --- |\n| App | - [ ] |');
  await cell.click();await type('确认');
  await visible([false]);assert.ok((await read()).endsWith('| - [ ] 确认 |'));
  await press(mod+'+z');assert.ok((await read()).endsWith('| - [ ] |'));
  await visible([false]);

  // Exercise the Chromium composition pipeline, including intermediate Latin
  // input, while a visible checkbox remains immediately before the cursor.
  const imeNote='| 分组 | 待办 |\n| --- | --- |\n| App | - [ ] 小红书<br>- [x] 交稿 |';
  await setup(imeNote);
  await cell.locator('.dtf-text').first().click();await press('End');
  const session=await page.context().newCDPSession(page);
  try {
    for(const text of ['zh','zhanghao']){
      await session.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
      await visible([false,true]);
      assert.equal(await read(),imeNote);
    }
    await session.send('Input.insertText',{text:'账号'});
    await page.waitForFunction(()=>docText().includes('小红书账号'));
  } finally {await session.detach();}
  await press('Enter');await type('发布');await visible([false,false,true]);
  assert.equal(await read(),imeNote.replace('小红书','小红书账号<br>- [ ] 发布'));
}
