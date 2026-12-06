import {t} from '../i18n.js';
import {$,node} from '../display.js';
import {sections} from '../editors/catalog.js';
import {visits} from '../editors/records.js';
import {action} from './form.js';
import {drawLibraryOverview,overviews} from '../editors/library-overview.js';

function placeRecord(body,book,ref,ctl){
  body.append(action(t('story.editPlace'),()=>ctl.command('place',ref)),
    node('h3',t('story.usedIn')),...visits(book,book.scenesAt(ref),ctl));
}

export function drawLibrary(book,view,wanted,ctl) {
  const section=sections[view],sets=section.groups.map(group=>({...group,refs:group.refs(book)}));
  const overview=overviews[view],lists=overview?.lists;
  const selectedKind=overview&&!lists&&!wanted?ctl.overviewState(view).kind:ctl.kinds[view];
  const group=sets.find(g=>g.refs.includes(wanted))??sets.find(g=>g.kind===selectedKind)??sets[0];
  ctl.kinds[view]=group.kind;ctl.createCommand=group.command;
  const ref=group.refs.includes(wanted)?wanted:overview?null:group.refs[0];
  const kinds=$('storyKinds'),list=$('storyList'),body=$('storyRecord');
  kinds.className=lists?'side-options stacked':'kind-picker';
  kinds.replaceChildren();list.replaceChildren();body.replaceChildren();
  $('storySection').textContent=t(section.title);
  const lead=$('storyLead');lead.hidden=!section.lead;lead.textContent=section.lead?t(section.lead):'';
  $('newStoryItem').textContent=t(group.add);$('newStoryItem').disabled=!book.supports(group.kind);
  if(sets.length>1)for(const g of (overview&&!lists?[{title:'common.all',kind:undefined},...sets]:sets)){
    const b=action(t(g.title),()=>{
      if(overview){ctl.openOverview(view,g.kind);return;}
      ctl.kinds[view]=g.kind;ctl.select(view,null);
    },'menu-entry');
    const active=g.kind===(overview&&!lists&&!ref?selectedKind:group.kind);
    b.dataset.kind=g.kind??'';
    if(lists)b.setAttribute('aria-current',active?'page':'false');
    else b.setAttribute('aria-pressed',String(active));
    kinds.append(b);
  }
  if(overview&&!ref){
    const refs=!lists&&sets.length>1&&!selectedKind?sets.flatMap(g=>g.refs):group.refs;
    const config=lists?{...overview,...lists[group.kind]}:overview;
    drawLibraryOverview(body,book,refs,config,ctl.overviewState(view),id=>ctl.visit({view,ref:id}),()=>ctl.navigated(false));
    return null;
  }
  if(view==='clips')kinds.append(action(t('editors.allAssets'),()=>ctl.visit({view:'media'}),'menu-entry'));
  if(!overview)for(const id of group.refs){
    const b=action(book.name(id),()=>ctl.select(view,id),'menu-entry');b.dataset.ref=id;
    b.setAttribute('aria-current',String(id===ref));list.append(b);
  }
  if(!ref){
    body.append(node('h2',t('story.empty')),node('p',t(book.supports(group.kind)?'story.firstEntry':'editors.unsupported')));
    return null;
  }
  body.append(node('span',t(group.title),'eyebrow'),node('h2',book.name(ref)));
  (section.draw??placeRecord)(body,book,ref,ctl);
  return ref;
}
