import {tr as t} from './language.js';
import {EditorSelection,EditorState,Text,StateField,Prec,Transaction} from '@codemirror/state';
import {Decoration,EditorView,WidgetType,keymap} from '@codemirror/view';
import {history,historyKeymap,isolateHistory,undo,redo,standardKeymap} from '@codemirror/commands';
import {matchTask} from './lists.js';
import {inlineTokens} from './inline.js';
import {formatView} from './format.js';
import {guardRich,decorateRich} from './rich-display.js';
import {lineParts,lineClasses} from './line-format.js';

// Each open cell owns a single editor. Its document is still ordinary Markdown.
// Only the marker is replaced, so typing, selecting and undoing use real offsets.
class Checkbox extends WidgetType {
  constructor(line,task) {super();this.line=line;this.checked=task.checked;this.label=task.text;}
  eq(other){return this.line===other.line&&this.checked===other.checked&&this.label===other.label;}
  updateDOM(box) {
    box.checked=this.checked;
    box.dataset.line=this.line-1;
    box.setAttribute('aria-label',this.label||t("待办","Task"));
    return true;
  }
  toDOM(view) {
    const box=view.dom.ownerDocument.createElement('input');
    box.type='checkbox';box.tabIndex=-1;box.className='dtf-box';
    this.updateDOM(box);
    for(const name of ['pointerdown','mousedown'])box.addEventListener(name,ev=>{
      ev.preventDefault();ev.stopPropagation();
    });
    box.addEventListener('click',ev=>{
      ev.stopPropagation();
      if(view.compositionStarted||!box.isConnected){ev.preventDefault();return;}
      const line=view.state.doc.line(Number(box.dataset.line)+1),task=matchTask(line.text);
      if(!task){ev.preventDefault();return;}
      const from=line.from+task.index;
      view.dispatch({
        changes:{from,to:from+1,insert:task.checked?' ':'x'},
        selection:view.state.selection,
        userEvent:'dtf.checkbox',annotations:isolateHistory.of('full')
      });
      view.focus();
    });
    return box;
  }
  ignoreEvent(){return true;}
}
class Bullet extends WidgetType {
  eq(){return true;}
  toDOM(view){
    const el=view.dom.ownerDocument.createElement('span');
    el.textContent='•';el.className='dtf-bullet';return el;
  }
}
const bullet=new Bullet();
const concealed=Decoration.replace({inclusive:false});
const syntax=Decoration.mark({class:'dtf-syntax'});

function decorate(state) {
  const {doc,selection}=state, ranges=[], atomic=[];
  const head=selection.main.head;
  for(let i=1;i<=doc.lines;i++){
    const line=doc.line(i), {text,from}=line, task=matchTask(text);
    if(text==='<hr>'){
      ranges.push(Decoration.line({class:'dtf-divider'}).range(from));
      atomic.push(concealed.range(from,line.to));
      continue;
    }
    const parts=lineParts(text);
    const classes=lineClasses(parts)+(task?' dtf-live-task'+(task.checked?' dtf-done':''):'');
    if(classes)ranges.push(Decoration.line({class:classes.trim()}).range(from));
    const active=head>=from&&head<=line.to;
    if(task){
      atomic.push(Decoration.replace({widget:new Checkbox(i,task),inclusive:false}).range(from,from+parts.start));
    } else {
      if(parts.quote)ranges.push((active?syntax:concealed).range(from,from+parts.lead.length));
      if(/^[-+*]/.test(parts.list)){
        const pos=from+parts.lead.length;
        atomic.push(Decoration.replace({widget:bullet,inclusive:false}).range(pos,pos+1));
      }
    }
    if(parts.level)ranges.push((active?syntax:concealed).range(from+parts.start,from+parts.body));
    const base=from+parts.body;
    const map=decorateRich(text.slice(parts.body),base,ranges,atomic);
    for(const token of inlineTokens(map.plain)){
      const t={...token,from:map.raw(token.from),start:map.raw(token.start,-1),
        end:map.raw(token.end),to:map.raw(token.to,-1)};
      // Show only the syntax that is actually being edited. Task boxes stay
      // visible even while editing a link or emphasis on the same line.
      const marker=head>base+t.from && head<base+t.to?syntax:concealed;
      const style=t.tag==='a'?{class:'dtf-live-link',attributes:{'data-link':t.link}}:{tagName:t.tag,class:t.cls};
      ranges.push(marker.range(base+t.from,base+t.start),
        Decoration.mark(style).range(base+t.start,base+t.end),
        marker.range(base+t.end,base+t.to));
    }
  }
  return {all:Decoration.set(ranges.concat(atomic),true),atomic:Decoration.set(atomic,true)};
}
const display=StateField.define({
  create:decorate,
  update(prev,tr){
    return tr.docChanged||tr.selection?decorate(tr.state):prev;
  },
  provide:f=>[
    EditorView.decorations.from(f,v=>v.all),
    EditorView.atomicRanges.of(view=>view.state.field(f).atomic)
  ]
});

