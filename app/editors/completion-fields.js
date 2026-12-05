import {t} from '../i18n.js';
import {node} from '../display.js';
import {action,select,choices,wordFields,optional} from '../story/form.js';
import {conditionField} from './calls.js';

// Keep the native fields (including optional translations) focused when
// their draft changes; Undo and Redo can also replace their values.
export function nameEditor(host,book,name,label,change) {
  const fields=wordFields(host,book,name,t(label));
  for(const [tag,f] of fields)f.oninput=()=>change(tag,f.value);
  return names=>{
    for(const [tag,f] of fields)if(f.value!==(names[tag]??''))f.value=names[tag]??'';
  };
}

export function completionFields(panel,ctl) {
  const {book,ref}=ctl;
  const mode=node('fieldset',null,'completion-mode');mode.append(node('legend',t('chapters.whenEnd')));
  const radios=['automatic','explicit'].map(id=>{
    const label=node('label',null,'check'),radio=node('input');radio.type='radio';radio.name='completion';radio.value=id;
    radio.onchange=()=>{if(radio.checked)ctl.change(v=>{v.mode=id;});};
    label.append(radio,node('span',t(`chapters.${id}`)));mode.append(label);return radio;
  });
  const actions=node('div',null,'completion-actions');
  if(ctl.finish.length)actions.append(node('span',t('chapters.finishAction')),ctl.links(ctl.finish));
  else actions.append(node('span',t('chapters.noFinishAction'),'subtle'));
  mode.append(actions);panel.append(mode);
  const next=select(panel,'nextChapter',t('chapters.nextChapter'),[['',t('chapters.noNext')],...choices(book,book.game.chapters)]);
  next.onchange=()=>ctl.change(v=>{v.next=next.value;});

  const fold=optional(panel,t('chapters.extraCondition'));fold.dataset.fold='condition';
  fold.append(node('p',t('chapters.completionHint'),'subtle'));
  const fields=node('div');fold.append(fields);let read,bound;
  function capture(){
    const when=read(null,ref,'completion')??null;
    bound=JSON.stringify(when);ctl.change(v=>{v.when=when;});
  }
  fields.oninput=e=>{if(!e.target.matches('select'))capture();};
  fields.onchange=capture;

  const rewards=optional(panel,t('chapters.rewards'));rewards.dataset.fold='rewards';
  const rows=node('div',null,'editor-rows');
  rewards.append(node('p',t('chapters.rewardHint'),'subtle'),rows,
    action(t('chapters.addReward'),()=>ctl.change(v=>v.rewards.push({id:null,names:{}}))));
  let structure,setNames=[];
  return v=>{
    for(const r of radios)r.checked=r.value===v.mode;
    actions.hidden=v.mode!=='explicit';next.value=v.next;
    if(bound!==JSON.stringify(v.when)){
      fields.replaceChildren();read=conditionField(fields,book,v.when,true,book.get(ref));bound=JSON.stringify(v.when);
    }
    const ids=JSON.stringify(v.rewards.map(r=>r.id));
    if(ids!==structure){
      structure=ids;rows.replaceChildren();
      setNames=v.rewards.map((r,i)=>{
        const row=node('fieldset',null,'editor-row');
        row.append(node('legend',r.id??t('chapters.newReward')));
        const sync=nameEditor(row,book,'reward','chapters.rewardName',(tag,text)=>ctl.change(data=>{data.rewards[i].names[tag]=text;}));
        row.append(action(t('editors.remove'),()=>ctl.change(data=>data.rewards.splice(i,1))));
        rows.append(row);return sync;
      });
    }
    setNames.forEach((set,i)=>set(v.rewards[i].names));
  };
}
