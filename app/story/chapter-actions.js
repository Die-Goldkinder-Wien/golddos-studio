import {t} from '../i18n.js';
import {inventoryEntries} from './inventory.js';
import {matchingCalls,sceneCallRoots} from './action-sources.js';

function* chapterRecordRoots(book,chapter) {
  const entries=inventoryEntries(book,chapter),names=new Map(),slots=new Map();
  for(const {item} of entries){
    const name=book.name(item);names.set(name,(names.get(name)??0)+1);
  }
  for(const {slot,item} of entries){
    const name=book.name(item),label=names.get(name)>1?`${name} (${slot})`:name;
    slots.set(slot,label);
    for(const [call,role,path] of book.calls(book.get(item)))yield {call,role,owner:item,path,route:{view:'objects',ref:item,chapter},
      labels:[t('chapters.inventory'),t('chapters.inspectItem',{name:label})]};
  }
  const ch=book.get(chapter);
  for(const [call,role,path] of book.calls(ch)){
    const site={call,role,path,owner:chapter};
    if(path.startsWith('/completion/')){
      yield {...site,route:{view:'chapters',ref:chapter,detail:'goals',tab:'completion'},
        labels:[t('chapters.completion'),t('chapters.extraCondition')]};
    }else if(path.startsWith('/inventory/recipes/')){
      const r=ch.inventory.recipes[path.split('/')[3]];
      yield {...site,route:{view:'chapters',ref:chapter,detail:'inventory',tab:'recipes'},
        labels:[t('chapters.inventory'),`${slots.get(r.a)} + ${slots.get(r.b)}`,book.table()[r.label]]};
    }
  }
}

// Only buttons placed in the in-game menu or shortcuts can initiate an
// action. A submenu opener can itself be restricted to a chapter or scene.
function* hudRoots(book,chapter,scenes=book.get(chapter).scenes) {
  const hud=book.game.hud;
  if(!hud)return;
  const pages=hud.menu?.pages??{},locations=new Map();
  const shortcuts=hud.components?.shortcuts?.visible===false?[]:hud.shortcuts??[];
  for(const scene of scenes){
    const ids=new Set([...shortcuts,...(pages.pause?.buttons??[])]);
    for(const id of ids){
      const b=hud.buttons[id];
      if((b.chapter&&b.chapter!==chapter)||(b.scene&&b.scene!==scene))continue;
      if(b.page)for(const child of pages[b.page].buttons)ids.add(child);
      if(!locations.has(id))locations.set(id,[]);
      locations.get(id).push(scene);
    }
  }
  for(const [call,role,path] of book.calls(book.game)){
    const [,,section,id,field]=path.split('/'),labels=[];
    if(section==='buttons'){
      const where=locations.get(id);if(!where)continue;
      const b=hud.buttons[id];
      if(b.scene||where.length!==scenes.length)labels.push(where.map(s=>book.name(s)).join(', '));
      labels.push(t('chapters.gameButton',{name:book.table()[b.label]??id}));
    }else if(section==='components'&&hud.components[id].visible!==false)labels.push(t('chapters.hudComponent',{id}));
    else continue;
    if(role==='condition')labels.push(t(field==='visibleWhen'?'chapters.visibility':'chapters.availability'));
    yield {call,role,owner:book.manifest.entryGame,path,labels};
  }
}

export function* chapterOnlyRoots(book,chapter,assignedPuzzles,scene) {
  yield* chapterRecordRoots(book,chapter);
  yield* hudRoots(book,chapter,scene?[scene]:undefined);
  // Registered puzzle definitions (including on-demand hints) belong to this
  // chapter even before an author places a solve action. Membership is not a trigger.
  if(assignedPuzzles)for(const target of book.get(chapter).puzzles??[])yield {target,labels:[]};
}

function* chapterRoots(book,chapter,assignedPuzzles) {
  for(const scene of book.get(chapter).scenes)yield* sceneCallRoots(book,chapter,scene);
  yield* chapterOnlyRoots(book,chapter,assignedPuzzles);
}

// One read-only projection of the saved revision. Keep both the playable
// path and the exact call in its owning (possibly shared) raw definition.
function* callSources(book,chapter,roots,match,{once,scene}) {
  for(const {root,site,via} of matchingCalls(book,chapter,roots,match,{once})){
    const labels=root.click?[t('chapters.clickObject',{name:root.labels[0]})]:[...root.labels];
    if(root.scene)labels.unshift(book.name(root.scene));
    labels.push(...via);
    if(site.role==='condition')for(const part of site.path.matchAll(/\/params\/condition(?:s\/(\d+))?(?=\/|$)/g))
      labels.push(part[1]===undefined?t('rules.not'):t('chapters.conditionPart',{number:Number(part[1])+1}));
    yield {labels,chapter,scene:root.scene??scene,call:site.call,revision:book.info.savedRevision,
      role:site.role,route:site.route,owner:site.owner,path:site.path};
  }
}

export function chapterCalls(book,chapter,match,{once=false,assignedPuzzles=false}={}) {
  return callSources(book,chapter,chapterRoots(book,chapter,assignedPuzzles),match,{once});
}

export function sceneCalls(book,chapter,scene,match,{once=false}={}) {
  function* roots(){
    yield* sceneCallRoots(book,chapter,scene);
    if(chapter)yield* chapterOnlyRoots(book,chapter,true,scene);
  }
  return callSources(book,chapter,roots(),match,{once,scene});
}

export const chapterActions=(book,chapter,...types)=>
  chapterCalls(book,chapter,(call,role)=>role==='action'&&types.includes(call.type));
