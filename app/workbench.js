import {t,present,problem} from './i18n.js';
import {$,node,pretty,languageName,labelOf,inspectorHeading} from './display.js';
import {editors, available, mountPicker, markEditor, updatePicker} from './editors/navigation.js';
import {SceneOverview} from './editors/scene-overview.js';
import {overviews} from './editors/library-overview.js';
import {drawSceneSection,sceneTabs} from './editors/scene-sections.js';
import {LocationScenery} from './editors/location-scenery.js';
import {SceneSettings} from './editors/scene-settings.js';
import {drawSceneFlags} from './editors/chapter-values.js';
import {standaloneScene} from './workflow.js';
import {closeMenus} from './menus.js';
import {SceneBoard} from './scene-board.js';
import {TextCatalog} from './text-catalog.js';
import {StoryLibrary, isStoryView, storyTitle} from './story/library.js';
import {ChapterBrowser} from './editors/chapter-browser.js';
import {GameSettings} from './editors/game-settings.js';

const panes={home:['homePage','sideHome'],chapters:['chapterPage'],'game-settings':['gameSettingsPage','sideGameSettings'],media:['mediaPage','sideMedia','mediaInspector'],texts:['textPage','sideTexts'],tools:['toolsPage','sideTools']};

function showGameInfo(info,projectName){
  $('gameInfo').hidden=!info.savedRevision;
  const list=$('gameInfoList');list.replaceChildren();
  if(!info.savedRevision)return;
  const {packageVersion,schemaSet,locales}=info.candidate.manifest;
  const others=Object.keys(locales.files).filter(tag=>tag!==locales.default);
  const row=(key,value)=>list.append(node('dt',()=>t(key)),node('dd',value));
  row('chapters.gameTitle',typeof info.gameTitle==='string'&&info.gameTitle.trim()?info.gameTitle:projectName);
  row('shell.projectVersion',packageVersion);
  row('shell.defaultLanguage',()=>languageName(locales.default));
  if(others.length)row('shell.otherLanguages',()=>others.map(languageName).join(', '));
  row('shell.schemaVersion',schemaSet);
}
export class Workbench {
  constructor({run,open,draft,edit,production,storyChanged,clean,navigated,files,testProfile}) {
    Object.assign(this,{run,open,draft,production,navigated,files,view:'home',tool:'filesTool'});
    // Reserve the toolbar's actual height, including its second row on tablets.
    new ResizeObserver(([entry])=>{
      document.documentElement.style.setProperty('--shell-header-height',`${entry.borderBoxSize[0].blockSize}px`);
    }).observe(document.querySelector('.topbar'),{box:'border-box'});
    this.expanded=!matchMedia('(max-width:65rem)').matches;
    this.trail=[];
    this.inspectorHead=inspectorHeading(()=>t('common.properties'));
    $('inspector').prepend(this.inspectorHead);
    this.scenery=new LocationScenery($('sceneryInspector'),{edit,changed:()=>{
      if(!this.expanded)this.reveal();
      this.board.drawn=null;this.board.draw();
    }});
    this.sceneSettings=new SceneSettings($('sceneSettingsInspector'),edit);
    this.board=new SceneBoard({draft,edit,scenery:this.scenery,settings:this.sceneSettings,reveal:()=>{this.reveal();navigated(false);},
      selectMedia:id=>this.visit({view:'media',ref:id})});
    this.texts=new TextCatalog({draft,edit,visit:target=>this.visit(target)});
    this.story = new StoryLibrary({
      run, clean, navigated, changed: storyChanged, visit: (target,edit) => this.visit(target,edit),
       context: () => {
        const scope=this.view==='chapters'?this.chapters.ref:isStoryView(this.view)?this.scopeChapter:null;
        if(scope&&this.story.book.game.chapters.includes(scope)){
          const book=this.story.book,scene=book.get(scope).entryScene;
          return {scopeChapter:scope,chapter:scope,scene,location:book.get(scene).location};
        }
        const object = this.board.selection;
        const placed = this.entry?.board.objects.find(o => o.id === object);
         return {chapter: this.chapter?.chapter, scene: this.entry?.scene, location: this.entry?.location, object, sceneFlag:this.expandedFlag,
          entity:placed?.entity, character:placed?.character, encounter:placed?.encounter};
      }
    });
    this.story.openOverview=(view,kind)=>{
      const from=this.trail.at(-1)?.target;
      if(overviews[view].lists&&this.story.selected[view]&&from?.view===view&&!from.ref&&from.kind===kind){
        this.navigate(from,'return');return;
      }
      this.navigate({view,...this.story.overviewState(view,kind),kind},'menu');
    };
    this.chapters=new ChapterBrowser({story:this.story,draft,edit,open,closeFile:files.close,
      navigate:target=>this.navigate({view:'chapters',...target}),test:testProfile});
    this.settings=new GameSettings({story:this.story,edit,assetName:id=>production.metadata?.data[id]?.name,
      navigate:detail=>this.navigate({view:'game-settings',detail})});
    mountPicker(view=>this.navigate({view},'menu'));
    document.querySelector('.topbar .brand').onclick=event=>{
      if(event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();this.navigate({view:'home'},'menu');
    };
    this.scenes=new SceneOverview(scene=>this.visit({view:'scenes',scene}),()=>this.navigated(false));
    $('openSceneOverview').onclick=()=>this.navigate({view:'scenes'},'menu');
    $('openLibraryOverview').onclick=()=>$('workspace').focus({preventScroll:true});
    $('toLibraryOverview').onclick=()=>{
      const from=this.trail.at(-1)?.target;
      if(from?.view===this.view&&!from.ref)this.navigate(from,'return');
      else this.navigate({view:this.view},'menu');
    };
    $('toSceneOverview').onclick=()=>{
      const origin=this.trail.at(-1)?.target;
      if(origin)this.navigate(origin,'return');
      else this.navigate({view:'scenes'},'menu');
    };
    for(const [tab,key] of Object.entries(sceneTabs)){
      const b=tab==='media'?$('sceneMediaList'):node('button',()=>t(key),'menu-entry');b.dataset.sceneTab=tab;
      b.onclick=()=>this.navigate({...this.route(),tab});if(tab!=='media')$('sceneSections').append(b);
    }
    $('mediaClips').onclick=()=>this.visit({view:'clips'});
    $('backContext').onclick=()=>{
      const last=this.trail.at(-1);
      if(last)this.navigate(last.target,'return');
    };
    production.onPick=()=>{this.reveal();navigated();};
    production.onBrowse=push=>{if(this.view==='media')navigated(push);};
    production.onFilter=()=>this.markMediaType();
    document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>this.navigate({view:'tools',tool:b.dataset.tool},'menu'));
    document.querySelectorAll('[data-dialog]').forEach(b=>b.onclick=()=>{
      const trigger=b.closest('.menus details')?.querySelector('summary')??b,dialog=$(b.dataset.dialog);
      if(dialog.id==='exportDialog'&&!$('exportName').value){
        const timestamp=new Date().toISOString().slice(0,19).replace(/[T:]/g,'-');
        $('exportName').value=`entwurf-${timestamp}`;
      }
      closeMenus();dialog.addEventListener('close',()=>trigger.focus(),{once:true});dialog.showModal();
    });
    $('menuInspector').onclick=()=>{this.expanded=!this.expanded;this.layout();if(this.expanded)this.scrollInspector();};
  }
  scrollInspector(){if(matchMedia('(max-width:59rem)').matches)$('inspector').scrollIntoView({block:'start'});}
  reveal(){this.expanded=true;this.layout();this.scrollInspector();}
  route() {
    const view=this.view;
    if(view==='chapters')return this.chapters.route();
    if(view==='game-settings')return this.settings.route();
    if(view==='scenes')return this.overview?this.scenes.route():{view,chapter:this.chapter?.chapter,scene:this.entry?.scene,
      object:this.board.selection||undefined,tab:this.sceneTab===(this.board.selection?'objects':'settings')?undefined:this.sceneTab,
      value:this.sceneTab==='flags'?this.expandedFlag:undefined};
    if(view==='texts')return {view,language:this.language};
    if(view==='media')return {view,ref:this.production.current()?.id,kind:$('assetType').value||undefined};
    if(view==='tools')return {view,tool:this.tool,...(this.tool==='filesTool'?this.files.location():{})};
    if(isStoryView(view)){
      const ref=this.story.selected[view];
      if(overviews[view]&&!ref)return {view,...this.story.overviewState(view)};
      return {view,ref:ref||undefined,kind:ref?undefined:this.story.kinds[view],detail:this.story.detail||undefined,chapter:this.scopeChapter};
    }
    return {view};
  }
  visit(target,edit) {
    if(this.view==='scenes'&&!this.overview&&this.sceneTab!=='flags'&&target.view==='scenes'&&target.scene===this.entry?.scene){
      this.navigate(target,undefined,edit);return;
    }
    if(isStoryView(this.view)&&isStoryView(target.view)&&this.scopeChapter)target={chapter:this.scopeChapter,...target};
    this.navigate(target,'link',edit);
  }
  navigate(target,mode,edit) {
    this.run(async()=>{
      const origin=this.route();
      const name=this.view==='chapters'&&origin.ref?this.chapters.book.name(origin.ref):
        this.view==='scenes'&&origin.tab==='flags'?t('chapters.flags'):
        isStoryView(this.view)&&origin.ref?this.story.book.name(origin.ref):$('pageTitle').textContent;
      try {
        if(!await this.followStory(target))return;
        if(mode==='link'){this.trail.push({target:origin,name});if(this.trail.length>24)this.trail.shift();}
        if(mode==='return')this.trail.pop();
        if(mode==='menu')this.trail=[];
        this.layout();this.navigated();$('workspace').focus({preventScroll:true});
        if(mode==='return'&&this.view==='chapters')this.chapters.focusExpanded();
        if(edit)await edit(); // explicit user activation only; never replay a form on history traversal
      } finally {if(this.view==='scenes')this.markScene();}
    });
  }
  async restore(target,trail=[]) {
    if($('storyDialog').open&&(!['transitionTarget','progressionAction','progressionCondition'].includes(this.story.session?.kind)||this.story.formDirty)){
      present($('storyError'),()=>t('shell.finishForm'));throw problem('shell.finishForm');
    }
    let dest=target;
    if(!['home','tools'].includes(dest.view)&&!available(dest.view,this.info,this.entry,this.language))
      dest={view:'home'};
    if(!await this.followStory(dest,true))return false;
    for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
    closeMenus();this.trail=trail.slice(-24);this.layout();
    if(this.view==='chapters')this.chapters.focusExpanded();
    return true;
  }
  layout() {
    for(const [view,ids] of Object.entries(panes))for(const id of ids)$(id).hidden=view!==this.view;
    const home=this.view==='home',library=isStoryView(this.view),tools=this.view==='tools';
    const overview=this.view==='scenes'&&this.overview,detail=this.view==='scenes'&&!overview;
    const from=this.trail.at(-1);
    const overviewConfig=overviews[this.view],lists=overviewConfig?.lists,recordDetail=overviewConfig&&!!this.story.selected[this.view];
    const flags=detail&&this.sceneTab==='flags';
    const place=this.view==='places'&&recordDetail,stage=(detail&&!flags)||place;
    $('libraryReturn').hidden=!recordDetail||!!lists;
    $('libraryOverviewNav').hidden=!overviewConfig||recordDetail||!!lists;
    if(recordDetail&&!lists)$('toLibraryOverview').textContent=t(overviewConfig.back);
    const fromChapterScenes=detail&&from?.target.view==='chapters'&&from.target.detail==='scenes';
    $('sceneOverview').hidden=$('sideSceneOverview').hidden=!overview;
    const settings=detail&&this.sceneTab==='settings';
    const objects=detail&&this.sceneTab==='objects';
    $('sideScenes').hidden=!detail;$('stagePage').hidden=!stage;
    if(!detail)$('sharedScene').hidden=true;
    if(stage){
      const label=t(place?'places.canvas':'scene.canvas');
      $('boardTitle').textContent=label;$('board').setAttribute('aria-label',label);
    }
    $('sceneryInspector').hidden=!place;
    $('sceneSettingsInspector').hidden=!settings;
    $('sceneFlagsPage').hidden=!flags;
    $('sceneInspector').hidden=$('boardHint').hidden=!objects;
    $('sceneSectionPage').hidden=!detail||settings||objects||flags;
    this.inspectorHead.hidden=stage&&!objects;
    if(detail){
      $('sceneNavTitle').textContent=this.entry.title||pretty(this.entry.scene);
      $('toSceneOverview').textContent=fromChapterScenes?t('scene.toChapterScenes',{name:from.name}):
        !from||(from.target.view==='scenes'&&!from.target.scene)?t('scene.toOverview'):t('editors.back',{name:from.name});
      for(const b of $('sideScenes').querySelectorAll('[data-scene-tab]'))b.setAttribute('aria-current',String(b.dataset.sceneTab===this.sceneTab));
    }
    const local=this.view==='chapters'&&!!this.chapters.ref;
    const profile=local&&this.chapters.profiles?.profile;
    $('sideProfile').hidden=!profile;$('regularProfileHint').hidden=!profile||!this.chapters.profiles.regular;
    $('sideChapter').hidden=!local||!!profile;$('sideChapters').hidden=this.view!=='chapters'||local;
    const hasInspector=this.view==='media'||stage,expanded=this.expanded&&hasInspector;
    $('sideStory').hidden=$('storyPage').hidden=!library;
    $('appframe').classList.toggle('no-inspector',!expanded);$('appframe').classList.toggle('tools',tools);
    $('appframe').classList.toggle('stage-workspace',stage);
    $('inspector').hidden=!expanded;$('menuInspector').setAttribute('aria-expanded',String(expanded));
    $('menuInspector').disabled=!hasInspector;
    markEditor(this.view);
    $('backContext').hidden=detail||!from||(recordDetail&&from.target.view===this.view&&!from.target.ref);
    if(!detail&&from)$('backContext').textContent=t('editors.back',{name:from.name});
    for(const b of document.querySelectorAll('#sideTools [data-tool]')){const on=tools&&b.dataset.tool===this.tool;$(b.dataset.tool).hidden=!on;b.setAttribute('aria-current',String(on));}
    const title=home?t('shell.startPage'):library?storyTitle(this.view):t(editors[this.view]??'shell.tools');
    $('breadcrumb').hidden=home;
    $('breadcrumb').textContent=local?t('shell.chapterCrumb',{name:this.chapters.book.name(this.chapters.ref)}):fromChapterScenes
      ? t('shell.chapterCrumb',{name:from.name})
      : t('shell.workspaceCrumb',{name:title});
    $('pageTitle').textContent=this.view==='chapters'?this.chapters.heading:
      this.view==='game-settings'?this.settings.heading:
      overviewConfig&&!recordDetail?t((lists?.[this.story.kinds[this.view]]??overviewConfig).title):
      overview?t('scene.overview'):detail&&this.entry?this.entry.title||pretty(this.entry.scene):title;
    $('noMedia').hidden=!!this.info?.inventoryRevision;
  }
  showTool(id,resetTrail=true) {
    if(resetTrail)this.trail=[];this.tool=id;this.view='tools';this.layout();
  }
  canLeave(view){
    if(this.view===view)return true;
    const d=this.draft();
    if(d?.dirty||d?.external)throw problem('shell.resolveDraft');
    return this.view!=='media'||this.production.leaveFile();
  }
  get sceneryDraft(){
    return this.view==='places'&&this.scenery.draft?.ref===this.story.selected.places?this.scenery.draft:null;
  }
  checkSceneryDraft(view,ref){
    if(this.sceneryDraft?.dirty&&(view!=='places'||ref!==this.sceneryDraft.ref))throw problem('shell.resolveDraft');
  }
  get sceneSettingsDraft(){
    return this.view==='scenes'&&!this.overview?this.sceneSettings.draft:null;
  }
  canLeaveScene({view,scene}){
    return !this.sceneSettingsDraft?.dirty||(view==='scenes'&&scene===this.entry.scene)||
      window.confirm(t('shell.discardDraft',{path:this.entry.title||pretty(this.entry.scene)}));
  }
  async followStory(target,restoring=false) {
    const {view='scenes',ref,detail,kind,chapter,scene,object,language,value}=target;
    if(!this.info)return false;
    this.checkSceneryDraft(view,ref);
    if(!this.canLeaveScene({view,scene}))return false;
    if(this.view==='chapters'&&!this.chapters.canLeave(target))return false;
    if(this.view==='game-settings'&&!this.settings.canLeave(view))return false;
    if(view==='tools'||(view==='home'&&!this.info.savedRevision)){
      if(this.view==='media'&&!this.production.leaveFile())return false;
      const tool=[...$('sideTools').querySelectorAll('button')].some(b=>b.dataset.tool===target.tool)?target.tool:
        this.info.project&&this.info.report&&!this.info.savedRevision?'checksTool':'filesTool';
      if((restoring||target.file)&&view==='tools'&&tool==='filesTool'&&!await this.files.restore(target))return false;
      this.showTool(tool,false);return true;
    }
    if(view!=='home'&&!available(view,this.info,this.entry,this.language))return false;
    if(!this.canLeave(view))return false;
    const old=this.view;
    if(view==='home'){
      this.files.close();
    }else if(view==='scenes'){
      if(scene&&this.info.candidate.manifest.definitions[scene]&&scene.startsWith('scene:')){
        const parents=this.info.navigation.filter(c=>c.scenes.some(s=>s.scene===scene));
        const parent=parents.find(c=>c.chapter===chapter)??
          parents.find(c=>this.info.contexts.some(p=>p.chapter===c.chapter&&p.scene===scene))??parents[0];
        const entry=parent?.scenes.find(s=>s.scene===scene)??await standaloneScene(this.info,scene);
        return this.selectScene(parent,entry,object??null,target.tab,value);
      }
      if(this.draft()?.dirty||this.draft()?.external)throw problem('shell.resolveDraft');
      this.scenes.mount(await this.story.ready(),target);this.files.close();this.overview=true;
    }else if(view==='texts'){
      return this.selectLanguage(Object.hasOwn(this.info.candidate.manifest.locales.files,language)?language:this.language);
    }else if(view==='chapters'){
      const sameList=!restoring&&old===view&&ref===this.chapters.ref&&detail==='scenes'&&this.chapters.page===detail;
      if(!await this.chapters.enter({...target,scene:scene??(sameList?this.chapters.expandedScene:undefined)},old===view))return false;
    }else if(view==='game-settings'){
      await this.settings.enter(detail,old===view);
      if(this.draft())this.files.close();
    }else if(isStoryView(view)){
      const previousPlace=old==='places'?this.story.selected.places:null;
      if(overviews[view]&&!ref){
        await this.story.enterOverview(view,target);
      }else await this.story.enter(view,ref,detail,kind);
      this.scopeChapter=this.story.book.game.chapters.includes(chapter)?chapter:undefined;
      if(view==='places'&&this.story.selected.places){
        const reset=previousPlace!==this.story.selected.places;
        if(reset)this.expanded=true;
        this.drawLocation(this.story.book,reset);
      }
    }else if(view==='media'){
      if(ref||kind||restoring){
        if(old!==view||ref!==this.production.current()?.id||(kind??'')!==$('assetType').value){
          if(old===view&&!this.production.leaveFile())return false;
          this.production.focusAsset(ref,kind);
        }
        if(ref)this.expanded=true;
      }else if(old!==view){$('scope').value='';this.production.list();}
    }
    this.view=view;this.layout();return true;
  }
  async selectScene(chapter,s,object,tab,value) {
    const file=this.info.candidate.manifest.definitions[s.scene];
    const book=await this.story.ready();
    if(this.draft()?.base.path!==file&&!await this.open(file))return false;
    const same=this.view==='scenes'&&!this.overview&&this.entry?.scene===s.scene;
    const mode=tab==='canvas'?'settings':Object.hasOwn(sceneTabs,tab)?tab:object?'objects':'settings';
    const reset=!same||this.sceneTab!==mode;
    if(!same||(object&&mode==='objects'&&object!==this.board.selection))this.expanded=true;
    this.sceneTab=mode;
    this.entry=s;this.chapter=chapter;this.view='scenes';this.overview=false;
    this.sceneSettings.attach(book,s.scene,same);
    this.expandedFlag=mode==='flags'&&Object.hasOwn(book.get(s.scene).locals??{},value)?value:undefined;
    this.board.show(book,s,file,mode,object);
    this.drawScenePanel(book,!reset);
    this.syncProfile();this.layout();
    if(reset)$('inspector').scrollTop=0;
    this.markScene();return true;
  }
  drawScenePanel(book,keepOpen=true){
    const scene=this.entry.scene,chapter=this.chapter?.chapter;
    if(this.sceneTab==='settings')this.sceneSettings.mount(keepOpen);
    else if(this.sceneTab==='flags')drawSceneFlags($('sceneFlagsPage'),book,scene,chapter,this.story,this.expandedFlag,entry=>{
      this.expandedFlag=entry?.value;this.navigated(false);
    });
    else if(this.sceneTab!=='objects')drawSceneSection($('sceneSectionPage'),book,this.story,scene,chapter,this.sceneTab);
  }
  drawLocation(book,reset=false){
    this.scenery.attach(book,this.story.selected.places,reset);
    this.scenery.mount(!reset);
    this.board.showLocation(book);
    if(reset)$('inspector').scrollTop=0;
  }
  syncProfile(){
    const sel=$('profile'),choices=(this.info?.contexts??[]).filter(c=>c.scene===this.entry?.scene&&c.chapter===this.chapter?.chapter);
    const c=choices.find(c=>JSON.stringify(c)===sel.value)??choices[0];
    sel.value=c?JSON.stringify(c):'';
  }
  markScene(){
    const owners=(this.info.navigation??[]).filter(c=>c.scenes.some(s=>s.scene===this.entry?.scene));
    $('sharedScene').hidden=owners.length<2;
    $('sharedScene').textContent=owners.length>1?t('scene.shared',{chapters:owners.map(c=>c.title||pretty(c.chapter)).join(', ')}):'';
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
    if(this.view==='scenes'&&!this.overview&&old&&info.savedRevision&&info.candidate.manifest.definitions[old]&&
       !navigation.some(c=>c.scenes.some(s=>s.scene===old))){
      this.chapter=null;this.entry=await standaloneScene(info,old);
    }
    this.markScene();
    $('mediaTypes').replaceChildren(...['',...new Set((info.assets??[]).map(a=>a.type))].map(type=>{
      const b=node('button',()=>type?labelOf(type):t('shell.allMedia'),'menu-entry');b.dataset.type=type;
      b.onclick=()=>{$('assetType').value=type;$('assetType').dispatchEvent(new Event('input'));};return b;
    }));this.markMediaType();
    this.language=locales?.files?.[this.language]?this.language:locales?.default;
    this.texts.language=this.language;this.texts.configure(info);
    $('textLanguages').replaceChildren(...Object.keys(locales?.files??{}).map(lang=>{
      const b=node('button',()=>languageName(lang),'menu-entry');b.dataset.lang=lang;b.setAttribute('aria-current',String(lang===this.language));b.onclick=()=>this.navigate({view:'texts',language:lang});return b;
    }));
    const projectName=pretty(info.packageId??info.name);
    $('project').textContent=projectName;
    showGameInfo(info,projectName);
    if((!info.savedRevision&&(first||this.view==='scenes'))||(!info.inventoryRevision&&this.view==='media')||(!this.language&&this.view==='texts')||(!info.savedRevision&&(isStoryView(this.view)||this.view==='chapters'||this.view==='game-settings'))){
      this.showTool(info.project&&info.report?'checksTool':'filesTool');
      present($('message'),()=>t(info.readOnly?'shell.readOnlyHint':info.report?'shell.invalidHint':'shell.folderHint'));
    }
    else if(this.view==='scenes'&&(this.overview||!this.entry)){
      this.overview=true;this.scenes.mount(await this.story.ready());
    }
    else if(this.view==='scenes'&&this.entry){
      const file=info.candidate.manifest.definitions[this.entry.scene];
      if(!this.draft()||first||(!this.draft().dirty&&this.draft().base.path!==file))await this.open(file);
      const book=await this.story.ready();
      this.sceneSettings.attach(book,this.entry.scene);
      this.syncProfile();this.board.show(book,this.entry,file,this.sceneTab);
      this.drawScenePanel(book);
    }
    else if(this.view==='chapters') await this.chapters.enter(this.chapters.route());
    else if(this.view==='game-settings')await this.settings.enter(this.settings.page,true);
    else if(isStoryView(this.view)){
      await this.story.enter(this.view,undefined,this.story.detail);
      if(this.view==='places'&&this.story.selected.places)this.drawLocation(this.story.book);
    }
    else if(this.view==='texts')await this.linkTexts();
    this.layout();
  }
  render(busy){
    updatePicker(this.info,busy,this.entry,this.language);
    $('chapterPage').inert=$('sideChapters').inert=$('sideChapter').inert=$('sideProfile').inert=busy;
    if(this.view==='chapters')this.chapters.draw();
    $('sideGameSettings').inert=$('gameSettingsPage').inert=busy;
    if(this.view==='game-settings')this.settings.sync();
    $('mediaClips').disabled=busy||!this.info?.savedRevision||this.info.readOnly;
    $('sceneOverview').inert=$('sideSceneOverview').inert=busy;
    $('sceneSectionPage').inert=$('sideScenes').inert=$('sceneObjectList').inert=$('stagePage').inert=
      $('sceneryInspector').inert=$('sceneSettingsInspector').inert=$('sceneFlagsPage').inert=busy;
    $('backContext').disabled=busy;
    if(this.view==='scenes'&&!this.overview&&this.entry){
      if(this.sceneTab==='settings'){
        const draft=this.draft();
        this.sceneSettings.sync(busy||draft?.dirty||draft?.external||this.info.readOnly);
      }
      this.board.draw();
    }
    if(this.sceneryDraft){
      const draft=this.draft();
      this.scenery.sync(busy||draft?.dirty||draft?.external||this.info.readOnly);
      this.board.draw();
    }
    if(this.view==='texts')this.texts.draw();
  }
  // Redraw captions from the current in-memory selection, without reopening a file.
  relabel(){
    if (!this.info) return;
    this.markScene();
    this.texts.configure(this.info);
    this.board.drawn=null;
    if(this.view==='scenes'&&this.overview)this.scenes.mount(this.story.book);
    if(this.view==='scenes'&&!this.overview)this.drawScenePanel(this.story.book);
    if(this.view==='chapters')this.chapters.draw(true);
    if(this.view==='game-settings')this.settings.mount();
    if(isStoryView(this.view))this.story.draw(this.view,this.story.selected[this.view],this.story.detail);
    if(this.sceneryDraft)this.drawLocation(this.story.book);
    this.layout();
  }
}
