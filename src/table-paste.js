import {inlineTokens} from './inline.js';
import {MAX_LENGTH,dimensions,makeTable,serializeTable} from './model.js';

// A tab inside a quoted spreadsheet field is data. ConfDoc also quotes
// multiline fields and doubles literal quotes when copying a range.
export function parseTSV(text) {
  if(!text||text.length>MAX_LENGTH||!text.includes('\t')||!/[\r\n]/.test(text))return null;
  const s=text.replace(/\r\n?/g,'\n').replace(/\n$/,'');
  const rows=[];
  let row=[],i=0;
  for(;;){
    let value='';
    if(s[i]==='"'){
      i++;
      for(;;){
        const end=s.indexOf('"',i);
        if(end<0)return null;
        value+=s.slice(i,end);
        i=end+1;
        if(s[i]!=='"')break;
        value+='"';i++;
      }
      if(i<s.length&&s[i]!=='\t'&&s[i]!=='\n')return null;
    }else{
      const start=i;
      while(i<s.length&&s[i]!=='\t'&&s[i]!=='\n')i++;
      value=s.slice(start,i);
    }
    row.push(value);
    if(!dimensions(rows.length+1,row.length))return null;
    if(s[i]!=='\t'){
      if(row.length<2||rows.length&&row.length!==rows[0].length)return null;
      rows.push(row);
      if(i===s.length)break;
      row=[];
    }
    i++;
  }
  // Avoid converting indented outlines, a single line, or trailing tabs.
  if(rows.length<2||!rows.some(r=>r[0].trim())||!rows.some(r=>r.slice(1).some(v=>v.trim())))return null;
  return rows;
}

function cellText(cell) {
  // Line breaks used to indent HTML source are not visible breaks.
  if(!cell.querySelector('pre')&&/[\r\n]/.test(cell.textContent)){
    const walker=cell.ownerDocument.createTreeWalker(cell,4); // SHOW_TEXT
    for(let node=walker.nextNode();node;node=walker.nextNode())
      node.data=node.data.replace(/[ \t]*[\r\n]+[ \t]*/g,' ');
  }
  if(!cell.firstElementChild)return cell.textContent.trim();
  for(const br of cell.querySelectorAll('br'))br.replaceWith('\n');
  for(const block of cell.querySelectorAll('p,div,li')){
    if(block.nextSibling)block.append('\n');
  }
  return cell.textContent.trim();
}

// Only read text and spans from the sanitized, detached table.
function htmlTable(html,sanitize) {
  if(!html||html.length>MAX_LENGTH*4||!/<table[\s>]/i.test(html))return null;
  const fragment=sanitize(html);
  const tables=fragment.querySelectorAll('table');
  if(tables.length!==1)return null;
  for(const el of fragment.querySelectorAll('script,style,template,noscript,title'))el.remove();
  const table=tables[0];
  table.remove();
  if(fragment.textContent.trim()||table.caption?.textContent.trim())return null;
  const h=table.rows.length,rows=[];
  if(!dimensions(h,1))return null;
  let w=0,r=0;
  for(const tr of table.rows){
    const row=rows[r]??=[];
    let c=0;
    for(const td of tr.cells){
      while(row[c]!==undefined)c++;
      const end=c+td.colSpan,bottom=Math.min(h,r+(td.rowSpan||h));
      if(!dimensions(h,end))return null;
      for(let y=r;y<bottom;y++){
        const target=rows[y]??=[];
        for(let x=c;x<end;x++){
          if(target[x]!==undefined)return null;
          target[x]='';
        }
      }
      row[c]=cellText(td);
      c=end;
    }
    w=Math.max(w,row.length);
    r++;
  }
  if(!w||w*h===1||rows.some(r=>r.length!==w||r.includes(undefined))||
     !rows.some(r=>r.some(Boolean)))return null;
  return rows;
}

export function clipboardTable(data,sanitize) {
  const html=data.getData('text/html');
  if(data.files?.length&&!/<table[\s>]/i.test(html))return null;
  return parseTSV(data.getData('text/plain'))??htmlTable(html,sanitize);
}

export function literalSelection({doc,selection}) {
  const {from,to}=selection.main;
  for(const pos of from===to?[from]:[from,to]){
    const line=doc.lineAt(pos);
    if(/^(?: {4}|\t)/.test(line.text))return true;
    for(const token of inlineTokens(line.text)){
      if(['code','math','comment'].includes(token.kind)&&
        pos>line.from+token.from&&pos<line.from+token.to)return true;
    }
  }
  return false;
}

export function tableBlock(doc,{from,to},rows) {
  const model=makeTable(rows.length,rows[0].length);
  model.cells=rows;
  const table=serializeTable(model);
  if(table.length>MAX_LENGTH)return null;
  const a=doc.lineAt(from),b=doc.lineAt(to);
  const before=from>a.from?'\n\n':a.number>1&&doc.line(a.number-1).length?'\n':'';
  const after=to<b.to?'\n\n':'\n';
  return before+table+after;
}
