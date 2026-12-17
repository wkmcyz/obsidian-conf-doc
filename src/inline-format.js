import {project,remap,encode} from './rich.js';
import {lineParts} from './line-format.js';

// Matching the entire * run keeps italic toggles from stripping half a bold
// marker. Both operations can remove their own layer from ***combined***.
const formats = {
  bold: ['**','**', /(?<![\\*])(\*{2,3})(?!\*).+?(?<!\*)\1(?!\*)/g],
  italic: ['*','*', /(?<![\\*])(\*{3}|\*)(?!\*).+?(?<!\*)\1(?!\*)/g],
  strike: ['~~','~~', /(?<!\\)~~.*?~~/g],
  highlight: ['==','==', /(?<!\\)==([🔴🟠🟡🟢🔵🟣]?).*?==/gu],
  code: ['\x60','\x60', /(?<![\\\x60])\x60[^\x60]*\x60(?!\x60)/g],
  math: ['$','$', /(?<![\\$])\$[^$]*\$(?!\$)/g],
  comment: ['%%','%%', /(?<!\\)%%.*?%%/g],
  wiki: ['[[',']]', /(?<![\\!])\[\[[^[\]]*\]\]/g],
  embed: ['![[',']]', /(?<!\\)!\[\[[^[\]]*\]\]/g],
  link: ['[',']()', /(?<![\\![])\[([^[\]]*)\]\((?:[^()]|\([^()]*\))*\)/g],
};
for(const [name,emoji] of Object.entries({red:'🔴',orange:'🟠',yellow:'🟡',green:'🟢',blue:'🔵',purple:'🟣'}))
  formats['highlight-'+name]=['=='+emoji,'==',formats.highlight[2]];

const clamp=(n,low,high)=>Math.max(low,Math.min(n,high));

function existing(text,a,b,action,[left,right,re]){
  for(const m of text.matchAll(re)){
    const from=m.index,to=from+m[0].length;
    if(from>a)break;
    if(to<b)continue;
    const highlight=action.startsWith('highlight');
    const opening=highlight?'=='+m[1]:left;
    let start=from+opening.length,end=to-right.length;
    if(action==='link'){
      if(m[1])end=start+m[1].length;
      else {start=from+3;end=to-1;} // Keep a bare URL when removing its link.
    }
    if(action==='wiki'||action==='embed'){
      const pipe=m[0].indexOf('|');
      if(pipe>=0&&from+pipe+1<end)start=from+pipe+1;
    }
    return {from,to,start,end,recolor:highlight&&left!=='=='&&opening!==left};
  }
  // An empty pair inserted by the previous command can be toggled back off.
  if(a===b && (action==='bold'||action==='italic') &&
     text.slice(a-left.length,a+right.length)===left+right &&
     text[a-left.length-1]!=='*' && text[a+right.length]!=='*')
    return {from:a-left.length,to:a+right.length,start:a,end:a};
}

function lineEdit(text,a,b,action,fmt,single){
  const [left,right]=fmt;
  const mark=existing(text,a,b,action,fmt);
  if(mark){
    const {from,to,start,end,recolor}=mark;
    const offset=from+(recolor?left.length:0);
    const map=p=>offset+clamp(p-start,0,end-start);
    const body=text.slice(start,end);
    return {text:text.slice(0,from)+(recolor?left+body+right:body)+text.slice(to),
      start:map(a),end:map(b),remove:!recolor,pieces:[[0,from,0],[start,end,offset],[to,text.length,offset+body.length+(recolor?right.length:0)]]};
  }
  const caret=a===b,position=a;
  if(caret && action!=='link'){
    for(const m of text.matchAll(/[\p{L}\p{M}\p{N}_]+/gu)){
      if(m.index>position)break;
      if(m.index+m[0].length>=position){a=m.index;b=a+m[0].length;break;}
    }
  }
  const result=text.slice(0,a)+left+text.slice(a,b)+right+text.slice(b);
  const pieces=[[0,a,0],[a,b,a+left.length],[b,text.length,b+left.length+right.length]];
  if(action==='link'&&single&&b>a){
    const url=b+left.length+2;
    return {text:result,pieces,start:url,end:url};
  }
  return {text:result,pieces,start:left.length+(caret?position:a),end:left.length+(caret?position:b)};
}

// CodeMirror offsets are UTF-16. Only edit the selected cell lines, excluding
// an end position at the start of the next line and keeping structural prefixes.
export function formatInline(value,start,end,action){
  if(!Object.hasOwn(formats,action))return null;
  const first=value.slice(0,start).lastIndexOf('\n')+1;
  const last=end>start&&value[end-1]==='\n'?end-1:end;
  const newline=value.indexOf('\n',last),stop=newline<0?value.length:newline;
  const rows=value.slice(first,stop).split('\n');
  let pos=first;
  const edits=[];
  for(const [i,row] of rows.entries()){
    const lead=row.slice(0,lineParts(row).body),body=row.slice(lead.length);
    const base=pos+lead.length;
    pos+=row.length+1;
    let a=clamp(start-base,0,body.length),b=clamp(end-base,0,body.length);
    if(start!==end){
      while(a<b && /\s/.test(body[a]))a++;
      while(a<b && /\s/.test(body[b-1]))b--;
      if(a===b)continue;
    }
    const map=project(body);
    const edit=lineEdit(map.plain,map.index(a),map.index(b),action,formats[action],rows.length===1);
    if(map.runs.length){
      const runs=remap(map.runs,edit.pieces);
      if(['code','math','comment'].includes(action)&&runs.some(r=>r.a<edit.end&&r.b>edit.start))continue;
      Object.assign(edit,encode(edit.text,runs,edit.start,edit.end));
    }
    const pad=!body && /[\]#]$/.test(lead)?' ':'';
    edits.push({...edit,i,base:base+pad.length,row:lead+pad+edit.text});
  }
  if(!edits.length)return null;
  // For mixed selections format unformatted lines, leaving existing marks alone.
  const remove=edits.every(e=>e.remove);
  let nextStart=start,nextEnd,delta=0;
  for(const e of edits){
    if(e.remove&&!remove)continue;
    if(e.i===0)nextStart=e.base+e.start;
    if(e.i===rows.length-1)nextEnd=e.base+delta+e.end;
    delta+=e.row.length-rows[e.i].length;
    rows[e.i]=e.row;
  }
  return {value:value.slice(0,first)+rows.join('\n')+value.slice(stop),start:nextStart,end:nextEnd??end+delta};
}
