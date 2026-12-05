import {t, problem, present} from '../i18n.js';
import {diagnosticText} from '../diagnostics.js';
import {$} from '../display.js';
import {StoryBook} from './book.js';
import {ChangeSet} from './change-set.js';
import {chapterForm, sceneForm, addSceneForm, detachForm} from './chapter-forms.js';
import {placeForm} from './place-form.js';
import {figureForm, placementForm, promotionForm, interactionForm} from './figure-forms.js';
import {drawLibrary, sections} from './library-view.js';

// Controller for chapter/world authoring. Commands below build a ChangeSet in
// memory; this is the only submit handler allowed to commit one.
export class StoryLibrary {
  constructor({run, context, changed, visit, clean}) {
    Object.assign(this, {run, context, changed, visit, clean});
    this.selected = {};
    const dialog = $('storyDialog');
    $('storyForm').onsubmit = event => {
      event.preventDefault();
      if (!this.saving) this.run(() => this.submit(), t('story.checking'));
    };
    $('storyCancel').onclick = () => {if (!this.saving) dialog.close();};
    dialog.oncancel = event => {if (this.saving) event.preventDefault();};
    dialog.onclose = () => {this.session = null; this.formDirty = false;};
    $('storyForm').oninput = () => {this.formDirty = true;};
    $('newStoryItem').onclick = () => this.command({chapters:'chapter', places:'place', figures:'figure'}[this.view]);
    $('editThisScene').onclick = () => this.command('scene', this.context().scene);
    $('addAppearance').onclick = () => this.command('placeFigure');
    $('promoteObject').onclick = () => this.command('promote');
    $('appearanceAction').onclick = () => this.command('interaction');
    $('editObjectFigure').onclick = () => {
      const {entity} = this.context();
      if (entity) this.visit({view: 'figures', ref: entity});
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
  async enter(view, ref) {
    await this.ready();
    this.select(view, ref ?? this.selected[view]);
  }
  select(view, ref) {
    this.view = view;
    this.selected[view] = drawLibrary(this.book, view, ref, this);
  }

  command(kind, ref, other) {
    this.run(async () => {
      this.clean();
      const book = await this.ready();
      const {chapter, scene, location, object} = this.context();
      const host = $('storyFields');
      host.replaceChildren();
      let title, build;
      switch (kind) {
        case 'chapter':
          title = ref ? t('story.editChapter') : t('story.addChapter');
          build = chapterForm(host, book, ref, location); break;
        case 'scene':
          title = t('story.editScene'); build = sceneForm(host, book, ref); break;
        case 'addScene':
          title = t('story.addScene'); build = addSceneForm(host, book, ref, location); break;
        case 'detach':
          title = t('story.detach'); build = detachForm(host, book, ref, other); break;
        case 'place':
          title = ref ? t('story.editPlace') : t('story.addPlace');
          build = placeForm(host, book, ref); break;
        case 'figure':
          title = ref ? t('story.editFigure') : t('story.addFigure');
          build = figureForm(host, book, ref); break;
        case 'placeFigure':
          title = t('story.placeFigure'); build = placementForm(host, book, chapter, scene, ref); break;
        case 'promote':
          title = t('story.promote'); build = promotionForm(host, book, scene, object); break;
        case 'interaction':
          title = t('story.interaction'); build = interactionForm(host, book, scene, object); break;
        default: throw problem('story.unknownAction');
      }
      this.session = {book, build, chapter};
      this.formDirty = false;
      $('storyTitle').textContent = title;
      $('storyError').textContent = '';
      $('storySubmit').textContent = kind === 'detach' ? t('story.detach') : t('common.save');
      $('storyDialog').showModal();
      host.querySelector('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')?.focus();
    });
  }

  async submit() {
    const {book, build, chapter} = this.session;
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
    await this.changed({...target, chapter: target.chapter ?? chapter});
    present($('message'),()=>t('story.saved'));
  }
}

export const isStoryView = view => Object.hasOwn(sections, view);
export const storyTitle = view => t(sections[view].title);
