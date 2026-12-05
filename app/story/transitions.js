import {sceneActionRoots,matchingActions} from './action-sources.js';

export function outgoing(book,chapter,scene) {
  const roots=sceneActionRoots(book,chapter,scene),result=[];
  for(const {root,site,via} of matchingActions(book,chapter,roots,'core:transition')){
    const {owner,path,route,call}=site;
    result.push({scene,chapter,owner,path,route,label:[...root.labels,...via].join(' › '),
      destination:call.params.scene,revision:book.info.savedRevision});
  }
  return result;
}
