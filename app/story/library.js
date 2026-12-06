import {t, problem, present} from '../i18n.js';
import {diagnosticText} from '../diagnostics.js';
import {$} from '../display.js';
import {StoryBook} from './book.js';
import {ChangeSet} from './change-set.js';
import {drawLibrary} from './library-view.js';
import {sections,commands} from '../editors/catalog.js';
import {overviews} from '../editors/library-overview.js';

// Controller for record authoring. Registered commands build a ChangeSet in
// memory; this is the only submit handler allowed to commit one.
export class StoryLibrary {
  constructor({run, context, changed, visit, clean, navigated}) {
    Object.assign(this, {run, context, changed, visit, clean, navigated});
    this.selected = {};this.kinds={};this.details={};
    this.listState={places:{},figures:{},objects:{},dialogues:{}};
    const dialog = $('storyDialog');
    $('storyForm').onsubmit = event => {
      event.preventDefault();
      if (!this.saving) this.run(() => this.submit(), t('story.checking'));
    };
    $('storyCancel').onclick = () => {if (!this.saving) dialog.close();};
    dialog.oncancel = event => {if (this.saving) event.preventDefault();};
    dialog.onclose = () => {this.session = null; this.formDirty = false;};
    $('storyForm').oninput = $('storyForm').onchange = () => {this.formDirty = true;};
    $('newStoryItem').onclick = () => this.command(this.createCommand);
    $('createScene').onclick = () => this.command('createScene');
    $('promoteObject').onclick = () => this.command('promote');
    $('promoteProp').onclick=()=>this.command('promoteProp');
    $('appearanceAction').onclick = () => this.command('interaction');
    $('editHit').onclick=()=>this.command('hit',this.context().scene,this.context().object);
    $('editObjectFigure').onclick = () => {
      const {entity,character} = this.context();
      if (entity) this.visit({view: character?'figures':'objects', ref: entity});
    };
    $('openEncounter').onclick=()=>{
      const {encounter}=this.context();
      if(encounter)this.visit({view:encounter.startsWith('dialogue:')?'dialogues':'interactions',ref:encounter});
    };
  }

  reset(info) {
    this.info = info;
    this.promise = null;
    this.book = null;
  }
  async ready() {
    const info = this.info;
    try {
      const book = await (this.promise ??= StoryBook.open(info));
      if (info !== this.info) throw problem('story.rescan');
      this.book = book;
      return book;
    } catch (e) { this.promise = null; throw e; }
  }
  async enter(view, ref, detail, kind) {
    await this.ready();
    if(kind)this.kinds[view]=kind;
    this.draw(view, ref ?? (kind?null:this.selected[view]),detail??(!kind&&!ref?this.details[view]:null));
  }
  overviewState(view,kind=this.kinds[view]){
    const state=this.listState[view];
    // Each dedicated list keeps its own search, chapter filter and sort order.
    return overviews[view].lists?(state[kind]??={kind}):state;
  }
  async enterOverview(view,{query,filter,sort,kind}){
    const groups=sections[view].groups;
    const selected=groups.length>1&&groups.some(g=>g.kind===kind)?kind:undefined;
    if(overviews[view].lists){
      this.kinds[view]=selected??groups[0].kind;
      Object.assign(this.overviewState(view),{query,filter,sort});
    }else this.listState[view]={query,filter,sort,kind:selected};
    await this.ready();this.draw(view,null);
  }
  select(view, ref, detail) {
    this.draw(view,ref,detail);this.navigated();
  }
  draw(view, ref, detail) {
    this.view = view;this.detail=detail;
    this.selected[view] = drawLibrary(this.book, view, ref, this);
    this.details[view]=this.detail;
  }

  command(kind, ref, other) {
    this.run(()=>this.openCommand(kind,ref,other));
  }
  async openCommand(kind,ref,other) {
    this.clean();
    const book = await this.ready();
    const context=this.context();
    const host = $('storyFields');
    host.replaceChildren();
    if(!Object.hasOwn(commands,kind))throw problem('story.unknownAction');
    const [edit,form,create]=commands[kind];
    this.session={kind,book,build:form(host,book,ref,other,context),context};
    this.formDirty = false;
    $('storyTitle').textContent = t(!ref&&create?create:edit);
    $('storyError').textContent = '';
    $('storySubmit').textContent = kind === 'detach' ? t('story.detach') : t('common.save');
    $('storyDialog').showModal();
    host.querySelector('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')?.focus();
  }

  async submit() {
    const {book, build, context} = this.session;
    const errorBox = $('storyError');
    let target;
    try {
      this.clean();
      this.saving = true;
      $('storySubmit').disabled = $('storyCancel').disabled = true;
      $('storyFields').inert = true;
      errorBox.textContent = '';
      const tx = new ChangeSet(book);
      target = build(tx);
      await tx.commit();
    } catch (error) {
      const d = error.report?.diagnostics?.find(item => item.severity === 'error') ?? error.report?.diagnostics?.[0];
      errorBox.textContent = error.code === 'CONFLICT'
        ? t('story.conflict')
        : d ? t('story.rejected',{detail:diagnosticText(d)}) : error.message;
      return;
    } finally {
      this.saving = false;
      $('storySubmit').disabled = $('storyCancel').disabled = $('storyFields').inert = false;
    }
    $('storyDialog').close();
    await this.changed({...target, chapter: target.chapter ?? (target.view?context.scopeChapter:context.chapter)});
    present($('message'),()=>t('story.saved'));
  }
}

export const isStoryView = view => Object.hasOwn(sections, view);
export const storyTitle = view => t(sections[view].title);
