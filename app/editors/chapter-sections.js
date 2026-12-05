import {t} from '../i18n.js';
import {node,labelOf} from '../display.js';
import {action} from '../story/form.js';
import {row} from './records.js';
import {describeCall} from './calls.js';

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
  if(page==='scenes'){
    body.append(button('story.addScene','addScene'),button('chapters.setStartScene','startScene'));
    for(const scene of ch.scenes){
      const start=scene===ch.entryScene,count=book.chaptersOf(scene).length;
      const buttons=[link('story.openScene',{chapter:ref,scene})];
      if(!start)buttons.push(button('story.detach','detach',scene));
      body.append(row(book.name(scene),[start?t('story.entryScene'):'',book.name(book.get(scene).location),
        count>1?t('story.useCount',{count}):''].filter(Boolean).join(' · '),buttons));
    }
  }else if(page==='profiles'){
    body.append(button('chapters.addSetup','profile'));
    for(const p of ch.profiles)body.append(row(book.name(p),[book.name(book.get(p).scene),
      p===ch.entryProfile?t('chapters.regularEntry'):''].filter(Boolean).join(' · '),[button('chapters.startSetup','profile',p)]));
  }else if(page==='inventory'||page==='puzzles'){
    if(!props[page])return empty('editors.unsupported');
    const items=page==='inventory',view=items?'objects':'interactions',kind=items?'item':'puzzle';
    const entries=items?Object.entries(ch.inventory?.slots??{}):(ch.puzzles??[]).map(id=>['',id]);
    body.append(link(items?'chapters.manageItems':'chapters.managePuzzles',{view,kind,chapter:ref}));
    if(!entries.length)empty(items?'chapters.noItems':'chapters.noPuzzles');
    for(const [slot,id] of entries)body.append(row(book.name(id),slot,[link('editors.open',{view,ref:id,chapter:ref})]));
  }else if(page==='goals'){
    if(!props.objectives)return empty('editors.unsupported');
    body.append(button('chapters.editGoals','goals'));
    for(const [key,g] of Object.entries(ch.objectives??{}))
      body.append(row(book.table()[g.label]??key,t(g.optional?'chapters.extraGoal':'chapters.requiredGoal')));
    body.append(row(t('chapters.completion'),t(ch.completion?.mode==='automatic'?'chapters.automatic':'chapters.explicit')));
    if(ch.completion?.when)body.append(row(t('rules.condition'),describeCall(ch.completion.when)));
    body.append(row(t('chapters.nextChapter'),ch.completion?.nextChapter?book.name(ch.completion.nextChapter):t('chapters.noNext')));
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
