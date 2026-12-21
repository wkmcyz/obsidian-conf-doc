import {tr as t,keys} from './language.js';
import {add,button,icon} from './dom.js';
import {matchTask} from './lists.js';

const tools=[
  ['task','list-checks',keys(t("添加或移除待办 · ⌘L 切换完成状态","Add or remove task · ⌘L to toggle completion")),t("待办","Task")],
  ['bullet','list',t("无序列表","Bullet list")],['number','list-ordered',t("有序列表","Numbered list")],null,
  ['row','rows-3',keys(t("在下方插行 · ⌘⌥↓","Insert row below · ⌘⌥↓")),t("加行","Add row")],['col','columns-3',keys(t("在右侧插列 · ⌘⌥→","Insert column right · ⌘⌥→")),t("加列","Add column")],null,
  ['delrow','rows-3',t("删除本行","Delete row"),t("删除本行","Delete row")],['delcol','columns-3',t("删除本列","Delete column"),t("删除本列","Delete column")],null,
  ['merge','combine',t("合并选区","Merge cells")],['color','paint-bucket',t("单元格底色","Cell background")],
  ['align','align-left',t("列对齐","Column alignment")],['more','ellipsis',t("更多操作 · Shift + F10","More actions · Shift + F10")]
];

function progress(model,counter) {
  let count=0,done=0;
  for(const row of model.cells)for(const value of row){
    if(!value.includes('['))continue;
    for(const line of value.split('\n')){const t=matchTask(line);if(t){count++;if(t.checked)done++;}}
  }
  counter.hidden=!count;
  counter.textContent=done+' / '+count+t(" 完成"," done");
  counter.style.setProperty('--ratio',(count?done/count*100:0)+'%');
}

// One row per editor. Button events must still belong to the same live
// selection that last painted the row, even if a widget was just replaced.
export class TableToolbar {
  constructor(root,view,run){
    this.root=root;this.view=view;
    const header=add(root,'div','dtf-head');
    this.tools=add(header,'div','dtf-tools');
    this.tools.setAttribute('role','toolbar');
    this.tools.setAttribute('aria-label',t("表格操作","Table actions"));
    this.buttons={};
    const lists=add(this.tools,'div','dtf-list-tools');
    this.lists=lists;
    let group=lists;
    for(const tool of tools){
      if(!tool){add(group,'i');group=this.tools;continue;}
      const [id,img,title,text]=tool;
      const b=this.buttons[id]=button(group,id,img,title,'dtf-btn',text);
      if(text)b.classList.add('dtf-labelled');
      b.onclick=ev=>{
        if(!this.grid||b.disabled||((id==='delrow'||id==='delcol')&&ev.detail>1))return;
        if((id==='delrow'||id==='delcol')&&!this.grid.canDelete(id==='delrow'?'r':'c'))return;
        run(this.grid,id,b);
      };
    }
    for(const [op,axis] of [['delrow','r'],['delcol','c']]){
      this.buttons[op].onpointerenter=()=>this.grid?.previewDelete(axis);
      this.buttons[op].onpointerleave=()=>this.grid?.previewDelete();
    }
    this.counter=add(header,'div','dtf-count');
    this.tools.onwheel=ev=>{
      if(!ev.deltaY||ev.deltaX||ev.ctrlKey||ev.metaKey)return;
      const before=this.tools.scrollLeft;
      this.tools.scrollLeft+=ev.deltaY*(ev.deltaMode===1?20:1);
      if(before!==this.tools.scrollLeft)ev.preventDefault();
    };
    const {dom,scrollDOM}=view;
    dom.insertBefore(root,scrollDOM.parentElement===dom?scrollDOM:dom.firstChild);
  }
  visible(show){
    if(this.root.hidden===!show)return;
    // Keep a scrolled note anchored while making room for the extra row.
    const {dom,scrollDOM:scroller}=this.view,top=scroller.scrollTop;
    const padding=()=>parseFloat(scroller.ownerDocument.defaultView.getComputedStyle(scroller).paddingTop);
    const inset=padding(),before=scroller.getBoundingClientRect().top+inset;
    this.root.hidden=!show;
    // Use available space above the note first. Preserve any custom
    // theme padding and restore it when the row disappears.
    this.root.classList.toggle('dtf-inset',show&&inset>1);
    if(show&&inset>1){
      dom.style.setProperty('--dtf-note-top',Math.max(1,inset-this.root.offsetHeight)+'px');
    }else dom.style.removeProperty('--dtf-note-top');
    if(top>0)scroller.scrollTop=top+scroller.getBoundingClientRect().top+padding()-before;
    this.view.requestMeasure();
  }
  update(grid,state={},pinned){
    if(grid!==this.grid){
      this.grid?.previewDelete();
      this.grid=grid;this.model=null;
      this.tools.scrollLeft=0;
    }
    this.visible(!!grid);
    if(!grid)return;
    // The first row already has these controls when formatting is enabled.
    this.lists.hidden=pinned;
    const {buttons}=this;
    if(!pinned)for(const id of ['task','bullet','number']){
      buttons[id].disabled=grid.multi;
      buttons[id].setAttribute('aria-pressed',String(!grid.multi&&!!state[id]));
    }
    const split=grid.split;
    if(this.split!==split){
      icon(buttons.merge,split?'split':'combine',split?t("拆分单元格","Split cell"):t("合并选区","Merge cells"));
      this.split=split;
    }
    buttons.merge.disabled=!split&&!grid.multi;
    buttons.delrow.disabled=!grid.canDelete('r');
    buttons.delcol.disabled=!grid.canDelete('c');
    if(this.model!==grid.m){
      this.model=grid.m;progress(grid.m,this.counter);
    }
  }
  destroy(){
    this.grid?.previewDelete();
    this.view.dom.style.removeProperty('--dtf-note-top');
    this.root.remove();
  }
}
