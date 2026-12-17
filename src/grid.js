import {tr as t,keys} from './language.js';
import {cellScope} from './shortcuts.js';
import {Menu,Platform} from 'obsidian';
import {mutate,merge,unmerge} from './model.js';
import {lineLead,matchTask} from './lists.js';
import {openCell,listEdit,replaceCell,restoreCell} from './cell-editor.js';
import {add,icon,button,palette,renderCell,clickPosition} from './dom.js';

const tools=[
  ['task','list-checks',keys(t("添加或移除待办 · ⌘L 切换完成状态","Add or remove task · ⌘L to toggle completion")),t("待办","Task")],
  ['bullet','list',t("无序列表","Bullet list")],['number','list-ordered',t("有序列表","Numbered list")],null,
  ['row','rows-3',keys(t("在下方插行 · ⌘⌥↓","Insert row below · ⌘⌥↓")),t("加行","Add row")],['col','columns-3',keys(t("在右侧插列 · ⌘⌥→","Insert column right · ⌘⌥→")),t("加列","Add column")],null,
  ['delrow','rows-3',t("删除本行","Delete row"),t("删除本行","Delete row")],['delcol','columns-3',t("删除本列","Delete column"),t("删除本列","Delete column")],null,
  ['merge','combine',t("合并选区","Merge cells")],['color','paint-bucket',t("单元格底色","Cell background")],
  ['align','align-left',t("列对齐","Column alignment")],['more','ellipsis',t("更多操作 · Shift + F10","More actions · Shift + F10")]
];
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
    const header=add(this.root,'div','dtf-head');
    this.tools=add(header,'div','dtf-tools');
    this.tools.setAttribute('role','toolbar');this.tools.setAttribute('aria-label',t("表格操作","Table actions"));
    this.buttons={};
    for(const tool of tools){
      if(!tool){add(this.tools,'i');continue;}
      const [id,img,title,text]=tool;
      this.buttons[id]=button(this.tools,id,img,title,'dtf-btn',text);
    }
    this.counter=add(header,'div','dtf-count');
    this.scroll=add(this.root,'div','dtf-scroll');
    this.draw();
    this.listen();
  }
  get rows(){return this.m.cells.length;}
  get cols(){return this.m.align.length;}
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
    this.paint();this.progress();
  }
  widths(sizes) {
    const total=sizes.reduce((n,w)=>n+(w||112),20);
    this.table.style.width=sizes.every(Boolean)?total+'px':'max(100%, '+total+'px)';
    this.sizes.forEach((el,i)=>el.style.width=sizes[i]?sizes[i]+'px':'');
  }
  progress() {
    let count=0,done=0;
    for(const row of this.m.cells)for(const value of row){
      if(!value.includes('['))continue;
      for(const line of value.split('\n')){const t=matchTask(line);if(t){count++;if(t.checked)done++;}}
    }
    this.counter.hidden=!count;
    this.counter.textContent=done+' / '+count+t(" 完成"," done");
    this.counter.style.setProperty('--ratio',(count?done/count*100:0)+'%');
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
    this.tools.hidden=!this.plugin.prefs.toolbar;
    for(const el of this.scroll.querySelectorAll('.dtf-picked,.dtf-cursor'))
      el.classList.remove('dtf-picked','dtf-cursor');
    if(this.active) {
      if(this.multi)for(let i=r;i<=y;i++)for(let j=c;j<=x;j++)
        this.cells.get(coord(i,j))?.classList.add('dtf-picked');
      this.cell()?.classList.add('dtf-cursor');
    }
    const merged=this.cell()?.classList.contains('dtf-merged')&&!this.multi;
    const btn=this.buttons.merge;
    if(this.split!==merged){
      icon(btn,merged?'split':'combine',merged?t("拆分单元格","Split cell"):t("合并选区","Merge cells"));
      this.split=merged;
    }
    btn.disabled=!merged && !this.multi;
    this.buttons.delrow.disabled=!this.active||!this.canDelete('r');
    this.buttons.delcol.disabled=!this.active||!this.canDelete('c');
    for(const id of ['task','bullet','number'])this.buttons[id].disabled=this.multi;
    this.listButtons();this.host.refresh();
  }
  listButtons() {
    const state=this.input?.state;
    const line=state?state.doc.lineAt(state.selection.main.head).text:this.value.split("\n")[0];
    const t=!!matchTask(line),body=line.slice(lineLead(line).length);
    for(const [id,on] of [['task',t],['bullet',!t&&/^[-+*]\s/.test(body)],['number',/^\d+[.)]\s/.test(body)]])
      this.buttons[id].setAttribute('aria-pressed',String(this.active&&!this.multi&&on));
  }
  focus(){this.root.focus({preventScroll:true});}
  pick(pos,extend=false,scroll=false) {
    if(!this.cell(pos))return;
    this.finish();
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
    this.progress();this.listButtons();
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
    } else if(this.input){
      if(key==='Enter'){stop();this.list(shift?(this.plugin.prefs.taskOnShift?'shift':'break'):'enter');}
      else if(key===' '&&!shift && this.list('space'))stop();
    } else if(key==='Enter'||key==='F2'){
      stop();this.pick(this.a);this.start();
    } else if(Object.hasOwn(directions,key)){
      stop();
      const origin=shift?this.b:this.a;
      let {r,c}=origin;
      const dy=+(key==='ArrowDown')-(key==='ArrowUp'),dx=+(key==='ArrowRight')-(key==='ArrowLeft');
      do {r+=dy;c+=dx;}while(r>=0&&r<this.rows&&c>=0&&c<this.cols&&!this.cell({r,c}));
      this.pick({r,c},shift,true);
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
    for(const [op,axis] of [['delrow','r'],['delcol','c']]){
      const btn=this.buttons[op];
      btn.addEventListener('pointerenter',()=>this.previewDelete(axis));
      btn.addEventListener('pointerleave',()=>this.previewDelete());
    }
    root.addEventListener('keydown',e=>{
      // The nested editor processes its own keymap before the outer note.
      if(this.input?.dom.contains(e.target))e.stopPropagation();else this.key(e);
    });
    root.addEventListener('keyup',e=>{e.stopPropagation();if(this.input)this.listButtons();});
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
        if(btn.disabled || ((op==='delrow'||op==='delcol') && ev.detail>1))return;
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
    this.dead=true;
    this.input?.destroy();this.input=null;
  }
}
