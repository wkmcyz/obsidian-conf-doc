import assert from 'node:assert/strict';

export async function testFormatShortcuts(page){
  const note='正文之前\n\n| 分组 | 待办 |\n| --- | --- |\n| 运营 | 前言<br>发布计划<br>- [ ] 复盘 |\n| 后台 | 不变 |\n\n正文之后';
  const cell=page.locator('.dtf-cell[data-r="1"][data-c="1"]');
  const input=cell.locator('.dtf-input');
  const press=k=>page.keyboard.press(k);
  const heading=n=>press('Meta+Alt+'+n);
  const outside=()=>page.evaluate(()=>window.outsideFormats);
  const expectNote=async (text='发布计划',task='复盘')=>{
    assert.equal(await page.evaluate(()=>docText()),note.replace('发布计划',text).replace('复盘',task));
    assert.deepEqual(await outside(),[],'Cell formatting must not reach the outer editor');
  };
  const select=(start,end=start)=>input.evaluate((el,[start,end])=>{
    const view=window.cellView(el),from=view.state.doc.line(2).from;
    view.dispatch({selection:{anchor:from+start,head:end===null?view.state.doc.length:from+end}});
  },[start,end]);

  await page.evaluate(n=>window.setup(n),note);
  await cell.click();await select(1);
  const size=()=>input.locator('.cm-line').nth(1).evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
  const bodySize=await size();
  const optionNumber=extra=>input.evaluate((el,extra)=>el.dispatchEvent(new KeyboardEvent('keydown',{
    key:'¡',code:'Digit1',metaKey:true,altKey:true,bubbles:true,cancelable:true,...extra
  })),extra);
  await optionNumber({isComposing:true});await expectNote();
  await optionNumber({repeat:true});await expectNote();
  await optionNumber({});await expectNote('# 发布计划');
  assert.ok(await size()>bodySize);
  await heading(0);await expectNote();assert.equal(await size(),bodySize);
  for(const level of [1,1,2,3,4]){
    await heading(level);await expectNote('#'.repeat(level)+' 发布计划');
    assert.equal(await input.locator('.dtf-h'+level).count(),1);
  }
  await press('Meta+z');await expectNote('### 发布计划');
  await press('Meta+Shift+z');await expectNote('#### 发布计划');
  await press('Escape');assert.equal(await cell.locator('.dtf-h4').count(),1);
  await heading(0);await expectNote();

  await select(0,null);await heading(2);await expectNote('## 发布计划','## 复盘');
  assert.equal(await cell.locator('.dtf-box').count(),1);
  await press('Meta+l');
  assert.equal(await page.evaluate(()=>docText()),note.replace('发布计划','- [ ] ## 发布计划').replace('[ ] 复盘','[x] ## 复盘'));
  await press('Meta+z');await expectNote('## 发布计划','## 复盘');
  await press('Meta+z');await expectNote();
  for(const [key,mark] of [['Meta+b','**'],['Meta+i','*']]){
    await select(0,2);await press(key);await expectNote(mark+'发布'+mark+'计划');
    await press(key);await expectNote();
  }

  await page.evaluate(()=>view.focus());
  await page.evaluate(()=>{window.hotkeys['editor:set-heading-5']=[{modifiers:['Mod','Shift'],key:'5'}];});
  await cell.click();await select(1);await press('Meta+Shift+5');await expectNote('##### 发布计划');
  await page.evaluate(()=>setPlugin(false));assert.equal(await page.evaluate(()=>scopeDepth()),0);
  await page.evaluate(()=>setPlugin(true));assert.equal(await cell.locator('.dtf-h5').count(),1);
  await cell.click();await select(7);await heading(0);await expectNote();

  await page.locator('.dtf-cell[data-r="2"][data-c="1"]').click({modifiers:['Shift']});
  assert.equal(await page.locator('.dtf-picked').count(),2);
  await heading(1);await press('Meta+b');await expectNote();
  await page.evaluate(()=>view.focus());await heading(1);
  assert.equal(await page.evaluate(()=>docText()),'# '+note,'The body command edits only the selected paragraph');
  assert.deepEqual(await outside(),[]);
  await page.evaluate(()=>setLive(false));await heading(1);
  assert.deepEqual(await outside(),['editor:set-heading-1'],'Native shortcuts resume in source mode');

  await page.evaluate(async n=>{
    await window.setup(n);
    window.hotkeys['editor:toggle-bold']=[];
    window.hotkeys['editor:toggle-italics']=[{modifiers:['Mod','Shift'],key:'U'}];
    window.hotkeys['editor:toggle-blockquote']=[{modifiers:['Mod','Shift'],key:'Q'}];
    window.hotkeys['editor:toggle-bullet-list']=[{modifiers:['Mod','Shift'],key:'J'}];
    window.hotkeys['editor:toggle-numbered-list']=[{modifiers:['Mod','Shift'],key:'O'}];
    window.hotkeys['editor:set-heading']=[{modifiers:['Mod','Shift'],key:'H'}];
  },note);
  await cell.click();await select(0,2);
  await press('Meta+b');await press('Meta+i');await expectNote();
  await press('Meta+Shift+u');await expectNote('*发布*计划');
  await press('Meta+Shift+u');await expectNote();
  await select(1);
  for(const [key,prefix] of [['q','> '],['j','- '],['o','1. ']]){
    await press('Meta+Shift+'+key);await expectNote(prefix+'发布计划');
    await press('Meta+Shift+'+key);await expectNote();
  }
  await press('Meta+Shift+h');
  await page.locator('.mock-menu button').filter({hasText:'6 级标题'}).click();
  await expectNote('###### 发布计划');
  await heading(0);await expectNote();
  await select(0);
  for(const [key,text] of [['d','2026-12-16'],['t','2026-12-16 18:00']]){
    await press('Alt+'+key);await expectNote(text+'发布计划');
    await press('Meta+z');await expectNote();
  }
  await press('Meta+Alt+t');await expectNote();
  assert.match(await page.evaluate(()=>window.notices.pop()),/嵌套/);
  await press('Meta+ArrowDown');
  assert.equal(await page.evaluate(()=>docText()),note.replace('| 后台','|  |  |\n| 后台'));
  await press('Meta+z');await expectNote();
  await cell.click();await press('Meta+Alt+l');
  assert.deepEqual(await outside(),['file-explorer:reveal-active-file'],'Non-formatting commands still pass through');

  // Single-click editing can be disabled. The click still identifies a line.
  await page.evaluate(async n=>{await setup(n);window.plugin.prefs.singleClick=false;},note);
  await cell.locator('.dtf-line').nth(1).click();assert.equal(await input.count(),0);
  await heading(3);await expectNote('### 发布计划');
  await press('Escape');await heading(0);await expectNote();
  await press('Escape');await cell.locator('.dtf-line').last().click();
  await heading(2);await expectNote('发布计划','## 复盘');
  await press('Meta+l');
  assert.equal(await page.evaluate(()=>docText()),note.replace('[ ] 复盘','[x] ## 复盘'));
  assert.equal(await cell.locator('.dtf-h2 input:checked').count(),1);
  await heading(0);
  assert.equal(await page.evaluate(()=>docText()),note.replace('[ ] 复盘','[x] 复盘'));
  await press('Meta+l');await expectNote();

  await page.evaluate(n=>setup(n),note.replace('发布计划',''));
  await cell.click();await select(0);await heading(2);await page.keyboard.insertText('发布计划');
  await expectNote('## 发布计划');
  await heading(0);await expectNote();
  await select(0,2);await press('Meta+k');await expectNote('[发布]()计划');
  await page.keyboard.insertText('https://example.org');
  await expectNote('[发布](https://example.org)计划');
}
