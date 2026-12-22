import assert from 'node:assert/strict';
import {findTables} from '../src/model.js';

const sample='设计\t确认封面？\t尺寸、颜色\n研发\t确认接口？\t鉴权、限流\n测试\t回归范围？\t桌面、移动\n运营\t发布时间？\t周一、周二\n支持\t常见问题？\t安装、升级';
const source='上文\n\n| 组 | 待办 | 备注 |\n|---|---|---|\n| 甲 | - [ ] 任务<br>- [x] 复盘 | 甲 |\n| 乙 |  | 乙 |\n| 丙 | 第三行 | 丙 |\n\n下文';
const merged=source.replace('\n\n下文','\n<!-- dtf:v1 {"merges":[{"r":1,"c":0,"rs":2,"cs":2}]} -->\n\n下文');

export async function testTableInteraction(page){
  const press=k=>page.keyboard.press(k);
  const cell=(r,c)=>page.locator('.dtf-cell[data-r="'+r+'"][data-c="'+c+'"]');
  const doc=()=>page.evaluate(()=>window.docText());
  const cells=async()=>findTables(await doc())[0]?.model.cells;
  const setup=(text,anchor=0,opts)=>page.evaluate(async ([text,anchor,opts])=>{
    await window.setup(text,opts);
    view.focus();view.dispatch({selection:{anchor}});
  },[text,anchor,opts]);
  const pos=()=>page.evaluate(()=>{
    const active=document.activeElement,cell=active.closest('.dtf-cell');
    if(!cell)return null;
    const {doc,selection}=cellView(active).state;
    return [+cell.dataset.r,+cell.dataset.c,doc.lineAt(selection.main.head).number,selection.main.head];
  });
  const expect=async(...p)=>assert.deepEqual((await pos())?.slice(0,p.length),p);
  const body=async anchor=>assert.deepEqual(await page.evaluate(()=>
    [document.activeElement===view.contentDOM,view.state.selection.main.head]),[true,anchor]);
  const caret=(anchor,head=anchor)=>page.evaluate(([anchor,head])=>
    cellView(document.activeElement).dispatch({selection:{anchor,head}}),[anchor,head]);
  const paste=(text,html)=>page.evaluate(([text,html])=>{
    const data=new DataTransfer();
    if(text)data.setData('text/plain',text);
    if(html)data.setData('text/html',html);
    document.activeElement.dispatchEvent(new ClipboardEvent('paste',{
      clipboardData:data,bubbles:true,cancelable:true
    }));
  },[text,html]);

  // Crossing a horizontal edge must keep editing active and never wrap to a new row.
  await setup(source);
  await cell(2,1).click();
  await press('ArrowLeft');await expect(2,0,1,1);
  await press('ArrowLeft');await expect(2,0,1,0);
  await press('ArrowLeft');await expect(2,0,1,0);
  await press('ArrowRight');await expect(2,0,1,1);
  await press('ArrowRight');await expect(2,1,1,0);
  await press('ArrowRight');await expect(2,2,1,0);
  await press('ArrowRight');await press('ArrowRight');await expect(2,2,1,1);
  assert.equal(await doc(),source);
  await press('ArrowLeft');await press('ArrowLeft');await expect(2,1,1,0);
  await page.keyboard.insertText('新任务');
  assert.deepEqual((await cells())[2],['乙','新任务','乙']);
  await press('ArrowRight');await expect(2,2,1,0);
  await page.keyboard.insertText('备注');
  assert.deepEqual((await cells())[2],['乙','新任务','备注乙']);

  // A task starts after its marker. Internal line breaks stay inside the cell.
  await setup(source);await cell(1,0).click();await press('End');
  await press('ArrowRight');await expect(1,1,1,6);
  await press('ArrowLeft');await expect(1,0,1,1);
  await press('ArrowRight');await press('End');await expect(1,1,1,8);
  await press('ArrowRight');await expect(1,1,2,15);
  await press('ArrowLeft');await expect(1,1,1,8);
  await caret(17);await press('ArrowRight');await expect(1,2,1,0);
  await press('ArrowLeft');await expect(1,1,2,17);
  assert.equal(await doc(),source);

  await cell(3,1).click();await caret(0);
  await press('Shift+ArrowLeft');await expect(3,1);
  await caret(0,3);await press('ArrowRight');await expect(3,1);
  await caret(3);
  await page.evaluate(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',
    {key:'ArrowRight',isComposing:true,bubbles:true,cancelable:true})));
  await expect(3,1);
  await press('Escape');await press('ArrowLeft');
  assert.equal(await cell(3,0).evaluate(el=>el.classList.contains('dtf-cursor')),true);
  await press('Shift+ArrowRight');
  assert.equal(await page.locator('.dtf-picked').count(),2);
  assert.equal(await doc(),source);

  await setup(merged);await cell(2,2).click();await caret(0);
  await press('ArrowLeft');await expect(1,0,1,1);
  await press('ArrowRight');await expect(2,2,1,0);
  assert.equal(await doc(),merged);

  await setup(source);await cell(2,1).click();
  await page.keyboard.insertText(':');
  const picker=page.locator('.dtf-pop[data-kind=emoji]');
  await picker.waitFor();
  await press('ArrowRight');await expect(2,1,1,1);
  await press('Escape');await press('ArrowRight');await expect(2,2,1,0);

  const styled=source.replace('第三行','<span style="color:#ed5760">文字</span>');
  await setup(styled);await cell(3,1).click();
  await caret('<span style="color:#ed5760">'.length);await press('ArrowLeft');await expect(3,0);
  await cell(3,1).click();await caret('<span style="color:#ed5760">文字'.length);
  await press('ArrowRight');await expect(3,2);
  assert.equal(await doc(),styled);

  await setup(source);
  await cell(2,1).click();
  await press('ArrowUp');await expect(1,1,2);
  await press('ArrowUp');await expect(1,1,1);
  await press('ArrowUp');await expect(0,1);
  await press('ArrowUp');await body(source.indexOf('|')-1);
  await press('ArrowDown');await expect(0,1);
  await press('ArrowDown');await expect(1,1,1);
  await press('ArrowDown');await expect(1,1,2);
  await press('ArrowDown');await expect(2,1);
  await press('ArrowDown');await expect(3,1);
  await press('ArrowDown');await body(source.lastIndexOf('|')+2);
  await press('ArrowUp');await expect(3,1);
  assert.equal(await doc(),source);
  await press('ArrowUp');await page.keyboard.insertText('新事项');
  assert.equal((await cells())[2][1],'新事项');
  await caret(0,1);await press('ArrowUp');await expect(2,1);
  await caret(0);await press('Shift+ArrowDown');await expect(2,1);
  await page.evaluate(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',
    {key:'ArrowDown',isComposing:true,bubbles:true,cancelable:true})));
  await expect(2,1);
  await press('Escape');await press('ArrowUp');await press('Shift+ArrowDown');
  assert.equal(await page.locator('.dtf-picked').count(),2);

  // A short intervening cell should not lose the preferred horizontal position.
  await setup(source.replace('- [ ] 任务<br>- [x] 复盘','abcdef').replace('第三行','abcdef'));
  await cell(1,1).click();await caret(4);
  await press('ArrowDown');await expect(2,1,1,0);
  await press('ArrowDown');await expect(3,1,1,4);
  await press('ArrowUp');await press('ArrowUp');await expect(1,1,1,4);

  const long='自动换行'.repeat(16);
  await setup(source.replace('第三行',long).replace('\n\n下文','\n<!-- dtf:v1 {"widths":[200,120,200]} -->\n\n下文'));
  await cell(3,1).click();await caret(long.length);
  await press('ArrowUp');await expect(3,1);
  assert.ok((await pos())[3]<long.length);
  await caret(0);await press('ArrowUp');await expect(2,1);
  await press('ArrowDown');await expect(3,1);
  await press('ArrowDown');await expect(3,1);
  assert.ok((await pos())[3]<long.length);

  await setup(source.replace(' |  | 乙 |',' | '+long+' | 乙 |').replace('\n\n下文','\n<!-- dtf:v1 {"widths":[200,120,200]} -->\n\n下文'));
  await cell(2,1).click();await caret(0);
  await press('ArrowDown');await expect(2,1);
  assert.ok((await pos())[3]>0);
  await caret(long.length);await press('ArrowDown');await expect(3,1);
  await press('ArrowUp');await expect(2,1);
  assert.ok((await pos())[3]>long.length/2);

  await setup(merged);await cell(3,1).click();
  await press('ArrowUp');await expect(1,0);
  await press('ArrowUp');await expect(0,1);
  await press('ArrowDown');await expect(1,0);
  await press('ArrowDown');await expect(3,1);
  assert.equal(await doc(),merged);

  const expected=sample.split('\n').map(r=>r.split('\t'));
  await setup('前文后文',2);await paste(sample+'\r\n');
  assert.deepEqual(await cells(),expected);
  assert.equal(await page.locator('.dtf-cell').count(),15);
  const saved=await doc();
  assert.ok(saved.startsWith('前文\n\n| 设计')&&saved.endsWith(' |\n\n后文'));
  await page.evaluate(()=>undo());assert.equal(await doc(),'前文后文');
  await page.evaluate(()=>redo());assert.equal(await doc(),saved);
  await setup(saved);assert.deepEqual(await cells(),expected);

  const html='<meta charset="utf-8"><google-sheets-html-origin><table>'+
    '<tr><th>组</th><th colspan="2">备注</th></tr>'+
    '<tr><td rowspan="2">运营</td><td><b>发布</b><br>检查</td><td>A &amp; B</td></tr>'+
    '<tr><td><p>一</p><p>二</p></td><td>甲|乙<script>window.bad=1</script></td></tr>'+
    '</table></google-sheets-html-origin>';
  await setup('');await paste('网页表格',html);
  assert.deepEqual(await cells(),[['组','备注',''],['运营','发布\n检查','A & B'],['','一\n二','甲|乙']]);
  assert.equal(await page.evaluate(()=>window.bad),undefined);

  await setup(source);await cell(1,1).click();await paste(sample);
  const changed=await cells();
  assert.deepEqual(changed.slice(1).map(row=>row.slice(1)),expected);
  assert.deepEqual(changed.map(row=>row[0]),['组','甲','乙','丙','','']);
  const mod=process.platform==='darwin'?'Meta':'Control';
  await press(mod+'+z');assert.equal(await doc(),source);
  await cell(2,1).click();await press('Escape');await press('Shift+ArrowRight');
  await paste('A\tB\nC\tD');assert.deepEqual((await cells()).slice(2),[['乙','A','B'],['丙','C','D']]);
  await cell(1,2).click();await press('End');await paste('普通\n文字');
  assert.equal((await cells())[1][2],'甲普通\n文字');

  await setup(source.replace('第三行','\x60text\x60'));await cell(3,1).click();
  await caret(2);await paste('a\tb\nc\td');
  assert.equal((await cells())[3][1],'\x60ta\tb\nc\tdext\x60');
  await setup(merged);await cell(1,0).click();await paste(sample);
  assert.equal(await doc(),merged);
  assert.equal(await page.evaluate(()=>notices.length),1);

  for(const [note,at,opts] of [['~~~\n\n~~~',4],['---\n\n---',4],['\x60code\x60',2],['',0,{live:false}]]){
    await setup(note,at,opts);await paste(sample);
    assert.equal(await doc(),note.slice(0,at)+sample+note.slice(at));
  }
  await setup('');await paste('引言\n表格','<p>引言</p>'+html);
  assert.equal(await doc(),'引言\n表格');
  await setup('');await paste('a\tb\nc');
  assert.equal(await doc(),'a\tb\nc');
  await setup('');await page.evaluate(()=>setPlugin(false));await paste(sample);
  assert.equal(await doc(),sample);
}
