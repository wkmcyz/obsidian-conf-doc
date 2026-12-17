import assert from 'node:assert/strict';

export async function testSplitColors(page){
  const note='本周发布\n\n新任务 旧任务\n\n| 分组 | 内容 |\n| --- | --- |\n| 运营 | 账号认证 |';
  const fixed=page.locator('.dtf-fixed'),bubble=page.locator('.dtf-floating'),pop=page.locator('.dtf-pop');
  const button=(id,bar=fixed)=>bar.locator('button[data-action="'+id+'"]');
  const click=(id,bar)=>button(id,bar).click();
  const read=()=>page.evaluate(()=>docText());
  const wait=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const select=async(part,caret=false)=>{
    await page.evaluate(([part,caret])=>{
      const cell=document.querySelector('.dtf-input');
      const editor=cell?cellView(cell):view;
      const i=editor.state.doc.toString().indexOf(part);
      if(i<0)throw Error('Missing '+part);
      editor.focus();
      editor.dispatch({selection:{anchor:i,head:caret?i:i+part.length}});
    },[part,caret]);
    await wait();
  };
  const samples=bar=>bar.locator('.dtf-sample').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).backgroundColor));
  const cell=page.locator('.dtf-cell[data-r="1"][data-c="1"]');
  await page.evaluate(n=>setup(n,{prefs:{floating:true,tabEdit:false}}),note);
  await select('新任务');
  assert.ok(await bubble.isHidden());
  assert.deepEqual(await samples(fixed),['rgb(237, 87, 96)','rgb(212, 162, 11)']);
  for(const [key,label] of [['fg','文字颜色'],['bg','背景颜色']]){
    const group=fixed.getByRole('group',{name:label});
    assert.equal(await group.getByRole('button').count(),2);
    const left=await group.getByRole('button',{name:'应用'+label}).boundingBox();
    const right=await group.getByRole('button',{name:'选择'+label}).boundingBox();
    assert.ok(Math.abs(left.x+left.width-right.x)<1&&left.y===right.y);
    await click(key);
    assert.equal(await button(key).getAttribute('aria-expanded'),'true');
    await page.keyboard.press('Escape');
    assert.equal(await button(key).getAttribute('aria-expanded'),'false');
    assert.ok(await pop.isHidden());assert.equal(await read(),note);
  }
  await click('fg-apply');await click('bg-apply');
  const red='<span style="color:#ed5760;background-color:#d4a20b45">新任务</span>';
  const colored=note.replace('新任务',red);
  assert.equal(await read(),colored);assert.ok(await pop.isHidden());
  await select('旧任务',true);
  await click('fg');await click('fg:#448bed',pop);
  assert.equal(await read(),colored,'a caret alone must not apply a palette choice');
  await select('新任务');
  assert.deepEqual(await samples(fixed),['rgb(68, 139, 237)','rgb(212, 162, 11)']);
  await click('fg');assert.equal(await button('fg:#448bed',pop).getAttribute('aria-pressed'),'true');
  await click('fg');assert.ok(await pop.isHidden());
  await click('fg-apply');await click('fg-apply');
  const blue=colored.replace('#ed5760','#448bed');
  assert.equal(await read(),blue);
  await page.keyboard.press('Meta+z');assert.equal(await read(),colored);
  await select('旧任务');await click('fg-apply');
  const updated=colored.replace('旧任务','<span style="color:#448bed">旧任务</span>');
  assert.equal(await read(),updated);
  await cell.click();await select('账号认证');
  assert.ok(await bubble.isVisible());
  assert.deepEqual(await samples(bubble),await samples(fixed));
  await click('fg-apply',bubble);
  await click('bg',bubble);
  assert.ok(await pop.evaluate(el=>{
    const box=el.getBoundingClientRect(),sel=document.getSelection().getRangeAt(0).getBoundingClientRect();
    return sel.width>0&&(box.bottom<=sel.top||box.top>=sel.bottom||box.left>=sel.right||box.right<=sel.left);
  }),'the palette must leave the selected text visible when there is room');
  await pop.locator('input[type=color]').evaluate(input=>{
    input.focus();input.value='#1283ab';input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await wait();
  const account='<span style="color:#448bed;background-color:#1283ab45">账号认证</span>';
  const combined=updated.replace('账号认证',account);
  assert.equal(await read(),combined);
  const colors=['rgb(68, 139, 237)','rgb(18, 131, 171)'];
  assert.deepEqual(await samples(fixed),colors);assert.deepEqual(await samples(bubble),colors);
  await click('bg',bubble);assert.equal(await pop.locator('input').inputValue(),'#1283ab');
  await click('bg:',pop);assert.equal(await read(),combined.replace(';background-color:#1283ab45',''));
  await click('bg-apply',bubble);assert.equal(await read(),combined);
  await page.evaluate(()=>{view.focus();view.dispatch({selection:{anchor:0,head:2}});});
  await wait();assert.ok(await bubble.isHidden());
  await click('bg-apply');
  assert.equal(await read(),combined.replace('本周','<span style="background-color:#1283ab45">本周</span>'));
  const saved=await page.evaluate(async()=>{await plugin.saving;return plugin.data;});
  assert.equal(saved.fgColor,'#448bed');assert.equal(saved.bgColor,'#1283ab');assert.equal(saved.tabEdit,false);
  await page.evaluate(([n,prefs])=>setup(n,{prefs}),[note,{...saved,floating:false}]);
  await select('本周');assert.deepEqual(await samples(fixed),colors);
  await cell.click();await select('账号认证');assert.ok(await bubble.isHidden());
  await click('fg-apply');await click('bg-apply');
  assert.equal(await read(),note.replace('账号认证',account));
}
