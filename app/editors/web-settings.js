import {node} from '../display.js';
import {t} from '../i18n.js';
import {action,group,mediaChoices,select,wordFields} from '../story/form.js';
import {emptyTranslation,imageFields,webSections} from '../story/web-settings.js';
import {thumbnail} from './records.js';

function fallback(path,v,tag,main){
  const translated=values=>values[tag]||values[main];
  if(path==='tabTitle'||path==='share.title'){
    const title=translated(v.titles);
    return title?.trim()?t('webSettings.usesGameTitle',{title}):t('webSettings.usesEngineTitle');
  }
  if(path==='share.description'){
    const text=translated(v.web.description);
    if(text)return t('webSettings.usesDescription',{text});
  }
  return '';
}

function textControl(section,book,path,label,change){
  const box=group(section,label),name=`web.${path}`;
  const fields=wordFields(box,book,name,label,{separateCaption:true,required:false});
  for(const [tag,f] of fields)f.oninput=()=>change(v=>{v.web[path][tag]=f.value;});
  const reset=action(t('webSettings.removeText'),()=>change(v=>{v.web[path]=emptyTranslation(book);}));
  box.append(reset);
  return v=>{
    const values=v.web[path],main=book.language,hasValue=Object.values(values).some(Boolean);
    box.disabled=path==='share.imageAlt'&&!v.web['share.image'];
    reset.hidden=!hasValue||path==='share.imageAlt';
    for(const [tag,f] of fields){
      if(f.value!==values[tag])f.value=values[tag];
      // An absent translation of an override uses its default-language value.
      // Only an absent override inherits another metadata field.
      f.placeholder=hasValue?(tag===main?'':values[main]):fallback(path,v,tag,main);
      f.required=tag===main&&path==='share.imageAlt'&&!box.disabled;
    }
  };
}

function imageControl(section,book,path,label,choices,change){
  const selectImage=select(section,`web.${path}`,label,[['',t('webSettings.noImage')],...choices]);
  const preview=node('div',null,'web-thumbnail');section.append(preview);
  selectImage.onchange=()=>change(v=>{
    v.web[path]=selectImage.value;
    if(path==='share.image'&&!selectImage.value)v.web['share.imageAlt']=emptyTranslation(book);
  });
  let last;
  return v=>{
    const id=v.web[path];if(last===id)return;
    last=id;selectImage.value=id;preview.replaceChildren();
    if(id)preview.append(thumbnail(book,id),node('span',choices.find(([ref])=>ref===id)?.[1]??id));
  };
}

export function webFields(host,book,change,assetName){
  const sync=[];
  // All three fields accept registered images. The default language must
  // resolve to its own variant or a neutral one for publication.
  const refs=book.info.assets.filter(a=>a.type==='image'&&!book.info.registry[a.id]?.production?.optional&&
    a.variants.some(v=>v.available&&(!v.language||v.language===book.language))).map(a=>a.id);
  for(const [id,paths] of Object.entries(webSections)){
    const section=node('section',null,id==='share'?'section-block':null);
    section.append(node('h2',t(`webSettings.${id}`)),
      node('p',t(`webSettings.${id}Hint`),'subtle'));host.append(section);
    for(const path of paths){
      const label=t(`webSettings.${path}`);
      if(imageFields.has(path)){
        const current=book.game.web?.[path]??(path==='share.image'?book.game.web?.share?.image:null);
        const choices=mediaChoices(book,current&&!refs.includes(current)?[current,...refs]:refs)
          .map(([ref,name])=>[ref,assetName(ref)||name]);
        sync.push(imageControl(section,book,path,label,choices,change));
      }else sync.push(textControl(section,book,path,label,change));
    }
  }
  return v=>sync.forEach(update=>update(v));
}
