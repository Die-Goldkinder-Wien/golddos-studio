import {t,present,problem} from './i18n.js';
import {$,node,pretty,languageName,labelOf} from './display.js';
import {editors, editorOf, mountPicker, markEditor, updatePicker, sceneChoices} from './editors/navigation.js';
import {closeMenus} from './menus.js';
import {SceneBoard} from './scene-board.js';
import {TextCatalog} from './text-catalog.js';
import {StoryLibrary, isStoryView, storyTitle} from './story/library.js';
import {ChapterBrowser} from './editors/chapter-browser.js';

const panes={home:['homePage'],chapters:['chapterPage','sideChapters'],scenes:['scenePage','sideScenes','sceneInspector'],media:['mediaPage','sideMedia','mediaInspector'],texts:['textPage','sideTexts'],tools:['toolsPage','sideTools']};
export class Workbench {
  constructor({run,open,draft,edit,production,storyChanged,clean}) {
    Object.assign(this,{run,open,draft,production,view:'home',tool:'filesTool'});
    // Reserve the toolbar's actual height, including its second row on tablets.
    new ResizeObserver(([entry])=>{
      document.documentElement.style.setProperty('--shell-header-height',`${entry.borderBoxSize[0].blockSize}px`);
    }).observe(document.querySelector('.topbar'),{box:'border-box'});
    this.expanded=!matchMedia('(max-width:65rem)').matches;
    this.trail=[];
    this.board=new SceneBoard({draft,edit,reveal:()=>this.reveal(),selectMedia:id=>this.visit({view:'media',ref:id})});
    this.texts=new TextCatalog({draft,edit,visit:target=>this.visit(target)});
    this.story = new StoryLibrary({
      run, clean, changed: storyChanged, visit: target => this.visit(target),
      context: () => {
        const object = this.board.selection;
        const placed = this.entry?.board.objects.find(o => o.id === object);
        return {chapter: this.chapter?.chapter, scene: this.entry?.scene, location: this.entry?.location, object,
          entity:placed?.entity, character:placed?.character, encounter:placed?.encounter};
      }
    });
    this.chapters=new ChapterBrowser({story:this.story,draft,edit,open,navigate:(ref,page)=>run(async()=>{
      if(await this.switchTo('chapters',ref,page))$('workspace').focus({preventScroll:true});
    })});
    mountPicker(view=>run(async()=>{if(await this.switchTo(view)){this.trail=[];this.layout();}}));
    $('scenePicker').onchange=()=>run(async()=>{
      const [chapter,scene]=JSON.parse($('scenePicker').value);
      try { await this.followStory({chapter,scene}); } finally { this.markScene(); }
    });
    $('scenePlace').onclick=()=>this.visit({view:'places',ref:this.entry?.location});
    $('mediaClips').onclick=()=>this.visit({view:'clips'});
    $('backContext').onclick=()=>run(async()=>{
      const last=this.trail.at(-1);
      if(last && await this.followStory(last.target)){this.trail.pop();this.layout();}
    });
    production.onPick=()=>this.reveal();
    production.onFilter=()=>this.markMediaType();
    document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>this.showTool(b.dataset.tool,true));
    document.querySelectorAll('[data-dialog]').forEach(b=>b.onclick=()=>{
      const trigger=b.closest('.menus details')?.querySelector('summary')??b,dialog=$(b.dataset.dialog);
      if(dialog.id==='exportDialog'&&!$('exportName').value){
        const timestamp=new Date().toISOString().slice(0,19).replace(/[T:]/g,'-');
        $('exportName').value=`entwurf-${timestamp}`;
      }
      closeMenus();dialog.addEventListener('close',()=>trigger.focus(),{once:true});dialog.showModal();
    });
    $('toggleInspector').onclick=$('menuInspector').onclick=()=>{this.expanded=!this.expanded;this.layout();if(this.expanded)this.scrollInspector();};
  }
  scrollInspector(){if(matchMedia('(max-width:59rem)').matches)$('inspector').scrollIntoView({block:'start'});}
  reveal(){this.expanded=true;this.layout();this.scrollInspector();}
  visit(target) {
    this.run(async()=>{
      const origin=this.view==='scenes' ? {chapter:this.chapter?.chapter,scene:this.entry?.scene,object:this.board.selection}
        : this.view==='chapters' ? {view:'chapters',ref:this.chapters.ref,detail:this.chapters.page}
        : {view:this.view,ref:this.view==='media'?this.production.current()?.id:this.story.selected[this.view],detail:this.story.detail};
      const name=isStoryView(this.view)&&origin.ref?this.story.book.name(origin.ref):$('pageTitle').textContent;
      if(await this.followStory(target)){
        this.trail.push({target:origin,name}); if(this.trail.length>24)this.trail.shift();
        this.layout();$('workspace').focus({preventScroll:true});
      }
    });
  }
  layout() {
    for(const [view,ids] of Object.entries(panes))for(const id of ids)$(id).hidden=view!==this.view;
    const home=this.view==='home',library=isStoryView(this.view),tools=this.view==='tools';
    const hasInspector=['media','scenes'].includes(this.view),expanded=this.expanded&&hasInspector;
    $('sideStory').hidden=$('storyPage').hidden=$('newStoryItem').hidden=!library;
    $('appframe').classList.toggle('no-inspector',!expanded);$('appframe').classList.toggle('tools',tools);
    $('inspector').hidden=!expanded;$('toggleInspector').hidden=!hasInspector;$('toggleInspector').setAttribute('aria-expanded',String(expanded));
    $('launch').hidden=this.view!=='scenes';
    $('menuInspector').disabled=!hasInspector;
    markEditor(this.view);
    $('backContext').hidden=!this.trail.length;
    if(this.trail.length)$('backContext').textContent=t('editors.back',{name:this.trail.at(-1).name});
    for(const b of document.querySelectorAll('.toolnav button')){const on=tools&&b.dataset.tool===this.tool;$(b.dataset.tool).hidden=!on;b.setAttribute('aria-current',String(on));}
    const title=home?t('shell.startPage'):library?storyTitle(this.view):t(editors[this.view]??'shell.tools');
    $('breadcrumb').hidden=home;
    $('breadcrumb').textContent=this.view==='scenes'&&this.chapter
      ? t('shell.chapterCrumb',{name:this.chapter.title||pretty(this.chapter.chapter)})
      : t('shell.workspaceCrumb',{name:title});
    $('pageTitle').textContent=this.view==='chapters'?this.chapters.heading:
      this.view==='scenes'&&this.entry?this.entry.title||pretty(this.entry.scene):title;
    $('noMedia').hidden=!!this.info?.inventoryRevision;
  }
  showTool(id,focus=false) {
    if(this.view==='media'&&!this.production.leaveFile())return;
    this.trail=[];this.tool=id;this.view='tools';this.layout();if(focus)$('workspace').focus({preventScroll:true});
  }
  canLeave(view){
    if(this.view===view)return true;
    const d=this.draft();
    if(d?.dirty||d?.external)throw problem('shell.resolveDraft');
    return this.view!=='media'||this.production.leaveFile();
  }
  async switchTo(view,id,detail) {
    if(!this.info||!Object.hasOwn(editors,editorOf(view)))return false;
    if(!this.canLeave(view))return false;
    const old=this.view;
    if(view==='chapters'){
      if(!await this.chapters.enter(id,detail))return false;
      this.view=view;this.layout();
    }else if(isStoryView(view)){
      await this.story.enter(view,id,detail);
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
    return true;
  }
  async followStory({view, ref, detail, chapter, scene, object}) {
    if (view) return this.switchTo(view, ref, detail);
    if(!this.canLeave('scenes'))return false;
    const parent=this.info.navigation.find(c=>c.chapter===chapter && c.scenes.some(s=>s.scene===scene));
    if (!parent) return;
    if(!await this.selectScene(parent, parent.scenes.find(s=>s.scene===scene)))return false;
    if (object) this.board.select(object);
    return true;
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
    $('scenePicker').value=JSON.stringify([this.chapter?.chapter,this.entry?.scene]);
    const owners=(this.info.navigation??[]).filter(c=>c.scenes.some(s=>s.scene===this.entry?.scene));
    $('sharedScene').hidden=owners.length<2;
    $('sharedScene').textContent=owners.length>1?t('scene.shared',{chapters:owners.map(c=>c.title||pretty(c.chapter)).join(', ')}):'';
    const place=this.entry?.location;
    $('scenePlace').textContent=place?t('scene.location',{name:this.info.storyNames?.data.names[place]??pretty(place)}):'';
  }
  async selectLanguage(tag) {
    const file=this.info.candidate.manifest.locales.files[tag];
    await this.linkTexts();
    if(this.draft()?.base.path!==file&&!await this.open(file))return false;
    if(tag!==this.language)this.texts.page=0;
    this.language=this.texts.language=tag;this.view='texts';this.layout();this.texts.draw(true);
    for(const b of $('textLanguages').children)b.setAttribute('aria-current',String(b.dataset.lang===tag));return true;
  }
  async linkTexts(){
    const hasDialogue=this.info.savedRevision&&!this.info.readOnly&&this.info.definitions?.some(d=>d.ref.startsWith('dialogue:'));
    this.texts.linkConversations(hasDialogue?await this.story.ready():null);
  }
  markMediaType(){for(const b of $('mediaTypes').children)b.setAttribute('aria-current',String(b.dataset.type===$('assetType').value));}
  async load(info) {
    const first=!this.info;this.info=info;
    this.story.reset(info);
    const navigation=info.navigation??[],locales=info.candidate?.manifest?.locales;
    const old=this.entry?.scene,oldChapter=this.chapter?.chapter;
    this.chapter=navigation.find(c=>c.chapter===oldChapter)??navigation.find(c=>c.chapter===info.entryChapter)??navigation[0];
    this.entry=this.chapter?.scenes.find(s=>s.scene===old)??this.chapter?.scenes.find(s=>s.scene===this.chapter.entryScene)??this.chapter?.scenes[0];
    sceneChoices(navigation);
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
    if((!this.entry&&(first||this.view==='scenes'))||(!info.inventoryRevision&&this.view==='media')||(!this.language&&this.view==='texts')||(!info.savedRevision&&(isStoryView(this.view)||this.view==='chapters'))){
      this.showTool(info.project&&info.report?'checksTool':'filesTool');
      present($('message'),()=>t(info.readOnly?'shell.readOnlyHint':info.report?'shell.invalidHint':'shell.folderHint'));
    }
    else if(this.view==='scenes'&&this.entry){
      const file=info.candidate.manifest.definitions[this.entry.scene];
      if(!this.draft()||first||(!this.draft().dirty&&this.draft().base.path!==file))await this.open(file);
      this.syncProfile();this.board.show(info,this.entry,file);
    }
    else if(this.view==='chapters') await this.chapters.enter(this.chapters.ref,this.chapters.page);
    else if(isStoryView(this.view)) await this.story.enter(this.view,undefined,this.story.detail);
    else if(this.view==='texts')await this.linkTexts();
    this.layout();
  }
  render(busy){
    updatePicker(this.info,busy,this.entry,this.language);
    $('chapterPage').inert=$('sideChapters').inert=busy;
    if(this.view==='chapters')this.chapters.draw();
    $('mediaClips').disabled=busy||!this.info?.savedRevision||this.info.readOnly;
    $('scenePicker').disabled=busy;
    $('backContext').disabled=busy;
    if(this.view==='scenes'&&this.entry)this.board.draw();
    if(this.view==='texts')this.texts.draw();
  }
  // Redraw captions from the current in-memory selection, without reopening a file.
  relabel(){
    if (!this.info) return;
    this.markScene();
    this.texts.configure(this.info);
    this.board.drawn=null;
    if(this.view==='chapters')this.chapters.draw(true);
    if(isStoryView(this.view))this.story.select(this.view,this.story.selected[this.view],this.story.detail);
    this.layout();
  }
}
