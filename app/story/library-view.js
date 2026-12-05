import {t} from '../i18n.js';
import {$,node} from '../display.js';
import {sections} from '../editors/catalog.js';
import {row,visits,thumbnail} from '../editors/records.js';
import {action} from './form.js';

function chapterRecord(body,book,ref,ctl) {
  const chapter=book.get(ref);
  body.append(action(t('story.editChapter'),()=>ctl.command('chapter',ref)),action(t('story.addScene'),()=>ctl.command('addScene',ref)),
    node('h3',t('story.chapterScenes')));
  for(const scene of chapter.scenes){
    const start=scene===chapter.entryScene,count=book.chaptersOf(scene).length;
    const buttons=[action(t('story.openScene'),()=>ctl.visit({chapter:ref,scene}))];
    if(!start)buttons.push(action(t('story.detach'),()=>ctl.command('detach',ref,scene)));
    body.append(row(book.name(scene),[start?t('story.entryScene'):'',book.name(book.get(scene).location),
      count>1?t('story.useCount',{count}):''].filter(Boolean).join(' · '),buttons));
  }
  if(book.schema.$defs.chapter.properties.objectives)
    body.append(action(t('chapters.goals'),()=>ctl.command('goals',ref)));
  const starts=node('details',null,'fold');starts.append(node('summary',t('chapters.startSetups')));
  for(const p of chapter.profiles)starts.append(row(book.name(p),book.name(book.get(p).scene),[
    action(t('chapters.startSetup'),()=>ctl.command('profile',ref,p))
  ]));
  starts.append(action(t('chapters.addSetup'),()=>ctl.command('profile',ref)));body.append(starts);
  for(const id of chapter.puzzles??[])body.append(row(book.name(id),t('rules.puzzles'),[
    action(t('editors.open'),()=>ctl.visit({view:'interactions',ref:id}))
  ]));
}

function placeRecord(body,book,ref,ctl){
  const place=book.get(ref);
  body.append(action(t('story.editPlace'),()=>ctl.command('place',ref)),thumbnail(book,place.background),
    node('small',`${t('story.dimensions',place)} · ${t('story.layerCount',{count:place.layers?.length??0})}`),
    node('h3',t('story.usedIn')),...visits(book,book.scenesAt(ref),ctl));
}

export function drawLibrary(book,view,wanted,ctl) {
  const section=sections[view],sets=section.groups.map(group=>({...group,refs:group.refs(book)}));
  const group=sets.find(g=>g.refs.includes(wanted))??sets.find(g=>g.kind===ctl.kinds[view])??sets[0];
  ctl.kinds[view]=group.kind;ctl.createCommand=group.command;
  const ref=group.refs.includes(wanted)?wanted:group.refs[0];
  const kinds=$('storyKinds'),list=$('storyList'),body=$('storyRecord');
  kinds.replaceChildren();list.replaceChildren();body.replaceChildren();
  $('storySection').textContent=t(section.title);$('storyLead').textContent=t(section.lead);
  $('newStoryItem').textContent=t(group.add);$('newStoryItem').disabled=!book.supports(group.kind);
  if(sets.length>1)for(const g of sets){
    const b=action(t(g.title),()=>{ctl.kinds[view]=g.kind;ctl.select(view,null);});
    b.dataset.kind=g.kind;b.setAttribute('aria-pressed',String(g.kind===group.kind));kinds.append(b);
  }
  if(view==='clips')kinds.append(action(t('editors.allAssets'),()=>ctl.visit({view:'media'})));
  for(const id of group.refs){
    const b=action(book.name(id),()=>ctl.select(view,id));b.dataset.ref=id;
    b.setAttribute('aria-current',String(id===ref));list.append(b);
  }
  if(!ref){
    body.append(node('h2',t('story.empty')),node('p',t(book.supports(group.kind)?'story.firstEntry':'editors.unsupported')));
    return null;
  }
  body.append(node('span',t(group.title),'eyebrow'),node('h2',book.name(ref)));
  (section.draw??(view==='chapters'?chapterRecord:placeRecord))(body,book,ref,ctl);
  return ref;
}
