import {t} from '../i18n.js';
import {$,node} from '../display.js';
import {action} from '../story/form.js';
import {RegularStartDraft,ProfileDraft,NEW_PROFILE} from '../story/profile-draft.js';
import {profileFields} from './profile-fields.js';

const tabs={entry:'chapters.entryTab',inventory:'chapters.startItems',flags:'chapters.flagsTab',objectives:'chapters.objectivesTab'};
const countText=(n,zero,one,many)=>t(`chapters.${n===0?zero:n===1?one:many}`,{count:n});

export class ChapterProfiles {
  constructor(book,ref,profile,{edit,navigate,test}) {
    Object.assign(this,{book,ref,profile,edit,navigate,test});
    this.draft=profile?new ProfileDraft(book,ref,profile):new RegularStartDraft(book,ref);
    const props=book.schema.$defs.profile.properties;
    this.supported=['entry',...(props.items?['inventory']:[]),'flags',...(props.suppliedObjectives?['objectives']:[])];
  }
  get title() {
    if(!this.profile)return t('chapters.startSetups');
    return this.draft.values.name.trim()||(this.profile===NEW_PROFILE?t('chapters.newProfile'):this.book.name(this.profile));
  }
  get regular(){return this.profile===this.book.get(this.ref).entryProfile;}
  mount(host) {
    this.last=null;
    if(!this.profile){this.overview(host);this.sync();return;}
    const nav=$('profileSections');nav.replaceChildren();this.hints={};
    for(const key of this.supported){
      const b=action(null,()=>this.navigate(this.profile,key),'menu-entry'),hint=node('small');
      b.dataset.profileTab=key;b.setAttribute('aria-current',String(key===this.tab));
      const label=node('span',t(tabs[key]));label.append(hint);b.append(label);nav.append(b);this.hints[key]=hint;
    }
    $('testProfile').disabled=this.profile===NEW_PROFILE;
    $('testProfile').onclick=()=>this.test(this.ref,this.profile);
    $('testProfile').title=t(this.profile===NEW_PROFILE?'common.saveDraftFirst':'chapters.testSavedProfile');
    this.fields=profileFields(host,this.draft,this.tab,this.edit);
    host.prepend(node('h2',t(tabs[this.tab])));
    this.sync();
  }
  overview(host) {
    const bar=node('div',null,'chapter-table-actions');
    bar.append(action(t('chapters.addSetup'),()=>this.navigate(NEW_PROFILE),'primary'));
    const table=node('table',null,'chapter-table profile-table');table.setAttribute('aria-labelledby','pageTitle');
    const head=table.createTHead().insertRow();
    for(const key of ['common.name','common.scene','chapters.regularEntry',null]){
      const th=node('th');th.scope='col';
      th.append(node('span',t(key??'chapters.actions'),key?'':'sr-only'));head.append(th);
    }
    const body=table.createTBody();this.radios=[];
    for(const id of this.book.get(this.ref).profiles){
      const tr=body.insertRow(),name=this.book.name(id);tr.dataset.profile=id;
      tr.insertCell().append(action(name,()=>this.navigate(id),'chapter-link'));
      tr.insertCell().textContent=this.book.name(this.book.get(id).scene);
      const label=node('label',null,'profile-radio'),radio=node('input');
      radio.type='radio';radio.name='regularProfile';radio.value=id;
      radio.setAttribute('aria-label',t('chapters.chooseRegular',{name}));
      radio.onchange=()=>{if(radio.checked)this.edit(id,true,this.draft);};
      label.append(radio);tr.insertCell().append(label);this.radios.push(radio);
      const test=action(t('chapters.testFromHere'),()=>this.test(this.ref,id));
      test.title=t('chapters.testSavedProfile');tr.insertCell().append(test);
    }
    host.replaceChildren(bar,table);
  }
  sync() {
    if(this.last===this.draft.text)return;
    this.last=this.draft.text;
    if(!this.profile){for(const r of this.radios)r.checked=r.value===this.last;return;}
    const v=this.draft.values;
    $('pageTitle').textContent=this.title;
    this.fields(v);
    this.hints.entry.textContent=[this.book.name(v.scene),v.entry].filter(Boolean).join(' · ');
    if(this.hints.inventory){
      this.hints.inventory.textContent=this.draft.validQuantities(v.items)
        ?countText(v.items.reduce((n,row)=>n+(row.count??1),0),'noSuppliedItems','oneSuppliedItem','suppliedItems')
        :t('chapters.checkQuantity');
    }
    this.hints.flags.textContent=countText(Object.keys(v.flags).length,'inheritFlags','oneProfileFlag','profileFlags');
    if(this.hints.objectives)this.hints.objectives.textContent=countText(v.suppliedObjectives.length,'noSuppliedGoals','oneSuppliedGoal','suppliedGoals');
  }
}
