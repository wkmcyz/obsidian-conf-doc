import rows from '../dist/emoji-catalog.json';
import {isolateHistory} from '@codemirror/commands';
import {add} from './dom.js';
import {place} from './tools-ui.js';
import {tr as t} from './language.js';
import {emojiRange,makeCatalog} from './emoji.js';

let search,serial=0;

// Only start on a freshly typed colon. Never reopen a dismissed suggestion
// just because the cursor moved or an undo restored a shortcode.
export function trackTrigger(update,previous){
  const {view,state,transactions,changes}=update;
  if(!update.docChanged)return previous?.view===view&&previous.sel.eq(state.selection)?previous:null;
  if(!transactions.some(tr=>tr.isUserEvent('input.type')||tr.isUserEvent('delete')))return null;
  return triggerAt(view,state,from=>{
    if(previous?.view===view&&previous.from===from&&previous.doc===update.startState.doc)return true;
    let typed=false;
    changes.iterChanges((_a,_b,start,end)=>{if(start<=from&&from<end)typed=true;});
    return typed;
  });
}

export function triggerAt(view,{doc,selection:sel},accept){
  if(!sel.main.empty||sel.ranges.length!==1)return null;
  // Don't scan a whole paragraph on normal keystrokes outside a query.
  const head=sel.main.head;
  if(!doc.sliceString(Math.max(0,head-49),head).includes(':'))return null;
  const line=doc.lineAt(head);
  const range=emojiRange(line.text,head-line.from);
  if(!range)return null;
  const from=range.from+line.from;
  if(!accept(from))return null;
  return {view,doc,sel,from,to:head,query:range.query};
}

export function insertEmoji(menu,glyph){
  const {view,from,to}=menu;
  view.dispatch({changes:{from,to,insert:glyph},selection:{anchor:from+glyph.length},
    annotations:isolateHistory.of('full'),userEvent:'input.emoji',scrollIntoView:true});
  return view.state.doc!==menu.doc;
}

