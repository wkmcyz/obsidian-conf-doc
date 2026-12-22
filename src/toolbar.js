import {isolateHistory} from '@codemirror/commands';
import {clipboardTable,tableBlock,literalSelection} from './table-paste.js';
import {pasteRange} from './model.js';
import {TableToolbar} from './table-toolbar.js';
import {ToolbarDock} from './toolbar-dock.js';
import {EmojiPicker,insertEmoji,trackTrigger,triggerAt} from './emoji-picker.js';
import {writeLink,linkTarget} from './links.js';
import {Scope,sanitizeHTMLToDom} from 'obsidian';
import {Prec} from '@codemirror/state';
import {Decoration,EditorView,ViewPlugin} from '@codemirror/view';
import {enabled,gridFor} from './extension.js';
import {bindings} from './shortcuts.js';
import {formatView} from './format.js';
import {project} from './rich.js';
import {lineParts} from './line-format.js';
import {matchTask} from './lists.js';
import {inlineTokens} from './inline.js';
import {guardRich,decorateRich} from './rich-display.js';
import {statusLabels,buildBar,drawBar,buildMenu,colorAction,menus,place} from './tools-ui.js';

const emojiKeys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter'];
const bodyActions=/^(?:heading-[0-6]|bold|italic|u|strike|highlight(?:-\w+)?|link|clear|quote|task|toggle|bullet|number|cycle|divider|table|fg|bg|status|emoji)$/;
function blocked(state,field,from,to){
  const meta=state.field(field,false);
  if(!meta||!enabled(state))return true;
  const overlaps=r=>from<=r.to&&to>=r.from;
  return meta.entries.some(overlaps)||meta.protected.some(overlaps);
}
function context(text,pos){
  const p=lineParts(text),map=project(text.slice(p.body)),i=pos-p.body;
  const style=map.runs.find(r=>r.start<=i&&i<=r.end)?.style;
  const result={...style,level:p.level,task:!!matchTask(text),quote:p.quote,
    number:/^\d/.test(p.list),bullet:/^[-*+]/.test(p.list)&&!matchTask(text)};
  const j=map.index(i);
  for(const t of inlineTokens(map.plain)){
    if(j<t.from||j>t.to)continue;
    if(t.strike)result.strike=true;
    if(t.tag==='strong')result.bold=true;
    if(t.tag==='em'||t.cls.includes('dtf-bold-italic'))result.italic=true;
    if(t.kind==='bold-italic')result.bold=result.italic=true;
    else result[t.kind]=true;
    if(t.link)result.link=true;
  }
  return result;
}
function richInViewport(view,field) {
  const ranges=[],atomic=[];
  for(const {from,to} of view.visibleRanges){
    for(let pos=from;pos<=to;){
      const line=view.state.doc.lineAt(pos);
      if((line.text.includes('<span')||line.text.includes('#'))&&!blocked(view.state,field,line.from,line.to)){
        if(line.text.includes('<span'))decorateRich(line.text,line.from,ranges,atomic,{inNote:true});
        const p=lineParts(line.text);
        if(p.list&&p.level){
          ranges.push(Decoration.line({class:'dtf-inline-heading dtf-h'+p.level}).range(line.from));
          const head=view.state.selection.main.head;
          const marker=head>=line.from&&head<=line.to?Decoration.mark({class:'dtf-syntax'}):Decoration.replace({});
          ranges.push(marker.range(line.from+p.start,line.from+p.body));
        }
      }
      pos=line.to+1;
    }
  }
  return {marks:Decoration.set(ranges.concat(atomic),true),hidden:Decoration.set(atomic,true)};
}

