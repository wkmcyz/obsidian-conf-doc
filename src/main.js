import {tr as t} from './language.js';
import {Plugin,PluginSettingTab,Setting,EditorSuggest,Notice,setIcon} from 'obsidian';
import {editorExtension} from './toolbar.js';
import {tables} from './extension.js';
import {readingView} from './dom.js';
import {makeTable,serializeTable} from './model.js';

const message=s=>new Notice('ConfDoc · '+s,3200);
const DEFAULTS={pinned:true,toolbarInHeader:true,emojiOnColon:true,recentEmoji:[],floating:true,fgColor:'#ed5760',bgColor:'#d4a20b',singleClick:true,taskOnShift:true,tabEdit:true,toolbar:true};
const GROUPS=makeTable(4,3);
GROUPS.cells=t([['分组','待办','备注'],['后台','',''],['App','',''],['运营','- [ ] 小红书账号\n- [ ] aa','']],
  [['Group','Tasks','Notes'],['Backend','',''],['App','',''],['Operations','- [ ] Draft announcement\n- [ ] Collect feedback','']]);
const CHOICES=[
  {id:'insert',name:t("插入表格","Insert table"),info:t("3 × 3，首行为表头","3 × 3 with a header row"),icon:'table',text:serializeTable(makeTable(3,3))},
  {id:'groups',name:t("插入分组待办表","Insert grouped checklist"),info:t("后台、App、运营","Backend, App, Operations"),icon:'list-checks',text:serializeTable(GROUPS)}
];

function atCommand(editor, cursor) {
  if(!cursor||editor.somethingSelected?.())return false;
  const line=editor.getLine(cursor.line);
  if(cursor.ch!==line.length || !/^\/(table|表格)$/i.test(line))return false;
  // Avoid turning a literal example in a fenced block into a slash command.
  let fence=null;
  for(let n=0;n<cursor.line;n++){
    const m=/^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(editor.getLine(n));
    if(!m)continue;
    if(!fence)fence=m[1];
    else if(m[1][0]===fence[0]&&m[1].length>=fence.length&&!m[2].trim())fence=null;
  }
  return !fence;
}
function insertTable(editor,choice,cursor,slash=false) {
  if(editor.somethingSelected?.()) {message(t("请先把光标放在要插入表格的位置","Place the cursor where the table should go."));return;}
  const line=editor.getLine(cursor.line);
  if(slash && !atCommand(editor,cursor)) return;
  if(!slash && /^\s*\|/.test(line)) {message(t("请在表格外的空行插入","Choose an empty line outside the table."));return;}
  const at=slash ? {line:cursor.line,ch:0}:cursor;
  const before=at.ch>0 ? "\n\n" : cursor.line>0 && editor.getLine(cursor.line-1).trim() ? "\n":"";
  const after=cursor.ch<line.length || (cursor.line+1<editor.lineCount() && editor.getLine(cursor.line+1).trim()) ? "\n\n":"\n";
  editor.replaceRange(before+choice.text+after,at,cursor);
  editor.setCursor({line:at.line+(before+choice.text+after).split("\n").length-1,ch:0});
}
function slashMenu(app) {
  return new class extends EditorSuggest {
    onTrigger(cursor,editor) {
      if (!atCommand(editor,cursor))return null;
      return {start:{line:cursor.line,ch:0},end:cursor,query:"table"};
    }
    getSuggestions(){return CHOICES;}
    renderSuggestion(item,el) {
      const icon=el.ownerDocument.createElement("span");
      setIcon(icon,item.icon);el.classList.add("dtf-choice");el.append(icon);
      const name=el.ownerDocument.createElement("strong"); name.textContent=item.name;el.append(name);
      const info=el.ownerDocument.createElement("small"); info.textContent=item.info;el.append(info);
    }
    selectSuggestion(item) {
      const ctx=this.context;
      if(ctx && ctx.editor.getCursor().line===ctx.end.line && ctx.editor.getCursor().ch===ctx.end.ch)
        insertTable(ctx.editor,item,ctx.end,true);
    }
  }(app);
}

