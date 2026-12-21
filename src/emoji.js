// Return offsets in the original CodeMirror line, not Unicode code points.
export function emojiRange(line,head){
  const from=line.lastIndexOf(':',head-1);
  if(from<0||head<=from||head-from>49)return null;
  const query=line.slice(from+1,head);
  if(!/^[\p{L}\p{M}\p{N}_+-]*$/u.test(query))return null;
  const before=line.slice(0,from);
  if(/[\d:\\]$/.test(before)||/:[\w+-]+$/.test(before))return null;
  if(/(?:^|[^\w])(?:https?|ftp|file|obsidian|mailto|data|tel|ssh|localhost)$/i.test(before))return null;
  if(before.lastIndexOf('<')>before.lastIndexOf('>')||before.lastIndexOf('[[')>before.lastIndexOf(']]'))return null;
  if(/(?:\/\/|www\.|\]\()[^\s]*$/i.test(before)||/\.[a-z]{2,}$/i.test(before))return null;
  if(line.startsWith('//',from+1))return null;
  let ticks=0;
  for(const run of before.matchAll(/(?<!\\)\x60+/g)){
    if(!ticks)ticks=run[0].length;
    else if(ticks===run[0].length)ticks=0;
  }
  if(ticks)return null;
  return {from,to:head,query};
}

const common=[
  '😊','👍','🎉','❤️','🔥','✅','🚀','👀',
  '💡','⚠️','🐛','📌','🙌','🙏','🤔','😂',
  '😄','😍','😎','🥳','😅','😮','😢','😴',
  '💪','👏','🤝','👌','👋','💯','✨','🎯',
  '📝','📋','📅','⏰','🔍','🔒','❓','❌'
];
const shortcuts=new Map([
  ['笑',['😊','😄','😂']],['微笑',['😊','🙂','😄']],['smile',['😊','😄','😃']],
  ['火',['🔥','🚀','🧯']],['火了',['🔥']],['完成',['✅','✔️','☑️']],['done',['✅','✔️','☑️']],
  ['成功',['✅','🎉']],['警告',['⚠️','🚨']],['warning',['⚠️','🚨']],['bug',['🐛','🐞']],
  ['问题',['❓','🐛','⚠️']],['待办',['📋','📝','☑️']],['todo',['📋','📝','☑️']],
  ['赞',['👍','👏']],['加油',['💪','🔥']],['爱心',['❤️','🧡','💛']],['heart',['❤️','🧡','💛']],
  ['重要',['❗','⚠️','📌']],['庆祝',['🎉','🥳']],['上线',['🚀','🎉']],['感谢',['🙏','❤️']]
]);
const norm=s=>s.toLowerCase().replace(/[\s_]+/g,'');
function fuzzy(word,q){
  if(word[0]!==q[0])return false;
  let j=1;
  for(let i=1;i<word.length;i++)if(word[i]===q[j]&&++j===q.length)return true;
  return false;
}

export function makeCatalog(rows){
  const entries=rows.map(([glyph,zh,en,code,tags])=>({
    glyph,zh,en,code,words:[zh,norm(code),norm(en)],tags:tags.toLowerCase().replaceAll('_','')
  }));
  const lookup=new Map(entries.map(e=>[e.glyph,e]));
  return function search(input,recent=[]){
    const q=norm(input.trim().replace(/^:|:$/g,''));
    const first=q?shortcuts.get(q)||[]:[...recent,...common];
    const results=new Set(first.map(s=>lookup.get(s)).filter(Boolean));
    if(!q)return [...new Set([...results,...entries])];
    const approx=/^[a-z]{3,}$/.test(q);
    const buckets=[[],[],[],[],[]];
    for(const e of entries){
      const w=e.words;
      if(w.includes(q)||e.glyph===q)buckets[0].push(e);
      else if(w.some(s=>s.startsWith(q)))buckets[1].push(e);
      else if(w.some(s=>s.includes(q)))buckets[2].push(e);
      else if(e.tags.includes(q))buckets[3].push(e);
      else if(approx&&fuzzy(w[1],q))buckets[4].push(e);
    }
    for(const bucket of buckets)for(const item of bucket)results.add(item);
    return [...results];
  };
}
