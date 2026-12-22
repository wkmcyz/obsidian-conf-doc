import {tr as t} from './language.js';
import {cellScope} from './shortcuts.js';
import {Menu,Platform} from 'obsidian';
import {mutate,merge,unmerge} from './model.js';
import {matchTask} from './lists.js';
import {openCell,listEdit,replaceCell,restoreCell,atHorizontalEdge} from './cell-editor.js';
import {verticalX,landOnLine} from './vertical.js';
import {add,button,palette,renderCell,clickPosition} from './dom.js';

const directions={ArrowUp:'above',ArrowDown:'row',ArrowLeft:'left',ArrowRight:'col'};
const clamp=(n,max)=>Math.max(0,Math.min(max,n));
const coord=(r,c)=>r+':'+c;
const fromCell=el=>({r:+el.dataset.r,c:+el.dataset.c});
const at=(a,b)=>a.r===b.r && a.c===b.c;
const structural=['row','above','col','left','delrow','delcol'];

export class Grid {
  constructor(doc,plugin,model,host) {
    this.doc=doc;this.plugin=plugin;this.m=model;this.host=host;
    this.root=doc.createElement('div');
    this.root.className='dtf-root';
    this.root.contentEditable='false';
    this.root.tabIndex=0;
    this.root.setAttribute('role','group');
    this.root.setAttribute('aria-label',t("可编辑表格","Editable table"));
    this.a=this.b={r:model.cells.length>1?1:0,c:0};
    this.active=false;
    this.scroll=add(this.root,'div','dtf-scroll');
    this.draw();
    this.listen();
  }
  get rows(){return this.m.cells.length;}
  get cols(){return this.m.align.length;}
  get split(){return !this.multi&&!!this.cell()?.classList.contains('dtf-merged');}
  get multi(){return !at(this.a,this.b);}
  get rect(){
    const {a,b}=this;
    return [Math.min(a.r,b.r),Math.min(a.c,b.c),Math.max(a.r,b.r),Math.max(a.c,b.c)];
  }
  get value(){return this.m.cells[this.a.r][this.a.c];}
  cell(p=this.a){return this.cells.get(coord(p.r,p.c));}
  draw() {
    const x=this.scroll.scrollLeft;
    this.scroll.replaceChildren();
    this.cells=new Map();this.sizes=[];this.colHandles=[];this.rowHandles=[];
    this.table=add(this.scroll,'table','dtf-grid');
    const sized=add(this.table,'colgroup');
    add(sized,'col','dtf-side');
    for(let c=0;c<this.cols;c++)this.sizes.push(add(sized,'col'));
    this.widths(this.m.widths);
    const head=add(this.table,'thead'),top=add(head,'tr','dtf-grips');
    add(top,'th','dtf-gutter');
    for(let c=0;c<this.cols;c++){
      const th=add(top,'th','dtf-gutter');
      th.dataset.c=c;
      this.colHandles.push(th);
      button(th,'moveCol','grip-horizontal',t("拖动列","Move column"),'dtf-move');
      button(th,'insertCol','plus',t("在右侧插入列","Insert column right"),'dtf-insert').dataset.index=c+1;
      const edge=add(th,'div','dtf-sizer');edge.dataset.resize=c;
      edge.title=t("拖动调整列宽，双击恢复自动","Drag to resize. Double-click to reset.");
    }
    const body=add(this.table,'tbody'), covered=new Map();
    this.covered=covered;
    for(const box of this.m.merges)
      for(let r=box.r;r<box.r+box.rs;r++)
        for(let c=box.c;c<box.c+box.cs;c++)covered.set(coord(r,c),box);
    for(let r=0;r<this.rows;r++){
      const row=add(r?body:head,'tr');
      const side=add(row,'th','dtf-gutter');
      side.dataset.r=r;
      this.rowHandles.push(side);
      if(r)button(side,'moveRow','grip-vertical',t("拖动行","Move row"),'dtf-move');
      button(side,'insertRow','plus',t("在下方插入行","Insert row below"),'dtf-insert').dataset.index=r+1;
      for(let c=0;c<this.cols;c++){
        const id=coord(r,c),box=covered.get(id);
        if(box && (box.r!==r||box.c!==c))continue;
        const el=add(row,r?'td':'th','dtf-cell');
        el.dataset.r=r;el.dataset.c=c;
        if(!r)el.scope='col';
        if(box){el.rowSpan=box.rs;el.colSpan=box.cs;el.classList.add('dtf-merged');}
        if(this.m.colors[id])el.dataset.tint=this.m.colors[id];
        el.style.textAlign=this.m.align[c]||'left';
        this.cells.set(id,el);
        renderCell(el,this.m.cells[r][c]);
        const edge=add(el,'div','dtf-sizer');edge.dataset.resize=c+el.colSpan-1;
        edge.title=t("拖动调整列宽，双击恢复自动","Drag to resize. Double-click to reset.");
      }
    }
    if(!this.cell())this.a=this.b={r:0,c:0};
    this.scroll.scrollLeft=x;
    this.paint();
  }
  widths(sizes) {
    const total=sizes.reduce((n,w)=>n+(w||112),20);
    this.table.style.width=sizes.every(Boolean)?total+'px':'max(100%, '+total+'px)';
    this.sizes.forEach((el,i)=>el.style.width=sizes[i]?sizes[i]+'px':'');
  }
  canDelete(axis) {
    const index=this.a[axis];
    if(index!==this.b[axis] || (axis==='r'?index===0:this.cols===1))return false;
    return !this.m.merges.some(box=>index>=box[axis]&&index<box[axis]+box[axis+'s']);
  }
  previewDelete(axis) {
    for(const el of this.scroll.querySelectorAll('.dtf-delete-target'))el.classList.remove('dtf-delete-target');
    if(!axis || !this.active || !this.canDelete(axis))return;
    for(const el of this.scroll.querySelectorAll('.dtf-cell[data-'+axis+'="'+this.a[axis]+'"]'))
      el.classList.add('dtf-delete-target');
  }
  paint(){
    const [r,c,y,x]=this.rect;
    this.root.classList.toggle('dtf-active',this.active);
    for(const el of this.scroll.querySelectorAll('.dtf-picked,.dtf-cursor'))
      el.classList.remove('dtf-picked','dtf-cursor');
    if(this.active) {
      if(this.multi)for(let i=r;i<=y;i++)for(let j=c;j<=x;j++)
        this.cells.get(coord(i,j))?.classList.add('dtf-picked');
      this.cell()?.classList.add('dtf-cursor');
    }
    this.host.refresh();
  }
  focus(){this.root.focus({preventScroll:true});}
  pick(pos,extend=false,scroll=false) {
    if(!this.cell(pos))return;
    this.finish();
    this.arrowLane=undefined;
    if(!at(pos,this.a))this.lastCaret=undefined;
    if(!extend)this.a=pos;
    this.b=pos;
    this.active=true;
    this.focus();this.paint();
    if(scroll)this.cell(pos).scrollIntoView({block:'nearest',inline:'nearest'});
  }
  commit(next,type) {
    if(this.dead || !this.host.save(next,type))return false;
    this.m=next;return true;
  }
  text(value,type='type') {
    if(value===this.value)return true;
    const cells=this.m.cells.slice();
    const {r,c}=this.a;
    cells[r]=cells[r].slice();cells[r][c]=value;
    if(!this.commit({...this.m,cells},type))return false;
    this.host.refresh();
    return true;
  }
  write() {
    const view=this.input;
    if(!view||this.composing||this.dead)return;
    const value=view.state.doc.toString();
    if(!this.text(value)){
      // Never dispatch recursively inside an EditorView update listener.
      queueMicrotask(()=>{
        if(this.input===view&&!this.dead&&view.state.doc.toString()===value)restoreCell(view,this.value);
      });
    }
  }
  resizeInput() {
    if(!this.input)return;
    this.input.requestMeasure();
    this.host.measure();
  }
  start(caret) {
    if(this.input||this.multi||this.dead)return;
    this.active=true;
    const el=this.cell();
    for(const line of el.querySelectorAll(".dtf-line"))line.remove();
    this.newSession=true;
    this.input=openCell(this,el,caret);
    this.input.focus();
    this.paint();this.host.measure();
  }
  finish() {
    const view=this.input;
    if(!view)return;
    this.composing=false;
    this.write();
    this.lastCaret=view.state.selection.main.from;
    this.input=null;
    view.destroy();
    const cell=this.cell();
    const edge=cell.querySelector(".dtf-sizer");
    renderCell(cell,this.value);
    if(edge)cell.append(edge);
    this.host.measure();
  }
  list(action){
    if(this.multi||this.composing)return false;
    this.start(this.lastCaret);
    return !!this.input && listEdit(this.input,action);
  }
  check(el) {
    const i=+el.dataset.line,lines=this.value.split('\n'),line=lines[i],task=matchTask(line);
    if(!task)return;
    this.lastCaret=lines.slice(0,i+1).join('\n').length;
    lines[i]=line.slice(0,task.index)+(el.checked?'x':' ')+line.slice(task.index+1);
    if(!this.text(lines.join('\n'),'check'))el.checked=task.checked;
    el.closest('.dtf-line').classList.toggle('dtf-done',el.checked);
  }
  change(fn,pos=this.a,edit=false) {
    if(this.composing)return;
    this.finish();
    const m=structuredClone(this.m);
    if(fn(m)===false){this.host.warn(t("操作会破坏表头、合并区域或超出表格大小限制。","This change would break a header, split a merge or exceed the size limit."));return;}
    if(!this.commit(m,'structure'))return;
    this.lastCaret=undefined;
    this.arrowLane=undefined;
    this.a=this.b={r:clamp(pos.r,this.rows-1),c:clamp(pos.c,this.cols-1)};
    this.active=true;this.draw();
    this.focus();this.cell()?.scrollIntoView({block:'nearest',inline:'nearest'});
    if(edit)this.start();
    this.host.measure();
  }
  structure(op,i,target,edit=false) {
    const index=target??i;
    const p=op.endsWith('Row')?{r:index,c:this.a.c}:{r:this.a.r,c:index};
    if(edit && op==='insertRow')p.c=0;
    this.change(m=>mutate(m,op,i,target),p,edit);
  }
  run(op,btn) {
    if(this.composing||this.dead)return;
    const {r,c}=this.a, [y,x,b,a]=this.rect;
    if(['task','number','bullet','toggle'].includes(op))return this.list(op);
    if(op==='merge'){
      const split=this.split;
      this.change(m=>split?unmerge(m,r,c):merge(m,y,x,b,a),{r:y,c:x});return;
    }
    if(structural.includes(op)){
      const [kind,index]={
        row:['insertRow',r+1],above:['insertRow',Math.max(1,r)],
        col:['insertCol',c+1],left:['insertCol',c],
        delrow:['deleteRow',r],delcol:['deleteCol',c]
      }[op];
      return this.structure(kind,index);
    }
    if(op==='insertRow'||op==='insertCol')return this.structure(op,+btn.dataset.index);
    if(op==='exit'){this.finish();this.host.leave(false);return;}
    if(op==='auto')return this.change(m=>{m.widths.fill(0);});
    if(op==='clear')return this.change(m=>{
      for(let i=y;i<=b;i++)for(let j=x;j<=a;j++)if(this.cell({r:i,c:j}))m.cells[i][j]='';
    });
    if(['color','align','more'].includes(op))this.menu(op,btn||this.cell());
  }
  menu(kind,origin,ev) {
    this.finish();this.focus();
    const menu=new Menu();
    const [y,x,b,a]=this.rect;
    const item=(label,ico,fn,disabled=false)=>menu.addItem(i=>i.setTitle(label).setIcon(ico).setDisabled(disabled).onClick(()=>{
      if(!this.dead && this.root.isConnected)fn();
    }));
    if(kind==='color'){
      for(const [name,label] of Object.entries({'':t("清除底色","Clear background"),...palette})){
        item(label,name?'paint-bucket':'eraser',()=>this.change(m=>{
          for(let r=y;r<=b;r++)for(let c=x;c<=a;c++){
            if(name)m.colors[coord(r,c)]=name;else delete m.colors[coord(r,c)];
          }
        }));
      }
    } else if(kind==='align'){
      for(const [name,label] of [['left',t("左对齐","Align left")],['center',t("居中对齐","Align center")],['right',t("右对齐","Align right")]])
        item(label,'align-'+name,()=>this.change(m=>{for(let c=x;c<=a;c++)m.align[c]=name;}));
    } else {
      const op=(k,label,ico,off)=>item(label,ico,()=>this.run(k),off);
      op('above',t("在上方插行","Insert row above"),'arrow-up',this.a.r===0);
      op('row',t("在下方插行","Insert row below"),'arrow-down');
      op('left',t("在左侧插列","Insert column left"),'arrow-left');op('col',t("在右侧插列","Insert column right"),'arrow-right');
      menu.addSeparator();
      op('auto',t("恢复自动列宽","Reset column widths"),'move-horizontal');
      op('clear',t("清空所选内容","Clear selection"),'eraser');
      op('delrow',t("删除当前行","Delete current row"),'trash-2',!this.canDelete('r'));
      op('delcol',t("删除当前列","Delete current column"),'trash-2',!this.canDelete('c'));
      menu.addSeparator();
      op('exit',t("移到表格下方","Move below table"),'corner-down-left');
    }
    const rect=origin.getBoundingClientRect();
    menu.showAtPosition({x:ev?.clientX??rect.left,y:ev?.clientY??rect.bottom+4});
  }
  tab(back) {
    this.finish();
    let i=this.a.r*this.cols+this.a.c;
    for(;;) {
      i+=back?-1:1;
      if(i<0)return this.host.leave(true);
      if(i>=this.rows*this.cols){
        return this.change(m=>mutate(m,'insertRow',this.rows),{r:this.rows,c:0},this.plugin.prefs.tabEdit);
      }
      const pos={r:Math.floor(i/this.cols),c:i%this.cols};
      if(this.cell(pos)){
        this.pick(pos,false,true);
        if(this.plugin.prefs.tabEdit)this.start();
        return;
      }
    }
  }
  enterFromNote(down,x) {
    const r=down?0:this.rows-1;
    let c=this.colHandles.findIndex(col=>x<col.getBoundingClientRect().right);
    if(c<0)c=this.cols-1;
    this.moveToRow(r,c,down,false,x);
  }
  moveToRow(r,c,down,shift,x) {
    const target=this.covered.get(coord(r,c))??{r,c};
    this.pick({r:target.r,c:target.c},shift,true);
    this.arrowLane={c};
    if(x!=null){
      this.start(down?0:undefined);
      landOnLine(this.input,down,x);
    }
  }
  arrow(key,shift) {
    const vertical=key==='ArrowUp'||key==='ArrowDown';
    const forward=key==='ArrowDown'||key==='ArrowRight';
    const origin=shift?this.b:this.a,cell=this.cell(origin);
    let {r,c}=origin;
    // Remember which row or column we entered a merged cell from.
    if(vertical){
      if(this.arrowLane?.c>=c&&this.arrowLane.c<c+cell.colSpan)c=this.arrowLane.c;
      r+=forward?cell.rowSpan:-1;
      const x=this.input?verticalX(this.input,forward):null;
      if(this.input&&x==null)return false;
      if(r<0||r>=this.rows){
        if(shift||this.multi)return false;
        this.finish();
        this.host.leave(!forward,x??this.colHandles[c].getBoundingClientRect().left);
      }else this.moveToRow(r,c,forward,shift,x);
      return true;
    }
    if(this.arrowLane?.r>=r&&this.arrowLane.r<r+cell.rowSpan)r=this.arrowLane.r;
    c+=forward?cell.colSpan:-1;
    if(c<0||c>=this.cols||this.input&&!atHorizontalEdge(this.input,forward))return false;
    const editing=!!this.input,target=this.covered.get(coord(r,c))??{r,c};
    this.pick({r:target.r,c:target.c},shift,true);
    this.arrowLane={r};
    if(editing)this.start(forward?0:undefined);
    return true;
  }
  // Keep application shortcuts local to the grid for the lifetime of focus.
  enterScope() {
    if(this.dead||this.taskScope)return;
    this.taskScope=cellScope(this);
    this.plugin.app.keymap.pushScope(this.taskScope);
  }
  leaveScope() {
    if(!this.taskScope)return;
    this.plugin.app.keymap.popScope(this.taskScope);
    this.taskScope=null;
  }
  key(ev) {
    ev.stopPropagation();
    if(ev.isComposing || ev.keyCode===229 || this.composing || ev.defaultPrevented)return;
    const {key,shiftKey:shift,altKey:alt}=ev, mod=ev.ctrlKey||ev.metaKey;
    const cmd=key.toLowerCase(),stop=()=>ev.preventDefault();
    if(mod&&alt&&Object.hasOwn(directions,key)){stop();this.run(directions[key]);return;}
    if(Platform.isMacOS&&ev.ctrlKey&&!ev.metaKey&&!alt&&!shift&&cmd==='l'){
      stop();if(!ev.repeat&&!this.multi)this.run('toggle');return;
    }
    if(mod&&key==='Enter'){stop();this.run('exit');return;}
    if(shift && key==='F10'){stop();this.run('more');return;}
    if(mod && !this.input && (cmd==='z'||cmd==='y')){
      stop();this.host.history(shift||cmd==='y');return;
    }
    if(mod||alt)return;
    if(key==='Escape'){
      stop();
      if(this.input){this.finish();this.focus();this.paint();}
      else if(this.multi)this.pick(this.a);
      else this.host.leave(false);
    } else if(key==='Tab'){
      stop();this.tab(shift);
    } else if(Object.hasOwn(directions,key)&&(!this.input||!shift)){
      if(this.arrow(key,shift)||!this.input)stop();
    } else if(this.input){
      if(key==='Enter'){stop();this.list(shift?(this.plugin.prefs.taskOnShift?'shift':'break'):'enter');}
      else if(key===' '&&!shift && this.list('space'))stop();
    } else if(key==='Enter'||key==='F2'){
      stop();this.pick(this.a);this.start();
    } else if(key==='Delete'||key==='Backspace'){stop();this.run('clear');}
    else if(key.length===1 && !this.multi) {
      stop();this.start();replaceCell(this.input,key);
    }
  }
  drag(ev,target) {
    ev.preventDefault();
    this.finish();this.focus();
    const resize=target.hasAttribute('data-resize'),row=target.dataset.op==='moveRow';
    const index=resize?+target.dataset.resize:+target.parentElement.dataset[row?'r':'c'];
    const ids=(row?this.rowHandles:this.colHandles);
    const widths=this.colHandles.map(el=>Math.round(el.getBoundingClientRect().width));
    const current=widths[index];
    let dest=index;
    this.root.classList.add('dtf-drag');
    const move=e=>{
      if(resize){
        widths[index]=Math.max(76,Math.min(1400,Math.round(current+e.clientX-ev.clientX)));
        this.widths(widths);
        this.resizeInput();
      } else {
        const next=ids.findIndex((el,i)=>{
          const rect=el.getBoundingClientRect();
          return !(row&&i===0) && (row?e.clientY>=rect.top&&e.clientY<rect.bottom:e.clientX>=rect.left&&e.clientX<rect.right);
        });
        if(next>=0 && dest!==next){
          ids[dest].classList.remove('dtf-drop');dest=next;
          if(dest!==index)ids[dest].classList.add('dtf-drop');
        }
      }
    };
    const done=e=>{
      this.root.classList.remove('dtf-drag');
      ids[dest]?.classList.remove('dtf-drop');
      target.removeEventListener('pointermove',move);
      target.removeEventListener('lostpointercapture',done);
      target.removeEventListener('pointerup',done);
      if(e.type!=='pointerup'){this.widths(this.m.widths);return;}
      if(resize){
        if(Math.abs(widths[index]-current)>1)this.change(m=>{m.widths=widths;});
        else this.widths(this.m.widths);
      } else if(index!==dest)this.structure(row?'moveRow':'moveCol',index,dest);
    };
    target.setPointerCapture(ev.pointerId);
    target.addEventListener('pointermove',move);
    target.addEventListener('lostpointercapture',done);
    target.addEventListener('pointerup',done);
  }
  listen() {
    const root=this.root;
    root.addEventListener('keydown',e=>{
      // The nested editor processes its own keymap before the outer note.
      if(this.input?.dom.contains(e.target))e.stopPropagation();else this.key(e);
    });
    root.addEventListener('keyup',e=>e.stopPropagation());
    root.addEventListener('copy',e=>{
      e.stopPropagation();
      if(this.input||!this.active||!e.clipboardData)return;
      const [r,c,b,a]=this.rect;
      const field=s=>/[\n\t"]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
      const text=this.multi ? this.m.cells.slice(r,b+1).map(row=>row.slice(c,a+1).map(field).join('\t')).join('\n') : this.value;
      e.clipboardData.setData('text/plain',text);
      e.preventDefault();
    });
    root.addEventListener('paste',e=>{
      e.stopPropagation();
      if(this.input || this.multi || !e.clipboardData || this.composing)return;
      const s=e.clipboardData.getData('text/plain');
      if(!s)return;
      e.preventDefault();
      this.start();replaceCell(this.input,s);
    });
    for(const type of ['mousedown','mouseup','beforeinput','input','compositionstart','compositionend','dragstart'])
      root.addEventListener(type,e=>e.stopPropagation());
    root.addEventListener('pointerdown',ev=>{
      ev.stopPropagation();
      if(ev.button!==0||this.composing)return;
      const el=ev.target,drag=el.closest('.dtf-sizer,.dtf-move');
      if(drag)return this.drag(ev,drag);
      if(el.closest('button')){ev.preventDefault();return;}
      if(this.input?.dom.contains(el)||el.closest('a,input'))return;
      const cell=el.closest('.dtf-cell');
      if(!cell)return;
      ev.preventDefault();
      const pos=fromCell(cell);
      this.pick(pos,ev.shiftKey);
    });
    root.addEventListener('pointermove',ev=>{
      if(ev.buttons!==1||this.input||this.composing||root.classList.contains('dtf-drag'))return;
      const cell=ev.target.closest('.dtf-cell');
      if(!cell||!this.active)return;
      const p=fromCell(cell);
      if(!at(p,this.b)){this.b=p;this.paint();}
    });
    root.addEventListener('click',ev=>{
      ev.stopPropagation();
      const el=ev.target;
      const link=el.closest('a[data-link]');
      if(link){
        ev.preventDefault();
        this.plugin.app.workspace.openLinkText(link.dataset.link,this.plugin.app.workspace.getActiveFile?.()?.path||'',ev.ctrlKey||ev.metaKey);
        return;
      }
      if(this.input?.dom.contains(el)||el.closest('.dtf-sizer,.dtf-move'))return;
      const btn=el.closest('button');
      if(btn){
        ev.preventDefault();
        const op=btn.dataset.op;
        if(btn.disabled)return;
        this.run(op,btn);return;
      }
      const cell=el.closest('.dtf-cell');
      if(!cell)return;
      const p=fromCell(cell);
      if(el.matches('.dtf-box')){
        this.pick(p);this.check(el);return;
      }
      if(this.multi||ev.shiftKey||ev.ctrlKey||ev.metaKey||this.input)return;
      const cursor=clickPosition(this.doc,ev,cell);
      if(!at(p,this.a))this.pick(p);
      this.lastCaret=cursor;
      if(this.plugin.prefs.singleClick || ev.detail>=2)this.start(cursor);
    });
    root.addEventListener('dblclick',ev=>{
      ev.stopPropagation();
      const s=ev.target.closest('.dtf-sizer');
      if(s){ev.preventDefault();this.change(m=>{m.widths[+s.dataset.resize]=0;});}
    });
    root.addEventListener('contextmenu',e=>{
      e.stopPropagation();
      const el=e.target.closest('.dtf-cell');
      if(!el||this.input?.dom.contains(e.target))return;
      e.preventDefault();
      if(!el.classList.contains('dtf-picked'))this.pick(fromCell(el));
      this.menu('more',el,e);
    });
    root.addEventListener('focusout',ev=>{
      if(!root.contains(ev.relatedTarget))this.leaveScope();
      this.blurIfOutside();
    });
    root.addEventListener('focusin',()=>{this.enterScope();this.active=true;this.paint();});
    const Resize=this.doc.defaultView.ResizeObserver;
    if(Resize){
      let width=0;
      this.observer=new Resize(entries=>{
        const w=entries[0]?.contentRect.width;
        if(width!==w){width=w;this.resizeInput();}
      });
      this.observer.observe(this.scroll);
    }
  }
  blurIfOutside(){
    queueMicrotask(()=>{
      const active=this.doc.activeElement;
      if(this.dead||!this.root.isConnected||this.root.contains(active)||this.popup?.contains(active))return;
      this.finish();this.active=false;this.previewDelete();this.paint();
    });
  }
  destroy(){
    this.leaveScope();
    this.observer?.disconnect();
    this.dead=true;this.host.refresh();
    this.input?.destroy();this.input=null;
  }
}
