import {t} from '../i18n.js';
import {$, node, pretty} from '../display.js';
import {onMenuChoice} from '../menus.js';

// Public editor IDs are also used by shared handbook links. Clips belong to Media.
export const editors = {
  tools:'shell.tools',
  'game-settings':'chapters.gameSettings',
  chapters:'story.chapters', scenes:'shell.scenes', places:'story.places',
  figures:'story.figures', objects:'editors.objects', dialogues:'editors.dialogues',
  interactions:'editors.interactions', media:'editors.media', texts:'editors.texts'
};
export const editorOf = view => view==='clips' ? 'media' : view;
const editorLists=['editorChoices','homeEditors'];

export function mountPicker(change) {
  const picker = $('editorPicker');
  for (const list of editorLists) for (const [view,key] of Object.entries(editors)) {
    const button=node('button',()=>t(key),'menu-entry');
    button.type='button';button.dataset.editor=view;
    if(list==='homeEditors')button.onclick=()=>change(view);
    $(list).append(button);
  }
  onMenuChoice(picker,button=>change(button.dataset.editor));
}

export function markEditor(view) {
  const active=editorOf(view);
  $('currentEditor').textContent=t(editors[active]??'editors.choose');
  for (const button of $('editorChoices').children) {
    if (button.dataset.editor===active) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
}

export function available(view,info,scene,language) {
  if(!Object.hasOwn(editors,editorOf(view)))return false;
  if(view==='tools')return !!info; // Also available for folders and projects that need repair.
  return !!(view==='scenes' ? scene : view==='texts' ? language :
    view==='media' ? info?.inventoryRevision : info?.savedRevision && !info.readOnly);
}

export function updatePicker(info, busy, scene, language) {
  $('editorPicker').inert=!info;
  for (const list of editorLists) for (const button of $(list).children) {
    button.disabled=busy || !available(button.dataset.editor,info,scene,language);
  }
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