function firstText(line) {
  const task=matchTask(line.text);
  return task?line.to-task.text.length:line.from;
}
function caretInBody(doc,offset) {
  return Math.max(offset,firstText(doc.lineAt(offset)));
}
const protectMarker=EditorState.transactionFilter.of(tr=>{
  const cursor=tr.newSelection.main;
  if(!cursor.empty||(!tr.docChanged&&!tr.selection))return tr;
  // An existing Markdown table can end in "- [ ]" without the trailing space.
  // Supply the separator with the first typed word, not on focus.
  const old=tr.startState.selection.main;
  if(tr.docChanged && tr.isUserEvent('input') && old.empty && old.head<cursor.head){
    const before=tr.startState.doc.lineAt(old.head);
    if(old.head===before.to && before.text.endsWith(']') && matchTask(before.text)?.text==='' &&
       tr.newDoc.sliceString(before.from,before.to)===before.text &&
       /\S/.test(tr.newDoc.sliceString(before.to,before.to+1))){
      return [tr,{changes:{from:before.to,insert:' '},sequential:true}];
    }
  }
  const pos=caretInBody(tr.newDoc,cursor.head);
  if(pos===cursor.head)return tr;
  return [tr,{selection:EditorSelection.cursor(pos),sequential:true}];
});

export function atHorizontalEdge(view,right) {
  const {doc,selection}=view.state,cur=selection.main;
  if(!cur.empty||selection.ranges.length!==1||view.compositionStarted)return false;
  const edge=right?doc.length:firstText(doc.line(1));
  if(cur.head===edge)return true;
  // A hidden color/status tag takes up source positions but no visible text.
  const from=right?cur.head:edge,to=right?edge:cur.head;
  let hidden=false;
  view.state.field(display).atomic.between(edge,edge,(a,b,mark)=>{
    if(a===from&&b===to&&!mark.spec.widget)hidden=true;
  });
  return hidden;
}

// Leave vertical motion to CodeMirror until the caret reaches a visual edge.
// A single logical line may occupy several rows in a narrow column.
export function verticalGoal(view,down) {
  const {doc,selection}=view.state,cur=selection.main;
  if(!cur.empty||selection.ranges.length!==1||view.compositionStarted)return null;
  const edge=down?doc.length:firstText(doc.line(1));
  if(doc.lineAt(cur.head).number!==(down?doc.lines:1))return null;
  const caret=view.coordsAtPos(cur.head,cur.assoc||(down?1:-1));
  const end=view.coordsAtPos(edge,down?-1:1);
  if(!caret||!end||caret.top>=end.bottom||caret.bottom<=end.top)return null;
  return cur.goalColumn??(caret.left-view.contentDOM.getBoundingClientRect().left);
}

