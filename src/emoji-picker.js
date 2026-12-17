import rows from '../dist/emoji-catalog.json';
import {isolateHistory} from '@codemirror/commands';
import {add} from './dom.js';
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
    this.title=add(root,'div','dtf-pop-title');
    this.list=add(root,'div','dtf-emoji-list');
    this.list.id='dtf-emoji-'+(++serial);this.list.role='listbox';
    this.list.setAttribute('aria-label',label);
    if(this.input){
      this.input.role='combobox';
      this.input.setAttribute('aria-controls',this.list.id);
      this.input.setAttribute('aria-expanded','true');
    }
    this.list.onscroll=()=>{
      const el=this.list;
      if(el.scrollTop+el.clientHeight>=el.scrollHeight-80)this.more();
    };
    this.render(query||'');
  }
  render(query){
    this.items=search(query,this.recent);
    this.title.textContent=!this.items.length?t('未找到表情','No emoji found'):
      query?t('搜索结果','Results'):this.recent.length?t('最近使用 · 常用表情','Recent · Popular'):t('常用表情','Popular');
    this.index=-1;
    this.list.replaceChildren();
    this.list.scrollTop=0;
    this.input?.removeAttribute('aria-activedescendant');
    this.more();this.select(0);
  }
  more(){
    const start=this.list.childElementCount;
    for(let i=start;i<Math.min(this.items.length,start+36);i++){
      const {glyph,zh,en,code}=this.items[i];
      const b=add(this.list,'button','dtf-emoji-option');
      b.id=this.list.id+'-'+i;b.type='button';b.tabIndex=-1;b.role='option';
      b.dataset.action='emoji-pick';b.dataset.index=i;
      b.setAttribute('aria-selected','false');
      b.onpointermove=()=>this.select(i);
      add(b,'span','dtf-emoji-icon',glyph);
      add(b,'span','dtf-emoji-name',t(zh,en));
      add(b,'span','dtf-emoji-code',':'+code+':');
      b.title=t(zh,en)+' · :'+code+':';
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
  }
  move(step){
    if(!this.items.length)return;
    this.select(Math.max(0,Math.min(this.items.length-1,this.index+step)));
    this.list.children[this.index].scrollIntoView({block:'nearest'});
  }
}
