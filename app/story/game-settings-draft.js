import {Draft} from '../draft.js';
import {t,problem} from '../i18n.js';
import {ChangeSet,slug,unique} from './change-set.js';
import {readWeb,writeWeb} from './web-settings.js';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const names=(book,key)=>Object.fromEntries(book.languages.map(tag=>[tag,key?book.table(tag)[key]??'':'']));

// Slot IDs address existing saves. New rows use temporary (non-slug) IDs until
// their translated names are ready; editing a label never renames a slot.
export class GameSettingsDraft extends Draft {
  constructor(book) {
    const {game}=book,saves=game.saves;
    super({text:JSON.stringify({
      titles:names(book,game.title),mode:game.hud?.layout?.mode??'',
      slots:Object.entries(saves?.slots??{}).map(([id,key])=>({id,names:names(book,key)})),
      manual:saves?.manual??false,auto:saves?.auto??'',web:readWeb(book)
    })});
    this.book=book;
  }
  async save() {
    const {book}=this,ref=book.manifest.entryGame,base=JSON.parse(this.base.text),v=JSON.parse(this.text);
    const tx=new ChangeSet(book),game=tx.update(ref);
    if(!same(base.titles,v.titles)){
      if(Object.values(v.titles).some(s=>s.trim()))game.title=tx.text(ref,'title',v.titles,game.title);
      else delete game.title;
    }
    if(v.mode!==base.mode){
      if(v.mode)((game.hud??={}).layout??={}).mode=v.mode;
      else delete game.hud.layout.mode;
    }
    if(v.web)writeWeb(tx,game,base.web,v.web);
    if(!same(base.slots,v.slots)||base.manual!==v.manual||base.auto!==v.auto){
      if(!v.slots.length){
        // 1.9 requires at least one slot whenever saves is present.
        if(game.saves?.acceptFrom)throw problem('chapters.keepSaveSlot');
        delete game.saves;
      }else{
        const saves=game.saves??={},slots=saves.slots??=Object.create(null);
        const used=new Set(Object.keys(slots));
        let auto;
        for(const row of v.slots){
          const before=base.slots.find(s=>s.id===row.id);
          const id=before?row.id:unique(slug(row.names[book.language]),k=>used.has(k));
          used.add(id);
          if(!before||!same(row.names,before.names)){
            slots[id]=tx.text(ref,`save.${id}`,row.names,before?slots[id]:undefined);
          }
          if(v.auto===row.id)auto=id;
        }
        for(const {id} of base.slots)if(!v.slots.some(row=>row.id===id))delete slots[id];
        if(base.manual!==v.manual)saves.manual=v.manual;
        if(auto)saves.auto=auto;else delete saves.auto;
      }
    }
    await tx.commit();
    this.base.text=this.text;
  }
}
