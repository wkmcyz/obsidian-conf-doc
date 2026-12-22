// In-memory integration host. CM6 renders the document, decorations and history.
// The small Obsidian surface and a competing lower-priority table widget are fakes.
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {chromium} from "playwright-core";

const project = new URL("../", import.meta.url);

function host(state, cm, keys, markdown, icons, createElement) {
  const {Compartment, EditorState, StateField, StateEffect} = state;
  const {Decoration, EditorView, WidgetType, keymap} = cm;
  // The note and the focused cell have independent CM states and histories.
  window.cellView = el => {
    const inner = EditorView.findFromDOM(el);
    if (!inner || inner === window.view || inner.contentDOM !== el) {
      throw new Error('Expected the editable content of the cell editor');
    }
    return inner;
  };
  const switchLive = StateEffect.define();
  const editorLivePreviewField = StateField.define({
    create: () => true,
    update(value, tr) {
      for (const effect of tr.effects) if (effect.is(switchLive)) value = effect.value;
      return value;
    }
  });

  class NativeTable extends WidgetType {
    eq() { return true; }
    toDOM() {
      const el = document.createElement("div");
      el.className = "mock-native";
      el.textContent = "Native table";
      return el;
    }
  }
  // Match Obsidian's default priority and replace the Markdown only, even
  // when the plugin extends its own range to include the metadata line.
  function nativeTables(s) {
    if (!s.field(editorLivePreviewField)) return Decoration.none;
    const doc = s.doc, out = [];
    const separator = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
    for (let i = 1; i < doc.lines; i++) {
      const head = doc.line(i), next = doc.line(i + 1).text;
      if (!head.text.includes("|") || !next.includes("|") || !separator.test(next)) continue;
      i++;
      while (i < doc.lines && doc.line(i + 1).text.includes("|") &&
             !/^\s*<!--/.test(doc.line(i + 1).text)) i++;
      const end = doc.line(i).to;
      out.push(Decoration.replace({block: true, widget: new NativeTable(),
        inclusiveStart: head.from > 0, inclusiveEnd: end < doc.length}).range(head.from, end));
    }
    return Decoration.set(out);
  }
  const nativeField = StateField.define({
    create: nativeTables,
    update(v, tr) {
      return tr.docChanged || tr.state.field(editorLivePreviewField) !== tr.startState.field(editorLivePreviewField)
        ? nativeTables(tr.state) : v;
    },
    provide: f => EditorView.decorations.from(f)
  });

  // Obsidian Live Preview replaces the entire HTML fragment outside a
  // selection, not just the two tags. Use an inert, synthetic span fixture.
  class NativeSpan extends WidgetType {
    constructor(content){super();this.content=content;}
    eq(other){return this.content===other.content;}
    toDOM(view){
      const doc=view.dom.ownerDocument, el=doc.createElement('span');
      el.className='cm-html-embed';el.tabIndex=-1;
      const span=doc.createElement('span');
      const tag=this.content.slice(0,this.content.indexOf('>')+1);
      span.className=/class="([^"]+)"/.exec(tag)?.[1]||'';
      span.style.cssText=/style="([^"]+)"/.exec(tag)?.[1]||'';
      span.textContent=this.content.slice(tag.length,-7);
      el.append(span);
      el.addEventListener('click',()=>{
        const start=view.posAtDOM(el);
        view.focus();view.dispatch({selection:{anchor:start+tag.length}});
      });
      return el;
    }
  }
  const focusEffect=StateEffect.define();
  const spanFocus=StateField.define({
    create:()=>false,
    update:(old,tr)=>tr.effects.find(effect=>effect.is(focusEffect))?.value??old
  });
  function renderSpans(s){
    if(!s.field(editorLivePreviewField))return Decoration.none;
    const out=[];
    for(let i=1;i<=s.doc.lines;i++){
      const line=s.doc.line(i);
      if(line.text.startsWith('|'))continue;
      for(const m of line.text.matchAll(/<span [^>]*>[^<]*<\/span>/g)){
        let from=line.from+m.index,to=from+m[0].length;
        if(!line.text.slice(0,m.index).trim()&&!line.text.slice(m.index+m[0].length).trim()){
          from=line.from;to=line.to;
        }
        if(s.field(spanFocus)&&s.selection.ranges.some(r=>r.from<=to&&r.to>=from))continue;
        out.push(Decoration.replace({widget:new NativeSpan(m[0]),side:1,block:false}).range(from,to));
      }
    }
    return Decoration.set(out);
  }
  const spanField=StateField.define({
    create:renderSpans,
    update:(_v,tr)=>renderSpans(tr.state),
    provide:f=>EditorView.decorations.from(f)
  });

  const setIcon = (el, id) => {
    const key = id.replace(/^lucide-/, "").replace(/(^|-)(.)/g, (_, __, ch) => ch.toUpperCase());
    el.replaceChildren();
    if (icons[key]) el.append(createElement(icons[key], {class: "svg-icon lucide-" + id, width: 16, height: 16}));
  };
  class Notice { constructor(s) { window.notices.push(String(s)); } }
  class Plugin {
    constructor(app, manifest) {
      this.app = app;
      this.manifest = manifest;
      this.extensions = [];
      this.cleanups = [];
    }
    async loadData() { return this.data || null; }
    async saveData(value) { this.data = structuredClone(value); }
    addCommand(command) { window.commands[command.id] = command; return command; }
    registerEditorExtension(ext) { this.extensions.push(ext); }
    registerMarkdownPostProcessor(fn) { window.postProcessor = fn; return fn; }
    registerEditorSuggest(suggest) { window.suggest = suggest; }
    addSettingTab(tab) { this.settingsTab = tab; }
    register(cleanup) { this.cleanups.push(cleanup); }
    registerEvent(event) { if (event?.off) this.register(() => event.off()); }
    registerDomEvent(target, name, handler, options) {
      target.addEventListener(name, handler, options);
      this.register(() => target.removeEventListener(name, handler, options));
    }
    unload() {
      this.onunload?.();
      for (const f of this.cleanups.reverse()) f();
    }
  }
  class EditorSuggest { constructor(app) { this.app = app; } close() { this.context = null; } }
  class PluginSettingTab {
    constructor(app, plugin) {
      this.app = app;
      this.plugin = plugin;
      this.containerEl = document.createElement("div");
    }
  }
  class Setting {
    setName() { return this; } setDesc() { return this; } setHeading() { return this; }
    addToggle(f) { f(this); return this; } setValue() { return this; } onChange() { return this; }
  }
  class Menu {
    constructor() { this.el = document.createElement("div"); this.el.className = "mock-menu"; }
    addItem(f) {
      const b = document.createElement("button");
      this.el.append(b);
      const item = {
        setTitle(text) { b.textContent = text; return item; },
        setDisabled(disabled) { b.disabled = disabled; return item; },
        setIcon() { return item; }, setChecked() { return item; }, setSection() { return item; },
        onClick: fn => { b.onclick = ev => { this.hide(); fn(ev); }; return item; }
      };
      f(item);
      return this;
    }
    addSeparator() { return this; }
    onHide(cb) { this.onClose = cb; return this; }
    hide() { this.el.remove(); this.onClose?.(); }
    showAtMouseEvent(ev) { this.showAtPosition({x:ev.clientX, y:ev.clientY}); }
    showAtPosition({x,y}) {
      document.querySelector(".mock-menu")?.remove();
      Object.assign(this.el.style, {position:"fixed", zIndex:9999, left:x+"px", top:y+"px"});
      document.body.append(this.el);
    }
  }
  // The host processes commands on window capture before CodeMirror or the
  // widget sees keydown. A handled command must not run again in the widget.
  class Scope {
    constructor(parent){this.parent=parent;this.bindings=[];}
    register(mods,key,fn){this.bindings.push({mods,key,fn});}
    handleKey(ev){
      const mods=['Meta','Control','Alt','Shift'].filter(k=>ev.getModifierState(k)).join('+');
      for(const binding of this.bindings){
        const {mods:expected,key,fn}=binding;
        if(expected && expected.map(m=>m==='Mod'?'Meta':m).join('+')!==mods)continue;
        if(key && key.toLowerCase()!==ev.key.toLowerCase())continue;
        const result=fn(ev);
        if(result!==undefined||key||expected)return result;
      }
      return this.parent?.handleKey(ev);
    }
  }
  const stack=[];
  const appScope=new Scope();
  appScope.register(['Mod'],'l',()=>{window.nativeToggleCount++;return false;});
  const viewScope=new Scope(appScope);
  const keyManager={
    pushScope(scope){stack.push(scope);},
    popScope(scope){const pos=stack.lastIndexOf(scope);if(pos>=0)stack.splice(pos,1);}
  };
  window.scopeDepth=()=>stack.length;
  window.addEventListener('keydown',event=>{
    if((stack.at(-1)||viewScope).handleKey(event)===false){
      event.preventDefault();event.stopPropagation();
    }
  },true);
  // Inert test fixture for the host's clipboard sanitizer.
  function sanitizeHTMLToDom(html) {
    const template=document.createElement('template');
    template.innerHTML=html;
    for(const el of template.content.querySelectorAll('script,iframe,object'))el.remove();
    return template.content;
  }
  const obsidian = {sanitizeHTMLToDom, Scope, Plugin, PluginSettingTab, Setting, EditorSuggest, Notice, Menu,
    getLanguage:()=>document.documentElement.lang||'zh',setIcon, editorLivePreviewField, Platform: {isMacOS: true, isDesktop: true}};
  const defaults={
    'editor:toggle-bold':[{modifiers:['Mod'],key:'B'}],
    'editor:toggle-italics':[{modifiers:['Mod'],key:'I'}],
    'editor:toggle-comments':[{modifiers:['Mod'],key:'/'}],
    'editor:toggle-checklist-status':[{modifiers:['Mod'],key:'L'}]
  };
  const hotkeyManager={getHotkeys:id=>window.hotkeys[id],getDefaultHotkeys:id=>defaults[id]};
  // Simulate what would run on the note if the cell let a command through.
  viewScope.register(null,null,ev=>{
    const mods=['Meta','Control','Alt','Shift'].filter(k=>ev.getModifierState(k)).sort().join('+');
    for(const [id,bindings] of Object.entries({...defaults,...window.hotkeys})){
      if(id==='editor:toggle-checklist-status')continue;
      for(const b of bindings){
        if(b.modifiers.map(m=>m==='Mod'?'Meta':m).sort().join('+')!==mods)continue;
        if([ev.key,ev.code.replace(/^(Key|Digit)/,'')].some(k=>k.toLowerCase()===b.key.toLowerCase())){
          window.outsideFormats.push(id);
          return false;
        }
      }
    }
  });
  window.setHeaderIcon=setIcon;
  const modules = {obsidian, "@codemirror/state":state, "@codemirror/view":cm, "@codemirror/commands":keys};
  const pluginModule = {exports:{}};
  window.loadPlugin = (source, manifest) => {
    new Function("module", "exports", "require", source)(pluginModule, pluginModule.exports, name => {
      if (!(name in modules)) throw new Error("Unexpected dependency " + name);
      return modules[name];
    });
    window.manifest = manifest;
  };

  function editorFor(view) {
    const offset = ({line,ch}) => view.state.doc.line(line + 1).from + ch;
    const pos = n => {
      const line = view.state.doc.lineAt(n);
      return {line:line.number - 1, ch:n - line.from};
    };
    return {
      cm: view, posToOffset:offset, offsetToPos:pos,
      getValue: () => view.state.doc.toString(),
      getLine: i => view.state.doc.line(i + 1).text,
      lineCount: () => view.state.doc.lines,
      lastLine: () => view.state.doc.lines - 1,
      getCursor: (end = "head") => pos(view.state.selection.main[end]),
      setCursor: (p,ch=0) => view.dispatch({selection:{anchor:offset(typeof p==="number"?{line:p,ch}:p)}}),
      somethingSelected: () => !view.state.selection.main.empty,
      getSelection() { const {from,to} = view.state.selection.main; return view.state.sliceDoc(from,to); },
      getRange: (a,b) => view.state.sliceDoc(offset(a),offset(b)),
      replaceRange: (insert,a,b=a) => view.dispatch({changes:{from:offset(a),to:offset(b),insert}}),
      replaceSelection: s => view.dispatch(view.state.replaceSelection(s)),
      focus: () => view.focus()
    };
  }

  window.setup = async (text, {live = true, readonly = false, native = true, nativeSpans = false, wrap = false, prefs} = {}) => {
    window.view?.destroy();
    window.plugin?.unload();
    document.querySelector(".mock-menu")?.remove();
    const parent = document.querySelector("#editor");
    parent.replaceChildren();
    window.commands = {};
    window.notices = [];
    window.suggest = null;
    window.postProcessor = null;
    window.openedLinks = [];
    window.nativeToggleCount=0;
    window.outsideFormats=[];
    window.hotkeys=Object.fromEntries([0,1,2,3,4].map(n=>['editor:set-heading-'+n,[{modifiers:['Alt','Mod'],key:String(n)}]]));
    Object.assign(window.hotkeys,{
      'editor:table-row-before':[{modifiers:['Mod'],key:'ArrowUp'}],
      'editor:table-row-after':[{modifiers:['Mod'],key:'ArrowDown'}],
      'editor:insert-table':[{modifiers:['Alt','Mod'],key:'T'}],
      'insert-current-date':[{modifiers:['Alt'],key:'D'}],
      'insert-current-time':[{modifiers:['Alt'],key:'T'}],
      'file-explorer:reveal-active-file':[{modifiers:['Alt','Mod'],key:'L'}]
    });
    const commands={findCommand(id){
      if(!['insert-current-date','insert-current-time'].includes(id))return;
      const text=id==='insert-current-date'?'2026-12-16':'2026-12-16 18:00';
      return {editorCallback:ed=>ed.transaction({changes:[{from:ed.getCursor('head'),text}]})};
    }};
    if(stack.length)throw Error("Table shortcut scope leaked after view destruction");
    const app = {keymap:keyManager,scope:appScope,hotkeyManager,commands,workspace:{
      activeLeaf:{view:{scope:viewScope}},
      openLinkText: (...args) => window.openedLinks.push(args), getActiveFile: () => ({path:"Test.md"}),
      onLayoutReady: f => f(), iterateAllLeaves: () => {}, on: () => ({}), updateOptions: () => {},
      get activeEditor() { return {editor: window.editor}; }
    }};
    const Main = pluginModule.exports.default || pluginModule.exports;
    const plugin = window.plugin = new Main(app, window.manifest);
    if(prefs)plugin.data=structuredClone(prefs);
    await plugin.onload();
    const slot = new Compartment();
    const view = window.view = new EditorView({parent, state:EditorState.create({
      doc:text, extensions: [
        editorLivePreviewField.init(() => live), EditorState.readOnly.of(readonly),
        EditorView.editable.of(!readonly), wrap ? EditorView.lineWrapping : [], markdown(), keys.history(),
        keymap.of([...keys.historyKeymap, ...keys.defaultKeymap]),
        native ? nativeField : [], nativeSpans ? [
          spanFocus,EditorView.focusChangeEffect.of((_state,on)=>focusEffect.of(on)),spanField
        ] : [], slot.of(plugin.extensions)
      ]
    })});
    window.editor = editorFor(view);
    window.docText = window.editor.getValue;
    window.setLive = value => view.dispatch({effects:switchLive.of(value)});
    window.setPlugin = value => view.dispatch({effects:slot.reconfigure(value ? plugin.extensions : [])});
    window.undo = () => keys.undo(view);
    window.redo = () => keys.redo(view);
  };
}

