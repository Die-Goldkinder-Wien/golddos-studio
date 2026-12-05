import {t,problem} from '../i18n.js';
import {select,choices,words,optional} from '../story/form.js';
import {slug,unique} from '../story/change-set.js';
import {repeat} from './records.js';
import {conditionField} from './calls.js';

export function objectivesForm(host,book,ref) {
  const chapter=book.get(ref);
  const read=repeat(host,Object.entries(chapter.objectives??{}),(el,entry)=>{
    const [key,old]=entry??[];
    const names=words(el,book,'objective',t('rules.param-objective'),{key:old?.label});
    const opt=select(el,'optional',t('chapters.goalType'),[['no',t('chapters.requiredGoal')],['yes',t('chapters.extraGoal')]],old?.optional?'yes':'no');
    return ()=>({key,names:names(),optional:opt.value==='yes'});
  },t('chapters.addGoal'));
  const mode=select(host,'completion',t('chapters.completion'),[['explicit',t('chapters.explicit')],['automatic',t('chapters.automatic')]],chapter.completion?.mode);
  const when=conditionField(optional(host,t('rules.onlyWhen')),book,chapter.completion?.when,true);
  const next=select(host,'nextChapter',t('chapters.nextChapter'),[['',t('chapters.noNext')],...choices(book,book.game.chapters)],chapter.completion?.nextChapter??'');
  return tx=>{
    const d=tx.update(ref),map=Object.create(null),rows=read(),used=new Set(Object.keys(chapter.objectives??{}));
    for(const r of rows){
      const key=r.key??unique(slug(r.names[book.language]),k=>used.has(k));used.add(key);
      map[key]={...d.objectives?.[key],label:tx.text(ref,`goal.${key}`,r.names,d.objectives?.[key]?.label),optional:r.optional};
    }
    if(rows.length)d.objectives=map;else delete d.objectives;
    const cond=when(tx,ref,'completion');
    if(d.completion||cond||next.value||mode.value!=='explicit'){
      (d.completion??={}).mode=mode.value;
      if(cond)d.completion.when=cond;else delete d.completion.when;
      if(next.value)d.completion.nextChapter=next.value;else delete d.completion.nextChapter;
    }
    return {view:'chapters',ref,detail:'goals'};
  };
}

export function gameForm(host,book) {
  const ref=book.manifest.entryGame,game=book.game,props=book.schema.$defs.game.properties;
  const names=props.title&&words(host,book,'title',t('chapters.gameTitle'),{key:game.title,required:false});
  const layout=book.schema.$defs.hudLayout?.properties.mode&&select(host,'layout',t('chapters.displayMode'),[
    ['',t('objects.default')],['flow',t('chapters.flow')],['overlay',t('chapters.overlay')]
  ],game.hud?.layout?.mode??'');
  const saveBox=props.saves&&optional(host,t('chapters.saveSlots'));
  const slots=saveBox&&repeat(saveBox,Object.entries(game.saves?.slots??{}),(el,entry)=>{
    const [id,key]=entry??[],name=words(el,book,'slotName',t('common.name'),{key});
    const auto=select(el,'auto',t('chapters.autoSave'),[['no',t('common.no')],['yes',t('common.yes')]],id&&id===game.saves?.auto?'yes':'no');
    return ()=>({id,key,name:name(),auto:auto.value==='yes'});
  },t('chapters.addSlot'));
  const manual=saveBox&&select(saveBox,'manual',t('chapters.manualSave'),[['no',t('common.no')],['yes',t('common.yes')]],game.saves?.manual?'yes':'no');
  return tx=>{
    const d=tx.update(ref);
    if(names){const titles=names();if(Object.values(titles).some(Boolean))d.title=tx.text(ref,'title',titles,d.title);else delete d.title;}
    if(layout?.value)((d.hud??={}).layout??={}).mode=layout.value;else if(layout&&d.hud?.layout)delete d.hud.layout.mode;
    if(slots){
      const rows=slots(),map=Object.create(null),used=new Set(Object.keys(game.saves?.slots??{}));let auto;
      for(const row of rows){
        const key=row.id??unique(slug(row.name[book.language]),k=>used.has(k));used.add(key);
        map[key]=tx.text(ref,`save.${key}`,row.name,row.key);
        if(row.auto){if(auto)throw problem('chapters.oneAuto');auto=key;}
      }
      if(rows.length){d.saves={...d.saves,slots:map,manual:manual.value==='yes'};if(auto)d.saves.auto=auto;else delete d.saves.auto;}
      else delete d.saves;
    }
    return {view:'chapters'};
  };
}
