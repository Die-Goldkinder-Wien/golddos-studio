// Draft values are authored translations or asset references, never the
// effective metadata. The latter follows other fields and is display-only.
export const webSections={
  browser:['tabTitle','description','favicon','appleTouchIcon'],
  share:['share.title','share.description','share.image','share.imageAlt']
};
export const imageFields=new Set(['favicon','appleTouchIcon','share.image']);
export const emptyTranslation=book=>Object.fromEntries(book.languages.map(tag=>[tag,'']));

export function readWeb(book){
  if(!book.schema.$defs.game.properties.web)return undefined;
  const {web}=book.game;
  return Object.fromEntries(Object.values(webSections).flat().map(path=>{
    const [first,second]=path.split('.'),stored=second?web?.[first]?.[second]:web?.[first];
    if(imageFields.has(path))return [path,stored??''];
    const values=emptyTranslation(book);
    if(stored)for(const tag of book.languages)values[tag]=book.table(tag)[stored]??'';
    return [path,values];
  }));
}

export function writeWeb(tx,game,before,after){
  for(const [path,input] of Object.entries(after)){
    if(JSON.stringify(input)===JSON.stringify(before[path]))continue;
    const [first,second]=path.split('.'),key=second??first;
    let target=second?game.web?.share:game.web;
    const value=imageFields.has(path)?input:Object.values(input).some(s=>s.trim())
      ?tx.text(tx.manifest.entryGame,`web.${path.toLowerCase()}`,input,target?.[key]):null;
    if(value){
      game.web??={};
      target=second?(game.web.share??={}):game.web;
      target[key]=value;
    }else if(target){
      delete target[key];
      if(second&&!Object.keys(target).length)delete game.web.share;
      if(!Object.keys(game.web).length)delete game.web;
    }
  }
}
