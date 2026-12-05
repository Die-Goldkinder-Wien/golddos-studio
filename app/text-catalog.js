import {t} from './i18n.js';
import {$,node,pretty,languageName} from './display.js';

// Each field edits the same revision-checked locale draft as the source editor.
export class TextCatalog {
  constructor({draft,edit,visit}) {
    this.draft=draft;this.edit=edit;this.visit=visit;this.page=0;
    $('textSearch').oninput=$('textScope').onchange=()=>{this.page=0;this.draw(true);};
    $('prevText').onclick=()=>{this.page--;this.draw(true);};
    $('nextText').onclick=()=>{this.page++;this.draw(true);};
  }
  linkConversations(book) {
    if(this.linked===book)return;
    this.linked=book;this.links=new Map();this.current=null;
    for(const ref of book?.refs('dialogue')??[]){
      for(const [id,line] of Object.entries(book.get(ref).nodes)){
        for(const key of new Set([line.text,...(line.choices??[]).map(c=>c.label)])){
          if(!this.links.has(key))this.links.set(key,[]);
          this.links.get(key).push({name:book.name(ref),view:'dialogues',ref,detail:id});
        }
      }
    }
  }
  configure(info) {
    this.info=info;
    this.source=info.sourceTexts;
    const sel=$('textScope'),old=sel.value;sel.replaceChildren(new Option(t('texts.all'),''));
    this.captions=new Map();
    const listed=new Set();
    for(const chapter of info.navigation??[])for(const s of chapter.scenes){
      if(!listed.has(s.scene)){sel.add(new Option(s.title||pretty(s.scene),s.scene));listed.add(s.scene);}
      if(s.titleKey)this.captions.set(s.titleKey,t('texts.sceneTitle'));
      for(const o of s.board.objects)if(o.labelKey)this.captions.set(o.labelKey,t('texts.objectLabel',{name:pretty(o.id)}));
    }
    if([...sel.options].some(o=>o.value===old))sel.value=old;
    this.current=null;
  }
  draw(force=false) {
    const d=this.draft(),file=this.info?.candidate?.manifest.locales.files[this.language];
    if(!force&&this.bound===d&&this.current===d?.text)return;
    this.bound=d;this.current=d?.text;
    const host=$('textRows');host.replaceChildren();
    $('localeName').textContent=this.language?languageName(this.language):t('texts.noLanguage');
    $('prevText').disabled=$('nextText').disabled=true;$('textCount').textContent='';
    if(!file||d?.base.path!==file){host.append(node('p',t('texts.notOpen'),'empty'));return;}
    let table;
    try{table=JSON.parse(d.text);if(!table||Array.isArray(table)||typeof table!=='object')throw Error();}
    catch{host.append(node('p',t('texts.unreadable'),'empty'));return;}
    const q=$('textSearch').value.trim().toLocaleLowerCase(),scope=$('textScope').value;
    const keys=scope?new Set(this.info.navigation.flatMap(c=>c.scenes).find(s=>s.scene===scope)?.textKeys):null;
    const source=this.language!==this.info.candidate.manifest.locales.default?this.source??{}:{};
    const rows=Object.entries({...source,...table}).filter(([k,v])=>(!keys||keys.has(k))&&`${k} ${JSON.stringify(v)}`.toLocaleLowerCase().includes(q));
    const pages=Math.max(1,Math.ceil(rows.length/30));this.page=Math.max(0,Math.min(pages-1,this.page));
    const count=t(rows.length===1?'texts.countOne':'texts.countMany',{count:rows.length,language:languageName(this.language)});
    $('textCount').textContent=pages>1?`${count} · ${t('texts.page',{page:this.page+1,pages})}`:count;
    $('prevText').disabled=!this.page;$('nextText').disabled=this.page+1>=pages;
    for(const [key,value] of rows.slice(this.page*30,this.page*30+30)){
      const missing=!Object.hasOwn(table,key);
      const row=node('div',null,'text-row'),caption=node('small',this.captions.get(key)??pretty(key));caption.title=key;row.append(caption);
      for(const link of this.links?.get(key)??[]){
        const open=node('button',t('editors.lineIn',{name:link.name,line:link.detail}),'text-origin');
        open.onclick=()=>this.visit(link);row.append(open);
      }
      const note=node('small',t('texts.missing'));note.hidden=!missing;row.append(note);
      const variants=typeof value==='string'?[[null,value]]:Object.entries(value??{}).filter(([k,v])=>k!=='count'&&typeof v==='string');
      for(const [variant,text] of variants){
        const field=node('textarea');field.rows=1;field.value=missing?'':text;if(missing)field.placeholder=text;
        const plural=variant?t(`texts.${variant}`,{},variant):'';
        field.lang=this.language;field.setAttribute('aria-label',[caption.textContent,plural].filter(Boolean).join(' · '));field.dataset.key=key;
        if(plural)row.append(node('small',plural));
        field.readOnly=!!this.info.readOnly;field.oninput=()=>{
          if(this.draft()!==d)return;
          if(variant===null)table[key]=field.value;
          else{table[key]??={count:value.count};table[key][variant]=field.value;}
          note.hidden=true;
          this.current=JSON.stringify(table,null,2)+(d.text.endsWith('\n')?'\n':'');
          this.edit(this.current);
        };
        row.append(field);
      }
      host.append(row);
    }
    if(!rows.length)host.append(node('p',t('texts.noMatches'),'empty'));
  }
}
