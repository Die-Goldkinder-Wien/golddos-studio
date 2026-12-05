import {t,problem} from '../i18n.js';
import {Draft} from '../draft.js';
import {ChangeSet,required} from './change-set.js';

// A route for an unsaved alternative; registered references always start with "profile:".
export const NEW_PROFILE='new';

// Only the overview can choose a different regular profile. The scene is a
// consequence of that choice, not a way to look up a profile.
export class RegularStartDraft extends Draft {
  constructor(book,chapter) {
    super({text:book.get(chapter).entryProfile});
    Object.assign(this,{book,chapter});
  }
  async save() {
    const tx=new ChangeSet(this.book),ch=tx.update(this.chapter),id=this.text;
    if(!ch.profiles.includes(id))throw problem('story.rescan');
    const p=tx.doc(id);
    if(p.chapter!==this.chapter||!ch.scenes.includes(p.scene))throw problem('chapters.notMember');
    ch.entryProfile=id;ch.entryScene=p.scene;
    await tx.commit();this.base.text=this.text;
  }
}

export class ProfileDraft extends Draft {
  constructor(book,chapter,id) {
    const ch=book.get(chapter),p=id===NEW_PROFILE?null:book.get(id);
    super({text:JSON.stringify({name:p?book.name(id):'',scene:p?.scene??ch.entryScene,entry:p?.entry??'',
      flags:p?.flags??{},items:p?.items??[],suppliedObjectives:p?.suppliedObjectives??[]})});
    Object.assign(this,{book,chapter,id,props:book.schema.$defs.profile.properties});
  }
  get values(){return JSON.parse(this.text);}
  validQuantities(rows) {
    const {minimum,maximum}=this.book.schema.$defs.quantity;
    return rows.every(({count=1})=>Number.isSafeInteger(count)&&count>=minimum&&count<=maximum);
  }
  async save() {
    const v=this.values,base=JSON.parse(this.base.text),fresh=this.id===NEW_PROFILE;
    const changed=k=>fresh||JSON.stringify(base[k])!==JSON.stringify(v[k]);
    const tx=new ChangeSet(this.book),ch=tx.doc(this.chapter);
    const name=required(v.name,t('common.name'));
    if(!ch.scenes.includes(v.scene))throw problem('chapters.notMember');
    const id=fresh?tx.create('profile',name,{chapter:this.chapter,scene:v.scene,flags:{}}):this.id;
    const p=tx.update(id);
    if(fresh)tx.update(this.chapter).profiles.push(id);
    if(changed('name'))tx.alias(id,name);
    p.scene=v.scene;p.flags=v.flags;
    if(this.props.entry&&changed('entry')){
      if(v.entry)p.entry=v.entry;else delete p.entry;
    }
    if(this.props.items&&changed('items')){
      if(!this.validQuantities(v.items)){
        const {minimum,maximum}=this.book.schema.$defs.quantity;
        throw problem('chapters.itemQuantity',{min:minimum,max:maximum});
      }
      if(v.items.length)p.items=v.items;else delete p.items;
    }
    if(this.props.suppliedObjectives&&changed('suppliedObjectives')){
      if(v.suppliedObjectives.length)p.suppliedObjectives=v.suppliedObjectives;else delete p.suppliedObjectives;
    }
    if(!fresh&&ch.entryProfile===id&&ch.entryScene!==p.scene)tx.update(this.chapter).entryScene=p.scene;
    await tx.commit();this.base.text=this.text;
    return {profile:id};
  }
}
