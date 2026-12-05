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
      if (!this.saving) this.run(() => this.submit(), 'Wird geprüft und gespeichert …');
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
      if (info !== this.info) throw Error('Das Projekt wurde neu eingelesen. Bitte erneut öffnen.');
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
          title = ref ? 'Kapitel bearbeiten' : 'Kapitel anlegen';
          build = chapterForm(host, book, ref, location); break;
        case 'scene':
          title = 'Szene bearbeiten'; build = sceneForm(host, book, ref); break;
        case 'addScene':
          title = 'Szene hinzufügen'; build = addSceneForm(host, book, ref, location); break;
        case 'detach':
          title = 'Zuordnung lösen'; build = detachForm(host, book, ref, other); break;
        case 'place':
          title = ref ? 'Schauplatz bearbeiten' : 'Schauplatz anlegen';
          build = placeForm(host, book, ref); break;
        case 'figure':
          title = ref ? 'Figurenvorlage bearbeiten' : 'Figur anlegen';
          build = figureForm(host, book, ref); break;
        case 'placeFigure':
          title = 'Figur in Szene platzieren'; build = placementForm(host, book, chapter, scene, ref); break;
        case 'promote':
          title = 'Als wiederverwendbare Figur übernehmen'; build = promotionForm(host, book, scene, object); break;
        case 'interaction':
          title = 'Aktion dieses Auftritts'; build = interactionForm(host, book, scene, object); break;
        default: throw Error('Unbekannte Bearbeitung.');
      }
      this.session = {book, build, chapter};
      this.formDirty = false;
      $('storyTitle').textContent = title;
      $('storyError').textContent = '';
      $('storySubmit').textContent = kind === 'detach' ? 'Zuordnung lösen' : 'Speichern';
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
        ? 'Der Stand hat sich geändert. Es wurde nichts übernommen. Schließe diesen Dialog und wähle „Projekt → Projekt neu einlesen“.'
        : d ? `Änderung nicht übernommen: ${d.message}${d.file ? ` (${d.file}${d.pointer ?? ''})` : ''}` : error.message;
      return;
    } finally {
      this.saving = false;
      $('storySubmit').disabled = $('storyCancel').disabled = $('storyFields').inert = false;
    }
    $('storyDialog').close();
    await this.changed({...target, chapter: target.chapter ?? chapter});
    $('message').textContent = 'Geprüft und in der Arbeitskopie gespeichert.';
  }
}

export const isStoryView = view => Object.hasOwn(sections, view);
export const storyTitle = view => sections[view].title;
