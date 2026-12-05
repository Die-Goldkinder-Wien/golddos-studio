import {t} from '../i18n.js';
import {$,node} from '../display.js';
import {action} from '../story/form.js';
import {row} from './records.js';

// Order and starting chapter belong to the same game document. Bind both pages
// to Studio's normal file draft so Save, Undo and conflict checks stay shared.
export class ChapterBrowser {
  constructor({story,draft,edit,open,navigate}) {
    Object.assign(this,{story,draft,edit,open,navigate});
    for (const button of $('sideChapters').querySelectorAll('[data-chapter-page]')) {
      button.onclick=()=>navigate(null,button.dataset.chapterPage);
    }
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

  async enter(ref, page) {
    const book=await this.story.ready();
    const file=book.manifest.definitions[book.manifest.entryGame];
    if (this.draft()?.base.path!==file && !await this.open(file)) return false;
    this.book=book;this.file=file;
    this.ref=book.game.chapters.includes(ref)?ref:null;
    this.page=this.ref?'detail':page==='settings'?'settings':'overview';
    this.draw(true);
    return true;
  }

  get heading() {
    return this.ref?this.book.name(this.ref):t(this.page==='settings'?'chapters.globalSettings':'shell.chapterOverview');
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
    $('chapterDetail').hidden=!game || this.page!=='detail';
    if (!game) return;
    if (this.page==='detail') {
      chapterRecord($('chapterDetail'),this.book,this.ref,this.story);
    } else if (this.page==='settings') {
      const field=$('startChapter');
      field.replaceChildren(...game.chapters.map(ref=>new Option(this.book.name(ref),ref)));
      field.value=game.entryChapter;field.disabled=locked;
    } else {
      const create=$('createChapter');
      create.disabled=locked || d.dirty;create.title=d.dirty?t('common.saveDraftFirst'):'';
      $('chapterRows').replaceChildren(...game.chapters.map((ref,i)=>{
        const name=this.book.name(ref),tr=node('tr'),order=node('td'),controls=node('div',null,'chapter-order');
        tr.dataset.ref=ref;controls.append(node('span',i+1));
        for (const [step,glyph,key] of [[-1,'↑','chapters.moveUp'],[1,'↓','chapters.moveDown']]) {
          const button=action(glyph,()=>this.move(ref,step));
          button.dataset.step=step;button.title=t(key,{name});button.setAttribute('aria-label',button.title);
          button.disabled=locked || i+step<0 || i+step>=game.chapters.length;controls.append(button);
        }
        order.append(controls);
        const title=node('td');title.append(action(name,()=>this.navigate(ref),'chapter-link'));
        tr.append(order,title,node('td',this.book.get(ref).scenes.length));
        return tr;
      }));
    }
  }
}

function chapterRecord(body,book,ref,ctl) {
  const chapter=book.get(ref);
  body.replaceChildren(action(t('story.editChapter'),()=>ctl.command('chapter',ref)),action(t('story.addScene'),()=>ctl.command('addScene',ref)),
    node('h3',t('story.chapterScenes')));
  for(const scene of chapter.scenes){
    const start=scene===chapter.entryScene,count=book.chaptersOf(scene).length;
    const buttons=[action(t('story.openScene'),()=>ctl.visit({chapter:ref,scene}))];
    if(!start)buttons.push(action(t('story.detach'),()=>ctl.command('detach',ref,scene)));
    body.append(row(book.name(scene),[start?t('story.entryScene'):'',book.name(book.get(scene).location),
      count>1?t('story.useCount',{count}):''].filter(Boolean).join(' · '),buttons));
  }
  if(book.schema.$defs.chapter.properties.objectives)
    body.append(action(t('chapters.goals'),()=>ctl.command('goals',ref)));
  const starts=node('details',null,'fold');starts.append(node('summary',t('chapters.startSetups')));
  for(const p of chapter.profiles)starts.append(row(book.name(p),book.name(book.get(p).scene),[
    action(t('chapters.startSetup'),()=>ctl.command('profile',ref,p))
  ]));
  starts.append(action(t('chapters.addSetup'),()=>ctl.command('profile',ref)));body.append(starts);
  for(const id of chapter.puzzles??[])body.append(row(book.name(id),t('rules.puzzles'),[
    action(t('editors.open'),()=>ctl.visit({view:'interactions',ref:id}))
  ]));
}
