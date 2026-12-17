import {tr as t} from './language.js';
import {setIcon} from 'obsidian';
import {inlineTokens} from './inline.js';
import {matchTask} from './lists.js';
import {lineClasses,lineParts} from './line-format.js';

export function add(parent,tag,cls,text) {
  const el=parent.ownerDocument.createElement(tag);
  if(cls) el.className=cls;
  if(text!==undefined)el.textContent=text;
  parent.append(el);
  return el;
}
export function icon(btn,name,label) {
  btn.title=label;
  btn.setAttribute('aria-label',label);
  btn.replaceChildren();
  setIcon(btn,name);
  if(!btn.firstChild)btn.textContent=label.slice(0,2);
}
export function button(parent,op,img,label,cls='dtf-btn',text='') {
  const b=add(parent,'button',cls);
  b.type='button';b.dataset.op=op;b.tabIndex=-1;
  icon(b,img,label);
  if(text)add(b,'span','',text);
  return b;
}
export const palette={blue:t("蓝色","Blue"),green:t("绿色","Green"),amber:t("黄色","Yellow"),rose:t("红色","Red"),purple:t("紫色","Purple")};
import {project,css,statusClass} from './rich.js';
function inline(el,line) {
  const start=Number(el.dataset.offset),{plain,runs,raw}=project(line);
  if(!runs.length&&!inlineTokens(line).next().value){el.append(line);return;}
  let pos=0;
  const fragment=(node,lo,hi)=>{
    let a=lo;
    const display=(b,style)=>{
      if(b<=a)return;
      const text=add(node,'span',style?'dtf-rich '+statusClass(style):'',plain.slice(a,b));
      text.dataset.offset=start+raw(a);
      if(style)text.setAttribute('style',css(style));
      a=b;
    };
    for(const r of runs){
      if(r.b<=lo||r.a>=hi)continue;
      display(r.a);display(Math.min(hi,r.b),r.style);
    }
    display(hi);
  };
  for(const t of inlineTokens(plain)){
    fragment(el,pos,t.from);
    const node=add(el,t.tag,t.link?'internal-link':t.cls);
    fragment(node,t.start,t.end);
    if(t.link){
      node.title=t.link;
      if(t.kind==='link'&&/^https?:\/\//i.test(t.link)){
        node.href=t.link;node.target='_blank';node.rel='noopener noreferrer';
      }else if(t.kind==='wiki'||!t.link.includes(':'))node.dataset.link=t.link;
    }
    pos=t.to;
  }
  fragment(el,pos,plain.length);
}
export function renderCell(el,value) {
  el.replaceChildren();
  let offset=0;
  for(const [i,line] of value.split('\n').entries()){
    const parts=lineParts(line);
    const row=add(el,'div','dtf-line '+lineClasses(parts)), task=matchTask(line);
    row.dataset.end=offset+line.length;
    if(line==='<hr>'){
      row.classList.add('dtf-divider');
      offset+=line.length+1;continue;
    }
    if(task){
      const input=add(row,'input','dtf-box');
      input.type='checkbox';input.checked=task.checked; input.tabIndex=-1;
      input.setAttribute('aria-label',task.text||t("待办","Task"));
      input.dataset.line=i;
      row.classList.add('dtf-task');
      row.classList.toggle('dtf-done',task.checked);
    }else{
      if(!parts.quote&&parts.lead)row.append(parts.lead);
      if(parts.list)row.append(parts.list.replace(/^[-+*]/,'•'));
    }
    const body=add(row,'span','dtf-text');
    body.dataset.offset=offset+parts.body;
    inline(body,line.slice(parts.body));
    offset+=line.length+1;
  }
}
export function clickPosition(doc,ev,el) {
  const span=ev.target.closest('[data-offset]');
  // Whitespace next to a checkbox has no editable DOM offset.
  // Default to the end of the clicked line, never the last task in the cell.
  const line=ev.target.closest('.dtf-line');
  const end=line?Number(line.dataset.end):undefined;
  if(!span || span.querySelector('*'))return end;
  const pos=doc.caretPositionFromPoint?.(ev.clientX,ev.clientY);
  const range=pos?null:doc.caretRangeFromPoint?.(ev.clientX,ev.clientY);
  const node=pos?.offsetNode||range?.startContainer;
  if(!node||!span.contains(node)||!el.contains(node))return end;
  const r=doc.createRange();r.selectNodeContents(span);r.setEnd(node,pos?.offset??range.startOffset);
  return Number(span.dataset.offset)+r.toString().length;
}

// Reading mode remains read-only. Preserve native Markdown formatting, links
// and table DOM. Only replace task prefixes at the start of explicit lines.
export function readingView(root) {
  if(root.closest('.markdown-source-view'))return;
  for(const cell of root.querySelectorAll('table :is(th,td)')) {
    if(cell.closest('.dtf-root') || cell.querySelector('.dtf-read-box'))continue;
    let first=true;
    for(const node of [...cell.childNodes]){
      if(node.nodeName==='BR'){first=true;continue;}
      if(!first)continue;
      first=false;
      if(node.nodeType!==3)continue;
      const task=matchTask(node.data);
      if(!task)continue;
      const box=cell.ownerDocument.createElement('input');
      box.type='checkbox';box.className='dtf-read-box';box.disabled=true;box.checked=task.checked;
      box.setAttribute('aria-label',task.text||t("待办","Task"));
      node.before(box);node.data=task.text;
    }
  }
}
