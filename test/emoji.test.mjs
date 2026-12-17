import assert from 'node:assert/strict';
import test from 'node:test';
import {emojiRange,makeCatalog} from '../src/emoji.js';
import {buildEmojiData} from '../scripts/emoji-data.mjs';

const rows=buildEmojiData(),search=makeCatalog(rows);
const top=(q,n=1,recent)=>search(q,recent).slice(0,n).map(e=>e.glyph);

test('emoji lookup uses local Unicode data, bilingual aliases and shortcodes',()=>{
  assert.ok(rows.length>=1900);
  assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
  for(const [q,glyphs] of [
    ['火',['🔥','🚀','🧯']],['笑',['😊','😄','😂']],['SMILE',['😊','😄','😃']],
    ['完成',['✅','✔️','☑️']],['警告',['⚠️','🚨']],['bug',['🐛']],['+1',['👍']],['-1',['👎']],
    [':rocket:',['🚀']],['fire extinguisher',['🧯']],['火箭',['🚀']],['heart',['❤️']]
  ])assert.deepEqual(top(q,glyphs.length),glyphs,q);
  assert.ok(top('rckt',5).includes('🚀'));
  assert.deepEqual(top('zzzzzz'),[]);
  assert.deepEqual(top('',3,['🐛','🔥','🐛','missing']),['🐛','🔥','😊']);
});

test('emoji prefix is a local UTF-16 range with the following text left alone',()=>{
  assert.deepEqual(emojiRange('🧡 :完成后文',6),{from:3,to:6,query:'完成'});
  for(const q of [':',':+1',':smile',':火箭',':fire_extinguisher']){
    assert.equal(emojiRange(q,q.length).query,q.slice(1));
  }
  const closed='\x60\x60a\x60b\x60\x60 :bug';
  assert.ok(emojiRange(closed,closed.length));
});

test('emoji autocomplete ignores punctuation, code, times, links and URI schemes',()=>{
  for(const text of ['时间：','12:', '12:30','https:','file:','obsidian:','http://example.com:8080','www.foo.com:',
    'localhost:','[link](project:','[[note:','::','\\:','\x60:','\x60\x60a\x60:fire','<span style="color:',
    ':smile:',':smile ',':foo.bar',':foo/',':'+('x'.repeat(49))])assert.equal(emojiRange(text,text.length),null,text);
});
