import {t} from '../i18n.js';
import {$,node} from '../display.js';
import {sections} from '../editors/catalog.js';
import {visits,thumbnail} from '../editors/records.js';
import {action} from './form.js';
import {drawLibraryOverview,overviews} from '../editors/library-overview.js';

function placeRecord(body,book,ref,ctl){
  const place=book.get(ref);
  body.append(action(t('story.editPlace'),()=>ctl.command('place',ref)),thumbnail(book,place.background),
    node('small',`${t('story.dimensions',place)} · ${t('story.layerCount',{count:place.layers?.length??0})}`),
    node('h3',t('story.usedIn')),...visits(book,book.scenesAt(ref),ctl));
}

export function drawLibrary(book,view,wanted,ctl) {
  const section=sections[view],sets=section.groups.map(group=>({...group,refs:group.refs(book)}));
  const selectedKind=view==='objects'&&!wanted?ctl.listState.objects.kind:ctl.kinds[view];
  const group=sets.find(g=>g.refs.includes(wanted))??sets.find(g=>g.kind===selectedKind)??sets[0];
  ctl.kinds[view]=group.kind;ctl.createCommand=group.command;
  const overview=overviews[view];
  const ref=group.refs.includes(wanted)?wanted:overview?null:group.refs[0];
  const kinds=$('storyKinds'),list=$('storyList'),body=$('storyRecord');
  kinds.replaceChildren();list.replaceChildren();body.replaceChildren();
  $('storySection').textContent=t(section.title);$('storyLead').textContent=t(section.lead);
  $('newStoryItem').textContent=t(group.add);$('newStoryItem').disabled=!book.supports(group.kind);
  if(sets.length>1)for(const g of (overview?[{title:'common.all',kind:undefined},...sets]:sets)){
    const b=action(t(g.title),()=>{
      if(overview){ctl.openOverview(view,g.kind);return;}
      ctl.kinds[view]=g.kind;ctl.select(view,null);
    },'menu-entry');
    b.dataset.kind=g.kind??'';b.setAttribute('aria-pressed',String(g.kind===(overview&&!ref?selectedKind:group.kind)));kinds.append(b);
  }
  if(overview&&!ref){
    const refs=sets.length>1&&!selectedKind?sets.flatMap(g=>g.refs):group.refs;
    drawLibraryOverview(body,book,refs,overview,ctl.listState[view],id=>ctl.visit({view,ref:id}),()=>ctl.navigated(false));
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
