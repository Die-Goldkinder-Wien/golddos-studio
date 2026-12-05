import {t,problem} from '../i18n.js';
import {table,renderRows} from '../data-table.js';
import {$,node} from '../display.js';
import {action} from '../story/form.js';
import {ChapterSettings} from './chapter-settings.js';
import {sections,drawChapterSection} from './chapter-sections.js';
import {drawChapterScenes} from './chapter-scenes.js';
import {inventoryTabs,drawChapterInventory} from './chapter-inventory.js';
import {ChapterProfiles} from './chapter-profiles.js';
import {ChapterGoals} from './chapter-goals.js';
import {drawChapterValues} from './chapter-values.js';
import {NEW_PROFILE} from '../story/profile-draft.js';

// Order and starting chapter belong to the same game document. Bind both pages
// to Studio's normal file draft so Save, Undo and conflict checks stay shared.
export class ChapterBrowser {
  constructor({story,draft,edit,open,closeFile,navigate,test}) {
    Object.assign(this,{story,draft,edit,open,closeFile,navigate,test});
    this.list=table(t('shell.chapterOverview'),[{label:'chapters.order',value:(_,i)=>i+1},'chapters.chapterTitle','shell.scenes'],'chapter-table');
    this.list.tBodies[0].id='chapterRows';$('chapterTable').append(this.list);
    for (const button of $('sideChapters').querySelectorAll('[data-chapter-page]')) {
      button.onclick=()=>navigate({detail:button.dataset.chapterPage});
    }
    $('toChapterOverview').onclick=()=>navigate({});
    this.openProfile=(profile,tab)=>navigate({ref:this.ref,detail:'profiles',profile,tab});
    $('toProfiles').onclick=()=>this.openProfile();
    for(const [section,key] of Object.entries(sections)){
      const b=action(()=>t(key),()=>navigate({ref:this.ref,detail:section}),'menu-entry');
      b.dataset.section=section;$('chapterSections').append(b);
    }
    $('sideChapter').querySelector('[data-section=media]').onclick=()=>navigate({ref:this.ref,detail:'media'});
    $('createChapter').onclick=()=>story.command('chapter');
    $('startChapter').onchange=event=>{
      const ref=event.target.value;
      this.change(game=>{
        if (!game.chapters.includes(ref) || ref===game.entryChapter) return false;
        game.entryChapter=ref;
        return true;
      });
    };
  }

  async enter({ref,detail:page,scene,profile,tab,kind,value},reuse=true) {
    const book=await this.story.ready();
    const file=book.manifest.definitions[book.manifest.entryGame];
    ref=book.game.chapters.includes(ref)?ref:null;
    if(ref){
      if(this.draft()?.dirty||this.draft()?.external)throw problem('shell.resolveDraft');
      if(this.draft())this.closeFile();
    }else if(this.draft()?.base.path!==file && !await this.open(file))return false;
    this.book=book;this.file=file;
    this.ref=ref;
    this.page=ref?(Object.hasOwn(sections,page)||page==='media'?page:'settings'):page==='settings'?'settings':'overview';
    this.expandedScene=this.page==='scenes'&&book.get(ref).scenes.includes(scene)?scene:undefined;
    this.expandedValue=this.page==='values'&&['flags','variables'].includes(kind)&&value&&Object.hasOwn(book.get(ref)[kind]??{},value)
      ?{kind,value}:undefined;
    this.inventoryTab=this.page==='inventory'&&book.schema.$defs.chapter.properties.inventory
      ?(Object.hasOwn(inventoryTabs,tab)?tab:'items'):undefined;
    if(ref&&this.page==='settings'){
      if(!reuse||this.settings?.ref!==ref||(this.settings.book!==book&&!this.settings.dirty))this.settings=new ChapterSettings(book,ref);
    }else this.settings=null;
    if(this.page==='profiles'){
      if(profile!==NEW_PROFILE&&!(book.get(ref).profiles.includes(profile)&&book.get(profile).chapter===ref))profile=undefined;
      const current=this.profiles;
      if(!reuse||current?.ref!==ref||current.profile!==profile||(current.book!==book&&!current.draft.dirty)){
        this.profiles=new ChapterProfiles(book,ref,profile,{edit:this.edit,navigate:this.openProfile,test:this.test});
      }
      this.profiles.tab=profile?(this.profiles.supported.includes(tab)?tab:'entry'):undefined;
    }else this.profiles=null;
    if(this.page==='goals'&&book.schema.$defs.chapter.properties.objectives){
      if(!reuse||this.goals?.ref!==ref||(this.goals.book!==book&&!this.goals.draft.dirty))
        this.goals=new ChapterGoals(book,ref,{story:this.story,edit:this.edit,navigate:this.navigate});
      this.goals.tab=tab==='completion'?'completion':'objectives';
    }else this.goals=null;
    this.draw(true);
    return true;
  }

