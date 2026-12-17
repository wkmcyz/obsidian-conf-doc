import assert from 'node:assert/strict';
import {launch} from './host.mjs';
import {fileURLToPath} from 'node:url';

export async function testVisibleSpans(page){
  const setup=text=>page.evaluate(n=>setup(n,{nativeSpans:true}),text);
  const read=()=>page.evaluate(()=>docText());
  const select=(label,caret=false)=>page.evaluate(([label,caret])=>{
    const p=docText().indexOf(label);
    if(p<0)throw Error('Missing test phrase '+label);
    view.focus();view.dispatch({selection:{anchor:p,head:caret?p:p+label.length}});
  },[label,caret]);
  const press=k=>page.keyboard.press(k);
  const click=(id,menu=false)=>page.locator((menu?'.dtf-pop':'.dtf-fixed')+' [data-action="'+id+'"]').click();
  const check=async (n,expected,phrase)=>{
    const result=await page.evaluate(([n,phrase])=>{
      const line=view.contentDOM.children[n];
      const walker=document.createTreeWalker(line,NodeFilter.SHOW_TEXT);
      let rect;
      for(let node;node=walker.nextNode();){
        if(!node.data.includes(phrase))continue;
        const range=document.createRange();range.selectNodeContents(node);
        const box=range.getBoundingClientRect();
        if(box.width>0&&box.height>0)rect=box.width;
      }
      return {text:line.innerText,width:rect||0};
    },[n,phrase]);
    assert.equal(result.text,expected,'Live Preview must keep the styled text exactly once');
    assert.ok(result.width>0,'The text must occupy visible space');
  };

  // Reproduce 3.0.0: moving the caret away used to collapse the entire
  // native HTML widget, leaving just "此前，此后" in a saved paragraph.
  const old='标题\n\n此前，<span style="color:#ed5760;background-color:#d4a20b45">本周发布</span>此后\n\n尾行';
  await setup(old);
  await select('本周发布');await check(2,'此前，本周发布此后','本周发布');
  await select('尾行',true);assert.equal(await read(),old);await check(2,'此前，本周发布此后','本周发布');
  for(let i=0;i<3;i++){
    await select('本周发布',true);await check(2,'此前，本周发布此后','本周发布');
    await select('标题',true);await check(2,'此前，本周发布此后','本周发布');
  }
  assert.equal(await page.locator('.cm-html-embed').count(),1);
  await page.locator('.cm-html-embed').click();
  await check(2,'此前，本周发布此后','本周发布');
  assert.equal(await page.locator('.dtf-rich').count(),1);
  await page.evaluate(()=>view.contentDOM.blur());
  await page.locator('.cm-html-embed').waitFor();
  await check(2,'此前，本周发布此后','本周发布');
  await select('本周发布',true);
  await page.locator('.dtf-rich').waitFor();
  await press('ArrowRight');await page.keyboard.insertText('次');
  await select('标题',true);await check(2,'此前，本次周发布此后','本次周发布');
  await press('Meta+z');assert.equal(await read(),old);
  await select('本周发布');await click('clear');
  assert.equal(await read(),'标题\n\n此前，本周发布此后\n\n尾行');
  await press('Meta+z');assert.equal(await read(),old);
  await select('尾行',true);await check(2,'此前，本周发布此后','本周发布');

  const plain='标题\n\n这段是重点内容\n单独成行\n\n下一段';
  for(const steps of [[['fg','fg:#ed5760']],[['bg','bg:#448bed45']],[['fg','fg:#448bed'],['bg','bg:#d4a20b45']]]){
    await setup(plain);
    for(const [n,expected,phrase] of [[2,'这段是重点内容','重点'],[3,'单独成行','单独成行']]){
      await select(phrase);
      for(const [id,color] of steps){
        await click(id);await click(color,true);
        await check(n,expected,phrase);
      }
      await select('下一段',true);await check(n,expected,phrase);
      const style=await page.evaluate(n=>{
        const span=view.contentDOM.children[n].querySelector('.cm-html-embed>span');
        return [span?.style.color,span?.style.backgroundColor];
      },n);
      assert.equal(!!style[0],steps.some(([id])=>id==='fg'));
      assert.equal(!!style[1],steps.some(([id])=>id==='bg'));
    }
    const saved=await read();
    assert.equal(saved.replace(/<\/?span[^>]*>/g,''),plain);
    await setup(saved);await select('下一段',true);
    await check(2,'这段是重点内容','重点');await check(3,'单独成行','单独成行');
    await page.evaluate(()=>setLive(false));
    assert.ok((await page.evaluate(()=>view.contentDOM.innerText)).includes('<span style='));
    await page.evaluate(()=>setLive(true));await check(2,'这段是重点内容','重点');
    assert.equal(await read(),saved);
  }
  await setup('开头\n<span style="text-decoration:underline">下划线</span><span class="dtf-status dtf-status-blue">进行中</span>\n结尾');
  await select('下划线');await select('进行中');await select('结尾',true);
  await check(1,'下划线进行中','进行中');
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const {browser,page,errors}=await launch();
  page.setDefaultTimeout(2500);
  try{
    await testVisibleSpans(page);
    assert.deepEqual(errors,[]);
    console.log('PASS existing and new spans remain visible across native HTML preview, editing and reload');
  }finally{await browser.close();}
}