export async function launch(lang='zh') {
  const dist = new URL("dist/conf-doc/", project);
  const [script, style, manifest, bundle] = await Promise.all([
    ...["main.js", "styles.css", "manifest.json"].map(f => readFile(new URL(f, dist), "utf8")),
    build({stdin:{resolveDir:fileURLToPath(project), contents:`
      import * as state from "@codemirror/state";
      import * as cm from "@codemirror/view";
      import * as keys from "@codemirror/commands";
      import {markdown} from "@codemirror/lang-markdown";
      import {icons, createElement} from "lucide";
      (${host.toString()})(state,cm,keys,markdown,icons,createElement);`},
      platform:"browser", bundle:true, write:false, format:"iife"})
  ]);
  const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args:["--password-store=basic","--use-mock-keychain"]});
  try {
    const errors = [];
    const page = await browser.newPage({viewport:{width:1060,height:750}, colorScheme:"dark"});
    await page.route("**/*", r => r.abort());
    page.on("pageerror", err => errors.push(err.stack || String(err)));
    page.on("console", msg => { if(msg.type()==="error") errors.push(msg.text()); });
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      body { color-scheme:dark; background:#1e1e1e; color:#dbdbdb; margin:0;
        font:16px/1.55 system-ui,sans-serif; --font-text:system-ui; --font-interface:system-ui;
        --font-text-size:16px; --text-normal:#dbdbdb; --text-muted:#adadad; --text-faint:#898989;
        --background-primary:#1e1e1e; --background-secondary:#262626; --background-secondary-alt:#303030;
        --background-modifier-border:#424242; --background-modifier-hover:#ffffff10;
        --background-modifier-form-field:#242424; --background-modifier-border-hover:#666;
        --interactive-accent:#8c78f2; --text-accent:#a390ff; --color-accent:#8c78f2;
        --background-modifier-box-shadow:#0005; --radius-s:4px; --radius-m:8px }
      #editor { width:100%; max-width:820px; margin:72px auto; }
      #editor .cm-scroller { font-family:inherit; line-height:1.55 }
      #editor .cm-editor { outline:none }
      .mock-menu { background:var(--background-secondary); display:grid; max-height:48vh; overflow:auto }
      button { font:inherit; color:inherit }
    </style><body class="theme-dark"><main class="workspace-leaf-content">
      <div class="markdown-source-view mod-cm6 is-live-preview" id="editor"></div></main></body>`);
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    await page.addStyleTag({content:style});
    await page.evaluate(code=>{document.documentElement.lang=code;},lang);
    await page.evaluate(([s,m]) => window.loadPlugin(s,m), [script, JSON.parse(manifest)]);
    return {browser, page, errors};
  } catch (err) {
    await browser.close();
    throw err;
  }
}
