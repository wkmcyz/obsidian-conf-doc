import {EditorSelection} from '@codemirror/state';
import {matchTask} from './lists.js';

export function firstText(line) {
  const task=matchTask(line.text);
  return task?line.to-task.text.length:line.from;
}

// Only cross editors at a visual edge. A single Markdown line may wrap.
// CodeMirror keeps its preferred horizontal position relative to contentDOM.
export function verticalX(view,down,line) {
  const {doc,selection}=view.state,cur=selection.main;
  if(!cur.empty||selection.ranges.length!==1||view.compositionStarted)return null;
  line??=doc.line(down?doc.lines:1);
  if(cur.head<line.from||cur.head>line.to)return null;
  const caret=view.coordsAtPos(cur.head,cur.assoc||(down?1:-1));
  const edge=view.coordsAtPos(down?line.to:firstText(line),down?-1:1);
  if(!caret||!edge||caret.top>=edge.bottom||caret.bottom<=edge.top)return null;
  return cur.goalColumn==null?caret.left:cur.goalColumn+view.contentDOM.getBoundingClientRect().left;
}

export function verticalCursor(head,down,goal) {
  return EditorSelection.create([EditorSelection.cursor(head,down?-1:1,undefined,goal)]);
}

export function landOnLine(view,down,x,line) {
  const {doc}=view.state;
  line??=doc.line(down?1:doc.lines);
  const start=firstText(line),rect=view.contentDOM.getBoundingClientRect();
  let head=down?start:line.to;
  const edge=view.coordsAtPos(head,down?1:-1);
  if(edge&&start!==line.to){
    const clamped=Math.max(rect.left,Math.min(x,rect.right-1));
    const pos=view.posAtCoords({x:clamped,y:(edge.top+edge.bottom)/2},false);
    head=Math.max(start,Math.min(pos,line.to));
  }
  view.dispatch({selection:verticalCursor(head,down,x-rect.left),scrollIntoView:true,userEvent:'select'});
}
