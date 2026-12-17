// A line consists of Markdown plus non-overlapping HTML spans. Positions in
// the Markdown projection deliberately keep CodeMirror's UTF-16 offsets.
import {inlineTokens} from './inline.js';
import {lineParts} from './line-format.js';

export const statuses={gray:'未开始',blue:'进行中',amber:'待确认',green:'已完成',red:'已阻塞',purple:'已暂停'};
export const englishStatuses={gray:'Not started',blue:'In progress',amber:'Pending',green:'Done',red:'Blocked',purple:'Paused'};
export const palette=[
  ['灰色','#9098a5'],['红色','#ed5760'],['橙色','#ec8438'],['黄色','#d4a20b'],
  ['绿色','#28ab78'],['青色','#1da7b2'],['蓝色','#448bed'],['靛蓝','#7178e9'],
  ['紫色','#a06be3'],['粉色','#d85ba0']
];
export const statusClass=s=>s.status?'dtf-status dtf-status-'+s.status:'';
export const css=s=>[s.fg&&'color:'+s.fg,s.bg&&'background-color:'+s.bg,s.u&&'text-decoration:underline'].filter(Boolean).join(';');
export function opening(s){
  const cls=statusClass(s),style=css(s);
  return cls||style?'<span'+(cls?' class="'+cls+'"':'')+(style?' style="'+style+'"':'')+'>':'';
}
export const close='</span>';
const pattern=/<span(?: class="dtf-status dtf-status-(gray|blue|amber|green|red|purple)")?(?: style="([^"<>]+)")?>([^<\n]*)<\/span>/g;
const hex=/^#[a-f\d]{6}(?:[a-f\d]{2})?$/i;
function decode(m){
  const s={};
  if(m[1])s.status=m[1];
  for(const item of (m[2]||'').split(';')){
    const [name,value]=item.split(':');
    if(name==='color'&&hex.test(value))s.fg=value;
    else if(name==='background-color'&&hex.test(value))s.bg=value;
    else if(item==='text-decoration:underline')s.u=true;
  }
  // Only recognize markup we can reproduce. Never apply arbitrary CSS.
  return opening(s)+m[3]+close===m[0]?s:null;
}
export function project(text) {
  const runs=[];
  let plain='',pos=0;
  if(text.includes('<span')){
    const code=[...text.matchAll(/(\x60+).*?\1/g)];
    for(const m of text.matchAll(pattern)){
      const style=decode(m);
      if(!style||code.some(x=>x.index<=m.index&&m.index<x.index+x[0].length))continue;
      plain+=text.slice(pos,m.index);
      pos=m.index+m[0].length;
      const a=plain.length, b=a+m[3].length;
      runs.push({a,b,from:m.index,start:pos-close.length-m[3].length,end:pos-close.length,to:pos,style});
      plain+=m[3];
    }
  }
  plain+=text.slice(pos);
  const index=offset=>{
    let delta=0;
    for(const r of runs){
      if(offset<r.from)break;
      if(offset<=r.to)return r.a+Math.max(0,Math.min(offset,r.end)-r.start);
      delta=r.to-r.b;
    }
    return offset-delta;
  };
  // The left endpoint of a selection sits just inside the opening tag.
  // The right endpoint sits just before a closing tag.
  const raw=(p,bias=1)=>{
    let delta=0;
    for(const r of runs){
      if(p<r.a||(p===r.a&&bias<0))break;
      if(p<r.b||p===r.b&&bias<0||r.a===r.b&&p===r.a)return r.start+p-r.a;
      delta=r.to-r.b;
    }
    return p+delta;
  };
  return {plain,runs,index,raw};
}

function append(out,a,b,style){
  if(b<=a||!opening(style))return;
  const last=out.at(-1);
  if(last&&last.b===a&&!style.status&&opening(last.style)===opening(style))last.b=b;
  else out.push({a,b,style});
}
export function remap(runs,pieces){
  const out=[];
  for(const [lo,hi,at] of pieces)for(const r of runs){
    append(out,at+Math.max(lo,r.a)-lo,at+Math.min(hi,r.b)-lo,r.style);
  }
  return out;
}
export function encode(plain,runs,start,end=start) {
  let pos=0,text='';
  for(const r of runs){
    const tag=opening(r.style);
    if(!tag)continue;
    text+=plain.slice(pos,r.a)+tag+plain.slice(r.a,r.b)+close;
    pos=r.b;
  }
  text+=plain.slice(pos);
  const map=project(text);
  const a=map.raw(start);
  return {text,start:a,end:start===end?a:map.raw(end,-1)};
}

