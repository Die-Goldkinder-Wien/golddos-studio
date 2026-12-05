import {t,uiLanguage} from '../i18n.js';
import {$,node} from '../display.js';
import {action} from '../story/form.js';
import {table,renderRows} from '../data-table.js';

export class SceneOverview {
  constructor(open,changed){
    this.open=open;this.changed=changed;this.sort={column:0,descending:false};
    $('sceneSearch').oninput=$('sceneChapterFilter').onchange=()=>{this.draw();changed();};
  }
  route(){
    return {view:'scenes',query:$('sceneSearch').value||undefined,filter:$('sceneChapterFilter').value||undefined,
      sort:this.sort.column||this.sort.descending?`${this.sort.descending?'-':'+'}${this.sort.column}`:undefined};
  }
  mount(book,state){
    const filter=$('sceneChapterFilter'),previous=state?state.filter:filter.value;
    if(state){
      $('sceneSearch').value=state.query??'';
      const sort=/^[+-][012]$/.test(state.sort)?state.sort:'+0';
      this.sort.column=Number(sort[1]);this.sort.descending=sort[0]==='-';
    }
    const owners=new Map(),chapters=book.refs('chapter'),collator=new Intl.Collator(uiLanguage);
    for(const ref of chapters)for(const scene of book.get(ref).scenes){
      if(!owners.has(scene))owners.set(scene,[]);
      owners.get(scene).push(ref);
    }
    this.rows=book.refs('scene').map(scene=>{
      const chapters=owners.get(scene)??[];
      return {scene,title:book.name(scene),place:book.name(book.get(scene).location),chapters,
        names:chapters.map(ref=>book.name(ref)).sort(collator.compare).join(', ')};
    });
    filter.replaceChildren(new Option(t('scene.allScenes'),''),new Option(t('scene.withoutChapter'),'-'),
      ...chapters.map(ref=>new Option(book.name(ref),ref)));
    if(previous==='-'||chapters.includes(previous))filter.value=previous;
    this.list=table(t('scene.overview'),['chapters.sceneTitle','chapters.location',{label:'scene.chapters',value:r=>r.names}],
      'scene-table',this.sort,this.changed);
    $('sceneTable').replaceChildren(this.list);this.draw();
  }
  draw(){
    const q=$('sceneSearch').value.trim().toLocaleLowerCase(uiLanguage),chapter=$('sceneChapterFilter').value;
    const rows=this.rows.filter(r=>r.title.toLocaleLowerCase(uiLanguage).includes(q)&&
      (!chapter||(chapter==='-'?!r.chapters.length:r.chapters.includes(chapter))));
    renderRows(this.list,rows,(tr,r)=>{
      tr.dataset.scene=r.scene;
      tr.insertCell().append(action(r.title,()=>this.open(r.scene),'chapter-link'));
      tr.insertCell().textContent=r.place;
      tr.insertCell().append(r.names||node('span',t('scene.unassigned'),'subtle'));
    });
    $('noScenes').hidden=!!rows.length;
  }
}
