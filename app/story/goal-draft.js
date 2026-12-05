import {Draft} from '../draft.js';
import {ChangeSet,slug,unique} from './change-set.js';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const names=(book,key)=>Object.fromEntries(book.languages.map(tag=>[tag,book.table(tag)[key]??'']));

// The ID is independent of every translation. Allocate one only on the first
// save; renaming an existing objective/reward never retargets calls or saves.
function namedEntries(tx,ref,rows,original,goals) {
  const result=Object.create(null),used=new Set(Object.keys(original));
  for(const row of rows){
    const id=row.id??unique(slug(row.names[tx.book.language],goals?'goal':'reward'),k=>used.has(k));used.add(id);
    const old=Object.hasOwn(original,id)?original[id]:undefined,key=goals?old?.label:old;
    const label=tx.text(ref,`${goals?'goal':'reward'}.${id}`,row.names,key);
    if(goals){
      result[id]={...old,label};
      if(!old||row.optional!==!!old.optional)result[id].optional=row.optional;
    }else result[id]=label;
  }
  return result;
}

export class GoalDraft extends Draft {
  constructor(book,ref) {
    const ch=book.get(ref),c=ch.completion??{};
    super({text:JSON.stringify({
      goals:Object.entries(ch.objectives??{}).map(([id,g])=>({id,names:names(book,g.label),optional:!!g.optional})),
      mode:c.mode??'explicit',next:c.nextChapter??'',when:c.when??null,
      rewards:Object.entries(c.rewards??{}).map(([id,key])=>({id,names:names(book,key)}))
    })});
    Object.assign(this,{book,ref});
  }
  get values(){return JSON.parse(this.text);}
  async save() {
    const v=this.values,base=JSON.parse(this.base.text),changed=k=>!same(v[k],base[k]);
    const tx=new ChangeSet(this.book),ch=tx.update(this.ref);
    if(changed('goals')){
      if(v.goals.length)ch.objectives=namedEntries(tx,this.ref,v.goals,ch.objectives??{},true);
      else delete ch.objectives;
    }
    if(['mode','next','when','rewards'].some(changed)){
      const c=ch.completion??={};c.mode=v.mode;
      if(v.next)c.nextChapter=v.next;else delete c.nextChapter;
      if(changed('when')){
        if(v.when){
          c.when=v.when;
          for(const [call] of this.book.calls({kind:'chapter',completion:{when:v.when}}))tx.capability(call.type);
        }else delete c.when;
      }
      if(changed('rewards')){
        if(v.rewards.length)c.rewards=namedEntries(tx,this.ref,v.rewards,c.rewards??{},false);
        else delete c.rewards;
      }
    }
    await tx.commit();this.base.text=this.text;
  }
}
