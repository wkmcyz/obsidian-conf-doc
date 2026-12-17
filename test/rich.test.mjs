import test from 'node:test';
import assert from 'node:assert/strict';
import {project,formatRich,englishStatuses} from '../src/rich.js';
import {formatInline} from '../src/inline-format.js';
import {balance} from '../src/format.js';
import {parseTable,serializeTable,makeTable,findTables} from '../src/model.js';

const apply=(text,part,key)=>formatRich(text,text.indexOf(part),text.indexOf(part)+part.length,key);
const again=({value,start,end},key)=>formatRich(value,start,end,key);
const red=text=>'<span style="color:#ed5760">'+text+'</span>';

test('overlapping selections split and coalesce spans, independent of Unicode width',()=>{
  const t='文档👀待办';
  const r=apply(t,'档👀待','fg:#ed5760');
  assert.equal(r.value,'文'+red('档👀待')+'办');
  const both=apply(r.value,'👀','bg:#a0999445');
  assert.equal(both.value.slice(both.start,both.end),'👀');
  assert.equal(project(both.value).runs.length,3);
  assert.equal(again(both,'bg:').value,r.value);
  assert.equal(project(again(both,'reset').value).plain,t);
});
test('HTML is decoded only for supported styles, not inline code, URLs or arbitrary attributes',()=>{
  for(const text of ['<span style="color:expression()">a</span>','<span class="other">b</span>',
    '<span style="background:url(x)">c</span>','\x60'+red('literal')+'\x60']){
    assert.equal(project(text).runs.length,0);
    assert.equal(project(text).plain,text);
  }
  const t='[[笔记]] [链接](https://example.org) \x60行内代码\x60';
  const r=apply(t,t,'fg:#ed5760');
  assert.equal(r.value,'[[笔记]] ['+red('链接')+'](https://example.org) \x60行内代码\x60');
});
test('multiple lines preserve structure, markers and blank lines',()=>{
  const t='### 发布\n\n- [x] 设计\n> 3. 完成\n下一项';
  const r=formatRich(t,0,t.indexOf('下一项'),'fg:#ed5760');
  assert.equal(r.value,'### '+red('发布')+'\n\n- [x] '+red('设计')+'\n> 3. '+red('完成')+'\n下一项');
  assert.equal(again(r,'reset').value,t);
  assert.equal(r.end,r.value.indexOf('下一项'));
});
test('formatting operations keep HTML tags paired when splitting a task or replacing a range',()=>{
  const t='- [x] '+red('检查内容')+'。',p=t.indexOf('内容');
  assert.equal(balance(t,p,p,'\n- [ ] ').value,'- [x] '+red('检查')+'\n- [ ] '+red('内容')+'。');
  assert.equal(balance(t,6,p,'新').value,'- [x] 新'+red('内容')+'。');
  assert.equal(balance(t,p,t.length,'!').value,'- [x] '+red('检查')+'!');
});
test('bold around a partial color selection is reversible without nested HTML',()=>{
  const t=red('项目进度');
  const a=t.indexOf('目');
  const r=formatInline(t,a,a+2,'bold');
  assert.equal(r.value,red('项')+'**'+red('目进')+'**'+red('度'));
  assert.equal(formatInline(r.value,r.start,r.end,'bold').value,t);
});
test('status can be inserted at the caret, updated, removed or used on existing text',()=>{
  const r=formatRich('任务 ',3,3,'status:green');
  assert.equal(project(r.value).plain,'任务 已完成');
  const pos=r.value.indexOf('完成');
  const changed=formatRich(r.value,pos,pos,'status:blue');
  assert.equal(project(changed.value).plain,'任务 进行中');
  const label=apply('等待验收','等待验收','status:amber');
  assert.equal(again(label,'status:').value,'等待验收');
});
test('rich text survives table Markdown serialization with pipes, tasks and line breaks',()=>{
  const m=makeTable(2,2);
  m.cells[1][0]='- [x] '+red('运营 | 排期')+'\n<hr>\n- [ ] 计划';
  const saved=serializeTable(m);
  assert.deepEqual(parseTable(saved).cells,m.cells);
  assert.equal(findTables(saved)[0].model.cells[1][0],m.cells[1][0]);
});

test('status updates keep the original preset language and custom text',()=>{
  const zh=formatRich('',0,0,'status:green').value;
  const en=formatRich('',0,0,'status:green',englishStatuses).value;
  const update=(s,labels)=>formatRich(s,s.indexOf('>')+1,s.indexOf('>')+1,'status:blue',labels);
  assert.equal(project(update(zh,englishStatuses).value).plain,'进行中');
  assert.equal(project(update(en).value).plain,'In progress');
  const custom=formatRich('Review with Mia',0,15,'status:green').value;
  assert.equal(project(update(custom,englishStatuses).value).plain,'Review with Mia');
});
