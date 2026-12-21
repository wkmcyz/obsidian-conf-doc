import assert from 'node:assert/strict';
import {launch} from './host.mjs';
import {fileURLToPath} from 'node:url';

export async function testTaskShortcut(page){
  const grid=page.locator('.dtf-root').first();
  const cell=grid.locator('.dtf-cell[data-r="1"][data-c="1"]');
  const edit=grid.locator('.cm-content.dtf-input[contenteditable="true"]');
  const note='正文不应改变\n\n| 项目 | 待办 |\n|---|---|\n| 运营 | - [ ] 第一条<br>- [ ] 第二条<br>- [x] 第三条 |\n\n正文';
  const checked=note.replace('[ ] 第二条','[x] 第二条');
  const press=key=>page.keyboard.press(key);
  const read=()=>page.evaluate(()=>docText());
  const counts=()=>page.evaluate(()=>[window.nativeToggleCount, window.scopeDepth()]);
  await page.evaluate(n=>window.setup(n),note);
  await cell.click();
  const pos=await edit.evaluate(el=>{
    const inner=window.cellView(el);
    const caret=inner.state.doc.toString().indexOf('第二条')+1;
    inner.dispatch({selection:{anchor:caret}});
    return caret;
  });
  await press('Meta+l');
  assert.equal(await read(),checked,'Cmd+L must reach the focused cell before the host command');
  assert.deepEqual(await counts(),[0,1]);
  await page.locator('.dtf-tablebar .dtf-count').filter({hasText:'2 / 3 完成'}).waitFor();
  assert.equal(await edit.evaluate(el=>window.cellView(el).state.selection.main.head),pos);
  await press('Meta+l');assert.equal(await read(),note);
  await edit.evaluate(el=>window.cellView(el).dispatch({selection:{anchor:0}}));
  await press('Meta+l');
  assert.equal(await read(),note.replace('[ ] 第一条','[x] 第一条'));
  assert.equal(await edit.evaluate(el=>window.cellView(el).state.selection.main.head),
    '- [x] '.length,'Caret lands on the first editable character after the checkbox');
  await press('Meta+l');
  assert.equal(await read(),note);
  await press('Meta+Shift+l');await press('Meta+Alt+l');
  assert.equal(await read(),note);
  await edit.evaluate(el=>{
    for(const info of [{repeat:true},{isComposing:true},{keyCode:229}])
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'l',code:'KeyL',metaKey:true,bubbles:true,cancelable:true,...info}));
  });
  assert.equal(await read(),note);
  await press('Escape');
  await press('Meta+l');
  assert.equal(await read(),note.replace('[ ] 第一条','[x] 第一条'),'Keep the current line after Esc');
  await press('Meta+l');
  await edit.evaluate(el=>{
    const inner=window.cellView(el);
    inner.dispatch({selection:{anchor:0,head:inner.state.doc.line(3).from}});
  });
  await press('Meta+l');
  assert.equal(await read(),checked.replace('[ ] 第一条','[x] 第一条'));
  await press('Meta+l');
  assert.equal(await read(),note);
  await press('Escape');
  await cell.locator('.dtf-box').nth(1).click();
  assert.equal(await read(),checked);
  await press('Meta+l');assert.equal(await read(),note);
  await press('Escape');
  await page.evaluate(()=>view.focus());
  assert.deepEqual(await counts(),[0,1]);
  await press('Meta+l');assert.deepEqual(await counts(),[0,1]);
  assert.equal(await read(),'- [ ] '+note);
  await press('Meta+z');assert.equal(await read(),note);
  await cell.click();await page.evaluate(()=>setPlugin(false));
  assert.deepEqual(await counts(),[0,0]);
  await page.evaluate(()=>view.focus());await press('Meta+l');assert.deepEqual(await counts(),[1,0]);
  await page.evaluate(()=>{setPlugin(true);view.focus()});
  await press('Meta+l');assert.deepEqual(await counts(),[1,1]);
  assert.equal(await read(),'- [ ] '+note);

  await page.evaluate(n=>setup(n+'\n\n'+n),note);
  await cell.click();
  await page.locator('.dtf-root').last().locator('.dtf-cell[data-r="1"][data-c="1"]').click();
  await page.locator('.cm-content.dtf-input').evaluate(el=>{
    const inner=window.cellView(el);
    inner.dispatch({selection:{anchor:inner.state.doc.line(2).from}});
  });
  await press('Meta+l');assert.equal(await read(),note+'\n\n'+checked);
  assert.deepEqual(await counts(),[0,1]);
  await page.evaluate(()=>setLive(false));assert.deepEqual(await counts(),[0,0]);

  const bold=note.replace('第一条','**第一条**');
  await page.evaluate(n=>setup(n),bold);
  await cell.locator('strong').click();await press('Meta+l');
  assert.equal(await read(),bold.replace('[ ] **第一条','[x] **第一条'));
  await page.evaluate(()=>view.focus());assert.deepEqual(await counts(),[0,1]);

  const plain=note.replace('- [ ] 第二条','第二条');
  await page.evaluate(n=>setup(n),plain);
  await cell.click();
  await edit.evaluate(el=>{
    const inner=window.cellView(el);
    inner.dispatch({selection:{anchor:inner.state.doc.line(2).from+1}});
  });
  await press('Meta+l');assert.equal(await read(),note);
  await press('Meta+l');assert.equal(await read(),checked);
  await press('Escape');
  assert.deepEqual(await cell.locator('.dtf-box').evaluateAll(boxes=>boxes.map(b=>b.checked)),[false,true,true]);
  await page.evaluate(n=>setup(n),await read());
  assert.deepEqual(await cell.locator('.dtf-box').evaluateAll(boxes=>boxes.map(b=>b.checked)),[false,true,true]);
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const {browser,page,errors}=await launch();
  page.setDefaultTimeout(2500);
  try{await testTaskShortcut(page);assert.deepEqual(errors,[]);console.log('PASS Cmd+L in a focused table and native shortcut outside');}
  finally{await browser.close();}
}
