import {t,problem} from '../i18n.js';
import {node} from '../display.js';
import {optional} from '../story/form.js';
import {callField,conditionField} from './calls.js';

// Edit exactly the call named by the Engine walker, even within a reply,
// success sequence, inherited verb, recipe or HUD button.
export function progressionActionForm(host,book,owner,source) {
  if(book.info.savedRevision!==source.revision)throw problem('story.rescan');
  const locate=doc=>{
    for(const [call,role,path] of book.calls(doc))
      if(role==='action'&&path===source.path&&call.type===source.call.type)return call;
    throw problem('story.rescan');
  };
  const original=locate(book.get(owner)),chapter=book.get(source.chapter);
  host.append(node('p',source.labels.join(' → ')),node('p',t('chapters.actionOwner',{name:book.name(owner)}),'subtle'));
  const step=/\/\d+$/.test(source.path);
  const read=callField(host,book,original,{kinds:step?['action','effect']:['action'],chapter});
  const when=step&&conditionField(optional(host,t('rules.onlyWhen')),book,original.when,true,chapter);
  return tx=>{
    const call=locate(tx.update(owner)),key='action'+source.path.replaceAll('/','.');
    Object.assign(call,read(tx,owner,key));
    if(when){const c=when(tx,owner,key+'.when');if(c)call.when=c;else delete call.when;}
    return source.route;
  };
}
