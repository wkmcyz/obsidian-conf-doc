// Offsets point into the original Markdown. Both static and live views use
// the same tokenizer, including aliases and Obsidian's highlight colors.
const marks=[
  ['wiki',/!?\[\[[^\]\n]+\]\]/,'a',2],
  ['link',/\[[^[\]\n]+\]\((?:[^()\n]|\([^()\n]*\))*\)/,'a',1],
  ['code',/\x60[^\x60\n]+\x60/,'code',1],
  ['bold-italic',/\*{3}[^*\n]+\*{3}/,'strong',3],
  ['bold',/\*\*[^*\n]+\*\*/,'strong',2],
  ['italic',/\*[^*\n]+\*/,'em',1],
  ['strike',/~~[^~\n]+~~/,'s',2],
  ['highlight',/==[^=\n]+==/,'mark',2],
  ['comment',/%%[^%\n]+%%/,'span',2],
  ['math',/\$[^$\n]+\$/,'span',1]
];
const colors=['🔴','🟠','🟡','🟢','🔵','🟣'];
const expr=new RegExp(marks.map(([,re])=>'('+re.source+')').join('|'),'g');

export function* inlineTokens(text) {
  for(const m of text.matchAll(expr)){
    const [kind,,tag,border]=marks[m.slice(1).findIndex(Boolean)];
    const from=m.index,to=from+m[0].length;
    let start=from+border,end=to-border,link,cls='';
    if(kind==='wiki'){
      if(m[0].startsWith('!'))start++;
      const inner=text.slice(start,end),sep=inner.indexOf('|');
      link=inner.split('|')[0];
      if(sep>=0&&sep<inner.length-1)start+=sep+1;
    }else if(kind==='link'){
      const split=m[0].indexOf('](');
      end=from+split;link=m[0].slice(split+2,-1);
    }else if(kind==='highlight'){
      const index=colors.findIndex(c=>text.startsWith(c,start));
      if(index>=0 && end-start>colors[index].length){
        start+=colors[index].length;cls='dtf-mark-'+index;
      }
    }else if(kind==='comment'||kind==='math'||kind==='bold-italic')cls='dtf-'+kind;
    let strike=false,role=tag;
    if(['bold-italic','bold','italic'].includes(kind)&&/^~~[^~]+~~$/.test(text.slice(start,end))){
      start+=2;end-=2;strike=true;
    }else if(kind==='strike'){
      const inner=/^(\*{1,3})[^*]+\1$/.exec(text.slice(start,end));
      if(inner){
        const width=inner[1].length;
        start+=width;end-=width;strike=true;
        role=width===1?'em':'strong';
        if(width===3)cls='dtf-bold-italic';
      }
    }
    if(strike)cls=(cls+' dtf-strike').trim();
    yield {from,to,start,end,tag:role,link,cls,kind,strike};
  }
}
