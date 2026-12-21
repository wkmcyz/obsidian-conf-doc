import {setIcon} from 'obsidian';
import {add} from './dom.js';
import {palette as colors,statuses,englishStatuses,statusClass} from './rich.js';
import {tr as t,chinese} from './language.js';

export const statusLabels=chinese?statuses:englishStatuses;
const colorNames=['Gray','Red','Orange','Yellow','Green','Teal','Blue','Indigo','Purple','Pink'];
const palette=colors.map(([label,value],i)=>[t(label,colorNames[i]),value]);

const tools=[
  ['heading','chevron-down',t("段落样式","Paragraph style")],null,
  ['bold','bold',t("粗体","Bold")],['italic','italic',t("斜体","Italic")],['u','underline',t("下划线","Underline")],['strike','strikethrough',t("删除线","Strikethrough")],null,
  ['fg','type',t("文字颜色","Text color")],['bg','highlighter',t("背景颜色","Background color")],['link','link',t("链接","Link")],['clear','remove-formatting',t("清除格式","Clear formatting")],null,
  ['task','list-checks',t("待办","Task")],['bullet','list',t("无序列表","Bullet list")],['number','list-ordered',t("有序列表","Numbered list")],['quote','text-quote',t("引用","Quote")],null,
  ['table','table',t("插入表格","Insert table")],['divider','minus',t("分隔线","Horizontal rule")],['emoji','smile',t("插入表情","Insert emoji")],['status','tag',t("状态标签","Status")]
];
const mini=new Set(['heading','bold','italic','u','strike','fg','bg','link','clear','emoji','status']);
export const menus=new Set(['heading','fg','bg','table','status','link']);
function btn(parent,action,label,ico,text) {
  const b=add(parent,'button','dtf-action');
  b.type='button';b.tabIndex=-1;b.dataset.action=action;
  b.title=label;b.setAttribute('aria-label',label);
  if(ico)setIcon(b,ico);
  if(text)add(b,'span','',text);
  if(!b.childNodes.length)b.textContent=label.slice(0,2);
  return b;
}
export const colorAction=(id,color)=>id+':'+color+(id==='bg'?'45':'');
export function buildBar(root,small=false){
  root.role='toolbar';
  root.setAttribute('aria-label',small?t("选中文字格式","Selection formatting"):t("文档格式","Document formatting"));
  const box=add(root,'div','dtf-actions');
  let sep=false;
  for(const tool of tools){
    if(!tool){sep=true;continue;}
    const [id,ico,label]=tool;
    if(small&&!mini.has(id))continue;
    if(sep){add(box,'i');sep=false;}
    if(id==='fg'||id==='bg'){
      const group=add(box,'div','dtf-color-group');
      group.setAttribute('role','group');group.setAttribute('aria-label',label);
      const apply=btn(group,id+'-apply',t('应用','Apply ') + label,ico);
      apply.classList.add('dtf-apply-color');
      add(apply,'i','dtf-sample');
      const picker=btn(group,id,t('选择','Choose ') + label,'chevron-down');
      picker.classList.add('dtf-choose-color');
      picker.setAttribute('aria-haspopup','dialog');
      picker.setAttribute('aria-expanded','false');
      continue;
    }
    const b=btn(box,id,label,ico,!small&&id==='status'?t("状态","Status"):'');
    if(id==='heading')b.prepend(add(b,'span','dtf-level',t("正文","Body")));
    if(id==='emoji'){
      b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-expanded','false');
    }
    if(menus.has(id))b.setAttribute('aria-haspopup','true');
  }
}
export function drawBar(root,state,inCell,disabled,prefs) {
  for(const b of root.querySelectorAll('button[data-action]')){
    const id=b.dataset.action;
    b.disabled=disabled||inCell&&id==='table';
    if(id==='table')b.title=inCell?t("格内不支持嵌套表格","Tables cannot be nested"):t("插入表格","Insert table");
    if(id==='heading')b.querySelector('span').textContent=state.level?t("标题 ","Heading ")+state.level:t("正文","Body");
    if(id==='fg'||id==='bg')continue;
    if(id==='fg-apply'||id==='bg-apply'){
      const color=prefs[id.slice(0,2)+'Color'];
      if(b.style.getPropertyValue('--dtf-color')!==color){
        b.style.setProperty('--dtf-color',color);
        const name=palette.find(p=>p[1]===color)?.[0]||color;
        b.title=t('应用','Apply ') + b.parentElement.getAttribute('aria-label')+' · '+name;
        b.setAttribute('aria-label',b.title);
      }
      continue;
    }
    if(!['heading','table','divider','clear','emoji'].includes(id))b.setAttribute('aria-pressed',String(!!state[id]));
  }
}
export function buildMenu(root,id,state,target,prefs){
  root.replaceChildren();root.dataset.kind=id;
  const title=add(root,'div','dtf-pop-title',{heading:t("段落样式","Paragraph style"),fg:t("文字颜色","Text color"),bg:t("背景颜色","Background color"),table:t("插入表格","Insert table"),status:t("状态标签","Status"),link:target?.existing?t("编辑链接","Edit link"):t("插入链接","Insert link")}[id]);
  root.setAttribute('role','dialog');root.setAttribute('aria-label',title.textContent);
  if(id==='heading'){
    for(let i=0;i<=6;i++){
      const label=i?t("标题 ","Heading ")+i:t("正文","Body");
      const b=btn(root,'heading-'+i,label,i?'heading-'+i:'type',label);
      if(state.level===i)setIcon(add(b,'i'),'check');
    }
  }else if(id==='fg'||id==='bg'){
    const selected=prefs[id+'Color'];
    const colors=add(root,'div','dtf-swatches');
    for(const [label,color] of palette){
      const b=btn(colors,colorAction(id,color),label);
      b.replaceChildren();b.style.setProperty('--swatch',color);
      b.setAttribute('aria-pressed',String(selected===color));
      if(selected===color)setIcon(b,'check');
    }
    const custom=add(root,'label','dtf-custom',t("自定义颜色","Custom color"));
    const pick=add(custom,'input');pick.type='color';pick.setAttribute('aria-label',t("自定义颜色","Custom color"));
    pick.value=selected;
    btn(root,id+':',t('清除','Clear ') + title.textContent,'eraser',t('清除','Clear ') + title.textContent);
  }else if(id==='link'){
    if(!target){add(root,'small','',t("请选择一行中的文字，或将光标移到链接内。","Select text on one line or place the cursor inside a link."));return;}
    const form=add(root,'form','dtf-link-form');
    for(const [name,caption,initial] of [['label',t("显示文字","Link text"),target.label],['url',t("网址或笔记路径","URL or note path"),target.url]]){
      const label=add(form,'label','',caption);
      const input=add(label,'input');input.name=name;input.type='text';input.value=initial;
      input.readOnly=name==='label'&&!!initial;
      input.placeholder=name==='label'?t("默认使用链接地址","Use the URL by default"):'https://';
      input.autocomplete='off';
    }
    add(form,'small','dtf-error').hidden=true;
    const row=add(form,'div','dtf-link-buttons');
    if(target.existing)btn(row,'unlink',t("移除链接","Remove link"),null,t("移除链接","Remove link"));
    btn(row,'save-link',t("应用链接","Apply link"),null,t("应用","Apply"));
  }else if(id==='status'){
    const list=add(root,'div','dtf-status-list');
    for(const [key,label] of Object.entries(statusLabels)){
      const b=btn(list,'status:'+key,label,null,label);
      b.firstChild.className=statusClass({status:key});
      b.setAttribute('aria-pressed',String(state.status===key));
    }
    add(root,'small','',t("选中时保留原文，光标处插入状态","Style a selection or insert a status at the cursor."));
    btn(root,'status:',t("移除标签","Remove status"),'eraser',t("移除标签","Remove status"));
  }else if(id==='table'){
    const grid=add(root,'div','dtf-matrix');
    for(let r=1;r<=6;r++)for(let c=1;c<=7;c++){
      const b=btn(grid,'table:'+r+'x'+c,t(r+' 行 '+c+' 列',r+' × '+c));
      b.replaceChildren();b.dataset.r=r;b.dataset.c=c;
      b.onpointerenter=()=>{
        title.textContent=t("插入表格 · ","Insert table · ")+t(r+' 行 × '+c+' 列',r+' × '+c);
        for(const item of grid.children)item.classList.toggle('dtf-on',+item.dataset.r<=r&&+item.dataset.c<=c);
      };
    }
    add(root,'small','',t("首行为表头，可继续添加行列","First row is the header. Add more rows or columns later."));
  }
}