// Intersect a style change with visible text only. Do not color the URL of
// a link, the alias separator of a wikilink or any Markdown delimiters.
function intervals(text,lo,hi){
  const out=[];
  const add=(a,b)=>{
    a=Math.max(a,lo);b=Math.min(b,hi);
    if(b>a&&/\S/.test(text.slice(a,b)))out.push([a,b]);
  };
  let pos=0;
  for(const t of inlineTokens(text)){
    add(pos,t.from);
    if(!['code','math','comment','wiki'].includes(t.kind))add(t.start,t.end);
    pos=t.to;
  }
  add(pos,text.length);
  return out;
}
function paint(text,runs,a,b,key,value){
  const pieces=intervals(text,a,b);
  const points=new Set(pieces.flat());
  for(const r of runs){points.add(r.a);points.add(r.b);}
  const edges=[...points].sort((a,b)=>a-b),out=[];
  let j=0,k=0;
  for(let i=1;i<edges.length;i++){
    const l=edges[i-1],h=edges[i];
    while(j<runs.length&&runs[j].b<=l)j++;
    while(k<pieces.length&&pieces[k][1]<=l)k++;
    let style=runs[j]?.a<=l?runs[j].style:{};
    if(pieces[k]?.[0]<=l)style=key==='reset'?{}:{...style,[key]:value};
    append(out,l,h,style);
  }
  return out;
}

function styleRow(text,start,end,action,labels){
  const [key,val]=action.split(':');
  const {plain,runs,index}=project(text);
  const caret=start===end;
  let a=index(start),b=index(end);
  const current=runs.find(r=>r.start<=start&&start<=r.end);
  if(key==='status'&&val&&caret){
    if(!Object.hasOwn(statuses,val))return null;
    let label=labels[val];
    if(current?.style.status){
      const old=plain.slice(current.a,current.b);
      // Updating a preset keeps the language of the saved label. Custom text stays intact.
      const originals=[statuses,englishStatuses].find(group=>Object.values(group).includes(old));
      if(!originals){
        current.style.status=val;
        return encode(plain,runs,a);
      }
      label=originals[val];a=current.a;b=current.b;
    }
    const next=remap(runs,[[0,a,0],[b,plain.length,a+label.length]]);
    next.push({a,b:a+label.length,style:{status:val}});
    return encode(plain.slice(0,a)+label+plain.slice(b),next.sort((l,r)=>l.a-r.a),a+label.length);
  }
  if(caret&&key==='reset'){a=0;b=plain.length;}
  else if(caret&&current){a=current.a;b=current.b;}
  else if(caret){
    for(const m of plain.matchAll(/[\p{L}\p{M}\p{N}_]+/gu)){
      if(m.index>a)break;
      if(m.index+m[0].length>=a){a=m.index;b=a+m[0].length;break;}
    }
  } else {
    while(a<b&&/\s/.test(plain[a]))a++;
    while(a<b&&/\s/.test(plain[b-1]))b--;
    if(a===b)return null;
  }
  if(plain.slice(a,b).includes('<')&&key!=='reset')return null;
  const value=key==='u'?!runs.some(r=>r.a<=a&&b<=r.b&&r.style.u):val;
  if(a===b&&key!=='reset'){
    if(!value&&!current)return null;
    const extra={a,b,style:{...current?.style,[key]:value}};
    return encode(plain,[...runs.filter(r=>r.a!==a||r.b!==b),extra].sort((x,y)=>x.a-y.a),a);
  }
  const out=paint(plain,runs,a,b,key,value);
  const mapped=encode(plain,out,caret?index(start):a,caret?index(start):b);
  if(caret&&b===index(start)&&current&&value){
    mapped.start=mapped.end=project(mapped.text).raw(b,-1);
  }
  return mapped;
}

export const isRich=action=>/^(?:fg:|bg:|u$|status:|reset$)/.test(action);
export function formatRich(value,start,end,action,labels=statuses) {
  if(!isRich(action))return null;
  const [key,val]=action.split(':');
  if(val&&(key==='status'?!Object.hasOwn(statuses,val):!hex.test(val)))return null;
  const rows=value.split('\n');
  let pos=0,delta=0,nextStart=start,nextEnd=end;
  for(const [i,line] of rows.entries()){
    const base=pos;
    pos+=line.length+1;
    if(base>end||pos<=start||base===end&&start!==end)continue;
    const lead=line.slice(0,lineParts(line).body);
    const offset=base+lead.length;
    if(start!==end&&(end<=offset||line.length===lead.length))continue;
    const edit=styleRow(line.slice(lead.length),Math.max(0,start-offset),Math.max(0,Math.min(line.length+base,end)-offset),action,labels);
    if(!edit)continue;
    const pad=lead.length===line.length&&/[\]#]$/.test(lead)?' ':'';
    rows[i]=lead+pad+edit.text;
    if(start>=base)nextStart=offset+delta+pad.length+edit.start;
    if(end<pos)nextEnd=offset+delta+pad.length+edit.end;
    delta+=rows[i].length-line.length;
    if(end>=pos)nextEnd=end+delta;
  }
  return {value:rows.join('\n'),start:nextStart,end:nextEnd};
}
