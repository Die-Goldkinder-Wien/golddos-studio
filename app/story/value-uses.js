import {chapterCalls} from './chapter-actions.js';

// Resolve by Engine operation AND namespace, never by a matching string in
// arbitrary JSON. One editable site is one owning raw definition + call path.
const flags=new Map([['core:set-flag','writes'],['core:flag','reads']]);
const variables=new Map([['core:value','reads'],...['core:write','core:add','core:reset-value'].map(id=>[id,'writes'])]);

export function chapterValueUses(book,chapter) {
  const ch=book.get(chapter);
  const index=defs=>new Map(Object.keys(defs??{}).map(key=>[key,{writes:[],reads:[],profiles:[]}]));
  const uses={flags:index(ch.flags),variables:index(ch.variables)},seen=new Set();
  const match=({type,params})=>flags.has(type)||(variables.has(type)&&params.scope==='chapter')||
    (type==='core:feedback'&&params.args);
  for(const source of chapterCalls(book,chapter,match,{once:true,assignedPuzzles:true})){
    const site=source.owner+source.path;
    if(seen.has(site))continue; // shared templates or item slots
    seen.add(site);
    const {type,params}=source.call;
    if(flags.has(type))uses.flags.get(params.key)?.[flags.get(type)].push(source);
    else if(variables.has(type))uses.variables.get(params.key)?.[variables.get(type)].push(source);
    else{
      // Several placeholders can read the same variable in one message.
      const bindings=new Map();
      for(const [name,{scope,key}] of Object.entries(params.args)){
        if(scope!=='chapter')continue;
        if(!bindings.has(key))bindings.set(key,[]);
        bindings.get(key).push(name);
      }
      for(const [key,names] of bindings)uses.variables.get(key)?.reads.push({...source,placeholders:names});
    }
  }
  for(const profile of ch.profiles){
    const doc=book.get(profile);
    if(doc.chapter===chapter)for(const [key,value] of Object.entries(doc.flags))
      uses.flags.get(key)?.profiles.push({profile,value});
  }
  return uses;
}
