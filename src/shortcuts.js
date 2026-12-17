import {tr as t} from './language.js';
import {Menu,Platform,Scope} from 'obsidian';
import {deleteLine,moveLineUp,moveLineDown} from '@codemirror/commands';
import {cellHistory,formatCell,insertInCell} from './cell-editor.js';

const commands={
  'set-heading':'headings',
  'toggle-bold':'bold','toggle-italics':'italic','toggle-strikethrough':'strike',
  'toggle-highlight':'highlight','toggle-code':'code','toggle-comments':'comment',
  'toggle-blockquote':'quote','toggle-inline-math':'math','clear-formatting':'clear',
  'toggle-bullet-list':'bullet','toggle-numbered-list':'number',
  'toggle-checklist-status':'toggle','cycle-list-checklist':'cycle',
  'indent-list':'indent','unindent-list':'outdent',
  'insert-link':'link','insert-wikilink':'wiki','insert-embed':'embed','insert-tag':'tag',
  'delete-paragraph':'deleteLine','swap-line-up':'moveUp','swap-line-down':'moveDown',
  'table-row-before':'above','table-row-after':'row','table-col-before':'left','table-col-after':'col',
  'table-row-delete':'delrow','table-col-delete':'delcol',
  'table-row-up':'rowUp','table-row-down':'rowDown','table-col-left':'colLeft','table-col-right':'colRight',
  'table-col-align-left':'align-left','table-col-align-center':'align-center','table-col-align-right':'align-right',
  'insert-table':'table','insert-callout':'block','insert-codeblock':'block','insert-mathblock':'block',
  'insert-horizontal-rule':'divider','insert-footnote':'block','undo':'undo','redo':'redo'
};
for(let i=0;i<=6;i++)commands['set-heading-'+i]='heading-'+i;
for(const color of ['red','orange','yellow','green','blue','purple'])commands['toggle-highlight-'+color]='highlight-'+color;
const actions=new Map(Object.entries(commands).map(([id,action])=>['editor:'+id,action]));
for(const id of ['insert-current-date','insert-current-time'])actions.set(id,id);
for(const [name,action] of Object.entries({'underline':'u','text-color':'fg','text-background':'bg','status':'status','insert-emoji':'emoji'}))
  actions.set('conf-doc:'+name,action);
const builtins={
  bold:'b',italic:'i',comment:'/',toggle:'l',link:'k',deleteLine:'d',undo:'z',redo:'z'
};
const mac=Platform.isMacOS;
const codeKey=code=>(code||'').replace(/^Key([A-Z])$/,'$1').replace(/^Digit(\d)$/,'$1').toLowerCase();
const mask=mods=>mods.reduce((n,m)=>n|({Mod:mac?1:2,Meta:1,Ctrl:2,Alt:4,Shift:8}[m]||0),0);

// Read bindings when focus enters a table. The desktop app keeps overrides
// (including intentional empty arrays) separate from its default shortcuts.
export function bindings(app) {
  const keys=app.hotkeyManager;
  const explicit=new Map(),defaults=new Map();
  for(const [id,action] of actions){
    const custom=keys?.getHotkeys?.(id);
    const fallback=builtins[action]?[{modifiers:action==='redo'?['Mod','Shift']:['Mod'],key:builtins[action]}]:[];
    const bindings=custom??keys?.getDefaultHotkeys?.(id)??app.commands?.findCommand?.(id)?.hotkeys??fallback;
    const dest=custom==null?defaults:explicit;
    for(const b of bindings){
      const name=codeKey(b.code||b.key);
      if(!name)continue;
      const key=mask(b.modifiers||[])+':'+name;
      if(!dest.has(key))dest.set(key,action);
    }
  }
  return (ev,ctx)=>{
    const id=(+ev.metaKey+2*ev.ctrlKey+4*ev.altKey+8*ev.shiftKey)+':';
    // On a Mac, Option can change the character even when the physical
    // shortcut is a digit (e.g. Option+1). Scope also supplies a virtual key.
    for(const map of [explicit,defaults]){
      for(const name of [ev.key,ctx?.vkey,ev.code]){
        const action=name&&map.get(id+codeKey(name));
        if(action)return action;
      }
    }
  };
}

