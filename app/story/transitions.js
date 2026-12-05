import {sceneCallRoots,matchingCalls} from './action-sources.js';

export function outgoing(book,chapter,scene) {
  const roots=sceneCallRoots(book,chapter,scene),result=[];
  for(const {root,site,via} of matchingCalls(book,chapter,roots,(call,role)=>role==='action'&&call.type==='core:transition')){
    const {owner,path,route,call}=site;
    result.push({scene,chapter,owner,path,route,label:[...root.labels,...via].join(' › '),
      destination:call.params.scene,revision:book.info.savedRevision});
  }
  return result;
}