export class EmojiPicker {
  constructor(root,recent,query){
    search??=makeCatalog(rows);
    this.root=root;
    this.win=root.ownerDocument.defaultView;
    this.recent=recent;
    root.replaceChildren();root.dataset.kind='emoji';
    const label=t('插入表情','Insert emoji');
    root.setAttribute('role','dialog');root.setAttribute('aria-label',label);
    if(query===undefined){
      this.input=add(root,'input','dtf-emoji-search');
      this.input.type='text';this.input.autocomplete='off';this.input.spellcheck=false;
      this.input.placeholder=t('搜索表情，支持中文和英文','Search emoji in English or Chinese');
      this.input.setAttribute('aria-label',this.input.placeholder);
      this.input.oninput=()=>this.render(this.input.value);
    }
    const heading=add(root,'div','dtf-emoji-heading');
    this.title=add(heading,'span','dtf-pop-title');
    add(heading,'span','dtf-emoji-keys',t('↵ 插入　Esc 关闭','↵ Insert　Esc Close'));
    this.list=add(root,'div','dtf-emoji-list');
    this.list.id='dtf-emoji-'+(++serial);this.list.role='listbox';
    this.list.setAttribute('aria-label',label);
    if(this.input){
      this.input.role='combobox';
      this.input.setAttribute('aria-controls',this.list.id);
      this.input.setAttribute('aria-expanded','true');
    }
    this.tip=add(root,'div','dtf-emoji-tip');
    this.tip.role='tooltip';this.tip.hidden=true;
    this.preview=add(this.tip,'span','dtf-emoji-preview');
    const caption=add(this.tip,'span','dtf-emoji-caption');
    this.name=add(caption,'span','dtf-emoji-name');
    this.code=add(caption,'span','dtf-emoji-code');
    this.list.onscroll=()=>{
      const el=this.list;
      if(el.scrollTop+el.clientHeight>=el.scrollHeight-80)this.more();
      this.positionTip();
    };
    this.render(query||'');
  }
  render(query){
    this.items=search(query,this.recent);
    this.title.textContent=!this.items.length?t('未找到表情','No emoji found'):
      query?t('搜索结果','Results'):this.recent.length?t('最近使用 · 常用表情','Recent · Popular'):t('常用表情','Popular');
    this.index=-1;this.reserve=0;
    this.list.replaceChildren();
    this.list.scrollTop=0;
    this.input?.removeAttribute('aria-activedescendant');
    this.tip.hidden=true;
    this.more();this.select(0);
    if(!this.items.length&&this.anchor)this.place(this.anchor,this.pane);
  }
  more(){
    const start=this.list.childElementCount;
    for(let i=start;i<Math.min(this.items.length,start+64);i++){
      const {glyph,zh,en,code}=this.items[i];
      const b=add(this.list,'button','dtf-emoji-option');
      b.id=this.list.id+'-'+i;b.type='button';b.tabIndex=-1;b.role='option';
      b.dataset.action='emoji-pick';b.dataset.index=i;
      b.setAttribute('aria-selected','false');
      b.setAttribute('aria-label',t(zh,en)+' · :'+code+':');
      b.setAttribute('aria-posinset',String(i+1));
      b.setAttribute('aria-setsize',String(this.items.length));
      b.onpointermove=ev=>{if(ev.pointerType!=='touch')this.select(i);};
      add(b,'span','dtf-emoji-icon',glyph);
    }
  }
  select(i){
    if(i===this.index||!this.items[i])return;
    const children=this.list.children;
    if(i>=children.length)this.more();
    children[this.index]?.setAttribute('aria-selected','false');
    this.index=i;
    children[i].setAttribute('aria-selected','true');
    this.input?.setAttribute('aria-activedescendant',children[i].id);
    const {glyph,zh,en,code}=this.items[i];
    this.preview.textContent=glyph;
    this.name.textContent=t(zh,en);
    this.code.textContent=':'+code+':';
    if(this.anchor)this.place(this.anchor,this.pane);
  }
  move(key){
    const {list,index,items}=this;
    if(!items.length)return;
    // Use the rendered tracks so narrow windows and scrollbars cannot
    // throw vertical movement out of sync with the visible columns.
    const columns=this.win.getComputedStyle(list).gridTemplateColumns.split(' ').length;
    const last=items.length-1;
    let next=index;
    if(key==='ArrowLeft')next=Math.max(0,index-1);
    if(key==='ArrowRight')next=Math.min(last,index+1);
    if(key==='ArrowUp'&&index>=columns)next-=columns;
    if(key==='ArrowDown'&&Math.floor(index/columns)<Math.floor(last/columns))
      next=Math.min(last,index+columns);
    this.select(next);
    // Scroll only the results. Scrolling the document would move the caret.
    const item=list.children[next],top=item.offsetTop,bottom=top+item.offsetHeight;
    if(top<list.scrollTop)list.scrollTop=top;
    else if(bottom>list.scrollTop+list.clientHeight)list.scrollTop=bottom-list.clientHeight;
    this.positionTip();
  }
  place(rect,pane){
    this.anchor=rect;this.pane=pane;
    const above=rect.top,below=this.win.innerHeight-rect.bottom;
    this.root.hidden=false;
    this.tip.hidden=this.index<0;
    // When the short side of the caret can't hold a tip, leave room on
    // the grid side. Don't grow back and forth as names change length.
    const needed=this.tip.offsetHeight+12;
    if(Math.min(above,below)<needed)this.reserve=Math.max(this.reserve,needed);
    const header=this.root.offsetHeight-this.list.offsetHeight;
    const room=Math.max(above,below)-header-this.reserve-16;
    this.list.style.setProperty('--dtf-grid-room',Math.max(36,room)+'px');
    place(this.root,rect,this.win,{pane});
    this.positionTip();
  }
  positionTip(){
    const {list,index,tip,anchor,root,win}=this;
    if(!anchor||root.hidden||!root.isConnected||index<0)return;
    const option=list.children[index].getBoundingClientRect(),grid=list.getBoundingClientRect();
    const cy=(option.top+option.bottom)/2;
    if(cy<grid.top||cy>grid.bottom){tip.hidden=true;return;}
    // Keep the entire grid clickable. Point to the selected column from
    // the nearer edge, flipping when space or the typing position requires it.
    tip.hidden=false;
    const box=root.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
    const cx=(option.left+option.right)/2;
    let x=Math.max(box.left,Math.min(cx-w/2,box.right-w));
    if(x<=anchor.right+3&&cx>anchor.right+20&&anchor.right+8+w<box.right)x=anchor.right+8;
    let up=box.top-h-9,down=box.bottom+9;
    if(x<=anchor.right+3&&x+w>=anchor.left-3){
      if(up<anchor.bottom&&up+h>anchor.top-3)up=anchor.top-h-6;
      if(down<anchor.bottom+3&&down+h>anchor.top)down=anchor.bottom+6;
    }
    const above=up>=5&&(cy<=(grid.top+grid.bottom)/2||down+h>win.innerHeight-5);
    tip.classList.toggle('dtf-above',above);
    tip.style.left=x+'px';
    tip.style.top=Math.max(5,Math.min(win.innerHeight-h-5,above?up:down))+'px';
    tip.style.setProperty('--dtf-pointer',Math.max(12,Math.min(w-12,cx-x))+'px');
  }
}
