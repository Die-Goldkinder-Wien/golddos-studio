import {t} from '../i18n.js';
import {node} from '../display.js';
import {mediaRows} from './records.js';
import {drawChapterPuzzles} from './chapter-puzzles.js';

export const sections={
  settings:'chapters.settings',scenes:'shell.scenes',profiles:'chapters.startSetups',inventory:'chapters.inventory',
  puzzles:'rules.puzzles',goals:'chapters.goals',values:'chapters.values'
};

// All references here belong to the explicitly opened chapter, including when
// another chapter shares the same scene, item type, puzzle, or asset.
export function drawChapterSection(body,book,ref,page,ctl) {
  const props=book.schema.$defs.chapter.properties;
  const empty=key=>body.append(node('p',t(key),'subtle'));
  body.replaceChildren();
  if(page==='puzzles'){
    if(!props.puzzles)return empty('editors.unsupported');
    drawChapterPuzzles(body,book,ref,ctl);
  }else if(page==='goals'){
    empty('editors.unsupported');
  }else if(page==='media'){
    const assets=book.info.assets.filter(a=>a.uses.some(u=>u.chapters.includes(ref)));
    mediaRows(body,assets,target=>ctl.visit(target),'chapters.noMedia');
  }
}