// Ask the built-in Templates command to format its configured date/time.
// Its only destination is this local adapter, never workspace.activeEditor.
function insertTimestamp(grid,id) {
  const cmd=grid.plugin.app.commands?.findCommand?.(id);
  let stamp;
  try {
    cmd?.editorCallback?.({
      getCursor:()=>({line:0,ch:0}),
      transaction:spec=>{stamp=spec.changes?.[0]?.text;},
      replaceSelection:value=>{stamp=value;}
    });
  } catch {stamp=null;}
  if(typeof stamp==='string')insertInCell(grid.input,stamp);
  else grid.host.warn(t("无法读取模板的日期或时间格式。","Could not read the date or time format from Templates."));
}

function chooseHeading(grid) {
  const view=grid.input, cell=grid.cell(), value=grid.value, selection=view.state.selection;
  const menu=new Menu();
  for(let n=0;n<=6;n++)menu.addItem(it=>it.setTitle(n?t(n+' 级标题','Heading '+n):t("正文","Body")).setIcon(n?'heading-'+n:'type').onClick(()=>{
    if(grid.dead||!cell.isConnected||grid.cell()!==cell||grid.value!==value)return;
    grid.start();
    grid.input.dispatch({selection});
    formatCell(grid.input,'heading-'+n);
  }));
  const rect=cell.getBoundingClientRect();
  menu.showAtPosition({x:rect.left,y:rect.bottom+4});
}

function run(grid,action) {
  if(action==='undo'||action==='redo'){
    const forward=action==='redo';
    if(grid.input)cellHistory(grid.input,forward);else grid.host.history(forward);
    return;
  }
  if(grid.multi)return;
  if(action==='table'||action==='block'){
    grid.host.warn(t("单元格不支持嵌套表格或独立块。请先移到表格外。","Move outside the table to insert another table or block."));return;
  }
  if(['row','above','col','left','delrow','delcol'].includes(action)){
    if(action==='delrow'&&!grid.canDelete('r')||action==='delcol'&&!grid.canDelete('c'))return;
    if(action==='above'&&grid.a.r===0)return;
    grid.run(action);return;
  }
  const {r,c}=grid.a;
  if(action.startsWith('align-'))return grid.change(m=>{m.align[c]=action.slice(6);});
  if(action==='rowUp'||action==='rowDown'){
    const n=action==='rowUp'?r-1:r+1;
    if(r>0&&n>0&&n<grid.rows)grid.structure('moveRow',r,n);
    return;
  }
  if(action==='colLeft'||action==='colRight'){
    const n=action==='colLeft'?c-1:c+1;
    if(n>=0&&n<grid.cols)grid.structure('moveCol',c,n);
    return;
  }
  grid.start(grid.lastCaret);
  const view=grid.input;
  if(!view)return;
  if(action==='headings')return chooseHeading(grid);
  if(['fg','bg','status','emoji'].includes(action))return grid.host.action(action);
  if(action==='insert-current-date'||action==='insert-current-time')return insertTimestamp(grid,action);
  if(action==='tag')return insertInCell(view,'#','from');
  if(action==='moveUp')return moveLineUp(view);
  if(action==='moveDown')return moveLineDown(view);
  if(action==='deleteLine')return deleteLine(view);
  if(['toggle','bullet','number'].includes(action))return grid.list(action);
  formatCell(view,action);
}

export function cellScope(grid){
  const {app}=grid.plugin;
  const scope=new Scope(app.workspace.activeLeaf?.view?.scope??app.scope);
  const resolve=bindings(app);
  // The wildcard is important: undefined lets other bindings reach the parent.
  // A recognized command must never be re-run against the surrounding note.
  scope.register(null,null,(ev,ctx)=>{
    if(grid.dead||!grid.root.contains(grid.doc.activeElement))return;
    const action=resolve(ev,ctx);
    if(!action)return;
    if(ev.defaultPrevented||ev.isComposing||ev.keyCode===229||grid.composing)return true;
    if(!ev.repeat||action==='moveUp'||action==='moveDown')run(grid,action);
    return false;
  });
  return scope;
}
