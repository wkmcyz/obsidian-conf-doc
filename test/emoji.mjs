import assert from 'node:assert/strict';
import {findTables} from '../src/model.js';

export async function testEmoji(page){
  const note='计划\n\n| 团队 | 待办 |\n| --- | --- |\n| 开发 | - [ ] 发布 |';
  const picker=page.locator('.dtf-pop[data-kind=emoji]');
  const selected=picker.locator('[aria-selected=true] .dtf-emoji-icon');
  const tip=picker.getByRole('tooltip');
  const options=picker.getByRole('option');
  const button=page.locator('.dtf-fixed button[data-action=emoji]');
  const input=picker.locator('.dtf-emoji-search');
  const cell=page.locator('.dtf-cell[data-r="1"][data-c="1"]');
  const key=k=>page.keyboard.press(k),type=s=>page.keyboard.insertText(s);
  const mod=process.platform==='darwin'?'Meta':'Control';
  const doc=()=>page.evaluate(()=>docText());
  const tasks=async()=>findTables(await doc())[0].model.cells[1][1];
  const setup=(text=note,anchor=2,prefs)=>page.evaluate(async([text,anchor,prefs])=>{
    await window.setup(text,{prefs});view.focus();view.dispatch({selection:{anchor}});
  },[text,anchor,prefs]);
  const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  const chosen=async s=>{await picker.waitFor();assert.equal(await selected.innerText(),s);};
  const hidden=async()=>{await frame();assert.ok(await picker.isHidden());};

  const checkTip=async(name,code)=>{
    await tip.waitFor();
    assert.equal(await tip.locator('.dtf-emoji-name').innerText(),name);
    assert.equal(await tip.locator('.dtf-emoji-code').innerText(),code);
    assert.equal(await tip.locator('.dtf-emoji-preview').innerText(),await selected.innerText());
    const [bubble,grid]=await Promise.all([tip.boundingBox(),picker.boundingBox()]);
    const {width,height}=page.viewportSize();
    assert.ok(bubble.x>=0&&bubble.x+bubble.width<=width&&bubble.y>=0&&bubble.y+bubble.height<=height);
    assert.ok(bubble.y+bubble.height<=grid.y||bubble.y>=grid.y+grid.height,'bubble should not cover results');
  };
  const checkGrid=async()=>{
    const boxes=await options.evaluateAll(items=>items.slice(0,12).map(el=>[el.offsetLeft,el.offsetTop]));
    const columns=boxes.findIndex(([,top])=>top!==boxes[0][1]);
    assert.ok(columns>1&&boxes[columns][0]===boxes[0][0]);
    const glyph=i=>options.nth(i).innerText();
    const initial=await glyph(0);
    await key('ArrowLeft');await key('ArrowUp');await chosen(initial);
    await key('ArrowRight');await chosen(await glyph(1));
    await key('ArrowDown');await chosen(await glyph(columns+1));
    await key('ArrowLeft');await chosen(await glyph(columns));
    await key('ArrowUp');await chosen(initial);
    return columns;
  };

  await setup();
  await key(':');await chosen('😊');
  assert.equal(await checkGrid(),8);
  await checkTip('羞涩微笑',':blush:');
  await options.nth(6).hover();await chosen('🚀');await checkTip('火箭',':rocket:');
  const above=async()=>tip.evaluate(el=>el.classList.contains('dtf-above'));
  assert.ok(await above());
  for(let i=0;i<3;i++)await key('ArrowDown');
  await chosen('✨');assert.ok(!await above());
  for(let i=0;i<3;i++)await key('ArrowUp');
  await key('ArrowRight');await chosen('👀');
  assert.equal(await doc(),note.replace('计划','计划:'));
  await type('火');await chosen('🔥');await checkTip('火焰',':fire:');
  await key('ArrowRight');await chosen('🚀');
  await key('ArrowLeft');await chosen('🔥');
  await key('ArrowRight');await key('Enter');
  assert.equal(await doc(),note.replace('计划','计划🚀'));
  await key(mod+'+z');await hidden();assert.equal(await doc(),note.replace('计划','计划:火'));
  await key(mod+'+Shift+z');
  await key(':');await chosen('🚀');await page.keyboard.type('bug');await chosen('🐛');
  await key('Escape');await hidden();
  assert.ok((await doc()).startsWith('计划🚀:bug'));
  await key('ArrowLeft');await key('ArrowRight');await hidden();
  await key('Enter');assert.ok((await doc()).startsWith('计划🚀:bug\n\n\n'));

  await setup();
  await cell.click();await key('End');
  await type(':');await chosen('😊');await checkGrid();
  await type('完成');await chosen('✅');await key('Enter');
  assert.equal(await tasks(),'- [ ] 发布✅');
  await key(mod+'+z');assert.equal(await tasks(),'- [ ] 发布:完成');
  await key(mod+'+Shift+z');await key('Enter');
  await type('修复');await page.keyboard.type(':bug');await chosen('🐛');
  await picker.locator('.dtf-emoji-option').first().click();
  assert.equal(await tasks(),'- [ ] 发布✅\n- [ ] 修复🐛');
  assert.ok(await page.locator('.dtf-input:focus').count());
  await type(':笑');await key('Escape');await hidden();
  assert.ok(await page.locator('.dtf-input:focus').count());
  await key('Backspace');await key('Backspace');
  await button.click();await checkGrid();
  await input.fill('警告');await chosen('⚠️');
  await key('ArrowDown');await chosen('⚠️'); // Single row.
  await key('ArrowRight');await key('Enter');
  assert.equal(await tasks(),'- [ ] 发布✅\n- [ ] 修复🐛🚨');
  const data=await page.evaluate(async()=>{await plugin.saving;return plugin.data;});
  assert.deepEqual(data.recentEmoji,['🚨','🐛','✅']);
  await setup(await doc(),2,data);await key(':');await chosen('🚨');
  await cell.click();await hidden();await key('End');await key('Enter');
  assert.ok((await tasks()).endsWith('\n- [ ] '));
  assert.ok((await doc()).startsWith('计划:\n'));

  await setup();
  await type(':');await chosen('😊');
  await page.evaluate(()=>plugin.settingsTab.setControlValue('emojiOnColon',false));
  await hidden();await type('smile :');await hidden();
  await button.click();assert.equal(await button.getAttribute('aria-expanded'),'true');
  await input.fill('zzzzzzz');assert.equal(await options.count(),0);assert.ok(await tip.isHidden());
  await input.fill('dog');assert.equal(await options.count(),10);
  for(let i=0;i<6;i++)await key('ArrowRight');
  await key('ArrowDown');await chosen(await options.last().innerText());
  await key('ArrowRight');await chosen(await options.last().innerText());
  await key('ArrowUp');await chosen(await options.nth(1).innerText());
  assert.equal(await input.getAttribute('aria-activedescendant'),await options.nth(1).getAttribute('id'));
  await input.fill('heart');await chosen('❤️');await key('Enter');
  assert.ok((await doc()).startsWith('计划:smile :❤️'));
  assert.equal(await button.getAttribute('aria-expanded'),'false');
  await cell.click();await key('End');await type(':火');await hidden();
  await button.click();await input.fill('fire');await key('Escape');await hidden();
  assert.equal(await tasks(),'- [ ] 发布:火');
  assert.ok(await page.locator('.dtf-input:focus').count());

  await setup('Start end',6);
  await page.keyboard.type(':smile');await key('Enter');
  assert.equal(await doc(),'Start 😊end');
  await type(':zzzzyy');await hidden();
  for(let i=0;i<6;i++)await key('Backspace');
  await chosen('😊');
  for(let i=0;i<39;i++)await key('ArrowDown');
  assert.ok(await picker.locator('.dtf-emoji-list').evaluate(el=>el.scrollTop>0));
  assert.ok(await options.count()>300);
  const mid=await selected.boundingBox(),bounds=await picker.locator('.dtf-emoji-list').boundingBox();
  assert.ok(mid.y>=bounds.y-1&&mid.y+mid.height<=bounds.y+bounds.height+1);
  assert.ok(await tip.isVisible());
  await key('Escape');await hidden();
  assert.equal(await page.locator('.dtf-emoji-tip').count(),0);

  const size=page.viewportSize();
  await page.setViewportSize({width:270,height:445});await frame();
  await setup();await type(':');await chosen('😊');
  assert.ok(await checkGrid()<8);await checkTip('羞涩微笑',':blush:');
  await type('hand_with_index_finger_and_thumb_crossed');
  await checkTip('食指与拇指交叉的手',':hand_with_index_finger_and_thumb_crossed:');
  await key('Escape');await hidden();await page.setViewportSize(size);await frame();

  for(const [line,suffix] of [['12','30'],['https','//example.com'],['\x60code',''],['\x60\x60\x60js\na','\n\x60\x60\x60'],['---\nname','\n---']]){
    await setup(line+suffix,line.length);await key(':');await hidden();
    assert.equal(await doc(),line+':'+suffix);
  }
  await setup('：',1);await type('：');await hidden();
  await setup(':bug',4);await hidden();
  await page.evaluate(()=>view.dispatch({changes:{from:4,insert:' :smile'},selection:{anchor:11},userEvent:'input.paste'}));
  await hidden();
  await setup();
  await cell.click();await key('End');await type('\x60:fire');await hidden();

  // A composition confirmation belongs to the IME. After committing text,
  // the next real Enter can accept the matching suggestion.
  const session=await page.context().newCDPSession(page);
  for(const inCell of [false,true]){
    await setup();
    if(inCell){await cell.click();await key('End');}
    await key(':');await chosen('😊');
    const before=await doc();
    const handled=await page.evaluate(()=>{
      const el=document.activeElement;
      el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
      const handled=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Escape','Enter'].some(key=>{
        const event=new KeyboardEvent('keydown',{key,isComposing:true,bubbles:true,cancelable:true});
        el.dispatchEvent(event);return event.defaultPrevented;
      });
      el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
      return handled;
    });
    assert.equal(handled,false);assert.equal(await doc(),before);
    await session.send('Input.imeSetComposition',{text:'wan cheng',selectionStart:9,selectionEnd:9});
    await session.send('Input.insertText',{text:'完成'});
    await frame();await chosen('✅');await key('Enter');
    assert.ok((await doc()).includes(inCell?'发布✅':'计划✅'));
  }
  await session.detach();

  // Continue an open query via the toolbar, preserving its replacement range.
  await setup();await type(':smile');await chosen('😊');
  await button.click();assert.equal(await input.inputValue(),'smile');
  await input.fill('rocket');await key('Enter');
  assert.equal(await doc(),note.replace('计划','计划🚀'));

  const rich='<span style="color:#ed5760">计划</span>';
  await setup(rich,rich.indexOf('划'));await type(':完成');await chosen('✅');await key('Enter');
  assert.equal(await doc(),rich.replace('计划','计✅划'));
  await key(mod+'+z');assert.equal(await doc(),rich.replace('计划','计:完成划'));

  await setup();
  await page.evaluate(()=>{view.dispatch({selection:{anchor:0,head:2}});});
  await button.click();await input.fill('bug');await key('Enter');
  assert.equal(await doc(),note.replace('计划','🐛'));
  await page.evaluate(()=>{window.hotkeys['conf-doc:insert-emoji']=[{modifiers:['Mod','Alt'],key:'J'}];});
  await cell.click();await key('End');await key(mod+'+Alt+j');
  await input.fill('rocket');await key('Enter');assert.equal(await tasks(),'- [ ] 发布🚀');

  await setup();await key(':');await chosen('😊');
  await page.evaluate(()=>setLive(false));await hidden();
  await page.evaluate(()=>setLive(true));
  await page.evaluate(()=>view.focus());await button.click();
  await page.evaluate(()=>setPlugin(false));await hidden();
}
