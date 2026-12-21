import assert from 'node:assert/strict';
import {findTables} from '../src/model.js';

export async function testEditor(page){
  const note='发布计划\n\n整理本周内容\n\n| 分组 | 事项 |\n| --- | --- |\n| 运营 | 整理本周内容 |\n\n结束';
  const setup=(n=note,opts)=>page.evaluate(([n,opts])=>setup(n,opts),[n,opts]);
  const doc=()=>page.evaluate(()=>docText());
  const press=k=>page.keyboard.press(k),type=s=>page.keyboard.insertText(s);
  const fixed=page.locator('.dtf-fixed'),floating=page.locator('.dtf-floating'),menu=page.locator('.dtf-pop');
  const action=(id,root=fixed)=>root.locator('[data-action="'+id+'"]');
  const click=(id,root=fixed)=>action(id,root).click();
  const cell=page.locator('.dtf-cell[data-r="1"][data-c="1"]');
  const select=(part,empty=false)=>page.evaluate(([part,empty])=>{
    const input=document.querySelector('.dtf-input');
    const target=input?window.cellView(input):window.view;
    const a=target.state.doc.toString().indexOf(part);
    if(a===-1)throw Error('missing '+part);
    target.focus();target.dispatch({selection:{anchor:a,head:a+(empty?0:part.length)}});
  },[part,empty]);
  const wait=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  for(const grid of [false,true]){
    const current=async()=>{
      const value=await doc(),row=findTables(value)[0].model.cells[1][1];
      const body=value.split('\n\n|')[0].slice('发布计划\n\n'.length);
      assert.equal(value,note.replace('整理本周内容\n\n|',body+'\n\n|').replace('运营 | 整理本周内容','运营 | '+row.replaceAll('\n','<br>')));
      assert.equal(grid?body:row,'整理本周内容','non-target editor stays intact');
      return grid?row:body;
    };
    await setup();
    if(grid)await cell.click();
    await select('本周');await wait();
    assert.equal(await floating.isVisible(),grid);
    const bar=grid?floating:fixed;
    assert.equal(await fixed.count(),1);
    const root=grid?cell:page.locator('#editor>.cm-editor>.cm-scroller>.cm-content');
    await click('fg',bar);await click('fg:#ed5760',menu);
    assert.equal(await current(),'整理<span style="color:#ed5760">本周</span>内容');
    assert.doesNotMatch(await root.innerText(),/<span|<\/span>/);
    await click('bg');await click('bg:#d4a20b45',menu);
    await click('u',bar);
    const combined='整理<span style="color:#ed5760;background-color:#d4a20b45;text-decoration:underline">本周</span>内容';
    assert.equal(await current(),combined);
    const mark=root.locator('.dtf-rich').first();
    assert.deepEqual(await mark.evaluate(el=>[el.textContent,el.style.color,el.style.textDecoration]),['本周','rgb(237, 87, 96)','underline']);
    await click('bold');await press('Meta+i');await click('strike');
    assert.equal(await current(),combined.replace('<span','***~~<span').replace('</span>','</span>~~***'));
    await press('Meta+z');await press('Meta+z');await press('Meta+z');assert.equal(await current(),combined);
    await click('fg');await click('fg:',menu);
    assert.equal(await current(),combined.replace('color:#ed5760;',''));
    await click('clear');assert.equal(await current(),'整理本周内容');
    await click('status');await click('status:green',menu);
    assert.equal(await current(),'整理<span class="dtf-status dtf-status-green">本周</span>内容');
    await click('status');await click('status:',menu);
    assert.equal(await current(),'整理本周内容');
    await select('内容',true);await click('status');await click('status:blue',menu);
    assert.equal(await current(),'整理本周<span class="dtf-status dtf-status-blue">进行中</span>内容');
    await press('Meta+z');
    for(const [id,marker] of [['task','- [ ] '],['bullet','- '],['number','1. '],['quote','> ']]){
      await click(id);assert.equal(await current(),marker+'整理本周内容');
      await click(id);assert.equal(await current(),'整理本周内容');
    }
    await click('heading');await click('heading-2',menu);
    assert.equal(await current(),'## 整理本周内容');
    await press('Meta+Alt+0');assert.equal(await current(),'整理本周内容');
    await select('本周');await click('link');await type('https://example.com');await press('Enter');
    assert.equal(await current(),'整理[本周](https://example.com)内容');
    await select('本周');await click('link');await page.locator('.dtf-link-form [name=url]').fill('https://example.org');
    await click('save-link',menu);assert.equal(await current(),'整理[本周](https://example.org)内容');
    await press('Meta+z');assert.equal(await current(),'整理[本周](https://example.com)内容');
    await select('整理',true);await click('task');await press('End');await press('Shift+Enter');await type('下周');
    assert.equal(await current(),'- [ ] 整理[本周](https://example.com)内容\n- [ ] 下周');
    await select('下周');await click('fg');await click('fg:#448bed',menu);
    await select('周</span>',true);await press('Enter');
    assert.ok((await current()).endsWith('- [ ] <span style="color:#448bed">下</span>\n- [ ] <span style="color:#448bed">周</span>'));
    const saved=await doc();await setup(saved);assert.equal(await doc(),saved);
    assert.equal(await root.locator('.dtf-rich').count(),2);
    if(grid)await cell.click();
    await select('整理');await wait();
    assert.equal(await action('table').isDisabled(),grid);
    await click('divider');
    assert.ok((await current()).includes(grid?'\n<hr>\n':'\n\n***\n\n'));
  }
  const styled='头<span style="color:#ed5760">正🧑‍💻</span>尾';
  for(const grid of [false,true]){
    await setup(note.replaceAll('整理本周内容',styled));
    await page.evaluate(()=>{
      hotkeys['conf-doc:underline']=[{modifiers:['Mod'],key:'U'}];
      hotkeys['conf-doc:text-color']=[{modifiers:['Mod','Shift'],key:'E'}];
    });
    if(grid)await cell.click();
    const value=async()=>grid?findTables(await doc())[0].model.cells[1][1]:(await doc()).split('\n')[2];
    await select('尾',true);await press('Backspace');
    assert.equal(await value(),styled.replace('🧑‍💻',''));
    await press('Backspace');assert.equal(await value(),'头尾');
    await press('Meta+z');if(await value()===styled.replace('🧑‍💻',''))await press('Meta+z');
    assert.equal(await value(),styled);
    await select('正');await press('Meta+u');assert.match(await value(),/text-decoration:underline/);
    await press('Meta+Shift+e');await click('fg:#448bed',menu);assert.match(await value(),/color:#448bed/);
    const before=await doc();
    await click('link');await page.locator('.dtf-link-form [name=url]').fill('https://example.org');
    await press('Meta+b');assert.equal(await doc(),before);
    await press('Escape');await wait();assert.equal(await doc(),before);
    assert.equal(await page.evaluate(()=>scopeDepth()),1);
    await click('link');
    await page.locator('#editor>.cm-editor>.cm-scroller>.cm-content>.cm-line').first().click({position:{x:785,y:10}});
    await wait();assert.equal(await page.locator('.dtf-input').count(),0);
    assert.ok(await menu.isHidden());assert.equal(await doc(),before);
  }
  await setup();await select('本周');
  await page.evaluate(()=>{plugin.prefs.pinned=false;plugin.prefs.floating=false;for(const b of plugin.bars.values())b.refresh();});
  await wait();assert.ok(await fixed.isHidden());assert.ok(await floating.isHidden());
  await page.evaluate(()=>{plugin.prefs.pinned=true;plugin.prefs.floating=true;for(const b of plugin.bars.values())b.refresh();});
  await wait();assert.ok(await fixed.isVisible());assert.ok(await floating.isHidden());
  for(const inner of [false,true]){
    await setup();if(inner){await cell.click();await page.locator('.dtf-tablebar').waitFor();}
    const [x1,y1,x2]=await page.evaluate(inner=>{
      const ed=inner?window.cellView(document.querySelector('.dtf-input')):view;
      const a=ed.state.doc.toString().indexOf('本周');
      const p=ed.coordsAtPos(a),q=ed.coordsAtPos(a+2);
      return [p.left+1,(p.top+p.bottom)/2,q.left-1];
    },inner);
    await page.mouse.move(x1,y1);await page.mouse.down();
    await page.mouse.move(x2,y1,{steps:8});await page.mouse.up();
    await wait();assert.equal(await floating.isVisible(),inner);
    await click('u',inner?floating:fixed);
    assert.equal((await doc()).split('<span style="text-decoration:underline">本周</span>').length,2);
    await press('Meta+z');assert.equal(await doc(),note);
  }
  await setup('起始\n\n\n结尾');await select('\n结尾',true);
  await click('table');await click('table:4x3',menu);
  assert.equal(await page.locator('.dtf-cell').count(),12);assert.ok((await doc()).endsWith('结尾'));
  await press('Meta+z');assert.equal(await doc(),'起始\n\n\n结尾');
  await setup();await cell.click();await select('本周');await click('bg');
  await page.evaluate(()=>{view.focus();view.dispatch({selection:{anchor:0}});});await wait();
  assert.ok(await menu.isHidden());assert.equal(await doc(),note);
  await page.evaluate(()=>{setLive(false);});assert.equal(await page.locator('.dtf-ui').count(),0);
  await page.evaluate(()=>setLive(true));await select('本周');await click('fg');
  await page.evaluate(()=>setPlugin(false));
  assert.equal(await page.locator('.dtf-ui').count(),0);assert.equal(await page.evaluate(()=>scopeDepth()),0);
  await setup(note,{readonly:true});assert.equal(await page.locator('.dtf-ui').count(),0);
  for(const n of ['~~~md\n本周\n~~~','---\nkey: 本周\n---\n正文']){
    await setup(n);await select('本周');await wait();assert.ok(await action('fg').isDisabled());assert.ok(await floating.isHidden());
    assert.equal(await doc(),n);
  }
}
