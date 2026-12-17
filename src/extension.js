import {tr as t} from './language.js';
import {undo,redo,isolateHistory} from "@codemirror/commands";
import {editorLivePreviewField, Notice} from 'obsidian';
import {Annotation, StateField, Prec} from '@codemirror/state';
import {Decoration, EditorView, WidgetType} from '@codemirror/view';
import {findTables, serializeTable, parseTable} from './model.js';
import {Grid} from './grid.js';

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
        leave: (before)=>leave(view,id,before),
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
      EditorView.atomicRanges.of(view=>view.state.field(f).decos)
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
  function leave(view,id,before) {
    const e=locate(view,id);
    if(!e)return;
    const edge=before?e.from:e.to, len=view.state.doc.length;
    const add=before?edge===0:edge===len;
    const pos=before?(add?0:edge-1):edge+1;
    view.dispatch({changes:add?{from:edge,insert:'\n'}:undefined,selection:{anchor:pos},scrollIntoView:true});
    view.focus();
  }
  return field;
}