const preferences=[
  ['pinned',t("顶部格式栏","Formatting toolbar"),t("在实时预览顶部显示格式、颜色和插入工具。","Show formatting, color and insertion tools above the editor.")],
  ['toolbarInHeader',t("格式栏与导航栏同行","Show formatting tools in the navigation bar"),t("在后退、前进和阅读按钮之间显示格式栏。关闭后恢复独立一行。","Place formatting tools between navigation and view controls. Turn off to keep a separate row.")],
  ['floating',t("单元格选区浮动栏","Selection toolbar in cells"),t("只在表格单元格内选中文字时显示。正文使用顶部格式栏。","Show a floating toolbar only when selecting text inside a cell.")],
  ['emojiOnColon',t("输入英文冒号时显示表情","Suggest emoji after a colon"),t("输入 : 后可用中文或英文搜索表情。关闭后仍可通过工具栏插入。","Type : and search in English or Chinese. The toolbar button works even when this is off.")],
  ['singleClick',t("单击编辑","Single-click editing"),t("关闭后双击或按 Enter 进入编辑。","When off, double-click or press Enter to start editing.")],
  ['taskOnShift',t("Shift + Enter 继续待办","Continue tasks with Shift + Enter"),t("关闭后 Shift + Enter 只换行。Enter 始终续写列表。","When off, Shift + Enter inserts a line break. Enter still continues lists.")],
  ['tabEdit',t("Tab 后继续编辑","Keep editing after Tab"),t("移动到相邻单元格时直接开始输入。","Type immediately after moving to another cell.")],
  ['toolbar',t("显示表格工具栏","Table toolbar"),t("关闭后仍可使用快捷键和右键菜单。","Keyboard shortcuts and the context menu remain available when hidden.")]
];

class Preferences extends PluginSettingTab {
  constructor(app,plugin){super(app,plugin);this.plugin=plugin;}
  getSettingDefinitions(){
    return preferences.map(([key,name,desc])=>({
      name,desc,control:{type:'toggle',key,defaultValue:DEFAULTS[key]}
    }));
  }
  getControlValue(key){return this.plugin.prefs[key];}
  async setControlValue(key,on){
    if(typeof on!=='boolean'||!preferences.some(([id])=>id===key))return;
    this.plugin.prefs[key]=on;
    for(const bar of this.plugin.bars.values())bar.refresh();
    if(key==='toolbar')this.app.workspace.iterateAllLeaves?.(leaf=>{
      for(const el of leaf.view?.containerEl?.querySelectorAll('.dtf-root .dtf-tools')||[])el.hidden=!on;
    });
    await this.plugin.savePrefs();
  }
  // Hosts before 1.13 use the imperative settings tab.
  display(){
    const root=this.containerEl;
    root.replaceChildren();
    new Setting(root).setName(t("桌面端 · 实时预览","Desktop Live Preview")).setHeading();
    for(const [key,name,desc] of preferences){
      new Setting(root).setName(name).setDesc(desc).addToggle(t=>t
        .setValue(this.getControlValue(key)).onChange(on=>this.setControlValue(key,on)));
    }
  }
}

export default class ConfDoc extends Plugin {
  savePrefs(){
    // Rapid color changes and settings switches share the same settings file.
    this.saving=this.saving.then(()=>this.saveData({...this.prefs})).catch(()=>{
      message(t("无法保存偏好设置，本次选择仍然有效。","Could not save settings. Your choices will last for this session."));
    });
    return this.saving;
  }
  rememberEmoji(glyph){
    const recent=this.prefs.recentEmoji;
    if(recent[0]===glyph)return;
    this.prefs.recentEmoji=[glyph,...recent.filter(s=>s!==glyph)].slice(0,8);
    this.savePrefs();
  }
  rememberColor(id,color){
    const key=id+'Color';
    if(this.prefs[key]===color)return;
    this.prefs[key]=color;
    for(const bar of this.bars.values())bar.schedule();
    this.savePrefs();
  }
  async onload(){
    this.saving=Promise.resolve();
    this.prefs={...DEFAULTS,...await this.loadData()};
    if(!Array.isArray(this.prefs.recentEmoji))this.prefs.recentEmoji=[];
    for(const key of ['fgColor','bgColor']){
      if(!/^#[a-f\d]{6}$/i.test(this.prefs[key]))this.prefs[key]=DEFAULTS[key];
      this.prefs[key]=this.prefs[key].toLowerCase();
    }
    this.bars=new Map();
    const field=tables(this);
    this.registerEditorExtension([field,editorExtension(this,field)]);
    this.register(()=>{for(const bar of this.bars.values())bar.destroy();});
    this.registerMarkdownPostProcessor(readingView);
    this.addSettingTab(new Preferences(this.app,this));
    for(const choice of CHOICES)this.addCommand({
      id:choice.id,name:choice.name,icon:choice.icon,
      editorCallback:editor=>insertTable(editor,choice,editor.getCursor())
    });
    for(const [id,action,name] of [['underline','u',t("切换下划线","Toggle underline")],['text-color','fg',t("选择文字颜色","Choose text color")],
        ['insert-emoji','emoji',t("插入表情","Insert emoji")],['text-background','bg',t("选择背景颜色","Choose background color")],['status','status',t("插入或修改状态标签","Insert or edit status")]]){
      this.addCommand({id,name,checkCallback:checking=>{
        for(const bar of this.bars.values()){
          if(!bar.doc.hasFocus()||!bar.target())continue;
          if(!checking)bar.act(action);
          return true;
        }
        return false;
      }});
    }
    this.registerEditorSuggest(slashMenu(this.app));
  }
};
