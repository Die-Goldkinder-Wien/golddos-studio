import {t} from '../i18n.js';
import {node} from '../display.js';
import {action,input,select,choices} from '../story/form.js';

const value=(el,v)=>{if(el.value!==String(v))el.value=v;};
const note=(host,key)=>host.append(node('p',t(key),'subtle'));

// Each panel reads/writes the same draft. Its sync function also handles Undo
// without replacing a focused text or quantity input on every keystroke.
export function profileFields(host,draft,tab,edit) {
  const {book}=draft,ch=book.get(draft.chapter);
  const change=apply=>{const v=draft.values;apply(v);edit(JSON.stringify(v),true,draft);};
  host.replaceChildren();
  if(tab==='entry'){
    const name=input(host,'profileName',t('chapters.teamName'));
    const scene=select(host,'startScene',t('common.scene'),choices(book,ch.scenes));
    const entry=draft.props.entry&&select(host,'entry',t('chapters.entryPoint'),[]);
    let listed;
    name.oninput=()=>change(v=>{v.name=name.value;});
    scene.onchange=()=>change(v=>{v.scene=scene.value;v.entry='';});
    if(entry)entry.onchange=()=>change(v=>{v.entry=entry.value;});
    return v=>{
      value(name,v.name);value(scene,v.scene);
      if(entry){
        if(listed!==v.scene){
          entry.replaceChildren(new Option(t('chapters.sceneDefault'),''),
            ...Object.keys(book.get(v.scene).entries??{}).map(k=>new Option(k,k)));
          listed=v.scene;
        }
        value(entry,v.entry);
      }
    };
  }
  if(tab==='flags'){
    const options=[['',t('chapters.inheritFlag')],['true',t('chapters.on')],['false',t('chapters.off')]];
    const fields=Object.keys(ch.flags).map(key=>{
      const el=select(host,'flag.'+key,key,options);
      el.onchange=()=>change(v=>{if(el.value==='')delete v.flags[key];else v.flags[key]=el.value==='true';});
      return [key,el];
    });
    if(!fields.length)note(host,'chapters.noFlags');
    return v=>{for(const [key,el] of fields)value(el,Object.hasOwn(v.flags,key)?v.flags[key]:'');};
  }
  if(tab==='objectives'){
    const fields=Object.entries(ch.objectives??{}).map(([id,goal])=>{
      const caption=book.table()[goal.label],label=node('label',null,'check'),el=node('input');
      el.type='checkbox';el.name='objective';el.value=id;
      label.append(el,node('span',typeof caption==='string'?caption:id));host.append(label);
      el.onchange=()=>change(v=>{
        v.suppliedObjectives=v.suppliedObjectives.filter(k=>k!==id);
        if(el.checked)v.suppliedObjectives.push(id);
      });
      return [id,el];
    });
    note(host,fields.length?'chapters.suppliedHint':'chapters.noChapterObjectives');
    return v=>{for(const [id,el] of fields)el.checked=v.suppliedObjectives.includes(id);};
  }

  const inv=ch.inventory,slots=Object.entries(inv?.slots??{}).map(([k,item])=>[k,`${book.name(item)} · ${k}`]);
  if(!slots.length){note(host,'chapters.noItems');return ()=>{};}
  const owners=Object.keys(inv.owners).map(k=>[k,k]);
  const list=node('div',null,'editor-rows'),empty=node('p',t('chapters.noSuppliedItems'),'subtle');
  const add=action(t('chapters.addItem'),()=>change(v=>{
    const [slot]=slots.find(([k])=>!v.items.some(r=>r.slot===k))??slots[0];
    v.items.push({slot});
  }));
  host.append(empty,list,add);
  let rows=[];
  return v=>{
    empty.hidden=!!v.items.length;
    if(rows.length!==v.items.length){
      list.replaceChildren();
      rows=v.items.map((_,i)=>{
        const row=node('fieldset',null,'editor-row');
        row.append(node('legend',t('chapters.itemRow',{number:i+1})));
        const slot=select(row,'slot',t('chapters.item'),slots);
        const count=input(row,'count',t('rules.param-count'),1,{type:'number'});
        const limit=book.schema.$defs.quantity;
        count.min=limit.minimum;count.max=limit.maximum;count.step=1;
        const owner=select(row,'owner',t('chapters.recipient'),owners);
        slot.onchange=()=>change(data=>{data.items[i].slot=slot.value;});
        count.oninput=()=>change(data=>{data.items[i].count=count.value===''?'':count.valueAsNumber;});
        owner.onchange=()=>change(data=>{data.items[i].owner=owner.value;});
        row.append(action(t('editors.remove'),()=>change(data=>data.items.splice(i,1))));
        list.append(row);return {slot,count,owner};
      });
    }
    rows.forEach((f,i)=>{
      const r=v.items[i];value(f.slot,r.slot);value(f.count,r.count??1);value(f.owner,r.owner??inv.player);
    });
  };
}
