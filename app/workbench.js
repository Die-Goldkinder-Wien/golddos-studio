import {t,present} from './i18n.js';
import {$,node,pretty,languageName,labelOf} from './display.js';
import {publishedRoot} from './workflow.js';
import {SceneBoard} from './scene-board.js';
import {TextCatalog} from './text-catalog.js';
import {StoryLibrary, isStoryView, storyTitle} from './story/library.js';

const panes={scenes:['scenePage','sideScenes','sceneInspector'],media:['mediaPage','sideMedia','mediaInspector'],texts:['textPage','sideTexts','textInspector'],tools:['toolsPage']};
export class Workbench {
  constructor({run,open,draft,edit,production,storyChanged,clean}) {
    Object.assign(this,{run,open,draft,production,view:'scenes',tool:'filesTool'});
    this.expanded=!matchMedia('(max-width:65rem)').matches;
    this.board=new SceneBoard({draft,edit,reveal:()=>this.reveal(),selectMedia:id=>run(()=>this.switchTo('media',id))});
    this.texts=new TextCatalog({draft,edit});
    this.story = new StoryLibrary({
      run, clean, changed: storyChanged, visit: target => run(() => this.followStory(target)),
      context: () => {
        const object = this.board.selection;
        const entity = this.entry?.board.objects.find(o => o.id === object)?.entity;
        return {chapter: this.chapter?.chapter, scene: this.entry?.scene, location: this.entry?.location, object, entity};
      }
    });
    $('scenePlace').onclick=()=>this.run(()=>this.switchTo('places',this.entry?.location));
    production.onPick=()=>this.reveal();
    production.onFilter=()=>this.markMediaType();
    const menus=[...document.querySelectorAll('.menus details')];
    this.closeMenu=()=>menus.forEach(m=>m.open=false);
    for(const menu of menus)menu.addEventListener('toggle',()=>{if(menu.open)menus.filter(m=>m!==menu).forEach(m=>m.open=false);});
    document.addEventListener('click',e=>{
      if(!e.target.closest('.menus summary'))this.closeMenu();
    });
    document.addEventListener('focusin',e=>{if(!e.target.closest('.menus'))this.closeMenu();});
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'){const menu=menus.find(m=>m.open);if(menu){menu.open=false;menu.querySelector('summary').focus();}}
    });
    document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>run(()=>this.switchTo(b.dataset.view)));
    document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>this.showTool(b.dataset.tool,true));
    document.querySelectorAll('[data-dialog]').forEach(b=>b.onclick=()=>{
      const trigger=b.closest('.menus details')?.querySelector('summary')??b,dialog=$(b.dataset.dialog);
      if(dialog.id==='exportDialog'&&!$('exportName').value){
        const timestamp=new Date().toISOString().slice(0,19).replace(/[T:]/g,'-');
        $('exportName').value=`entwurf-${timestamp}`;
      }
      this.closeMenu();dialog.addEventListener('close',()=>trigger.focus(),{once:true});dialog.showModal();
    });
    $('toggleInspector').onclick=$('menuInspector').onclick=()=>{this.expanded=!this.expanded;this.layout();if(this.expanded)this.scrollInspector();};
  }
  scrollInspector(){if(matchMedia('(max-width:59rem)').matches)$('inspector').scrollIntoView({block:'start'});}
  reveal(){this.expanded=true;this.layout();this.scrollInspector();}
  layout() {
    for(const [view,ids] of Object.entries(panes))for(const id of ids)$(id).hidden=view!==this.view;
    const library=isStoryView(this.view),tools=this.view==='tools',expanded=this.expanded&&!tools&&!library;
    $('sideStory').hidden=$('storyPage').hidden=$('newStoryItem').hidden=!library;
    $('appframe').classList.toggle('no-inspector',!expanded);$('appframe').classList.toggle('tools',tools);
    $('inspector').hidden=!expanded;$('toggleInspector').hidden=tools||library;$('toggleInspector').setAttribute('aria-expanded',String(expanded));
    $('launch').hidden=this.view!=='scenes';
    document.querySelectorAll('.spaces [data-view]').forEach(b=>{if(b.dataset.view===(this.view==='scenes'?'chapters':this.view))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    for(const b of document.querySelectorAll('.toolnav button')){const on=tools&&b.dataset.tool===this.tool;$(b.dataset.tool).hidden=!on;b.setAttribute('aria-current',String(on));}
    const title=library?storyTitle(this.view):t(`shell.${this.view}`);
    $('breadcrumb').textContent=this.view==='scenes'&&this.chapter
      ? t('shell.chapterCrumb',{name:this.chapter.title||pretty(this.chapter.chapter)})
      : t('shell.workspaceCrumb',{name:title});
    $('pageTitle').textContent=this.view==='scenes'&&this.entry?this.entry.title||pretty(this.entry.scene):title;
    $('noMedia').hidden=!!this.info?.inventoryRevision;
  }
  showTool(id,focus=false) {
    if(this.view==='media'&&!this.production.leaveFile())return;
    this.tool=id;this.view='tools';this.layout();if(focus)$('workspace').focus({preventScroll:true});
  }
  async switchTo(view,id) {
    if(!this.info)return;
    if(this.view==='media'&&view!=='media'&&!this.production.leaveFile())return;
    const old=this.view;
    if(isStoryView(view)){
      await this.story.enter(view,id);
      this.view=view;this.layout();
    }
    else if(view==='scenes'&&this.entry){if(!await this.selectScene(this.chapter,this.entry))return;}
    else if(view==='texts'&&this.language){if(!await this.selectLanguage(this.language))return;}
    else{
      this.view=view;this.layout();
      if(view==='media'&&this.info.inventoryRevision){
        if(id){this.production.focusAsset(id);this.reveal();}
        else{if(old!=='media')$('scope').value='';this.production.list();}
      }
    }
  }
  async followStory({view, ref, chapter, scene, object}) {
    if (view) return this.switchTo(view, ref);
    const parent=this.info.navigation.find(c=>c.chapter===chapter && c.scenes.some(s=>s.scene===scene));
    if (!parent) return;
    await this.selectScene(parent, parent.scenes.find(s=>s.scene===scene));
    if (object) this.board.select(object);
  }
  async selectScene(chapter,s) {
    const file=this.info.candidate.manifest.definitions[s.scene];
    if(this.draft()?.base.path!==file&&!await this.open(file))return false;
    this.entry=s;this.chapter=chapter;this.view='scenes';
    this.syncProfile();this.layout();this.board.show(this.info,s,file);this.markScene();return true;
  }
  syncProfile(){
    const sel=$('profile'),choices=(this.info?.contexts??[]).filter(c=>c.scene===this.entry?.scene&&c.chapter===this.chapter?.chapter);
    const c=choices.find(c=>JSON.stringify(c)===sel.value)??choices[0];
    sel.value=c?JSON.stringify(c):'';
  }
  markScene(){
    for(const b of $('sceneNav').querySelectorAll('.scene-link'))b.setAttribute('aria-current',String(b.dataset.scene===this.entry?.scene&&b.dataset.chapter===this.chapter?.chapter));
    const owners=(this.info.navigation??[]).filter(c=>c.scenes.some(s=>s.scene===this.entry?.scene));
    $('sharedScene').hidden=owners.length<2;
    $('sharedScene').textContent=owners.length>1?t('scene.shared',{chapters:owners.map(c=>c.title||pretty(c.chapter)).join(', ')}):'';
    const place=this.entry?.location;
    $('scenePlace').textContent=place?t('scene.location',{name:this.info.storyNames?.data.names[place]??pretty(place)}):'';
  }
  async selectLanguage(tag) {
    const file=this.info.candidate.manifest.locales.files[tag];
    if(this.draft()?.base.path!==file&&!await this.open(file))return false;
    if(tag!==this.language)this.texts.page=0;
    this.language=this.texts.language=tag;this.view='texts';this.layout();this.texts.draw(true);
    for(const b of $('textLanguages').children)b.setAttribute('aria-current',String(b.dataset.lang===tag));return true;
  }
  markMediaType(){for(const b of $('mediaTypes').children)b.setAttribute('aria-current',String(b.dataset.type===$('assetType').value));}
  async load(info) {
    const first=!this.info;this.info=info;
    this.story.reset(info);
    const navigation=info.navigation??[],locales=info.candidate?.manifest?.locales;
    const old=this.entry?.scene,oldChapter=this.chapter?.chapter;
    this.chapter=navigation.find(c=>c.chapter===oldChapter)??navigation.find(c=>c.chapter===info.entryChapter)??navigation[0];
    this.entry=this.chapter?.scenes.find(s=>s.scene===old)??this.chapter?.scenes.find(s=>s.scene===this.chapter.entryScene)??this.chapter?.scenes[0];
    $('sceneCount').textContent=navigation.reduce((n,c)=>n+c.scenes.length,0);
    const nav=$('sceneNav');nav.replaceChildren();
    for(const c of navigation){
      const chapterButton=node('button',c.title||pretty(c.chapter),'chapter-label');
      chapterButton.title=t('story.manageChapter');chapterButton.onclick=()=>this.run(()=>this.switchTo('chapters',c.chapter));nav.append(chapterButton);
      for(const s of c.scenes){
        const btn=node('button',null,'scene-link');btn.dataset.scene=s.scene;btn.dataset.chapter=c.chapter;
        const b=s.board,path=b.paths[b.layers.at(-1)?.asset]??b.paths[b.background];
        if(path){const img=node('img');img.alt='';img.loading='lazy';img.src=new URL(path,publishedRoot(info.savedRevision));btn.append(img);}
        else btn.append(node('span','◇','scene-mini'));
        btn.append(node('span',s.title||pretty(s.scene)));btn.onclick=()=>this.run(()=>this.selectScene(c,s));nav.append(btn);
      }
    }
    this.markScene();
    $('mediaTypes').replaceChildren(...['',...new Set((info.assets??[]).map(a=>a.type))].map(type=>{
      const b=node('button',()=>type?labelOf(type):t('shell.allMedia'));b.dataset.type=type;
      b.onclick=()=>{$('assetType').value=type;$('assetType').dispatchEvent(new Event('input'));};return b;
    }));this.markMediaType();
    this.language=locales?.files?.[this.language]?this.language:locales?.default;
    this.texts.language=this.language;this.texts.configure(info);
    $('textLanguages').replaceChildren(...Object.keys(locales?.files??{}).map(lang=>{
      const b=node('button',()=>languageName(lang));b.dataset.lang=lang;b.setAttribute('aria-current',String(lang===this.language));b.onclick=()=>this.run(()=>this.selectLanguage(lang));return b;
    }));
    $('project').textContent=pretty(info.packageId??info.name);
    if((!this.entry&&(first||this.view==='scenes'))||(!info.inventoryRevision&&this.view==='media')||(!this.language&&this.view==='texts')||(!info.savedRevision&&isStoryView(this.view))){
      this.showTool(info.project&&info.report?'checksTool':'filesTool');
      present($('message'),()=>t(info.readOnly?'shell.readOnlyHint':info.report?'shell.invalidHint':'shell.folderHint'));
    }
    else if(this.view==='scenes'&&this.entry){
      const file=info.candidate.manifest.definitions[this.entry.scene];
      if(!this.draft()||first||(!this.draft().dirty&&this.draft().base.path!==file))await this.open(file);
      this.syncProfile();this.board.show(info,this.entry,file);
    }
    else if(isStoryView(this.view)) await this.story.enter(this.view);
    this.layout();
  }
  render(){
    if(this.view==='scenes'&&this.entry)this.board.draw();
    if(this.view==='texts')this.texts.draw();
  }
  // Redraw captions from the current in-memory selection, without reopening a file.
  relabel(){
    if (!this.info) return;
    this.markScene();
    for (const b of $('sceneNav').querySelectorAll('.chapter-label')) b.title=t('story.manageChapter');
    this.texts.configure(this.info);
    this.board.drawn=null;
    if(isStoryView(this.view))this.story.select(this.view,this.story.selected[this.view]);
    this.layout();
  }
}
