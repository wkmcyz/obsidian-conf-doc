import {tr as t} from './language.js';
import {isolateHistory} from '@codemirror/commands';
import {inlineTokens} from './inline.js';
import {project} from './rich.js';
import {formatInline} from './inline-format.js';
import {lineParts} from './line-format.js';

// Retain the exact label, including any surrounding emphasis or color.
export function linkTarget(view){
  const {doc,selection}=view.state,{from,to}=selection.main;
  const line=doc.lineAt(from);
  if(to>line.to)return null;
  const map=project(line.text);
  const a=map.index(from-line.from), b=map.index(to-line.from);
  for(const t of inlineTokens(map.plain)){
    if(t.kind!=='link'&&t.kind!=='wiki')continue;
    if(a>=t.from&&b<=t.to&&t.kind==='link'){
      const end=line.from+map.raw(t.to,-1);
      return {label:map.plain.slice(t.start,t.end),url:t.link,
        start:line.from+map.raw(t.from),end,existing:true};
    }
    if(a<t.to&&b>t.from)return null;
  }
  if(a!==b&&a<lineParts(map.plain).body)return null;
  return {label:map.plain.slice(a,b),url:'',existing:false};
}

export function writeLink(view,target,label,address,remove=false){
  let url=address.trim();
  if(!remove){
    if(!url||/[<>\r\n]/.test(url)||/^[a-z][\w+.-]*:/i.test(url)&&!/^(https?:\/\/|mailto:)/i.test(url))
      return t("请输入网页、邮件地址或笔记路径","Enter a web address, email link or note path.");
    url=url.replaceAll(' ','%20').replaceAll('(','%28').replaceAll(')','%29');
  }
  const {doc,selection}=view.state;
  let {from,to}=selection.main, insert;
  if(target.existing){
    const raw=doc.sliceString(target.start,target.end);
    const cut=raw.lastIndexOf('](');
    if(cut<0)return t("链接已变化，请重新选择","The link changed. Select it again.");
    from=target.start;to=target.end;
    insert=remove?raw.slice(1,cut):raw.slice(0,cut+2)+url+')';
  }else if(from===to){
    const title=label.trim()||url;
    if(/[[\]<>\n]/.test(title))return t("请使用纯文本标题","Use plain text for the link label.");
    insert='['+title+']('+url+')';
  }else{
    const line=doc.lineAt(from),next=formatInline(line.text,from-line.from,to-line.from,'link');
    if(!next||next.value.slice(next.start-2,next.start+1)!==']()')return t("请选择单行文字","Select text on one line.");
    const value=next.value.slice(0,next.start)+url+next.value.slice(next.start);
    from=line.from;to=line.to;insert=value;
    view.dispatch({changes:{from,to,insert},selection:{anchor:from+next.start+url.length+1},
      userEvent:'dtf.link',annotations:isolateHistory.of('full'),scrollIntoView:true});
    return;
  }
  view.dispatch({changes:{from,to,insert},selection:{anchor:from+insert.length},
    userEvent:'dtf.link',annotations:isolateHistory.of('full'),scrollIntoView:true});
}
