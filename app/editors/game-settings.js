import {t} from '../i18n.js';
import {$,node} from '../display.js';
import {action,group,select,wordFields} from '../story/form.js';
import {GameSettingsDraft} from '../story/game-settings-draft.js';
import {webFields} from './web-settings.js';

const pages={general:'chapters.general',display:'chapters.displayMode',saves:'chapters.saveSlots',web:'webSettings.heading'};

export class GameSettings {
  constructor({story,edit,navigate,assetName}){
    Object.assign(this,{story,edit,assetName,serial:0});
    for(const [page,label] of Object.entries(pages)){
      const b=action(()=>t(label),()=>navigate(page),'menu-entry');
      b.dataset.page=page;$('gameSettingsNav').append(b);
    }
  }
  async enter(detail,reuse){
    const book=await this.story.ready();
    if(!reuse||!this.draft||(book!==this.draft.book&&!this.draft.dirty))this.draft=new GameSettingsDraft(book);
    const supportsWeb=!!book.schema.$defs.game.properties.web;
    $('gameSettingsNav').querySelector('[data-page=web]').hidden=!supportsWeb;
    this.page=Object.hasOwn(pages,detail)&&(detail!=='web'||supportsWeb)?detail:'general';
    this.mount();
  }
  change(apply){
    const v=JSON.parse(this.draft.text);apply(v);this.edit(JSON.stringify(v),true,this.draft);
  }
  textFields(host,name,label,change,required){
    const fields=wordFields(host,this.draft.book,name,label,{separateCaption:true,required});
    for(const [tag,f] of fields)f.oninput=()=>this.change(v=>change(v,tag,f.value));
    return values=>{
      for(const [tag,f] of fields)if(f.value!==(values[tag]??''))f.value=values[tag]??'';
    };
  }
  mount(){
    const host=$('gameSettingsPage'),{book}=this.draft,props=book.schema.$defs.game.properties;
    for(const b of $('gameSettingsNav').children)b.setAttribute('aria-current',String(b.dataset.page===this.page));
    host.replaceChildren();this.syncFields=null;
    if(this.page==='general'&&props.title){
      const label=t('chapters.gameTitle');host.append(node('h2',label));
      const sync=this.textFields(host,'title',label,(v,tag,value)=>{v.titles[tag]=value;},false);
      this.syncFields=v=>sync(v.titles);
    }else if(this.page==='display'&&props.hud&&book.schema.$defs.hudLayout?.properties.mode){
      const field=select(host,'layout',t('chapters.layoutMode'),[
        ['',t('chapters.engineDefault')],['flow',t('chapters.flow')],['overlay',t('chapters.overlay')]
      ]);
      field.onchange=()=>this.change(v=>{v.mode=field.value;});
      this.syncFields=v=>{field.value=v.mode;};
    }else if(this.page==='saves'&&props.saves){
      this.syncFields=this.slotFields(host,props.saves.properties.slots.maxProperties);
    }else if(this.page==='web'&&props.web){
      this.syncFields=webFields(host,book,apply=>this.change(apply),this.assetName);
    }else host.append(node('p',t('editors.unsupported'),'subtle'));
    this.last=null;this.sync();
  }
  slotFields(host,max){
    const {book}=this.draft,rows=node('div',null,'editor-rows');
    const add=action(t('chapters.addSlot'),()=>this.change(v=>v.slots.push({id:`+${++this.serial}`,names:{}})));
    host.append(rows,add);
    const manual=select(host,'manual',t('chapters.manualSave'),[['no',t('common.no')],['yes',t('common.yes')]]);
    manual.onchange=()=>this.change(v=>{v.manual=manual.value==='yes';});
    const auto=select(host,'auto',t('chapters.autoSave'),[['',t('common.none')]]);
    auto.onchange=()=>this.change(v=>{v.auto=auto.value;});
    const keep=node('p',t('chapters.keepSaveSlot'),'subtle');host.append(keep);
    let structure,syncNames;
    return v=>{
      const ids=JSON.stringify(v.slots.map(s=>s.id));
      const protect=v.slots.length===1&&!!book.game.saves?.acceptFrom;
      if(ids!==structure){
        structure=ids;rows.replaceChildren();auto.length=1;
        syncNames=v.slots.map(({id},i)=>{
          const caption=t('chapters.slotNumber',{n:i+1}),row=group(rows,caption);
          const sync=this.textFields(row,'slotName',caption,(data,tag,value)=>{data.slots[i].names[tag]=value;},true);
          const remove=action(t('editors.remove'),()=>this.change(data=>{
            data.slots.splice(i,1);
            if(data.auto===id)data.auto='';
            if(!data.slots.length)data.manual=false;
          }));
          remove.disabled=protect;row.append(remove);auto.add(new Option(caption,id));
          return names=>{sync(names);auto.options[i+1].text=names[book.language]||caption;};
        });
      }
      syncNames.forEach((sync,i)=>sync(v.slots[i].names));
      keep.hidden=!protect;add.disabled=v.slots.length>=max;
      manual.disabled=auto.disabled=!v.slots.length;
      manual.value=v.manual?'yes':'no';auto.value=v.auto;
    };
  }
  sync(){
    if(this.last===this.draft.text)return;
    this.last=this.draft.text;this.syncFields?.(JSON.parse(this.last));
  }
  get heading(){return t(pages[this.page]);}
  route(){return {view:'game-settings',detail:this.page};}
  canLeave(view){
    return view==='game-settings'||!this.draft.dirty||window.confirm(t('shell.discardDraft',{path:t('chapters.gameSettings')}));
  }
}
