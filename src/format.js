import {isolateHistory} from '@codemirror/commands';
import {formatLines} from './line-format.js';
import {formatInline} from './inline-format.js';
import {formatRich,isRich,project,opening,close} from './rich.js';
import {editList} from './lists.js';
import {makeTable,serializeTable} from './model.js';

const lists=new Set(['toggle','task','bullet','number','enter','shift','break','space']);
function edit(old,from,to,action,labels) {
  if(lists.has(action)){
    const next=editList(old,from,to,action);
    if(next&&['enter','shift','break'].includes(action)&&next.value[from]==='\n'){
      const insert=next.value.slice(from,next.start);
      const split=balance(old,from,to,insert);
      if(split)return split;
    }
    return next;
  }
  if(isRich(action))return formatRich(old,from,to,action,labels);
  if(action==='clear'){
    const clean=formatRich(old,from,to,'reset');
    return formatLines(clean.value,clean.start,clean.end,action);
  }
  return formatLines(old,from,to,action)||formatInline(old,from,to,action);
}

// Splitting a styled line must not leave one tag on either side of a break.
// If a deletion crosses a hidden tag boundary, close or reopen just that run.
export function balance(value,from,to,insert) {
  const first=value.slice(0,from).lastIndexOf('\n')+1;
  const nl=value.indexOf('\n',to),last=nl<0?value.length:nl;
  const text=value.slice(first,last);
  if(!text.includes('<span'))return null;
  const a=from-first,b=to-first;
  const runs=project(text).runs;
  const left=runs.find(r=>r.from<a&&a<r.to), right=runs.find(r=>r.from<b&&b<r.to);
  if(!left&&!right)return null;
  if(left===right&&a>=left.start&&b<=left.end&&!insert.includes('\n')&&
      (insert||a!==left.start||b!==left.end))return null;
  let before=value.slice(0,from),after=value.slice(to);
  if(left)before=a<=left.start?value.slice(0,first+left.from):value.slice(0,first+Math.min(left.end,a))+close;
  if(right)after=b>=right.end?value.slice(first+right.to):opening(right.style)+value.slice(first+Math.max(right.start,b));
  const caret=before.length+insert.length;
  return {value:before+insert+after,start:caret,end:caret};
}

function commit(view,action,base,old,next) {
  if(!next)return false;
  if(next.value===old)return true;
  const sel=view.state.selection.main,t=next.value;
  let a=0,b=old.length,y=t.length;
  while(a<b&&a<y&&old[a]===t[a])a++;
  while(b>a&&y>a&&old[b-1]===t[y-1]){b--;y--;}
  const start=base+next.start,end=base+next.end;
  view.dispatch({
    changes:{from:base+a,to:base+b,insert:t.slice(a,y)},
    selection:sel.anchor>sel.head?{anchor:end,head:start}:{anchor:start,head:end},
    userEvent:'dtf.'+action,annotations:isolateHistory.of('full'),scrollIntoView:true
  });
  // A parent editor redraw can collapse the native selection in a focused
  // nested editor before its DOM observer has seen the new formatted range.
  const dom=view.contentDOM, root=dom.ownerDocument;
  const selection=root.getSelection();
  const active=view.state.selection.main;
  if(root.activeElement===dom&&dom.classList.contains('dtf-input')&&
      !active.empty&&selection?.isCollapsed){
    const a=view.domAtPos(active.anchor),b=view.domAtPos(active.head);
    selection.setBaseAndExtent(a.node,a.offset,b.node,b.offset);
  }
  view.focus();
  return true;
}

export function formatView(view,action,cell=false,labels) {
  const {doc,selection,readOnly}=view.state,sel=selection.main;
  if(readOnly||selection.ranges.length!==1||view.composing)return false;
  const base=doc.lineAt(sel.from).from,end=doc.lineAt(sel.to).to;
  const old=doc.sliceString(base,end);
  if(action==='divider'||action.startsWith('table:')){
    if(action!=='divider'&&cell)return false;
    // Inserting a structure never replaces selected text.
    const at=doc.lineAt(sel.to),pos=at.to;
    let block;
    if(action==='divider')block=cell?'<hr>':'***';
    else {
      const [rows,cols]=action.slice(6).split('x').map(Number);
      block=serializeTable(makeTable(rows,cols));
    }
    const gap=cell?'\n':'\n\n';
    const prefix=at.length?gap:!cell&&pos>0&&doc.line(at.number-1).length?'\n':'';
    const insert=prefix+block+gap;
    view.dispatch({changes:{from:pos,insert},selection:{anchor:pos+insert.length},
      annotations:isolateHistory.of('full'),userEvent:'dtf.block',scrollIntoView:true});
    view.focus();return true;
  }
  const next=edit(old,sel.from-base,sel.to-base,action,labels);
  return commit(view,action,base,old,next);
}
