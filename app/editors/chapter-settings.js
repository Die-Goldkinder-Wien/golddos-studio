import {t} from '../i18n.js';
import {node} from '../display.js';
import {Draft} from '../draft.js';
import {ChangeSet} from '../story/change-set.js';
import {chapterTitles,setChapterName} from '../story/chapters.js';
import {wordFields} from '../story/form.js';

// A single undoable form draft can span the chapter and several locale files.
// Commit against the book it was opened from, never against a newer revision.
export class ChapterSettings extends Draft {
  constructor(book,ref) {
    super({text:JSON.stringify({titles:chapterTitles(book,ref),accessible:book.get(ref).playerAccessible??true})});
    Object.assign(this,{book,ref});
  }
  mount(host,edit) {
    const values=JSON.parse(this.text),expanded=this.checkbox&&host.contains(this.checkbox)&&host.querySelector('details')?.open;
    host.replaceChildren(node('h2',t('chapters.chapterTitle')));
    this.fields=wordFields(host,this.book,'chapterName',t('chapters.chapterTitle'),{values:values.titles,separateCaption:true});
    if(expanded&&host.querySelector('details'))host.querySelector('details').open=true;
    if(!this.book.schema.$defs.chapter.properties.title)host.append(node('p',t('chapters.legacyTitles'),'subtle'));
    const label=node('label',null,'check chapter-access'),box=this.checkbox=node('input');
    box.type='checkbox';box.name='playerAccessible';box.setAttribute('aria-describedby','chapterAccessHint');
    label.append(box,node('span',t('chapters.playerAccessible')));
    const hint=node('p',t('chapters.playerAccessibleHint'),'subtle');hint.id='chapterAccessHint';
    host.append(label,hint);
    for(const [tag,field] of this.fields)field.oninput=()=>{
      const v=JSON.parse(this.text);v.titles[tag]=field.value;edit(JSON.stringify(v),true,this);
    };
    box.onchange=()=>edit(JSON.stringify({...JSON.parse(this.text),accessible:box.checked}),true,this);
    this.sync();
  }
  sync() {
    const {titles,accessible}=JSON.parse(this.text);
    for(const [tag,field] of this.fields)if(field.value!==titles[tag])field.value=titles[tag];
    this.checkbox.checked=accessible;
  }
  async save() {
    const before=JSON.parse(this.base.text),after=JSON.parse(this.text),tx=new ChangeSet(this.book);
    if(JSON.stringify(before.titles)!==JSON.stringify(after.titles)){
      const titles=Object.fromEntries(Object.entries(after.titles).map(([tag,text])=>[tag,text.trim()]));
      setChapterName(tx,this.ref,titles);
    }
    if(before.accessible!==after.accessible)tx.update(this.ref).playerAccessible=after.accessible;
    await tx.commit();
    this.base.text=this.text;
  }
}
