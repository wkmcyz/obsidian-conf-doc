import test from 'node:test';
import assert from 'node:assert/strict';
import {formatLines,lineParts,lineClasses} from '../src/line-format.js';
import {inlineTokens} from '../src/inline.js';
import {matchTask} from '../src/lists.js';

const cursor=(text,cmd,pos=text.length)=>formatLines(text,pos,pos,cmd);
const all=(text,cmd)=>formatLines(text,0,text.length,cmd).value;

test('H1–H6 replace rather than stack, H0 clears, cursor follows the same character',()=>{
  for(let level=1;level<=6;level++){
    const prefix='#'.repeat(level)+' ',value=prefix+'标题',pos=prefix.length+1;
    const action='heading-'+level;
    const changed=cursor('### 标题',action,5);
    assert.deepEqual(changed,{value,start:pos,end:pos});
    assert.deepEqual(cursor(value,action,pos),changed);
    assert.deepEqual(cursor(value,'heading-0',pos),{value:'标题',start:1,end:1});
    assert.ok(lineClasses(lineParts(value)).split(' ').includes('dtf-h'+level));
  }
  assert.equal(lineParts('#话题').level,0);
  assert.equal(lineParts('>10').quote,false);
  assert.equal(cursor('>10','heading-3').value,'### >10');
  assert.equal(cursor('','heading-2').value,'## ');
});

test('selection skips blank lines and excludes a final line at column zero',()=>{
  const src='前文\n计划😀\n\n- [ ] 复盘\n尾行';
  const result=formatLines(src,src.indexOf('计划'),src.indexOf('尾行'),'heading-2');
  assert.equal(result.value,'前文\n## 计划😀\n\n- [ ] ## 复盘\n尾行');
  assert.equal(result.value.slice(result.start,result.end),'计划😀\n\n- [ ] ## 复盘\n');
});

test('heading and quote commands keep task status, indentation and numbering',()=>{
  const text='\t- [x] 完成\n  - [ ] 待办\n3. 下一步';
  const quoted=all(all(text,'heading-1'),'quote');
  assert.equal(quoted,'\t> - [x] # 完成\n  > - [ ] # 待办\n> 3. # 下一步');
  const [done,todo]=quoted.split('\n');
  assert.equal(matchTask(done).checked,true);
  assert.equal(matchTask(todo).checked,false);
  assert.ok(lineClasses(lineParts(done)).includes('dtf-quote'));
  assert.equal(all(all(quoted,'quote'),'heading-0'),text);
  assert.equal(cursor('- [ ]','heading-3').value,'- [ ] ### ');
});

test('quote toggles handle empty and mixed lines without duplicating prefixes',()=>{
  assert.deepEqual(cursor('','quote'),{value:'> ',start:2,end:2});
  assert.equal(all('> 甲\n乙','quote'),'> 甲\n> 乙');
});

test('cycling an ordered item produces one valid checkbox per step',()=>{
  const todo=all('1. 设计','cycle'),done=all(todo,'cycle');
  assert.equal(todo,'- [ ] 设计');
  assert.equal(done,'- [x] 设计');
  assert.equal(all(done,'cycle'),'- 设计');
});

test('clear removes only intersecting formatting and leaves checkbox and neighbors intact',()=>{
  const text='- [x] ## **确认**和~~完成~~';
  const a=text.indexOf('确认');
  const result=formatLines(text,a,a+2,'clear');
  assert.equal(result.value,'- [x] ## 确认和~~完成~~');
  assert.equal(result.value.slice(result.start,result.end),'确认');
  assert.equal(all(text,'clear'),'- [x] 确认和完成');
});

test('token offsets identify visible text and links, including alias and emoji color marker',()=>{
  const text='😀 [[项目|计划]] ![[图]] [文档](https://example.org/Rate_(plan)) ==🔵提醒==';
  const tokens=[...inlineTokens(text)];
  assert.deepEqual(tokens.map(t=>[t.kind,text.slice(t.start,t.end),t.link]),[
    ['wiki','计划','项目'],['wiki','图','图'],['link','文档','https://example.org/Rate_(plan)'],['highlight','提醒',undefined]
  ]);
  assert.equal(tokens.at(-1).cls,'dtf-mark-4');
  assert.equal(text.slice(tokens[0].from,tokens[0].to),'[[项目|计划]]');
  assert.equal(all(text,'clear'),'😀 计划 图 文档 提醒');
});

test('inline marks are separate and literal code does not create nested emphasis',()=>{
  const text='***甲*** **乙** *丙* ~~丁~~ \x60**源码**\x60 %%备注%% $x$';
  assert.deepEqual([...inlineTokens(text)].map(t=>t.kind),
    ['bold-italic','bold','italic','strike','code','comment','math']);
  assert.equal(all(text,'clear'),'甲 乙 丙 丁 **源码** 备注 x');
});