// Each Markdown editor owns its own toolbar, shortcuts and selection. A second
// pane, a closed cell, or a replaced note cannot inherit an old menu action.
class Bar {
  constructor(view,plugin,field){
    this.view=view;this.plugin=plugin;this.field=field;
    this.doc=view.dom.ownerDocument;this.win=this.doc.defaultView;
    this.marks=this.hidden=Decoration.none;
    this.sync();
  }
  update(u){
    if(enabled(u.state)!==this.live)this.sync();
    if(!this.live)return;
    if(u.docChanged||u.selectionSet||u.viewportChanged||u.startState.field(this.field,false)!==u.state.field(this.field,false))
      Object.assign(this,richInViewport(this.view,this.field));
    if(u.docChanged||u.selectionSet)this.trackEmoji(u);
    if(u.selectionSet||u.docChanged||u.focusChanged||u.geometryChanged||u.viewportChanged)this.schedule();
  }
  sync(){
    this.live=enabled(this.view.state);
    if(!this.live){this.unmount();return;}
    const {plugin,view,doc}=this;
    plugin.bars.set(view,this);
    Object.assign(this,richInViewport(view,this.field));
    this.events=new this.win.AbortController();
    const listen=(el,name,fn,capture=false)=>el.addEventListener(name,fn,{capture,signal:this.events.signal});
    const root=(cls,parent)=>{
      const el=doc.createElement('div');
      el.className='dtf-ui '+cls;el.hidden=true;
      if(parent)parent.append(el);
      for(const event of ['pointerdown','mousedown'])listen(el,event,e=>{
        if(e.target.tagName!=='INPUT'&&e.target.tagName!=='LABEL')e.preventDefault();
        e.stopPropagation();
      });
      listen(el,'click',e=>{
        e.stopPropagation();
        const b=e.target.closest('button[data-action]');
        if(b&&!b.disabled)this.act(b.dataset.action,b);
      });
      return el;
    };
    this.fixed=root('dtf-fixed');buildBar(this.fixed);
    this.fixed.hidden=!plugin.prefs.pinned;
    this.tableBar=new TableToolbar(root('dtf-tablebar'),view,(grid,op,button)=>{
      if(!this.live||grid!==this.currentGrid()||!plugin.prefs.toolbar)return;
      if(this.menu)this.close(true);
      if(grid===this.currentGrid())grid.run(op,button);
    });
    this.dock=new ToolbarDock(view,this.fixed,this.tableBar.root,()=>this.schedule());
    this.bubble=root('dtf-floating',doc.body);buildBar(this.bubble,true);
    this.pop=root('dtf-pop',doc.body);
    // Form fields own copy, paste, undo and typing while the link dialog
    // is open. No note or cell command should run against a hidden selection.
    listen(this.pop,'focusin',()=>{
      if(this.formScope)return;
      this.formScope=new Scope();
      plugin.app.keymap.pushScope(this.formScope);
    });
    listen(this.pop,'focusout',()=>this.leaveForm());
    listen(this.pop,'keydown',e=>{
      if(e.key==='Enter'&&!e.isComposing&&e.target.matches('.dtf-link-form input')){
        e.preventDefault();this.act('save-link');
      }
    });
    listen(this.pop,'change',e=>{
      if(e.target.type==='color'){
        const id=this.pop.dataset.kind;
        if(this.menu?.action===id&&(id==='fg'||id==='bg'))this.act(colorAction(id,e.target.value));
      }
    });
    // Pinyin pre-edit may contain spaces or apostrophes. Parse it only
    // after composition ends, using the colon that started this query.
    listen(view.dom,'compositionstart',()=>{
      if(this.trigger){this.composingEmoji=this.trigger;this.pop.hidden=true;}
    },true);
    listen(view.dom,'compositionend',()=>{
      const saved=this.composingEmoji;
      if(saved)queueMicrotask(()=>{
        if(this.composingEmoji!==saved||!this.live)return;
        this.composingEmoji=null;
        this.trigger=triggerAt(saved.view,saved.view.state,from=>from===saved.from);
        this.syncEmoji();
      });
      this.schedule();
    },true);
    // Capture before the note and cell editors consume a plain-text paste.
    listen(view.dom,'paste',ev=>this.paste(ev),true);
    listen(view.dom,'focusin',()=>{this.syncScope();this.schedule();});
    listen(view.dom,'focusout',()=>{this.popScope();this.schedule();});
    listen(doc,'focusin',e=>{
      if(!this.owns(e.target)&&!view.dom.contains(e.target))this.hide();
    });
    listen(doc,'pointerdown',e=>{
      if(this.owns(e.target))return;
      this.close();
      this.dragging=view.dom.contains(e.target);
      this.bubble.hidden=true;
    },true);
    for(const name of ['pointerup','pointercancel'])listen(doc,name,()=>{
      if(this.dragging){this.dragging=false;this.schedule();}
    },true);
    listen(doc,'scroll',e=>{
      if(!this.owns(e.target)&&view.dom.contains(e.target)){
        if(!this.menu?.auto)this.close();
        this.schedule();
      }
    },true);
    listen(this.win,'resize',()=>{this.close();this.schedule();});
    listen(doc,'keydown',ev=>{
      const m=this.menu;
      if(!m||!(view.dom.contains(ev.target)||this.owns(ev.target)))return;
      if(ev.isComposing||ev.keyCode===229||m.view.compositionStarted||m.grid?.composing){
        // Keep the editor's Enter/arrow bindings out of candidate selection.
        // Allow the input method itself to perform its default action.
        if(m.picker&&(ev.key==='Escape'||emojiKeys.includes(ev.key)))ev.stopPropagation();
        return;
      }
      if(m.picker&&!ev.ctrlKey&&!ev.altKey&&!ev.metaKey&&!ev.shiftKey){
        if(ev.key==='Tab'){this.close(true);return;}
        if(emojiKeys.includes(ev.key)&&(m.picker.items.length||ev.key==='Enter')){
          if(m.auto&&!this.valid(this.target())){this.close();return;}
          ev.preventDefault();ev.stopPropagation();
          if(ev.key!=='Enter')m.picker.move(ev.key);
          else if(m.picker.items.length)this.act('emoji-pick');
          return;
        }
      }
      if(ev.key==='Escape'){
        ev.preventDefault();ev.stopPropagation();this.close(true);
      }
    },true);
    this.syncScope();this.schedule();
  }
  owns(el){return this.fixed.contains(el)||this.tableBar.root.contains(el)||this.bubble.contains(el)||this.pop.contains(el);}
  popScope(){
    if(this.scope)this.plugin.app.keymap.popScope(this.scope);
    this.scope=null;
  }
  syncScope(){
    if(!this.live||this.doc.activeElement!==this.view.contentDOM){this.popScope();return;}
    if(this.scope)return;
    const {app}=this.plugin,resolve=bindings(app);
    this.scope=new Scope(app.workspace.activeLeaf?.view?.scope??app.scope);
    this.scope.register(null,null,(ev,ctx)=>{
      if(this.doc.activeElement!==this.view.contentDOM||!this.live)return;
      const action=resolve(ev,ctx);
      if(!action||!bodyActions.test(action))return;
      const t=this.target();
      if(!t||t.grid){
        const sel=this.view.state.selection.main;
        if(this.view.state.field(this.field).entries.some(e=>e.to>=sel.from&&e.from<=sel.to))return false;
        return;
      }
      if(ev.defaultPrevented||ev.isComposing||ev.keyCode===229||t.view.composing)return true;
      if(!ev.repeat)this.act(action==='table'?'table:3x3':action);
      return false;
    });
    app.keymap.pushScope(this.scope);
  }
  currentGrid(){
    const active=this.doc.activeElement;
    const grid=this.pop.contains(active)?this.menu?.grid:gridFor(active);
    if(grid?.active&&!grid.dead&&this.view.dom.contains(grid.root))return grid;
    return null;
  }
  target(){
    const active=this.doc.activeElement,grid=gridFor(active);
    if(!this.live||!this.view.dom.isConnected)return null;
    if(grid){
      if(grid.dead||grid.multi||grid.composing||!this.view.dom.contains(grid.root))return null;
      return {view:grid.input,grid};
    }
    if(active!==this.view.contentDOM)return null;
    const {state}=this.view,sel=state.selection.main;
    if(state.selection.ranges.length!==1||blocked(state,this.field,sel.from,sel.to))return null;
    return {view:this.view};
  }
  paste(ev){
    const {view}=this,grid=this.currentGrid();
    if(!ev.clipboardData||ev.defaultPrevented||view.compositionStarted||!enabled(view.state))return;
    const {doc:text,selection}=view.state,sel=selection.main;
    if(grid){
      if(grid.composing||grid.input?.compositionStarted||
        (ev.target!==grid.root&&ev.target!==grid.input?.contentDOM))return;
    }else if(ev.target!==view.contentDOM||!this.target())return;
    const rows=clipboardTable(ev.clipboardData,sanitizeHTMLToDom);
    const editor=grid?grid.input:view;
    if(!rows||editor&&literalSelection(editor.state))return;
    const insert=grid?null:tableBlock(text,sel,rows);
    if(!grid&&!insert)return;
    ev.preventDefault();ev.stopPropagation();
    this.close();
    if(grid){
      const [r,c]=grid.rect;
      grid.change(m=>pasteRange(m,r,c,rows),{r,c});
    }else{
      view.dispatch({changes:{from:sel.from,to:sel.to,insert},selection:{anchor:sel.from+insert.length},
        annotations:isolateHistory.of('full'),userEvent:'input.paste',scrollIntoView:true});
    }
  }
  trackEmoji(update){
    if(!this.live||this.composingEmoji||!this.plugin.prefs.emojiOnColon||this.doc.activeElement!==update.view.contentDOM)return;
    const next=trackTrigger(update,this.trigger);
    if(next===this.trigger||!next&&!this.trigger)return;
    this.trigger=next;
    // CodeMirror disallows layout reads during an update. Finish before the
    // next keystroke, including Enter pressed immediately after the query.
    queueMicrotask(()=>{if(this.live&&this.trigger===next)this.syncEmoji();});
  }
  syncEmoji(){
    if(this.composingEmoji)return;
    const range=this.trigger;
    if(!range||!this.plugin.prefs.emojiOnColon){
      this.trigger=null;
      if(this.menu?.auto)this.close();
      return;
    }
    const t=this.target();
    if(range.view.compositionStarted||gridFor(this.doc.activeElement)?.composing)return;
    if(t?.view!==range.view||t.view.state.doc!==range.doc||!range.sel.eq(t.view.state.selection)){
      this.close();return;
    }
    const rect=t.view.coordsAtPos(range.to);
    if(!rect){this.close();return;}
    if(range.noResults)return;
    if(!this.menu?.auto||!this.valid(t)){
      this.showEmoji(t,null,range);
      if(!this.menu.picker.items.length){this.close();this.trigger={...range,noResults:true};return;}
    }
    this.menu.picker.place(rect,this.view.scrollDOM.getBoundingClientRect());
  }
  showEmoji(t,origin,range){
    const prior=this.menu?.auto?this.trigger:null;
    this.close();
    this.trigger=range;
    const {doc,selection:sel}=t.view.state;
    const {from,to}=range||prior||sel.main;
    const picker=new EmojiPicker(this.pop,this.plugin.prefs.recentEmoji,range?.query);
    this.menu={...t,action:'emoji',doc,sel,origin,from,to,picker,auto:!!range};
    if(t.grid)t.grid.popup=this.pop;
    if(!range){
      if(prior){
        picker.input.value=prior.query;
        picker.render(prior.query);
      }
      origin?.setAttribute('aria-expanded','true');
      const rect=origin?.getBoundingClientRect()||t.view.coordsAtPos(sel.main.head)||t.view.dom.getBoundingClientRect();
      picker.place(rect);
      picker.input.focus({preventScroll:true});
    }
  }
  schedule(){
    if(!this.live||this.frame)return;
    this.frame=this.win.requestAnimationFrame(()=>{this.frame=null;this.refresh();});
  }
  refresh(){
    if(!this.live)return;
    this.fixed.hidden=!this.plugin.prefs.pinned;
    this.dock.update(!this.fixed.hidden&&this.plugin.prefs.toolbarInHeader);
    if(this.trigger||this.menu?.auto)this.syncEmoji();
    // A search or link field temporarily owns focus on behalf of the cell.
    if(this.menu&&this.pop.contains(this.doc.activeElement)&&
      (!this.menu.view.dom.isConnected||this.menu.view.state.doc!==this.menu.doc))this.close();
    const inForm=this.menu&&this.pop.contains(this.doc.activeElement);
    const t=inForm?this.menu:this.target();
    if(this.menu&&!inForm&&!this.valid(t)&&!this.composingEmoji)this.close();
    const sel=t?.view?.state.selection.main;
    const grid=this.currentGrid();
    const line=sel?t.view.state.doc.lineAt(sel.from):null;
    const state=line?context(line.text,sel.from-line.from):
      grid&&!grid.multi?context(grid.value.split('\n')[0],0):{level:0};
    // Do not move the content under an in-progress click or drag.
    if(!this.dragging)this.tableBar.update(this.plugin.prefs.toolbar?grid:null,state,this.plugin.prefs.pinned);
    if(inForm)return;
    if(!this.fixed.hidden)drawBar(this.fixed,state,!!t?.grid,!t,this.plugin.prefs);
    this.bubble.hidden=true;
    if(!t?.grid||!sel||sel.empty||this.dragging||!this.plugin.prefs.floating||t.view.composing)return;
    const a=t.view.coordsAtPos(sel.from,1),b=t.view.coordsAtPos(sel.to,-1);
    if(!a||!b)return;
    const pane=this.view.scrollDOM.getBoundingClientRect();
    if(a.top<pane.top-2||a.bottom>pane.bottom+2||a.top<0||a.top>=this.win.innerHeight)return;
    drawBar(this.bubble,state,true,false,this.plugin.prefs);
    const rect={left:a.left,right:Math.abs(a.top-b.top)<3?b.right:a.right,top:a.top,bottom:Math.min(b.bottom,pane.bottom)};
    place(this.bubble,rect,this.win,{above:true,pane});
  }
  valid(t){
    const prev=this.menu;
    return !!prev&&t?.view===prev.view&&t?.grid===prev.grid&&t?.view?.state.doc===prev.doc&&
      !!t?.view?.state.selection.eq(prev.sel)&&prev.view.dom.isConnected;
  }
  act(action,origin){
    if(this.menu&&this.pop.contains(this.doc.activeElement)){
      if(!this.menu.view.dom.isConnected||this.menu.view.state.doc!==this.menu.doc){this.close();return;}
      this.menu.view.focus();
    }
    const t=this.target();
    if(!t||this.menu&&!this.valid(t)){this.close();return;}
    if(!t.view){t.grid.start(t.grid.lastCaret);t.view=t.grid.input;}
    if(!t.view||t.view.composing)return;
    if(action==='emoji'){
      if(this.menu?.action===action&&!this.menu.auto){this.close(true);return;}
      this.showEmoji(t,origin);return;
    }
    if(action==='emoji-pick'){
      const m=this.menu;
      if(!m?.picker)return;
      const item=m.picker.items[origin?.dataset.index??m.picker.index];
      if(!item)return;
      this.close();
      if(insertEmoji(m,item.glyph))this.plugin.rememberEmoji(item.glyph);
      this.schedule();return;
    }
    if(action==='save-link'||action==='unlink'){
      if(!this.menu?.target)return;
      const form=this.pop.querySelector('form');
      const error=writeLink(t.view,this.menu.target,form.elements.label.value,form.elements.url.value,action==='unlink');
      if(error){
        const el=form.querySelector('small');
        el.textContent=error;el.hidden=false;form.elements.url.focus();return;
      }
      this.close();this.schedule();return;
    }
    if(menus.has(action)&&(action!=='link'||origin)){
      if(this.menu?.action===action){this.close();return;}
      this.close();
      const {doc,selection:sel}=t.view.state;
      const line=doc.lineAt(sel.main.from);
      this.menu={...t,action,doc,sel,origin};
      if(origin?.hasAttribute('aria-expanded'))origin.setAttribute('aria-expanded','true');
      if(t.grid)t.grid.popup=this.pop;
      if(action==='link')this.menu.target=linkTarget(t.view);
      buildMenu(this.pop,action,context(line.text,sel.main.from-line.from),this.menu.target,this.plugin.prefs);
      const anchor=origin?.closest('.dtf-color-group')||origin;
      const rect=anchor?.getBoundingClientRect()||t.view.coordsAtPos(sel.main.head)||t.view.dom.getBoundingClientRect();
      const selection=this.doc.getSelection();
      const avoid=(action==='fg'||action==='bg')&&!sel.main.empty&&selection?.rangeCount&&
        t.view.contentDOM.contains(selection.anchorNode)?selection.getRangeAt(0).getBoundingClientRect():null;
      place(this.pop,rect,this.win,{avoid});
      if(action==='link'){
        const field=this.pop.querySelector('input[name=url]');
        field?.focus({preventScroll:true});field?.select();
      }
      return;
    }
    this.close();
    if(action==='fg-apply'||action==='bg-apply'){
      const id=action.slice(0,2);
      action=colorAction(id,this.plugin.prefs[id+'Color']);
    }else if(/^(?:fg:#[a-f\d]{6}|bg:#[a-f\d]{6}45)$/i.test(action)){
      this.plugin.rememberColor(action.slice(0,2),action.slice(3,10));
      // Choosing a color with only a caret should not recolor the adjacent word.
      if(t.view.state.selection.main.empty)return;
    }
    formatView(t.view,action,!!t.grid,statusLabels);
    this.schedule();
  }
  leaveForm(){
    if(this.formScope)this.plugin.app.keymap.popScope(this.formScope);
    this.formScope=null;
  }
  close(focus=false){
    this.composingEmoji=this.trigger=null;
    this.leaveForm();
    if(this.menu?.grid)this.menu.grid.popup=null;
    const t=this.menu;this.menu=null;
    if(t?.origin?.hasAttribute('aria-expanded'))t.origin.setAttribute('aria-expanded','false');
    if(this.pop)this.pop.hidden=true;
    if(t?.picker)this.pop.replaceChildren();
    if(focus&&t?.view.dom.isConnected)t.view.focus();
    t?.grid?.blurIfOutside();
  }
  hide(){
    this.close();if(this.bubble)this.bubble.hidden=true;
  }
  unmount(){
    this.live=false;this.popScope();this.hide();
    this.dock?.destroy();this.dock=null;
    this.tableBar?.destroy();
    this.events?.abort();if(this.frame)this.win.cancelAnimationFrame(this.frame);
    this.frame=null;this.marks=this.hidden=Decoration.none;
    for(const el of [this.fixed,this.bubble,this.pop])el?.remove();
    this.plugin.bars.delete(this.view);
  }
  destroy(){this.unmount();}
}

export function editorExtension(plugin,field){
  const bar=ViewPlugin.define(view=>new Bar(view,plugin,field),{
    decorations:b=>b.marks,
    provide:p=>EditorView.atomicRanges.of(view=>view.plugin(p)?.hidden||Decoration.none)
  });
  const allowed=(state,a,b)=>!blocked(state,field,a,b);
  const keys=EditorView.domEventHandlers({
    keydown(e,view){
      if(e.target!==view.contentDOM||e.defaultPrevented||e.altKey||e.metaKey||e.ctrlKey||
        e.isComposing||e.keyCode===229||view.composing||!['Enter',' '].includes(e.key))return false;
      const {state}=view,s=state.selection.main;
      if(!allowed(state,s.from,s.to))return false;
      if(e.key===' ')return !e.shiftKey&&formatView(view,'space');
      const text=state.doc.lineAt(s.from).text;
      if(!lineParts(text).list&&!text.includes('<span'))return false;
      return formatView(view,e.shiftKey?(plugin.prefs.taskOnShift?'shift':'break'):'enter');
    }
  });
  return [Prec.highest(bar),guardRich(allowed),Prec.highest(keys)];
}
