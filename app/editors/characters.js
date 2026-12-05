import {t} from '../i18n.js';
import {node,pretty} from '../display.js';
import {NAMES_FILE} from '../story/names.js';
import {action,input,select,choices,words,group,toggleGroup} from '../story/form.js';
import {thumbnail,visits,row} from './records.js';
import {clipPreview} from './animation.js';

const notes=['personality','motivation','voice'];
const tabs=['profile','look','role','appearances'];
const design=(book,ref)=>book.files.get(NAMES_FILE).data.characters?.[ref]??{};

export function notesForm(host,book,ref) {
  host.append(node('p',t('characters.private'),'subtle'));
  const name=input(host,'name',t('common.name'),book.name(ref));
  const fields=notes.map(k=>[k,input(host,k,t(`characters.${k}`),design(book,ref)[k]??'',{multiline:true,required:false})]);
  return tx=>{
    tx.alias(ref,name.value);
    const entries=tx.edit(NAMES_FILE).characters??={};
    entries[ref]={...entries[ref],...Object.fromEntries(fields.map(([k,f])=>[k,f.value.trim()]))};
    return {view:'figures',ref,detail:'profile'};
  };
}

export function roleForm(host,book,ref) {
  const sprite=book.get(ref).template.sprite, current=book.speakerOf(ref);
  const role=select(host,'speaker',t('characters.role'),[
    ['',t('characters.silent')],['new',t('characters.createRole')],...choices(book,book.refs('speaker'))
  ],current??'');
  const fresh=group(host), names=words(fresh,book,'roleName',t('figures.speakerName'),{initial:book.name(ref)});
  const pose= sprite && select(host,'speaking',t('characters.speakingPose'),[
    ['',t('characters.noPose')],...Object.keys(sprite.states).map(k=>[k,pretty(k)])
  ],sprite.speaking);
  const update=()=>{toggleGroup(fresh,role.value==='new');if(pose)pose.disabled=!role.value;};
  role.onchange=update;update();
  return tx=>{
    let id=role.value;
    if(id==='new'){
      const values=names();id=tx.create('speaker',values[book.language],{});
      tx.update(id).name=tx.text(id,'name',values);
    }
    const map=tx.edit(NAMES_FILE).speakers??={};
    if(id)map[ref]=id;else delete map[ref];
    if(sprite){
      const target=tx.update(ref).template.sprite;
      if(id&&pose.value)Object.assign(target,{speaker:id,speaking:pose.value});
      else {delete target.speaker;delete target.speaking;}
    }
    return {view:'figures',ref,detail:'role'};
  };
}

export function drawCharacter(body,book,ref,ctl) {
  const tab=tabs.includes(ctl.detail)?ctl.detail:'profile', nav=node('div',null,'record-tabs');
  ctl.detail=tab;
  for(const k of tabs){
    const b=action(t(`characters.${k}`),()=>ctl.select('figures',ref,k),'menu-entry');
    b.dataset.section=k;b.setAttribute('aria-pressed',String(tab===k));nav.append(b);
  }
  body.append(nav);
  const template=book.get(ref).template, role=book.speakerOf(ref);
  if(tab==='profile'){
    body.append(action(t('characters.editNotes'),()=>ctl.command('notes',ref)));
    for(const k of notes)body.append(node('h3',t(`characters.${k}`)),node('p',design(book,ref)[k]||t('characters.noNote')));
  }else if(tab==='look'){
    body.append(action(t('story.editTemplate'),()=>ctl.command('figure',ref)),thumbnail(book,template.asset));
    const states=Object.entries(template.sprite?.states??{});
    if(states.length){
      const state=select(body,'previewState',t('figures.states'),states.map(([k])=>[k,pretty(k)]),template.sprite.initial);
      const sample=node('div');body.append(sample);
      const show=()=>{sample.replaceChildren();clipPreview(sample,book,template.sprite.states[state.value],template);};
      state.onchange=show;show();
    }
  }else if(tab==='role'){
    body.append(row(role?book.name(role):t('characters.silent'),template.sprite?.speaking?pretty(template.sprite.speaking):'',[
      action(t('characters.linkRole'),()=>ctl.command('role',ref)),
      ...(role?[action(t('characters.openRole'),()=>ctl.visit({view:'dialogues',ref:role}))]:[])
    ]));
  }else{
    body.append(action(t('story.placeInScene'),()=>ctl.command('placeFigure',ref)),...visits(book,book.scenesWith(ref),ctl,ref));
    body.append(node('h3',t('editors.dialogues')));
    let count=0;
    for(const dialogue of book.refs('dialogue')){
      for(const [id,line] of Object.entries(book.get(dialogue).nodes)){
        if(line.speaker!==role)continue;
        count++;body.append(row(book.name(dialogue),book.table()[line.text],[
          action(t('editors.openDialogue'),()=>ctl.visit({view:'dialogues',ref:dialogue,detail:id}))
        ]));
      }
    }
    if(!count)body.append(node('p',t('editors.noUses'),'subtle'));
  }
}
