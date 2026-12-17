import {EditorState,findClusterBreak} from '@codemirror/state';
import {Decoration} from '@codemirror/view';
import {project,css,statusClass} from './rich.js';
import {balance} from './format.js';

const hidden=Decoration.replace({inclusive:false});
// Obsidian replaces a whole HTML span with one widget when the caret leaves.
// An overlapping replace decoration can swallow that widget on redraw. Mark
// just the literal delimiters in a note. Cells own their entire render tree.
const delimiter=Decoration.mark({class:'dtf-html-delimiter'});
export function decorateRich(text,base,marks,atomic,{inNote=false}={}) {
  const tags=inNote?delimiter:hidden;
  const map=project(text);
  for(const r of map.runs){
    atomic.push(tags.range(base+r.from,base+r.start),tags.range(base+r.end,base+r.to));
    if(r.start<r.end)marks.push(Decoration.mark({class:'dtf-rich '+statusClass(r.style),
      attributes:{style:css(r.style)}}).range(base+r.start,base+r.end));
  }
  return map;
}

// Only correct user input at markup boundaries. Undo, external edits, IME
// composition, table writes and plugin commands own their own transactions.
export function guardRich(allowed=()=>true){
  return EditorState.transactionFilter.of(tr=>{
    if(!tr.docChanged||!(tr.isUserEvent('input')||tr.isUserEvent('delete'))||
       tr.isUserEvent('input.type.compose')||tr.startState.selection.ranges.length!==1)return tr;
    let count=0,fix;
    tr.changes.iterChanges((from,to,_a,_b,added)=>{
      count++;
      if((from===to&&added.lines===1)||!allowed(tr.startState,from,to))return;
      const {doc}=tr.startState,base=doc.lineAt(from).from,end=doc.lineAt(to).to;
      const value=doc.sliceString(base,end);
      if(!value.includes('<span'))return;
      const a=from-base,b=to-base;
      if(!added.length&&tr.isUserEvent('delete')&&tr.startState.selection.main.empty){
        const map=project(value),at=map.index(a);
        if(at===map.index(b)&&map.runs.length){
          const back=tr.startState.selection.main.head===to;
          const other=findClusterBreak(map.plain,at,!back);
          if(other===at){
            fix={selection:{anchor:back?from:to}};
            return;
          }
          const l=map.raw(Math.min(at,other)),r=map.raw(Math.max(at,other),-1);
          const balanced=balance(value,l,r,'');
          const out=balanced?.value??value.slice(0,l)+value.slice(r);
          fix={changes:{from:base,to:end,insert:out},selection:{anchor:base+project(out).raw(Math.min(at,other))},
            userEvent:back?'delete.backward':'delete.forward',scrollIntoView:true};
          return;
        }
      }
      const out=balance(value,a,b,added.toString());
      if(!out)return;
      fix={changes:{from:base,to:end,insert:out.value},selection:{anchor:base+out.start},
        userEvent:tr.isUserEvent('delete')?'delete':'input',scrollIntoView:true};
    });
    return count===1&&fix?fix:tr;
  });
}
