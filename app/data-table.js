import {node} from './display.js';
import {t,uiLanguage} from './i18n.js';

// Authoring order belongs to the project. Display order only moves the rendered
// rows (together with any disclosure), so inputs, focus and handlers survive.
const controllers=new WeakMap();
export function table(label,columns,style,sort={},onSort) {
  const el=node('table',null,`data-table ${style}`),head=el.createTHead().insertRow();
  el.setAttribute('aria-label',label);
  const cols=columns.map(c=>typeof c==='string'||!c?{label:c}:c);
  let groups=[];
  function order(){
    const i=sort.column,desc=sort.descending;
    for(const th of head.cells){
      if(th.cellIndex===i)th.setAttribute('aria-sort',desc?'descending':'ascending');
      else th.removeAttribute('aria-sort');
    }
    if(i==null)return;
    const collator=new Intl.Collator(uiLanguage,{numeric:true,sensitivity:'base'});
    const sorted=groups.slice().sort((a,b)=>collator.compare(a.values[i],b.values[i])*(desc?-1:1));
    for(const g of sorted)el.tBodies[0].append(...g.nodes);
  }
  cols.forEach(({label,sortable=true},i)=>{
    const th=node('th');th.scope='col';head.append(th);
    if(!label||!sortable){th.append(node('span',()=>t(label??'chapters.actions'),label?'':'sr-only'));return;}
    const b=node('button',()=>t(label),'sort-heading');b.type='button';
    b.onclick=()=>{sort.descending=sort.column===i&&!sort.descending;sort.column=i;order();onSort?.();};
    th.append(b);
  });
  const body=el.createTBody();
  controllers.set(el,(rows,draw)=>{
    body.replaceChildren();groups=[];
    Array.from(rows).forEach((row,index)=>{
      const tr=body.insertRow();draw(tr,row,index);
      const nodes=[tr];while(nodes.at(-1).nextElementSibling)nodes.push(nodes.at(-1).nextElementSibling);
      groups.push({nodes,values:cols.map((c,i)=>c.value?c.value(row,index):tr.cells[i]?.textContent??'')});
    });
    order();
  });
  return el;
}
export function renderRows(el,rows,draw){controllers.get(el)(rows,draw);}
