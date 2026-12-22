import assert from 'node:assert/strict';

const table='| 组 | 进度 | 计划 |\n|---|---|---|\n| 甲 | 进行中 |  |';
const meta='\n<!-- dtf:v1 {"widths":[150,220,250]} -->';
const source='上文\n'+table+meta+'\n下文';

export async function testTableBoundary(page){
  const setup=(text,at=0,opts)=>page.evaluate(async ([text,at,opts])=>{
    await window.setup(text,opts);
    view.focus();view.dispatch({selection:{anchor:at},scrollIntoView:true});
  },[text,at,opts]);
  const text=()=>page.evaluate(()=>docText());
  const up=()=>page.keyboard.press('ArrowUp'),down=()=>page.keyboard.press('ArrowDown');
  const tools=page.locator('.dtf-tablebar');
  const cell=(r,c)=>page.locator('.dtf-cell[data-r="'+r+'"][data-c="'+c+'"]');
  const body=async at=>assert.deepEqual(await page.evaluate(()=>
    [document.activeElement===view.contentDOM,view.state.selection.main.head]),[true,at]);
  const expect=async(...expected)=>assert.deepEqual(await page.evaluate(n=>{
    const el=document.activeElement,td=el.closest('.dtf-cell');
    if(!td||!el.matches('.dtf-input'))return null;
    const {doc,selection}=cellView(el).state,caret=selection.main.head;
    return [+td.dataset.r,+td.dataset.c,doc.lineAt(caret).number,caret].slice(0,n);
  },expected.length),expected);

  await setup(source);
  await down();await expect(0,0,1,0);await tools.waitFor();
  await down();await expect(1,0);
  await down();await body(source.indexOf('下文'));await tools.waitFor({state:'hidden'});
  await up();await expect(1,0);await up();await expect(0,0);await up();await body(0);
  assert.equal(await text(),source);
  assert.equal(await page.evaluate(()=>undo()),false);

  // Preserve horizontal intent across a short paragraph and a blank line.
  await cell(1,2).click();await down();await body(source.length);
  await up();await expect(1,2);
  await up();await expect(0,2);await up();await body(2);
  await down();await expect(0,2);
  await page.keyboard.press('Escape');await up();await body(2);
  await page.keyboard.insertText('补充');
  assert.equal(await text(),'上文补充'+source.slice(2));

  // Heading and final row have several lines. Pass through each before leaving.
  const multiline='首段\n\n'+table.replace('组','第一<br>第二').replace('甲','- [ ] 查收<br>- [x] 完成')+'\n\n末段';
  await setup(multiline,3);
  await down();await expect(0,0,1);await down();await expect(0,0,2);
  await down();await expect(1,0,1,6);await down();await expect(1,0,2);
  await down();await body(multiline.indexOf('\n末段'));
  await up();await expect(1,0,2);
  await up();await expect(1,0,1);await up();await expect(0,0,2);
  await up();await expect(0,0,1);await up();await body(3);
  assert.equal(await text(),multiline);

  // A wrapped line next to the table still belongs to the note.
  const para='正文换行'.repeat(48),long=para+'\n'+table+'\n'+para;
  await setup(long,0,{wrap:true});
  await down();assert.ok(await page.evaluate(()=>view.hasFocus&&view.state.selection.main.head>0));
  await page.evaluate(n=>view.dispatch({selection:{anchor:n}}),para.length);
  await down();await expect(0);
  await up();await body(para.length);
  await page.evaluate(n=>view.dispatch({selection:{anchor:n}}),long.length);
  await up();assert.ok(await page.evaluate(()=>view.hasFocus&&view.state.selection.main.head<view.state.doc.length));
  await page.evaluate(n=>view.dispatch({selection:{anchor:n}}),long.length-para.length);
  await up();await expect(1,0);await down();await body(long.length-para.length);
  assert.equal(await text(),long);

  // A note opened with its caret on the table has no visible paragraph yet.
  await setup(table);await down();await expect(0,0);
  await setup(table,table.length);await up();await expect(1,0);
  assert.equal(await text(),table);

  // A merged header must not shift the intended column when we return.
  const merged='上文\n'+table+'\n<!-- dtf:v1 {"merges":[{"r":0,"c":0,"rs":1,"cs":2}]} -->';
  await setup(merged);await cell(1,1).click();
  await up();await expect(0,0);await up();await body(2);
  await down();await expect(0,0);await down();await expect(1,1);
  assert.equal(await text(),merged);

  // When the table is the whole file only the missing side gets a line.
  for(const before of [true,false]){
    const bare=table+meta,leave=before?up:down,enter=before?down:up;
    await setup(bare);await cell(before?0:1,1).click();await leave();
    const after=before?'\n'+bare:bare+'\n';
    await body(before?0:after.length);assert.equal(await text(),after);
    await enter();await expect(before?0:1,1);await leave();
    assert.equal(await text(),after);
    await page.evaluate(()=>undo());assert.equal(await text(),bare);
  }

  // A metadata line may put two separate, valid tables directly next to one another.
  const pair=table+meta+'\n'+table+meta;
  await setup(pair);await cell(1,1).first().click();await down();
  assert.equal(await cell(0,1).last().locator('.dtf-input:focus').count(),1);
  await up();assert.equal(await cell(1,1).first().locator('.dtf-input:focus').count(),1);
  assert.equal(await text(),pair);

  // Navigate after scrolling far enough for CodeMirror to replace the viewport.
  const prefix='前段\n'.repeat(280),scrolled=prefix+source+'\n后段'.repeat(280);
  await setup(scrolled);
  const frames=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.evaluate(n=>{
    view.dom.style.height='340px';view.scrollDOM.style.overflow='auto';
    view.dispatch({selection:{anchor:n},scrollIntoView:true});
  },prefix.length);
  await frames();await cell(0,0).waitFor();
  await down();await expect(0,0);await down();await expect(1,0);
  await down();await body(scrolled.indexOf('下文'));await frames();
  assert.equal(await text(),scrolled);

  // A modifier, a text selection or composition must not silently move focus.
  await setup(source);await page.keyboard.press('Shift+ArrowDown');
  assert.ok(await page.evaluate(()=>view.hasFocus));
  await page.evaluate(()=>view.dispatch({selection:{anchor:0,head:1}}));await down();
  assert.ok(await page.evaluate(()=>view.hasFocus));
  await setup(source);await page.evaluate(()=>view.contentDOM.dispatchEvent(new KeyboardEvent('keydown',
    {key:'ArrowDown',isComposing:true,bubbles:true,cancelable:true})));
  assert.ok(await page.evaluate(()=>view.hasFocus));assert.equal(await text(),source);
  await setup(source,0,{live:false});await down();
  assert.ok(await page.evaluate(()=>view.hasFocus));
  assert.equal(await page.locator('.dtf-input').count(),0);
}
