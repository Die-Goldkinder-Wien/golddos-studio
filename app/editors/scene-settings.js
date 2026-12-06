import {t} from '../i18n.js';
import {node} from '../display.js';
import {Draft} from '../draft.js';
import {ChangeSet} from '../story/change-set.js';
import {editScene} from '../story/chapters.js';
import {locationSelect,optional,wordFields} from '../story/form.js';

class SceneSettingsDraft extends Draft {
  constructor(book,ref){
    const scene=book.get(ref);
    const titles=Object.fromEntries(book.languages.map(tag=>{
      const text=book.table(tag)[scene.title];return [tag,typeof text==='string'?text:''];
    }));
    super({path:book.manifest.definitions[ref],text:JSON.stringify({titles,location:scene.location})});
    Object.assign(this,{book,ref});
  }
  async save(){
    const tx=new ChangeSet(this.book);
    const before=JSON.parse(this.base.text),{titles,location}=JSON.parse(this.text);
    editScene(tx,this.ref,{location,titles:JSON.stringify(titles)!==JSON.stringify(before.titles)?titles:undefined});
    await tx.commit();
    this.base.text=this.text;
  }
}

export class SceneSettings {
  constructor(host,edit){Object.assign(this,{host,edit});}
  attach(book,ref,reuse=true){
    if(!reuse||this.draft?.ref!==ref||(!this.draft.dirty&&this.draft.book!==book))
      this.draft=new SceneSettingsDraft(book,ref);
  }
  get values(){
    const text=this.draft.text;
    if(text!==this.parsed){this.parsed=text;this.data=JSON.parse(text);}
    return this.data;
  }
  change(apply){
    if(this.locked)return;
    const values=JSON.parse(this.draft.text);apply(values);
    this.edit(JSON.stringify(values),true,this.draft);
  }
  mount(keepOpen){
    const {host,draft:{book},namePanel,locationPanel,translations}=this;
    const wasOpen=(panel,fallback)=>keepOpen?(panel?.open??fallback):fallback;
    const label=t('chapters.sceneName');
    host.replaceChildren(node('h2',t('chapters.settings')));
    const name=this.namePanel=optional(host,label);
    name.id='sceneNameSettings';name.open=wasOpen(namePanel,true);
    this.fields=wordFields(name,book,'sceneName',label,{values:this.values.titles,separateCaption:true});
    this.translations=name.querySelector('details');
    if(this.translations)this.translations.open=wasOpen(translations,false);
    const location=this.locationPanel=optional(host,t('chapters.location'));
    location.id='sceneLocationSettings';location.open=wasOpen(locationPanel,true);
    location.firstElementChild.id='sceneLocationLabel';
    this.picker=locationSelect(location,book,this.values.location,'');
    this.picker.id='sceneLocation';
    this.picker.setAttribute('aria-labelledby','sceneLocationLabel');
    for(const [tag,field] of this.fields)field.oninput=()=>this.change(v=>{v.titles[tag]=field.value;});
    this.picker.onchange=()=>this.change(v=>{v.location=this.picker.value;});
    this.sync(this.locked);
  }
  sync(locked){
    this.locked=!!locked;
    const {titles,location}=this.values;
    for(const [tag,field] of this.fields){
      field.disabled=this.locked;
      if(field.value!==titles[tag])field.value=titles[tag];
    }
    this.picker.disabled=this.locked;this.picker.value=location;
  }
}
