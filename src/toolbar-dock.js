import {setIcon} from 'obsidian';
import {tr as t} from './language.js';

// A Markdown pane owns its header. Never use the active leaf: other panes,
// embeds and pop-out windows have independent editors and selections.
function markdownPane(editor){
  const source=editor.closest('.markdown-source-view');
  const content=source?.closest('.view-content');
  const pane=content?.parentElement;
  if(!pane?.matches('.workspace-leaf-content[data-type="markdown"]')||
    source!==content.querySelector(':scope > .markdown-source-view')||
    editor!==source.querySelector('.cm-editor'))return null;
  return pane;
}

export class ToolbarDock {
  constructor(view,bar,schedule){
    this.view=view;
    this.bar=bar;
    this.strip=bar.querySelector('.dtf-actions');
    const win=bar.ownerDocument.defaultView;
    this.resize=new win.ResizeObserver(schedule);
    this.mutations=new win.MutationObserver(schedule);
    this.resize.observe(view.dom);
    this.resize.observe(bar);
    this.home();
    const arrow=(direction,label)=>{
      const b=bar.ownerDocument.createElement('button');
      b.type='button';b.tabIndex=-1;b.className='dtf-pan';
      b.setAttribute('aria-label',label);b.title=label;
      setIcon(b,direction<0?'chevron-left':'chevron-right');
      b.onclick=()=>this.strip.scrollBy({left:direction*Math.max(40,this.strip.clientWidth-48)});
      return b;
    };
    this.left=arrow(-1,t('向左滚动格式栏','Scroll toolbar left'));
    this.right=arrow(1,t('向右滚动格式栏','Scroll toolbar right'));
    bar.prepend(this.left);bar.append(this.right);
    this.strip.onscroll=()=>this.edges();
    this.strip.onwheel=ev=>{
      if(!this.docked||!ev.deltaY||ev.deltaX||ev.ctrlKey||ev.metaKey)return;
      const before=this.strip.scrollLeft;
      this.strip.scrollLeft+=ev.deltaY*(ev.deltaMode===1?20:1);
      if(before!==this.strip.scrollLeft)ev.preventDefault();
    };
  }
  home(){
    const {dom,scrollDOM}=this.view;
    dom.insertBefore(this.bar,scrollDOM.parentElement===dom?scrollDOM:dom.firstChild);
  }
  observe(pane,header){
    if(this.pane===pane&&this.header===header)return;
    this.mutations.disconnect();
    if(this.header)this.resize.unobserve(this.header);
    this.pane=pane;this.header=header;
    if(pane)this.mutations.observe(pane,{childList:true});
    if(header){
      this.resize.observe(header);
      this.mutations.observe(header,{childList:true});
    }
  }
  update(enabled){
    const {dom}=this.view;
    const pane=enabled&&dom.isConnected?markdownPane(dom):null;
    const header=pane?.querySelector(':scope > .view-header');
    this.observe(pane,header);
    const actions=header?.querySelector(':scope > .view-actions');
    const available=actions&&dom.getClientRects().length&&header.clientHeight>=30&&
      header.clientWidth>=320&&header.checkVisibility({visibilityProperty:true})&&
      header.querySelector(':scope > .view-header-title-container')&&
      !Array.from(header.children).some(el=>el!==this.bar&&el.classList.contains('dtf-fixed'));
    const target=available?header:null;
    if(this.docked!==target||this.bar.parentElement!==(target||dom)){
      this.detach();
      if(target){
        this.docked=target;
        target.classList.add('dtf-has-toolbar');
        target.insertBefore(this.bar,actions);
      }else if(this.bar.parentElement!==dom)this.home();
      this.strip.scrollLeft=0;
    }
    if(target){
      // Check the full width, including space currently used by the arrows,
      // so resizing wider always removes them as soon as every tool fits.
      this.bar.classList.toggle('dtf-overflow',this.strip.scrollWidth>this.bar.clientWidth+1);
      this.edges();
    }
  }
  edges(){
    const x=this.strip.scrollLeft,max=this.strip.scrollWidth-this.strip.clientWidth;
    this.left.disabled=x<=0;
    this.right.disabled=x>=max-1;
  }
  detach(){
    this.docked?.classList.remove('dtf-has-toolbar');
    this.docked=null;
    this.bar.classList.remove('dtf-overflow');
  }
  destroy(){
    this.resize.disconnect();this.mutations.disconnect();
    this.detach();
  }
}
