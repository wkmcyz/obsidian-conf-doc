import test from 'node:test';
import assert from 'node:assert/strict';
import {formatInline} from '../src/inline-format.js';

function apply(value,action,part) {
  const start=value.indexOf(part);
  assert.ok(start>=0);
  return formatInline(value,start,start+part.length,action);
}
function again({value,start,end},action) {
  return formatInline(value,start,end,action);
}

test('wrappers affect selected words and repeat removes only matching syntax',()=>{
  const original='上文\n- [x] ## 运营 任务 👏\n下文';
  for(const [action,mark] of Object.entries({
    bold:'**',italic:'*',strike:'~~',highlight:'==',code:'\x60',math:'$',comment:'%%'
  })){
    const out=apply(original,action,' 任务 ');
    assert.equal(out.value,original.replace('任务',mark+'任务'+mark));
    assert.equal(out.value.slice(out.start,out.end),'任务');
    assert.equal(again(out,action).value,original);
    assert.equal(apply(out.value,action,mark+'任务'+mark).value,original);
  }
});

test('caret stays in its Unicode word or between empty markers',()=>{
  const original='🚀 小红书账号 更新';
  const p=original.indexOf('书');
  const out=formatInline(original,p,p,'bold');
  assert.deepEqual(out,{value:'🚀 **小红书账号** 更新',start:p+2,end:p+2});
  assert.deepEqual(again(out,'bold'),{value:original,start:p,end:p});
  for(const [action,pair] of Object.entries({bold:'****',italic:'**',strike:'~~~~',math:'$$',code:'\x60\x60'})){
    const empty=formatInline('- [ ] ',6,6,action);
    const pos=6+pair.length/2;
    assert.deepEqual(empty,{value:'- [ ] '+pair,start:pos,end:pos});
    assert.deepEqual(again(empty,action),{value:'- [ ] ',start:6,end:6});
  }
  assert.equal(formatInline('abc',1,1,'not-a-command'),null);
});

test('bold and italic are independent even when nested',()=>{
  const out=apply('**word**','italic','word');
  assert.equal(out.value,'***word***');
  assert.equal(again(out,'italic').value,'**word**');
  assert.equal(again(out,'bold').value,'*word*');
  assert.equal(apply('*word*','bold','word').value,'***word***');
  assert.equal(formatInline('**abc** mid **def**',9,9,'bold').value,'**abc** **mid** **def**');
});

test('multiple lines preserve mixed prefixes, blanks and the excluded next line',()=>{
  const original='before\n# 甲\n> - [X] ## 乙\n\n  3) 丙\n- 丁\nnext';
  const out=apply(original,'bold','# 甲\n> - [X] ## 乙\n\n  3) 丙\n- 丁\n');
  assert.equal(out.value,'before\n# **甲**\n> - [X] ## **乙**\n\n  3) **丙**\n- **丁**\nnext');
  assert.equal(again(out,'bold').value,original);
  const partial=apply('hello world\none two','italic','world\none');
  assert.equal(partial.value,'hello *world*\n*one* two');
  assert.equal(again(partial,'italic').value,'hello world\none two');
  assert.equal(apply('**A**\nB','bold','**A**\nB').value,'**A**\n**B**');
});

test('links, wiki targets and embeds retain their labels',()=>{
  const out=apply('A hello B','link','hello');
  assert.deepEqual(out,{value:'A [hello]() B',start:10,end:10});
  assert.equal(again(out,'link').value,'A hello B');
  assert.deepEqual(formatInline('abc',1,1,'link'),{value:'a[]()bc',start:2,end:2});
  assert.equal(apply('[](https://a.b)','link','https://a.b').value,'https://a.b');
  assert.equal(apply('[[文件|名称]]','wiki','名称').value,'名称');
  for(const [action,expected] of [['wiki','[[图]]'],['embed','![[图]]']]){
    const out=apply('图',action,'图');
    assert.equal(out.value,expected);
    assert.equal(again(out,action).value,'图');
  }
});

test('colored highlights replace colors and can be cleared without duplicate wrappers',()=>{
  for(const [color,emoji] of Object.entries({red:'🔴',orange:'🟠',yellow:'🟡',green:'🟢',blue:'🔵',purple:'🟣'})){
    const action='highlight-'+color;
    const out=apply('==text==',action,'text');
    assert.equal(out.value,'=='+emoji+'text==');
    assert.equal(out.value.slice(out.start,out.end),'text');
    assert.equal(again(out,action).value,'text');
    assert.equal(again(out,'highlight').value,'text');
  }
  assert.equal(apply('==🔵text==','highlight-red','text').value,'==🔴text==');
});
