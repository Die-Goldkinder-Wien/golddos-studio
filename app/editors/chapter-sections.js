import {t} from '../i18n.js';
import {node,labelOf} from '../display.js';
import {action} from '../story/form.js';
import {row} from './records.js';
import {drawChapterPuzzles} from './chapter-puzzles.js';

export const sections={
  settings:'chapters.settings',scenes:'shell.scenes',profiles:'chapters.startSetups',inventory:'chapters.inventory',
  puzzles:'rules.puzzles',goals:'chapters.goals',values:'chapters.values'
};

// All references here belong to the explicitly opened chapter, including when
// another chapter shares the same scene, item type, puzzle, or asset.
export function drawChapterSection(body,book,ref,page,ctl) {
  const ch=book.get(ref),props=book.schema.$defs.chapter.properties;
  const button=(key,kind,...args)=>action(t(key),()=>ctl.command(kind,ref,...args));
  const link=(key,target)=>action(t(key),()=>ctl.visit(target));
  const empty=key=>body.append(node('p',t(key),'subtle'));
  body.replaceChildren();
  if(page==='puzzles'){
    if(!props.puzzles)return empty('editors.unsupported');
    drawChapterPuzzles(body,book,ref,ctl);
  }else if(page==='goals'){
    empty('editors.unsupported');
  }else if(page==='values'){
    body.append(button('chapters.editFlags','flags'),node('h3',t('chapters.flags')));
    const flags=Object.entries(ch.flags);
    if(!flags.length)empty('chapters.noFlags');
    for(const [key,on] of flags)body.append(row(key,t(on?'chapters.on':'chapters.off')));
    body.append(node('h3',t('chapters.variables')));
    const vars=Object.entries(ch.variables??{});
    if(!vars.length)empty(props.variables?'chapters.noVariables':'editors.unsupported');
    for(const [key,{initial}] of vars){
      const type=t({string:'rules.word',number:'rules.number',boolean:'rules.boolean'}[typeof initial]);
      body.append(row(key,t('chapters.variableValue',{type,value:JSON.stringify(initial)})));
    }
  }else if(page==='media'){
    const assets=book.info.assets.filter(a=>a.uses.some(u=>u.chapters.includes(ref)));
    if(!assets.length)empty('chapters.noMedia');
    for(const a of assets)body.append(row(a.id,`${labelOf(a.type)} · ${labelOf(a.availability)}`,
      [link('editors.open',{view:'media',ref:a.id})]));
  }
}
