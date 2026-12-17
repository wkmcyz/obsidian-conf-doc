import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);

// Bundle data only. No web requests, fonts, or third-party runtime code.
export function buildEmojiData(){
  const en=require('emojibase-data/en/data.json');
  const zh=new Map(require('emojibase-data/zh/data.json').map(e=>[e.hexcode,e]));
  const codes=require('emojibase-data/en/shortcodes/emojibase.json');
  return en.filter(e=>e.order!=null&&e.group!==2).sort((a,b)=>a.order-b.order).map(e=>{
    const local=zh.get(e.hexcode);
    const aliases=[].concat(codes[e.hexcode]||e.label.replaceAll(' ','_'));
    const [code,...other]=aliases;
    const tags=new Set([...other,...e.tags||[],...local?.tags||[]]);
    tags.delete(e.label);tags.delete(local?.label);tags.delete(code);
    return [e.emoji,local?.label||e.label,e.label,code,[...tags].join(' ')];
  });
}
