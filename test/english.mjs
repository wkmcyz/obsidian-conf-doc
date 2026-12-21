import assert from 'node:assert/strict';
import {launch} from './host.mjs';

const {browser,page,errors}=await launch('en');
page.setDefaultTimeout(3000);
try {
  const details=await page.evaluate(async()=>{
    await setup('Weekly plan\n\nNext step\n\n| Group | Tasks |\n| --- | --- |\n| Design | - [ ] Review icons |');
    const prefs=plugin.settingsTab;
    const definitions=prefs.getSettingDefinitions();
    prefs.display();
    await prefs.setControlValue('pinned',false);
    const hidden=document.querySelector('.dtf-fixed').hidden;
    await prefs.setControlValue('pinned',true);
    await prefs.setControlValue('unknown',true);
    return [plugin.manifest.id,plugin.manifest.name,commands.groups.name,definitions.length,
      definitions[0].name,definitions.every(s=>s.control.type==='toggle'),hidden,plugin.data.pinned,
      Object.hasOwn(plugin.prefs,'unknown'),prefs.getControlValue('floating')];
  });
  assert.deepEqual(details,['conf-doc','ConfDoc','Insert grouped checklist',8,
    'Formatting toolbar',true,true,true,false,true]);
  const select=part=>page.evaluate(part=>{
    const i=docText().indexOf(part);if(i<0)throw new Error(part);
    view.focus();view.dispatch({selection:{anchor:i,head:i+part.length}});
  },part);
  await select('Next step');
  const fixed=page.locator('.dtf-fixed');
  await fixed.getByRole('button',{name:'Apply Text color'}).click();
  await fixed.getByRole('button',{name:'Choose Background color'}).click();
  await page.locator('.dtf-pop').getByRole('button',{name:'Blue',exact:true}).click();
  assert.match(await page.evaluate(()=>docText()),/color:#ed5760;background-color:#448bed45">Next step/);
  await page.evaluate(()=>{view.focus();view.dispatch({selection:{anchor:0}});});
  await fixed.locator('[data-action=status]').click();
  await page.locator('.dtf-pop').getByRole('button',{name:'In progress'}).click();
  assert.match(await page.evaluate(()=>docText()),/dtf-status-blue">In progress<\/span>/);
  await page.locator('.dtf-cell[data-r="1"][data-c="1"]').click();
  assert.equal(await page.locator('.dtf-input').getAttribute('aria-label'),'Row 2, column 2');
  await page.getByRole('button',{name:'Delete row',exact:true}).waitFor();
  await page.evaluate(async()=>{
    await setup('');view.focus();commands.groups.editorCallback(editor);
  });
  assert.match(await page.evaluate(()=>docText()),/Draft announcement/);
  await page.evaluate(async()=>{await setup('');view.focus();});
  await fixed.getByRole('button',{name:'Insert emoji',exact:true}).click();
  await page.getByRole('combobox',{name:'Search emoji in English or Chinese'}).fill('火');
  await page.getByRole('option',{name:/fire .*:fire:/}).first().click();
  assert.equal(await page.evaluate(()=>docText()),'🔥');
  // Short windows leave space for the tooltip outside the result grid.
  await page.setViewportSize({width:270,height:300});
  await page.addStyleTag({content:'#editor{margin:0 auto}'});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  await fixed.getByRole('button',{name:'Insert emoji',exact:true}).click();
  const tip=page.getByRole('tooltip'),picker=page.locator('.dtf-pop[data-kind=emoji]');
  const [a,b]=await Promise.all([tip.boundingBox(),picker.boundingBox()]);
  assert.ok(a.y>=0&&a.y+a.height<=300&&a.y>=b.y+b.height);
  await page.keyboard.press('Escape');assert.ok(await picker.isHidden());
  assert.deepEqual(errors,[]);
  console.log('PASS English toolbar, grouped tasks, IDs, setting definitions and fallback');
}finally{await browser.close();}
