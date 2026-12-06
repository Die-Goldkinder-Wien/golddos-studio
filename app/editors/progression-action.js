import {t,problem} from '../i18n.js';
import {node} from '../display.js';
import {action,optional} from '../story/form.js';
import {callField,conditionField} from './calls.js';

export function sourceLink(ctl,source,label=source.labels.join(' → ')) {
  // HUD calls belong to the game document, not a scene or record editor.
  const route=source.route??{view:'tools',tool:'filesTool',file:ctl.book.manifest.definitions[source.owner]};
  const command=source.role==='condition'?'progressionCondition':'progressionAction';
  return action(label,()=>ctl.visit(route,()=>ctl.openCommand(command,source.owner,{...source,route})),'chapter-link');
}

// Edit exactly the call named by the Engine walker, even within a reply,
// success sequence, inherited verb, recipe or HUD button.
export function progressionActionForm(host,book,owner,source) {
  if(book.info.savedRevision!==source.revision)throw problem('story.rescan');
  const locate=doc=>{
    for(const [call,role,path] of book.calls(doc))
      if(role===source.role&&path===source.path&&call.type===source.call.type)return call;
    throw problem('story.rescan');
  };
  const original=locate(book.get(owner)),chapter=source.chapter&&book.get(source.chapter),scene=source.scene&&book.get(source.scene);
  const condition=source.role==='condition';
  host.append(node('p',source.labels.join(' → ')),node('p',t(condition?'chapters.conditionOwner':'chapters.actionOwner',{name:book.name(owner)}),'subtle'));
  const step=!condition&&/\/(?:steps|success|onComplete|before|after)\/\d+$/.test(source.path);
  const read=condition?conditionField(host,book,original,false,chapter,scene):
    callField(host,book,original,{kinds:step?['action','effect']:[source.role],chapter,scene});
  const when=step&&conditionField(optional(host,t('rules.onlyWhen')),book,original.when,true,chapter,scene);
  return tx=>{
    const call=locate(tx.update(owner)),key='action'+source.path.replaceAll('/','.');
    Object.assign(call,read(tx,owner,key));
    if(when){const c=when(tx,owner,key+'.when');if(c)call.when=c;else delete call.when;}
    return source.route;
  };
}
