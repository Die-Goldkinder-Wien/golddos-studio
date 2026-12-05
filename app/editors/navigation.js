import {t} from '../i18n.js';
import {$, option, pretty} from '../display.js';

// Public editor IDs are also used by shared handbook links. Clips belong to Media;
// file/validation tools are reached from the project menus, not a tenth editor.
export const editors = {
  chapters:'story.chapters', scenes:'shell.scenes', places:'story.places',
  figures:'story.figures', objects:'editors.objects', dialogues:'editors.dialogues',
  interactions:'editors.interactions', media:'editors.media', texts:'editors.texts'
};
export const editorOf = view => view==='clips' ? 'media' : view;

export function mountPicker(change) {
  const picker = $('editorPicker');
  for (const [view, key] of Object.entries(editors)) picker.add(option(()=>t(key),view));
  picker.onchange = () => change(picker.value);
}

export function updatePicker(view, info, busy, scene, language) {
  const picker = $('editorPicker');
  picker.disabled = busy || !info;
  for (const opt of picker.options) {
    opt.disabled = !opt.value || !(opt.value==='scenes' ? scene : opt.value==='texts' ? language :
      opt.value==='media' ? info?.inventoryRevision : info?.savedRevision && !info.readOnly);
  }
  picker.value = view==='tools' ? '' : editorOf(view);
}

export function sceneChoices(navigation) {
  const select = $('scenePicker');
  select.replaceChildren();
  for (const chapter of navigation) {
    const group = document.createElement('optgroup');
    group.label = chapter.title || pretty(chapter.chapter);
    for (const scene of chapter.scenes) {
      group.append(new Option(scene.title || pretty(scene.scene), JSON.stringify([chapter.chapter,scene.scene])));
    }
    select.append(group);
  }
}