export function place(el,rect,win,{above=false,pane,avoid}={}) {
  el.hidden=false;
  const w=el.offsetWidth,h=el.offsetHeight;
  const x=above?(rect.left+rect.right-w)/2:rect.left;
  const y=(above&&rect.top>h+12+Math.max(0,pane?.top||0)||rect.bottom+h>win.innerHeight-14&&rect.top>h+12)?rect.top-h-7:rect.bottom+7;
  const local=pane&&pane.width>w+12;
  const left=local?Math.max(6,pane.left+6):6;
  const right=local?Math.min(win.innerWidth-6,pane.right-6):win.innerWidth-6;
  let px=Math.max(left,Math.min(right-w,x)),py=Math.max(6,Math.min(win.innerHeight-h-6,y));
  // Keep the swatches next to their button without concealing the text being colored.
  if(avoid&&px<avoid.right&&px+w>avoid.left&&py<avoid.bottom&&py+h>avoid.top){
    if(rect.bottom<=avoid.top&&rect.top>=h+13)py=rect.top-h-7;
    else if(rect.top>=avoid.bottom&&rect.bottom+h+13<=win.innerHeight)py=rect.bottom+7;
    else if(avoid.right+w+7<=right)px=avoid.right+7;
    else if(avoid.left-w-7>=left)px=avoid.left-w-7;
    else if(avoid.bottom+h+13<=win.innerHeight)py=avoid.bottom+7;
  }
  el.style.left=px+'px';el.style.top=py+'px';
}
