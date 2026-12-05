import {t,uiLanguage} from '../i18n.js';
import {node} from '../display.js';
import {table,renderRows} from '../data-table.js';
import {action} from '../story/form.js';

export const overviews={
  places:{title:'story.placeOverview',back:'story.toPlaceOverview',search:'story.searchPlaces',empty:'story.noPlaces',
    style:'place-table',inScene:s=>[s.location]},
  figures:{title:'story.figureOverview',back:'story.toFigureOverview',search:'story.searchFigures',empty:'story.noFigures',
    style:'figure-table',inScene:s=>s.objects.map(o=>o.entity)}
};

export function drawLibraryOverview(host,book,refs,config,state,open,changed){
  const records=refs.map(ref=>({ref,name:book.name(ref),scenes:[],chapters:new Set()}));
  const byRef=new Map(records.map(r=>[r.ref,r])),byScene=new Map();
  for(const scene of book.refs('scene')){
    const used=[...new Set(config.inScene(book.get(scene)))].map(ref=>byRef.get(ref)).filter(Boolean);
    for(const record of used)record.scenes.push(book.name(scene));
    byScene.set(scene,used);
  }
  const chapters=book.refs('chapter');
  for(const ch of chapters)for(const scene of book.get(ch).scenes)
    for(const record of byScene.get(scene)??[])record.chapters.add(ch);
  const filters=node('div',null,'filterbar'),search=node('input'),filter=node('select');
  search.type='search';search.value=state.query??'';
  filter.append(new Option(t('common.all'),''),new Option(t('scene.withoutChapter'),'-'),
    ...chapters.map(ch=>new Option(book.name(ch),ch)));
  filter.value=state.filter==='-'||chapters.includes(state.filter)?state.filter:'';
  for(const [key,control] of [[config.search,search],['story.chapter',filter]]){
    const label=node('label',t(key));label.append(control);filters.append(label);
  }
  const order=/^[+-][012]$/.test(state.sort)?state.sort:'+0';
  const sort={column:Number(order[1]),descending:order[0]==='-'};
  const list=table(t(config.title),['common.name','shell.scenes','story.chapters'],config.style,sort,()=>{
    state.sort=`${sort.descending?'-':'+'}${sort.column}`;changed();
  });
  const empty=node('p',t(config.empty),'subtle');
  function draw(){
    const q=search.value.trim().toLocaleLowerCase(uiLanguage),ch=filter.value;
    const rows=records.filter(p=>p.name.toLocaleLowerCase(uiLanguage).includes(q)&&
      (!ch||(ch==='-'?!p.chapters.size:p.chapters.has(ch))));
    renderRows(list,rows,(tr,p)=>{
      tr.insertCell().append(action(p.name,()=>open(p.ref),'chapter-link'));
      tr.insertCell().textContent=p.scenes.join(', ')||'—';
      tr.insertCell().textContent=[...p.chapters].map(ch=>book.name(ch)).join(', ')||'—';
    });
    empty.hidden=!!rows.length;
  }
  search.oninput=filter.onchange=()=>{
    state.query=search.value||undefined;state.filter=filter.value||undefined;draw();changed();
  };
  host.append(filters,list,empty);draw();
}
