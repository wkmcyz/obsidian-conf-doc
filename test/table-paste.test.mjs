import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTSV} from '../src/table-paste.js';
import {serializeTable,parseTable,merge,mutate,pasteRange} from '../src/model.js';

test('clipboard TSV keeps empty cells, edge spaces, CRLF, pipes, quoted tabs and embedded line breaks',()=>{
  const tsv='标签\t描述\t备注\r\n 甲 \t"一\t二\r\n""三"""\t\r\n\t\\|\t<br>\r\n';
  const rows=[['标签','描述','备注'],[' 甲 ','一\t二\n"三"',''],['','\\|','<br>']];
  assert.deepEqual(parseTSV(tsv),rows);
  assert.deepEqual(parseTSV(tsv.replaceAll('\r\n','\r')),rows);
});

test('plain text, indented lists, invalid rectangles and oversized ranges fall back to normal paste',()=>{
  for(const s of ['','a\nb','a\tb','a\tb\n','\t- first\n\t- second','a\t\nb\t','a\tb\nc',
    'a\tb\nc\td\te','a\tb\n"c\td','"1"2\tb\nc\td','a\tb\n'.repeat(1001),
    ('a\t'.repeat(64)+'a\n').repeat(2),('a\t'.repeat(60)+'a\n').repeat(200)]){
    assert.equal(parseTSV(s),null,s.slice(0,35));
  }
});

test('pasting grows the grid, preserves Markdown and metadata, and still permits row/column edits',()=>{
  const m=parseTable('| 分组 | 进度 |\n| --- | :---: |\n| 初稿 | 1 |\n<!-- dtf:v1 {"widths":[186,130],"colors":{"1:0":"red"}} -->');
  const rows=parseTSV('甲\t乙\t丙\n"1\n2"\t\\|\t<br>');
  assert.ok(pasteRange(m,1,1,rows));
  assert.deepEqual(m.cells,[['分组','进度','',''],['初稿',...rows[0]],['',...rows[1]]]);
  assert.deepEqual(m.widths,[186,130,0,0]);
  assert.deepEqual(m.align,['','center','','']);
  assert.deepEqual(m.colors,{'1:0':'red'});
  assert.deepEqual(parseTable(serializeTable(m)).cells,m.cells);
  assert.ok(mutate(m,'moveRow',2,1));
  assert.ok(mutate(m,'moveCol',3,0));
  assert.deepEqual(parseTable(serializeTable(m)).cells,m.cells);
});

test('overlapping merges and out-of-bounds pastes cannot partially change the original',()=>{
  const m=parseTable('|a|b|c|\n|---|---|---|\n|d|e|f|\n|g|h|i|');
  merge(m,1,1,2,1);
  const old=structuredClone(m);
  assert.equal(pasteRange(m,0,0,[['a','b'],['c','d']]),false);
  assert.equal(pasteRange(m,2,0,Array.from({length:999},()=>['a','b'])),false);
  assert.deepEqual(m,old);
  assert.ok(pasteRange(m,1,2,[['a','b'],['c','d']]));
  assert.deepEqual(m.merges,old.merges);
});
