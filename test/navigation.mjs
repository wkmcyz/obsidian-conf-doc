import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {launch} from './host.mjs';

const {browser,page,errors}=await launch('en');
page.setDefaultTimeout(3200);
const frames=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))));
const bar=page.locator('main .view-header>.dtf-fixed');
const home=page.locator('#editor>.cm-editor>.dtf-fixed');
const tableRow=page.locator('#editor>.cm-editor>.dtf-tablebar');
const cell=page.locator('main .dtf-cell[data-r="1"][data-c="1"]');
const left=page.locator('main .view-header-left');
const title=page.locator('main .view-header-title-container');
const right=page.locator('main .view-actions');
const tool=id=>bar.locator('[data-action="'+id+'"]');
const text=()=>page.evaluate(()=>docText());
const size=async width=>{await page.setViewportSize({width,height:650});await frames();};
const pref=async(key,on)=>{await page.evaluate(([k,v])=>plugin.settingsTab.setControlValue(k,v),[key,on]);await frames();};
async function checkRow(overflow){
  await bar.waitFor();
  const [a,b,c,d]=await Promise.all([left,title,bar,right].map(el=>el.boundingBox()));
  assert.ok(a.x+a.width<=b.x+1&&b.x+b.width<=c.x+1&&c.x+c.width<=d.x+1,'navigation controls must not overlap');
  assert.ok(d.x+d.width<=page.viewportSize().width+1);
  const mid=a.y+a.height/2;
  for(const box of [b,c,d])assert.ok(Math.abs(mid-box.y-box.height/2)<2);
  if(!overflow)assert.ok(Math.abs(c.x+c.width/2-page.viewportSize().width/2)<10,'centered toolbar');
  assert.equal(await bar.locator('.dtf-pan:visible').count(),overflow?2:0);
  assert.equal(await home.count(),0);
}
try{
  await size(1445);
  if(process.env.OBSIDIAN_CSS){
    const styles=await Promise.all([process.env.OBSIDIAN_CSS,process.env.THEME_CSS].filter(Boolean).map(f=>readFile(f,'utf8')));
    await page.evaluate(css=>{
      const tag=document.createElement('style');tag.textContent=css;document.head.prepend(tag);
      document.body.classList.add('is-mac','is-desktop','is-focused','show-view-header');
    },styles.join('\n'));
  }else await page.addStyleTag({content:'.view-header,.view-actions,.view-header-left,.view-header-nav-buttons,.view-header-title-container {display:flex;align-items:center;gap:6px}.view-header{height:40px}.view-header-title-container{overflow:hidden;white-space:nowrap}.view-header button.clickable-icon {width:26px;padding:0;border:none}.view-header svg{width:16px}'});
  await page.addStyleTag({content:'body{margin:0}main{width:100%;height:100vh}#editor{margin:0;max-width:none} .view-header[hidden],#editor[hidden]{display:none!important} .view-header-title{white-space:nowrap}'});
  const note='Launch checklist\n\nReview draft\n\n| Team | Tasks |\n| --- | --- |\n| Design | - [ ] Check the cover |';
  await page.evaluate(async n=>{
    const pane=document.querySelector('main'),editor=document.querySelector('#editor');
    pane.dataset.type='markdown';
    const div=(p,cls,text)=>{
      const el=document.createElement('div');el.className=cls;el.textContent=text||'';p.append(el);return el;
    };
    const button=(p,icon)=>{
      const el=document.createElement('button');el.className='clickable-icon view-action';el.title=icon;
      setHeaderIcon(el,icon);el.onclick=()=>window.clicked=icon;p.append(el);
    };
    const header=div(pane,'view-header');
    const nav=div(div(header,'view-header-left'),'view-header-nav-buttons');
    button(nav,'arrow-left');button(nav,'arrow-right');
    const container=div(header,'view-header-title-container mod-at-start');
    const crumb=div(container,'view-header-title-parent');div(crumb,'view-header-breadcrumb','Projects');div(crumb,'view-header-breadcrumb-separator','/');
    div(container,'view-header-title','Launch checklist');
    const actions=div(header,'view-actions mod-raised');button(actions,'book-open');button(actions,'ellipsis');
    div(pane,'view-content').append(editor);
    window.cleanHeader=header.cloneNode(true);
    await setup(n);view.focus();
    const pos=n.indexOf('draft');view.dispatch({selection:{anchor:pos,head:pos+5}});
  },note);
  await frames();await checkRow(false);
  if(process.env.NAV_PREVIEW){
    await page.mouse.move(20,130);
    await page.waitForTimeout(250);
    await page.screenshot({path:process.env.NAV_PREVIEW,clip:{x:0,y:0,width:1445,height:160}});
  }
  await tool('bold').click();
  assert.equal(await text(),note.replace('draft','**draft**'));
  assert.ok(await tableRow.isHidden());
  const y=(await cell.boundingBox()).y;
  await cell.click();await tableRow.waitFor();await frames();
  const [nav,tools,scroller]=await Promise.all([bar,tableRow,page.locator('#editor>.cm-editor>.cm-scroller')].map(el=>el.boundingBox()));
  assert.ok(nav.y+nav.height<=tools.y+1&&tools.y+tools.height<=scroller.y+1);
  if(process.env.OBSIDIAN_CSS)assert.ok(Math.abs((await cell.boundingBox()).y-y)<1,'use the note margin for the second row');
  await page.keyboard.press('End');await tool('emoji').click();
  await page.locator('.dtf-emoji-search').fill('rocket');await frames();
  assert.ok(await tableRow.isVisible(),'emoji search keeps its table selection');
  await page.keyboard.press('Enter');
  assert.ok((await text()).includes('cover🚀'));
  await page.keyboard.press('Escape');
  await right.locator('[title="book-open"]').click();
  assert.equal(await page.evaluate(()=>window.clicked),'book-open');
  await left.locator('[title=arrow-left]').click();
  assert.equal(await page.evaluate(()=>window.clicked),'arrow-left');
  await page.evaluate(()=>{document.querySelector('main .view-header-title').textContent='Project '.repeat(50);view.focus();});
  await size(540);await checkRow(true);
  assert.ok(await tableRow.isHidden());
  if(process.env.NAV_PREVIEW){
    await page.mouse.move(90,20);await page.waitForTimeout(240);
    await page.screenshot({path:process.env.NAV_PREVIEW.replace('.png','-narrow.png'),clip:{x:0,y:0,width:540,height:70}});
  }
  for(let n=0;n<6&&await bar.locator('.dtf-pan').last().isEnabled();n++){
    await bar.locator('.dtf-pan').last().click();await frames();
  }
  assert.ok(await bar.locator('.dtf-actions').evaluate(s=>s.scrollLeft>0&&s.scrollWidth-s.clientWidth-s.scrollLeft<=1));
  await tool('status').click();await page.locator('.dtf-pop[data-kind=status]').waitFor();await page.keyboard.press('Escape');
  await size(360);await checkRow(true);
  await cell.click();await tableRow.waitFor();
  assert.ok(await tableRow.locator('.dtf-count').isHidden());
  assert.ok(await tableRow.evaluate(e=>e.scrollWidth<=e.clientWidth));
  await size(300);await home.waitFor();
  assert.ok(await tableRow.evaluate(e=>e.previousElementSibling.matches('.dtf-fixed')));
  await page.evaluate(()=>view.focus());await frames();
  assert.equal(await bar.count(),0);
  await size(1445);await checkRow(false);
  await pref('toolbarInHeader',false);
  assert.equal(await home.count(),1);
  assert.equal(await page.locator('.dtf-has-toolbar').count(),0);
  await pref('toolbarInHeader',true);await checkRow(false);
  await pref('pinned',false);
  assert.ok(await home.isHidden());assert.equal(await bar.count(),0);
  await pref('pinned',true);await checkRow(false);
  const hide=async(selector,hidden)=>{
    await page.evaluate(([sel,h])=>document.querySelector(sel).hidden=h,[selector,hidden]);await frames();
  };
  await hide('main .view-header',true);await home.waitFor();
  await hide('main .view-header',false);await checkRow(false);
  await hide('#editor',true);assert.equal(await bar.count(),0);
  await hide('#editor',false);await checkRow(false);
  await page.evaluate(()=>document.querySelector('main .view-header').replaceWith(cleanHeader.cloneNode(true)));
  await frames();await checkRow(false);

  // Two Markdown panes in the same document must each keep their own bar.
  await cell.click();await tableRow.waitFor();
  const first=await text();
  await page.evaluate(()=>{
    const pane=document.createElement('section');pane.className='workspace-leaf-content';pane.dataset.type='markdown';
    pane.append(cleanHeader.cloneNode(true));
    const content=document.createElement('div');content.className='view-content';pane.append(content);
    const parent=document.createElement('div');parent.className='markdown-source-view mod-cm6';content.append(parent);
    document.querySelector('main').before(pane);
    window.otherView=new view.constructor({parent,state:view.state});
    otherView.focus();otherView.dispatch({selection:{anchor:0,head:6}});
  });
  await frames();
  assert.equal(await page.locator('section .view-header>.dtf-fixed').count(),1);
  assert.equal(await page.locator('.dtf-tablebar:visible').count(),0,'switching panes hides the previous grid');
  assert.equal(await bar.count(),1);
  await page.locator('section .view-header [data-action=bold]').click();
  assert.ok(await page.evaluate(()=>otherView.state.doc.toString().startsWith('**Launch**')));
  assert.equal(await text(),first);
  await page.evaluate(()=>{otherView.destroy();document.querySelector('section').remove();setLive(false);});
  await frames();assert.equal(await page.locator('.dtf-fixed,.dtf-has-toolbar').count(),0);
  await page.evaluate(()=>setLive(true));await frames();await checkRow(false);
  await page.evaluate(()=>setPlugin(false));await frames();
  assert.equal(await page.locator('.dtf-fixed,.dtf-has-toolbar').count(),0);
  if(process.env.TABLE_PREVIEW){
    const {previewTable}=await import('./table-preview.mjs');
    await previewTable(page,process.env.TABLE_PREVIEW);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS navigation row, narrow panes, selections, header replacement, settings, split views and cleanup');
}finally{await browser.close();}
