import {launch} from './host.mjs';
import {readFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';

const examples={
  en:{
    title:'Launch checklist',intro:'Publish the field guide by Friday. Confirm final artwork before the newsletter goes out.',
    fg:'Friday',bg:'final artwork',header:'Team | This week | Status',rows:[
      ['Editorial','- [x] Review chapter titles<br>- [x] Approve the introduction','Done','green'],
      ['Design','- [x] Export the cover<br>- [ ] Review the map on mobile','Pending','amber'],
      ['Web','- [ ] Check the download link<br>- [ ] Update [[Release notes]]','In progress','blue'],
      ['Community','- [ ] Schedule the newsletter','Not started','gray']
    ],selection:'Review the map',tail:'Next meeting on Thursday at 10 am.'
  },
  zh:{
    title:'发布计划',intro:'周五前发布旅行手册，发出订阅邮件前先确认最终配图。',
    fg:'周五前',bg:'最终配图',header:'分组 | 本周待办 | 进度',rows:[
      ['编辑','- [x] 核对章节标题<br>- [x] 确认前言','已完成','green'],
      ['设计','- [x] 导出封面<br>- [ ] 检查移动端地图','待确认','amber'],
      ['网站','- [ ] 检查下载链接<br>- [ ] 更新 [[发布日志]]','进行中','blue'],
      ['运营','- [ ] 安排订阅邮件','未开始','gray']
    ],selection:'检查移动端地图',tail:'下次同步时间为周四上午十点。'
  }
};
await mkdir('docs',{recursive:true});
for(const [lang,data] of Object.entries(examples)){
  const {browser,page,errors}=await launch(lang);
  try{
    await page.setViewportSize({width:1200,height:800});
    if(process.env.OBSIDIAN_CSS){
      const css=await readFile(process.env.OBSIDIAN_CSS,'utf8');
      await page.evaluate(s=>{const tag=document.createElement('style');tag.textContent=s;document.head.prepend(tag);document.body.classList.add('is-mac','is-desktop');},css);
    }
    if(lang==='en')await page.evaluate(()=>{
      document.body.classList.replace('theme-dark','theme-light');
      document.body.style.cssText='color-scheme:light;background:#fff;color:#24282c;--text-normal:#24282c;--text-muted:#6c7076;--text-faint:#969ba4;--background-primary:#fff;--background-secondary:#f7f8fa;--background-modifier-border:#dedfe3;--background-modifier-hover:#1010300d;--text-accent:#6552bc;';
    });
    await page.addStyleTag({content:'#editor{margin:36px auto 0;max-width:1000px;font-size:18px;--font-text-size:18px} #editor>.cm-editor>.cm-scroller>.cm-content>.cm-line:first-child{font-size:1.6em;font-weight:650;margin-top:16px}'});
    const row=([team,tasks,status,color])=>'| '+team+' | '+tasks+' | <span class="dtf-status dtf-status-'+color+'">'+status+'</span> |';
    const note=[data.title,'',data.intro,'','| '+data.header+' |','| --- | --- | --- |',...data.rows.map(row),
      '<!-- dtf:v1 {"widths":[185,520,225]} -->','',data.tail].join('\n');
    await page.evaluate(n=>setup(n),note);
    const select=s=>page.evaluate(s=>{
      view.focus();const pos=docText().indexOf(s);view.dispatch({selection:{anchor:pos,head:pos+s.length}});
    },s);
    await select(data.fg);await page.locator('.dtf-fixed [data-action=fg-apply]').click();
    await select(data.bg);await page.locator('.dtf-fixed [data-action=bg-apply]').click();
    await select(data.tail);
    if(lang==='zh'){
      await page.locator('.dtf-cell[data-r="2"][data-c="1"]').click();
      await page.evaluate(s=>{
        const ed=cellView(document.querySelector('.dtf-input')),a=ed.state.doc.toString().indexOf(s);
        ed.focus();ed.dispatch({selection:{anchor:a,head:a+s.length}});
      },data.selection);
      await page.locator('.dtf-floating').waitFor();
    }
    await page.mouse.move(10,20);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    assert.equal(await page.locator('.dtf-floating').isVisible(),lang==='zh');
    assert.deepEqual(errors,[]);
    await page.screenshot({path:'docs/'+lang+'.png'});
    if(lang==='zh'){
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('End');
      await page.keyboard.insertText(' :');
      await page.locator('.dtf-emoji-list').waitFor({timeout:2000});
      for(let i=0;i<6;i++)await page.keyboard.press('ArrowRight');
      assert.equal(await page.locator('.dtf-emoji-option[aria-selected=true] .dtf-emoji-icon').innerText(),'🚀');
      assert.equal(await page.locator('.dtf-emoji-tip .dtf-emoji-code').innerText(),':rocket:');
      await page.screenshot({path:'docs/emoji.png'});
      assert.deepEqual(errors,[]);
    }
  }finally{await browser.close();}
}
