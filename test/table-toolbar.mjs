import assert from 'node:assert/strict';
import {findTables} from '../src/model.js';

export async function testTableToolbar(page){
  const note='发布计划\n\n| 分组 | 事项 |\n| --- | --- |\n| 运营 | - [ ] 文案 |\n\n审核\n\n| 分组 | 事项 |\n| --- | --- |\n| 设计 | - [x] 配图<br>- [ ] 图标 |\n\n结束';
  const row=page.locator('#editor>.cm-editor>.dtf-tablebar');
  const count=row.locator('.dtf-count');
  const tool=id=>row.locator('[data-op='+id+']');
  const cell=(i,c=1)=>page.locator('.dtf-root').nth(i).locator('.dtf-cell[data-r="1"][data-c="'+c+'"]');
  const frames=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  const pref=async (k,v)=>{await page.evaluate(([key,on])=>plugin.settingsTab.setControlValue(key,on),[k,v]);await frames();};
  const text=()=>page.evaluate(()=>docText());
  const body=async()=>{await page.evaluate(()=>view.focus());await frames();};
  await page.evaluate(n=>setup(n),note);
  await body();
  await cell(0).hover();await frames();
  assert.equal(await page.locator('.dtf-root .dtf-tools').count(),0);
  assert.equal(await row.count(),1);assert.ok(await row.isHidden());
  await cell(0).click();await row.waitFor();
  assert.equal(await count.innerText(),'0 / 1 完成');
  assert.ok(await tool('task').isHidden());
  assert.ok(await row.evaluate(e=>e.previousElementSibling.matches('.dtf-fixed')&&e.nextElementSibling.matches('.cm-scroller')));
  await page.keyboard.press('Escape');await frames();
  assert.ok(await row.isVisible(),'cell selection still belongs to the table');
  await page.keyboard.press('Escape');await frames();
  assert.ok(await row.isHidden(),'leaving the table hides the controls');
  await cell(0).click();await row.waitFor();
  await cell(1).click();await frames();
  assert.equal(await count.innerText(),'1 / 2 完成');
  await tool('row').click();await frames();
  assert.deepEqual(findTables(await text()).map(e=>e.model.cells.length),[2,3]);
  await tool('delrow').click();await frames();
  assert.equal(await text(),note);
  await cell(1,0).click();await cell(1).click({modifiers:['Shift']});await frames();
  assert.ok(await tool('merge').isEnabled());assert.ok(await tool('delcol').isDisabled());
  await body();assert.ok(await row.isHidden());
  await cell(0).click();await row.waitFor();
  await pref('toolbar',false);assert.ok(await row.isHidden());
  await pref('toolbar',true);assert.ok(await row.isVisible());
  await pref('pinned',false);assert.ok(await tool('task').isVisible());
  await tool('task').click();await frames();
  assert.ok(await count.isHidden());assert.ok((await text()).includes('| 运营 | 文案 |'));
  await pref('pinned',true);assert.ok(await tool('task').isHidden());
  await page.evaluate(()=>{const from=docText().indexOf('文案');view.dispatch({changes:{from,to:from+2,insert:'替换'}});});
  await frames();assert.ok(await row.isHidden());

  // Ensure a long note doesn't jump under the pointer between focus changes.
  await page.evaluate(async n=>{
    await setup('上文\n'.repeat(14)+n+'\n下文'.repeat(22));
    view.dom.style.height='430px';view.scrollDOM.style.overflow='auto';
    view.focus();
  },note);await frames();
  await cell(0).evaluate(e=>e.scrollIntoView({block:'center'}));await frames();
  const y=async()=>(await cell(0).boundingBox()).y,top=await y();
  assert.ok(await page.evaluate(()=>view.scrollDOM.scrollTop>100));
  await cell(0).click();await frames();
  assert.ok(await row.isVisible());assert.ok(Math.abs(await y()-top)<2);
  await body();assert.ok(await row.isHidden());assert.ok(Math.abs(await y()-top)<2);
  await cell(0).click();await row.waitFor();
  await page.evaluate(()=>setLive(false));assert.equal(await row.count(),0);
  await page.evaluate(()=>setLive(true));await frames();assert.ok(await row.isHidden());
  await page.evaluate(()=>setPlugin(false));assert.equal(await row.count(),0);
}
