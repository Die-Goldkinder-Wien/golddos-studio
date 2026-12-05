import {t,problem} from '../i18n.js';
import {node} from '../display.js';
import {choices,sceneUses,select} from '../story/form.js';

export function transitionFields(host,book,scene,original={}){
  const allowed=book.exitsFrom(scene);
  const destination=select(host,'destination',t('chapters.destination'),choices(book,allowed),original.scene);
  const entry=book.schema.$defs.transition?.properties.entry&&select(host,'entry',t('rules.param-entry'),[]);
  if(entry){
    const sync=()=>{
      const entries=destination.value?book.get(destination.value).entries:{};
      entry.replaceChildren(new Option(t('objects.default'),''),...Object.keys(entries??{}).map(k=>new Option(k,k)));
      if(destination.value===original.scene)entry.value=original.entry??'';
    };
    destination.onchange=sync;sync();
  }
  return ()=>{
    if(!allowed.includes(destination.value))throw problem('dialogue.invalidTarget');
    return {scene:destination.value,...(entry?.value&&{entry:entry.value})};
  };
}

// A focused editor for the exact call in its owning document. Keeping the rest
// of the call intact matters for conditional steps and shared entity templates.
export function transitionTargetForm(host,book,owner,source) {
  if(book.info.savedRevision!==source.revision)throw problem('story.rescan');
  const locate=doc=>{
    for(const [call,,path] of book.calls(doc))
      if(path===source.path&&call.type==='core:transition')return call.params;
    throw problem('story.rescan');
  };
  const original=locate(book.get(owner));
  host.append(node('p',source.label));
  if(owner===source.scene)sceneUses(host,book,source.scene);
  else host.append(node('p',t('chapters.sharedTrigger',{name:book.name(owner)}),'subtle'));
  const read=transitionFields(host,book,source.scene,original);
  return tx=>{
    const params=locate(tx.update(owner));
    delete params.entry;Object.assign(params,read());
    return source.route;
  };
}
