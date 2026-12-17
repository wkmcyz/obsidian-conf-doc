import {inlineTokens} from './inline.js';
import {lineLead,matchTask} from './lists.js';

// A heading belongs to the text of a list item. Keep the list/checkbox marker
// first so task actions and continuation still work after applying a heading.
export function lineParts(line) {
  const lead=lineLead(line);
  const quote=lead.includes('>');
  const rest=line.slice(lead.length);
  const list=/^(?:[-+*][ \t]+(?:\[[xX ]\](?:[ \t]+|$))?|\d+[.)][ \t]+)/.exec(rest)?.[0]||'';
  const start=lead.length+list.length;
  const h=/^(#{1,6})(?:[ \t]+|$)/.exec(line.slice(start));
  const level=h?.[1].length||0;
  return {lead,quote,list,start,level,body:start+(h?.[0].length||0)};
}
export function lineClasses(p) {
  return [p.level?'dtf-heading dtf-h'+p.level:'',p.quote?'dtf-quote':'',p.lead.startsWith('\t')||p.lead.startsWith('  ')?'dtf-indent':''].filter(Boolean).join(' ');
}

// Apply non-overlapping edits to the original text, keeping endpoints on the
// same content. A selection ending at column zero excludes that following line.
function apply(value,start,end,changes) {
  let prev=0,text='';
  for(const {a,b,insert} of changes){
    text+=value.slice(prev,a)+insert;
    prev=b;
  }
  function map(pos){
    let delta=0;
    for(const {a,b,insert} of changes){
      if(pos<a)break;
      if(pos<b)return a+delta+insert.length;
      delta+=insert.length-(b-a);
    }
    return pos+delta;
  }
  return {value:text+value.slice(prev),start:map(start),end:map(end)};
}

export function formatLines(value,start,end,action) {
  const from=value.slice(0,start).lastIndexOf('\n')+1;
  const last=end>start&&value[end-1]==='\n'?end-1:end;
  const br=value.indexOf('\n',last);
  const lines=value.slice(from,br<0?value.length:br).split('\n');
  let pos=from;
  const changes=[];
  const stripQuote=action==='quote' && lines.some(s=>s.trim()) && lines.every(s=>!s.trim()||lineParts(s).quote);
  for(const line of lines){
    const p=lineParts(line);
    const change=(a,b,insert)=>changes.push({a:pos+a,b:pos+b,insert});
    if(lines.length>1&&!line.trim()){pos+=line.length+1;continue;}
    if(action.startsWith('heading-')){
      const level=+action.slice(8);
      if(level!==p.level){
        const separator=p.list.endsWith(']')?' ':'';
        change(p.start,p.body,level?separator+'#'.repeat(level)+' ':'');
      }
    }else if(action==='quote'){
      const indent=/^[ \t]*/.exec(line)[0].length;
      if(stripQuote && p.quote)change(indent,indent+(line[indent+1]===' '?2:1),'');
      else if(!p.quote)change(indent,indent,'> ');
    }else if(action==='indent')change(0,0,'\t');
    else if(action==='outdent')change(0,/^(?:\t| {1,4})/.exec(line)?.[0].length||0,'');
    else if(action==='cycle'){
      const t=matchTask(line);
      const mark=p.list.match(/^[-*+]\s+/)?.[0]||'- ';
      change(p.lead.length,p.start,!p.list||t?.checked?mark:mark+(t?'[x] ':'[ ] '));
    }else if(action==='clear'){
      const overlaps=(a,b)=>start===end||(start<pos+b&&end>pos+a);
      if(p.level&&overlaps(p.start,p.body))change(p.start,p.body,'');
      for(const token of inlineTokens(line.slice(p.body))){
        const a=p.body+token.from,b=p.body+token.to;
        if(overlaps(a,b)){
          change(a,p.body+token.start,'');
          change(p.body+token.end,b,'');
        }
      }
    }else return null;
    pos+=line.length+1;
  }
  return apply(value,start,end,changes);
}