  get localDraft(){return this.profiles?.draft??this.goals?.draft??this.settings;}
  route() {
    return {view:'chapters',ref:this.ref||undefined,detail:this.page===(this.ref?'settings':'overview')?undefined:this.page,
      scene:this.expandedScene,profile:this.profiles?.profile,tab:this.inventoryTab??this.profiles?.tab??this.goals?.tab,...this.expandedValue};
  }
  canLeave({view,ref,detail='settings',profile}) {
    // Tabs are addresses within one draft. Leaving the chapter or changing the
    // profile (including overview ↔ detail) is the discard boundary.
    return !this.localDraft?.dirty || (view==='chapters'&&ref===this.ref&&detail===this.page&&profile===this.profiles?.profile) ||
      window.confirm(t('shell.discardDraft',{path:this.profiles?.profile?this.heading:this.book.name(this.ref)}));
  }
  get heading() {
    if(this.profiles)return this.profiles.title;
    return this.ref?t(sections[this.page]??'chapters.mediaList'):t(this.page==='settings'?'chapters.globalSettings':'shell.chapterOverview');
  }
  focusExpanded() {
    const toggle=$('chapterDetail').querySelector('.chapter-disclosure[aria-expanded=true]');
    // Navigation keeps the pane inert until it settles. Bring the restored row
    // into view afterwards, also in chapters taller than the viewport.
    if(toggle)requestAnimationFrame(()=>{
      if(toggle.isConnected&&!toggle.closest('[hidden],[inert]')){
        toggle.focus({preventScroll:true});toggle.scrollIntoView({block:'nearest'});
      }
    });
  }
  get entry() {
    if(!this.ref)return null;
    const ch=this.book.get(this.ref);
    return this.book.info.contexts.find(c=>c.chapter===this.ref&&c.profile===ch.entryProfile&&c.scene===ch.entryScene);
  }

  game() {
    const d=this.draft();
    if (!d || d.base.path!==this.file) return null;
    try {
      const game=JSON.parse(d.text),definitions=this.book.manifest.definitions;
      return game.kind==='game' && Array.isArray(game.chapters) && game.chapters.includes(game.entryChapter) &&
        game.chapters.every(ref=>this.book.files.get(definitions[ref])?.data.kind==='chapter') ? game : null;
    } catch { return null; }
  }

  change(apply) {
    const d=this.draft(),game=this.game();
    if (!game || d.external || this.book.info.readOnly || !apply(game)) return false;
    this.edit(JSON.stringify(game,null,2)+(d.text.endsWith('\n')?'\n':''));
    return true;
  }

  move(ref,step) {
    const changed=this.change(game=>{
      const order=game.chapters,i=order.indexOf(ref),to=i+step;
      if (i<0 || to<0 || to>=order.length) return false;
      [order[i],order[to]]=[order[to],order[i]];
      return true;
    });
    if (changed) {
      // The row moved. Keep keyboard focus with this chapter, even at a boundary.
      const tr=[...$('chapterRows').rows].find(r=>r.dataset.ref===ref);
      (tr?.querySelector(`[data-step="${step}"]:enabled`)??tr?.querySelector('.chapter-link'))?.focus({preventScroll:true});
    }
  }

  draw(force=false) {
    if(this.ref){
      if(force){
        $('chapterOverview').hidden=$('chapterSettings').hidden=$('chapterUnavailable').hidden=true;
        $('chapterDetail').hidden=false;
        $('chapterDetail').dataset.section=this.page;
        $('localChapterName').textContent=this.book.name(this.ref);
        for(const b of $('sideChapter').querySelectorAll('[data-section]'))
          b.setAttribute('aria-current',String(b.dataset.section===this.page));
        if(this.settings)this.settings.mount($('chapterDetail'),this.edit);
        else if(this.profiles)this.profiles.mount($('chapterDetail'));
        else if(this.goals)this.goals.mount($('chapterDetail'));
        else if(this.page==='inventory')drawChapterInventory($('chapterDetail'),this.book,this.ref,this.inventoryTab,this.story,this.navigate);
        else if(this.page==='values')drawChapterValues($('chapterDetail'),this.book,this.ref,this.story,this.expandedValue,value=>{
          this.expandedValue=value;this.story.navigated(false);
        });
        else if(this.page==='scenes')drawChapterScenes($('chapterDetail'),this.book,this.ref,this.story,this.expandedScene,scene=>{
          this.expandedScene=scene||undefined;this.story.navigated(false);
        });
        else drawChapterSection($('chapterDetail'),this.book,this.ref,this.page,this.story);
      }else if(this.profiles)this.profiles.sync();
      else if(this.goals)this.goals.sync();
      else if(this.settings)this.settings.sync();
      return;
    }
    const d=this.draft();
    if (!force && this.bound===d && this.text===d?.text && this.external===d?.external) return;
    this.bound=d;this.text=d?.text;this.external=d?.external;
    const game=this.game(),locked=!game || !!d.external || this.book.info.readOnly;
    for (const b of $('sideChapters').querySelectorAll('[data-chapter-page]')) {
      b.setAttribute('aria-current',String(b.dataset.chapterPage===(this.page==='settings'?'settings':'overview')));
    }
    $('chapterUnavailable').hidden=!!game;
    $('chapterOverview').hidden=!game || this.page!=='overview';
    $('chapterSettings').hidden=!game || this.page!=='settings';
    $('chapterDetail').hidden=true;
    if (!game) return;
    if (this.page==='settings') {
      const field=$('startChapter');
      field.replaceChildren(...game.chapters.map(ref=>new Option(this.book.name(ref),ref)));
      field.value=game.entryChapter;field.disabled=locked;
    } else {
      const create=$('createChapter');
      create.disabled=locked || d.dirty;create.title=d.dirty?t('common.saveDraftFirst'):'';
      renderRows(this.list,game.chapters,(tr,ref,i)=>{
        const name=this.book.name(ref),order=node('td'),controls=node('div',null,'chapter-order');
        tr.dataset.ref=ref;controls.append(node('span',i+1));
        for (const [step,glyph,key] of [[-1,'↑','chapters.moveUp'],[1,'↓','chapters.moveDown']]) {
          const button=action(glyph,()=>this.move(ref,step));
          button.dataset.step=step;button.title=t(key,{name});button.setAttribute('aria-label',button.title);
          button.disabled=locked || i+step<0 || i+step>=game.chapters.length;controls.append(button);
        }
        order.append(controls);
        const title=node('td');title.append(action(name,()=>this.navigate({ref}),'chapter-link'));
        tr.append(order,title,node('td',this.book.get(ref).scenes.length));
      });
    }
  }
}