export function landInCell(view,down,goal) {
  const {doc}=view.state,line=doc.line(down?1:doc.lines);
  const edge=view.coordsAtPos(down?firstText(line):line.to,down?1:-1);
  if(!edge)return;
  const rect=view.contentDOM.getBoundingClientRect();
  const x=Math.max(rect.left,Math.min(rect.left+goal,rect.right-1));
  const pos=view.posAtCoords({x,y:(edge.top+edge.bottom)/2},false);
  const head=Math.max(firstText(line),Math.min(pos,line.to));
  const cursor=EditorSelection.cursor(head,down?-1:1,undefined,goal);
  view.dispatch({selection:EditorSelection.create([cursor]),scrollIntoView:true,userEvent:'select'});
}

function prefixKey(ev,view) {
  if(ev.key!=='Backspace'&&ev.key!=='ArrowLeft')return false;
  if(ev.altKey||ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.isComposing||ev.keyCode===229)return false;
  const {doc,selection}=view.state, cursor=selection.main;
  if(!cursor.empty)return false;
  const line=doc.lineAt(cursor.head);
  if(cursor.head===line.from||cursor.head!==firstText(line))return false;
  if(ev.key==='Backspace'){
    view.dispatch({changes:{from:line.from,to:cursor.head},selection:{anchor:line.from},
      userEvent:'delete.backward',annotations:isolateHistory.of('full')});
  } else {
    if(!line.from)return false; // The grid owns Left at the first task.
    view.dispatch({selection:{anchor:line.from-1},scrollIntoView:true});
  }
  return true;
}

// Enter/Tab are owned by Grid, not CodeMirror's paragraph/indent bindings.
const cellKeys=keymap.of([...historyKeymap,...standardKeymap.filter(b=>!b.key?.includes('Enter'))]);
export function openCell(grid,cell,caret) {
  const doc=Text.of(grid.value.split("\n"));
  const anchor=caretInBody(doc,Math.min(caret??doc.length,doc.length));
  const state=EditorState.create({
    doc,selection:{anchor},
    extensions:[
      history(),display,guardRich(),protectMarker,EditorView.lineWrapping,cellKeys,
      EditorView.editorAttributes.of({class:'dtf-source'}),
      EditorView.contentAttributes.of({
        class:'dtf-input',spellcheck:'false','aria-multiline':'true',
        'aria-label':t("第 ","Row ")+(grid.a.r+1)+t(" 行，第 ",", column ")+(grid.a.c+1)+t(' 列','')
      }),
      Prec.highest(EditorView.domEventHandlers({
        keydown(ev,view){
          if(grid.composing||ev.isComposing||ev.keyCode===229||ev.defaultPrevented)return false;
          if(prefixKey(ev,view))return true;
          grid.key(ev);
          return ev.defaultPrevented;
        },
        compositionstart(){grid.composing=true;},
        compositionend(ev,view){
          grid.composing=false;
          queueMicrotask(()=>{if(grid.input===view&&!grid.dead)grid.write();});
        }
      })),
      EditorView.updateListener.of(update=>{
        if(grid.dead||grid.input!==update.view)return;
        if(update.docChanged)grid.write();
        if(update.docChanged||update.selectionSet)grid.host.trackEmoji(update);
        if(update.docChanged||update.selectionSet||update.focusChanged)grid.host.refresh();
        if(update.docChanged||update.geometryChanged)grid.host.measure();
      })
    ]
  });
  return new EditorView({state,parent:cell,root:cell.getRootNode()});
}

export function listEdit(view,action){return formatView(view,action,true);}
export const formatCell=listEdit;
export function insertInCell(view,text,at='head') {
  const pos=view.state.selection.main[at];
  view.dispatch({changes:{from:pos,insert:text},selection:{anchor:pos+text.length},
    userEvent:'input.dtf',annotations:isolateHistory.of('full'),scrollIntoView:true});
}

export function replaceCell(view,text){
  view.dispatch({changes:{from:0,to:view.state.doc.length,insert:text},
    selection:{anchor:text.replace(/\r\n?/g,'\n').length},userEvent:'input.type'});
}
export function restoreCell(view,text) {
  view.dispatch({changes:{from:0,to:view.state.doc.length,insert:text},annotations:Transaction.addToHistory.of(false)});
}
export function cellHistory(view,forward){return (forward?redo:undo)(view);}
