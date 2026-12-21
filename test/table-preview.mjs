import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';

export async function previewTable(page,dir){
  await mkdir(dir,{recursive:true});
  await page.setViewportSize({width:1060,height:570});
  await page.addStyleTag({content:
    '#editor{font-size:17px;--font-text-size:17px}'+
    '#editor>.cm-editor>.cm-scroller>.cm-content>.cm-line:first-child{font-size:1.6em;font-weight:650;margin-top:16px}'+
    '.theme-dark{--background-primary:#1c2128;--background-secondary:#242a32;--background-modifier-border:#373f49;--interactive-accent:#539bf5;--text-accent:#6cb6ff;--text-normal:#dce1e7;--text-muted:#abb4bf;background:var(--background-primary);color:var(--text-normal)}'
  });
  await page.evaluate(async()=>{
    const title='本周发布计划';
    document.querySelector('main .view-header-title').textContent=title;
    document.querySelector('main .view-header-breadcrumb').textContent='项目';
    await setup([title,'','周五发布新版 App，上线前请各组确认以下事项。','',
      '| 分组 | 本周待办 | 状态 |','| --- | --- | --- |',
      '| 后台 | - [x] 检查接口兼容性<br>- [x] 完成数据备份 | <span class="dtf-status dtf-status-green">已完成</span> |',
      '| App | - [x] 更新引导页<br>- [ ] 验证深色模式 | <span class="dtf-status dtf-status-blue">进行中</span> |',
      '| 运营 | - [ ] 准备小红书图文<br>- [ ] 排定推送时间 | <span class="dtf-status dtf-status-amber">待确认</span> |',
      '<!-- dtf:v1 {"widths":[180,530,220]} -->','','周四下午三点同步发布进度。'
    ].join('\n'));
    view.focus();view.dispatch({selection:{anchor:docText().length}});
  });
  const tools=page.locator('main .dtf-tablebar');
  const snap=async name=>{
    await page.mouse.move(12,450);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    await page.screenshot({path:join(dir,name+'.png')});
  };
  await page.locator('main .view-header>.dtf-fixed').waitFor();
  await snap('body');
  await page.locator('.dtf-cell[data-r="2"][data-c="1"]').click();
  await tools.waitFor();
  await page.keyboard.press('End');
  await snap('table');
  await page.keyboard.insertText(' :');
  await page.locator('.dtf-emoji-tip').waitFor();
  for(let i=0;i<6;i++)await page.keyboard.press('ArrowRight');
  await snap('emoji-above');
  for(let i=0;i<3;i++)await page.keyboard.press('ArrowDown');
  await snap('emoji-below');
}
