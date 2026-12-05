import {problem} from '../i18n.js';
import {chapterActions} from './chapter-actions.js';

export function assignablePuzzles(book,chapter) {
  const registered=new Set(book.get(chapter).puzzles);
  return book.refs('puzzle').filter(ref=>!registered.has(ref));
}

export function registerPuzzle(tx,chapter,puzzle) {
  if(!tx.book.game.chapters.includes(chapter)||!tx.has(puzzle,'puzzle'))throw problem('story.rescan');
  const registered=tx.update(chapter).puzzles??=[];
  if(!registered.includes(puzzle))registered.push(puzzle);
}

export function puzzleTriggers(book,chapter) {
  const byPuzzle=new Map((book.get(chapter).puzzles??[]).map(id=>[id,[]]));
  if(byPuzzle.size)for(const source of chapterActions(book,chapter,'core:solve'))
    byPuzzle.get(source.call.params.puzzle)?.push(source);
  return byPuzzle;
}
