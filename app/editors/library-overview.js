import {t,uiLanguage} from '../i18n.js';
import {node} from '../display.js';
import {table,renderRows} from '../data-table.js';
import {action} from '../story/form.js';
import {inventoryEntries} from '../story/inventory.js';
import {invocationRefs,matchingCalls,reachable,sceneCallRoots} from '../story/action-sources.js';
import {chapterOnlyRoots} from '../story/chapter-actions.js';

function conversationRefs(book,roots){
  const refs=new Set();
  for(const {site} of matchingCalls(book,null,roots,(call,role)=>role==='action'&&call.type==='core:dialogue',{once:true})){
    const ref=site.call.params.dialogue;
    if(refs.has(ref))continue;
    refs.add(ref);
    const dialogue=book.get(ref);
    for(const id of reachable(dialogue))refs.add(dialogue.nodes[id].speaker);
  }
  return refs;
}

const placedEntities=scene=>scene.objects.map(o=>o.entity);

export const overviews={
  places:{title:'story.placeOverview',back:'story.toPlaceOverview',search:'story.searchPlaces',empty:'story.noPlaces',
    style:'place-table',inScene:s=>[s.location]},
  figures:{title:'story.figureOverview',back:'story.toFigureOverview',search:'story.searchFigures',empty:'story.noFigures',
    style:'figure-table',inScene:placedEntities},
  objects:{search:'objects.search',empty:'objects.noMatches',style:'object-table',lists:{
    item:{title:'objects.inventoryItems',inChapter:(book,ch)=>inventoryEntries(book,ch).map(entry=>entry.item)},
    entity:{title:'objects.sceneObjects',inScene:placedEntities}
  }},
  dialogues:{style:'dialogue-table',inScene:(_,book,scene)=>conversationRefs(book,sceneCallRoots(book,null,scene)),
    inChapter:(book,ch)=>conversationRefs(book,chapterOnlyRoots(book,ch,true)),
    lists:{
      dialogue:{title:'editors.dialogues',search:'conversations.searchDialogues',empty:'conversations.noDialogues'},
      speaker:{title:'characters.roles',search:'conversations.searchRoles',empty:'conversations.noRoles'}
    }},
  interactions:{style:'interaction-table',inScene:(_,book,scene)=>invocationRefs(book,sceneCallRoots(book,null,scene)),
    // Registration belongs in the chapter column, but is not a puzzle trigger.
    inChapter:(book,ch)=>[...invocationRefs(book,chapterOnlyRoots(book,ch)),...(book.get(ch).puzzles??[])],
    lists:{
      event:{title:'rules.events',search:'rules.searchEvents',empty:'rules.noEvents'},
      puzzle:{title:'rules.puzzles',search:'rules.searchPuzzles',empty:'rules.noPuzzles'},
      view:{title:'rules.views',search:'rules.searchViews',empty:'rules.noViews'}
    }}
};

export function drawLibraryOverview(host,book,refs,config,state,open,changed){
  const records=refs.map(ref=>({ref,name:book.name(ref),scenes:[],chapters:new Set()}));
  const byRef=new Map(records.map(r=>[r.ref,r])),byScene=new Map();
  if(config.inScene)for(const scene of book.refs('scene')){
    const used=[...new Set(config.inScene(book.get(scene),book,scene))].map(ref=>byRef.get(ref)).filter(Boolean);
    for(const record of used)record.scenes.push(book.name(scene));
    byScene.set(scene,used);
  }
  const chapters=book.refs('chapter');
  for(const ch of chapters){
    for(const scene of book.get(ch).scenes)for(const record of byScene.get(scene)??[])record.chapters.add(ch);
    for(const ref of config.inChapter?.(book,ch)??[])byRef.get(ref)?.chapters.add(ch);
  }
  const filters=node('div',null,'filterbar'),search=node('input'),filter=node('select');
  search.type='search';search.value=state.query??'';
  filter.append(new Option(t('common.all'),''),new Option(t('scene.withoutChapter'),'-'),
    ...chapters.map(ch=>new Option(book.name(ch),ch)));
  filter.value=state.filter==='-'||chapters.includes(state.filter)?state.filter:'';
  for(const [key,control] of [[config.search,search],['story.chapter',filter]]){
    const label=node('label',t(key));label.append(control);filters.append(label);
  }
  const columns=['common.name',...(config.inScene?['shell.scenes']:[]),'story.chapters'];
  const order=/^[+-]\d$/.test(state.sort)&&Number(state.sort[1])<columns.length?state.sort:'+0';
  const sort={column:Number(order[1]),descending:order[0]==='-'};
  const list=table(t(config.title),columns,config.style,sort,()=>{
    state.sort=`${sort.descending?'-':'+'}${sort.column}`;changed();
  });
  const empty=node('p',t(config.empty),'subtle');
  function draw(){
    const q=search.value.trim().toLocaleLowerCase(uiLanguage),ch=filter.value;
    const rows=records.filter(p=>p.name.toLocaleLowerCase(uiLanguage).includes(q)&&
      (!ch||(ch==='-'?!p.chapters.size:p.chapters.has(ch))));
    renderRows(list,rows,(tr,p)=>{
      tr.insertCell().append(action(p.name,()=>open(p.ref),'chapter-link'));
      if(config.inScene)tr.insertCell().textContent=p.scenes.join(', ')||'—';
      tr.insertCell().textContent=[...p.chapters].map(ch=>book.name(ch)).join(', ')||'—';
    });
    empty.hidden=!!rows.length;
  }
  search.oninput=filter.onchange=()=>{
    state.query=search.value||undefined;state.filter=filter.value||undefined;draw();changed();
  };
  host.append(filters,list,empty);draw();
}
