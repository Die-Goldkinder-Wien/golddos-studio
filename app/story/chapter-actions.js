import {t} from '../i18n.js';
import {inventoryEntries} from './inventory.js';
import {matchingActions,sceneActionRoots} from './action-sources.js';

function* inventoryRoots(book,chapter) {
  const entries=inventoryEntries(book,chapter),names=new Map(),slots=new Map();
  for(const {item} of entries){
    const name=book.name(item);names.set(name,(names.get(name)??0)+1);
  }
  for(const {slot,item} of entries){
    const name=book.name(item),label=names.get(name)>1?`${name} (${slot})`:name;
    slots.set(slot,label);
    const call=book.get(item).action;
    if(call)yield {call,owner:item,path:'/action',route:{view:'objects',ref:item,chapter},
      labels:[t('chapters.inventory'),t('chapters.inspectItem',{name:label})]};
  }
  for(const [i,r] of (book.get(chapter).inventory?.recipes??[]).entries()){
    yield {call:r.action,owner:chapter,path:`/inventory/recipes/${i}/action`,
      route:{view:'chapters',ref:chapter,detail:'inventory',tab:'recipes'},
      labels:[t('chapters.inventory'),`${slots.get(r.a)} + ${slots.get(r.b)}`,book.table()[r.label]]};
  }
}

// Only buttons placed in the in-game menu or shortcuts can initiate an
// action. A submenu opener can itself be restricted to a chapter or scene.
function* hudRoots(book,chapter) {
  const hud=book.game.hud;
  if(!hud?.buttons)return;
  const pages=hud.menu?.pages??{},scenes=book.get(chapter).scenes,locations=new Map();
  const shortcuts=hud.components?.shortcuts?.visible===false?[]:hud.shortcuts??[];
  for(const scene of scenes){
    const ids=new Set([...shortcuts,...(pages.pause?.buttons??[])]);
    for(const id of ids){
      const b=hud.buttons[id];
      if((b.chapter&&b.chapter!==chapter)||(b.scene&&b.scene!==scene))continue;
      if(b.page)for(const child of pages[b.page].buttons)ids.add(child);
      if(b.action){
        if(!locations.has(id))locations.set(id,[]);
        locations.get(id).push(scene);
      }
    }
  }
  for(const [id,where] of locations){
    const b=hud.buttons[id],labels=[t('chapters.gameButton',{name:book.table()[b.label]??id})];
    if(b.scene||where.length!==scenes.length)labels.unshift(where.map(s=>book.name(s)).join(', '));
    yield {call:b.action,owner:book.manifest.entryGame,path:`/hud/buttons/${id}/action`,labels};
  }
}

function* chapterRoots(book,chapter) {
  for(const scene of book.get(chapter).scenes)yield* sceneActionRoots(book,chapter,scene);
  yield* inventoryRoots(book,chapter);
  yield* hudRoots(book,chapter);
}

// One read-only projection of the saved revision. Keep both the playable
// path and the exact call in its owning (possibly shared) raw definition.
export function* chapterActions(book,chapter,...types) {
  for(const {root,site,via} of matchingActions(book,chapter,chapterRoots(book,chapter),...types)){
    const labels=root.click?[t('chapters.clickObject',{name:root.labels[0]})]:[...root.labels];
    if(root.scene)labels.unshift(book.name(root.scene));
    yield {labels:[...labels,...via],chapter,scene:root.scene,call:site.call,revision:book.info.savedRevision,
      route:site.route,owner:site.owner,path:site.path};
  }
}
