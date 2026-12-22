import {tr as t} from './language.js';
import {undo,redo,isolateHistory} from "@codemirror/commands";
import {editorLivePreviewField, Notice} from 'obsidian';
import {Annotation, StateField, Prec} from '@codemirror/state';
import {Decoration, EditorView, WidgetType} from '@codemirror/view';
import {findTables, serializeTable, parseTable} from './model.js';
import {Grid} from './grid.js';
import {verticalX,verticalCursor,landOnLine} from './vertical.js';

// Widget positions are recomputed from the editor state. Never use a file path
// or the last focused note to write back a table.
const ownChange=Annotation.define();
const hosts=new WeakMap();
export const gridFor=el=>hosts.get(el?.closest?.('.dtf-root'));
export function enabled(state) {
  return !state.readOnly && !!state.field(editorLivePreviewField,false);
}
function warn(text) { new Notice('ConfDoc · '+text, 4200); }

export function tables(plugin) {
  class TableWidget extends WidgetType {
    constructor(entry) {super();this.entry=entry;}
    eq(other) {
      return this.entry.id===other.entry.id && this.entry.raw===other.entry.raw;
    }
    toDOM(view) {
      const {id,model,raw}=this.entry;
      const grid=new Grid(view.dom.ownerDocument, plugin, model, {
        refresh:()=>plugin.bars?.get(view)?.schedule(),
        trackEmoji:update=>plugin.bars?.get(view)?.trackEmoji(update),
        action:id=>plugin.bars?.get(view)?.act(id),
        save: (m,type)=>save(view,id,grid,m,type),
        leave: (before,x)=>leave(view,id,before,x),
        measure: ()=>view.requestMeasure(),
        history:forward=>{
          if((forward?redo:undo)(view) && !grid.root.isConnected)view.focus();
        },
        warn
      });
      grid.id=id;
      grid.raw=raw;
      hosts.set(grid.root,grid);
      return grid.root;
    }
    updateDOM(dom) {
      // Only a successful local transaction may keep a live cell editor. An
      // external edit or undo to this table always gets a fresh controller.
      const grid=hosts.get(dom);
      return !!grid && grid.id===this.entry.id &&
        (grid.pending===this.entry.raw || grid.raw===this.entry.raw);
    }
    ignoreEvent(){return true;}
    destroy(dom){hosts.get(dom)?.destroy();hosts.delete(dom);}
  }
  const empty={entries:[],protected:[],decos:Decoration.none};
  function ranges(entries,len,protectedRanges) {
    return {entries,protected:protectedRanges,decos:Decoration.set(entries.map(e=>Decoration.replace({
      block:true, inclusiveStart:true, inclusiveEnd:e.to<len, widget:new TableWidget(e)
    }).range(e.from,e.to)))};
  }
  function scan(state,old,tr) {
    if (!enabled(state)) return empty;
    const text=state.doc.toString();
    const protectedRanges=[];
    const previous=new Map();
    if (old && tr) for(const e of old.entries) {
      previous.set(tr.changes.mapPos(e.from,1),e);
    }
    const entries=findTables(text,protectedRanges).map(e=>{
      const raw=text.slice(e.from,e.to),prev=previous.get(e.from);
      const id=prev && prev.raw===raw ? prev.id : {};
      return {...e,id,raw};
    });
    return ranges(entries,text.length,protectedRanges);
  }
  const field=StateField.define({
    create:state=>scan(state),
    update(value,tr) {
      if(!enabled(tr.state))return empty;
      if(tr.reconfigured || enabled(tr.startState)!==enabled(tr.state))return scan(tr.state,value,tr);
      if(!tr.docChanged)return value;
      const edit=tr.annotation(ownChange);
      if(edit) {
        const {from,to,raw,id,model}=edit;
        const delta=raw.length-(to-from);
        // A local edit replaces one validated table only. Reuse the other
        // parsed models, even when a change above them shifts their offsets.
        if (tr.newDoc.length===tr.startState.doc.length+delta &&
            tr.newDoc.sliceString(from,from+raw.length)===raw) {
          return ranges(value.entries.map(e=>e.id===id?{from,to:from+raw.length,id,raw,model}:
            e.from>=to?{...e,from:e.from+delta,to:e.to+delta}:e),tr.newDoc.length,value.protected.map(e=>e.from>=to?{from:e.from+delta,to:e.to+delta}:e));
        }
      }
      return scan(tr.state,value,tr);
    },
    provide:f=>[
      Prec.highest(EditorView.decorations.from(f,v=>v.decos)),
      EditorView.atomicRanges.of(view=>view.state.field(f).decos),
      Prec.highest(EditorView.domEventHandlers({keydown:enterFromNote}))
    ]
  });
  function locate(view,id) {
    return view.state.field(field,false)?.entries.find(e=>e.id===id);
  }
  function save(view,id,grid,m,type) {
    const e=locate(view,id);
    if(!e || !enabled(view.state) || !grid.root.isConnected || grid.raw!==e.raw ||
       view.state.doc.sliceString(e.from,e.to)!==e.raw) {
      warn(t("原文已变化，本次编辑未写入。请重新选择单元格。","The note changed. This edit was skipped. Select the cell again."));return false;
    }
    const raw=serializeTable(m);
    if(raw===e.raw)return true;
    const model=parseTable(raw);
    if(!model) {warn(t("当前内容超过表格限制或格式无效，未改动原文。","The table is too large or invalid. The original text is unchanged."));return false;}
    grid.pending=raw;
    try {
      view.dispatch({
        changes:{from:e.from,to:e.to,insert:raw},
        annotations:[
          ownChange.of({...e,raw,model}),
          ...(isolateHistory && (grid.newSession || type!=='type')?[isolateHistory.of('before')]:[])
        ],
        userEvent:type==='type'?'input.type':'dtf.'+type
      });
      if(locate(view,id)?.raw!==raw) {
        warn(t("编辑器未接受这次修改，请检查原文。","The editor rejected the change. Check the original text."));return false;
      }
      grid.raw=raw;grid.newSession=false;
      return true;
    } finally {grid.pending=null;}
  }
  function enter(view,entry,down,x) {
    // Look up the mounted widget in this pane only, including after undo.
    for(const root of view.contentDOM.querySelectorAll('.dtf-root')){
      const grid=hosts.get(root);
      if(grid?.id!==entry.id||grid.dead)continue;
      grid.enterFromNote(down,x);
      return true;
    }
    return false;
  }
  function enterFromNote(ev,view) {
    if((ev.key!=='ArrowDown'&&ev.key!=='ArrowUp')||ev.target!==view.contentDOM||
      ev.shiftKey||ev.altKey||ev.ctrlKey||ev.metaKey||ev.defaultPrevented||
      ev.isComposing||ev.keyCode===229||!enabled(view.state))return false;
    const {state}=view,down=ev.key==='ArrowDown',cur=state.selection.main;
    if(!cur.empty||state.selection.ranges.length!==1||view.compositionStarted)return false;
    const entries=state.field(field).entries;
    if(!entries.length)return false;
    // At the start or end of a newly opened file the note caret can sit
    // directly on a replacement widget, with no adjacent text line.
    const outer=down?entries[0]:entries.at(-1);
    if(down?cur.head===0&&outer.from===0:cur.head===state.doc.length&&outer.to===cur.head)
      return enter(view,outer,down,view.contentDOM.getBoundingClientRect().left);
    const line=state.doc.lineAt(cur.head);
    const entry=entries.find(e=>down?e.from===line.to+1:e.to===line.from-1);
    if(!entry)return false;
    const x=verticalX(view,down,line);
    return x!=null&&enter(view,entry,down,x);
  }
  function leave(view,id,before,x) {
    const e=locate(view,id);
    if(!e)return;
    const edge=before?e.from:e.to, len=view.state.doc.length;
    const add=before?edge===0:edge===len;
    const pos=before?(add?0:edge-1):edge+1;
    if(x==null){
      view.dispatch({changes:add?{from:edge,insert:'\n'}:undefined,selection:{anchor:pos},scrollIntoView:true});
    }else{
      if(add){
        const goal=x-view.contentDOM.getBoundingClientRect().left;
        // At a file boundary provide one editable line, just like explicit exit.
        view.dispatch({changes:{from:edge,insert:'\n'},selection:verticalCursor(pos,!before,goal),
          annotations:isolateHistory.of('full'),scrollIntoView:true});
      }else{
        const next=view.state.field(field).entries.find(t=>before?t.to===pos:t.from===pos);
        if(next&&enter(view,next,!before,x))return;
        landOnLine(view,!before,x,view.state.doc.lineAt(pos));
      }
    }
    view.focus();
  }
  return field;
}
