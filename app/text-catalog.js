import {$,node,pretty,languageName} from './display.js';

// Each field edits the same revision-checked locale draft as the source editor.
export class TextCatalog {
  constructor({draft,edit}) {
    this.draft=draft;this.edit=edit;this.page=0;
    $('textSearch').oninput=$('textScope').onchange=()=>{this.page=0;this.draw(true);};
    $('prevText').onclick=()=>{this.page--;this.draw(true);};
    $('nextText').onclick=()=>{this.page++;this.draw(true);};
  }
  configure(info) {
    this.info=info;
    const sel=$('textScope'),old=sel.value;sel.replaceChildren(new Option('Alle Spieltexte',''));
    this.captions=new Map();
    for(const chapter of info.navigation??[])for(const s of chapter.scenes){
      sel.add(new Option(s.title||pretty(s.scene),s.scene));
      if(s.titleKey)this.captions.set(s.titleKey,'Szenentitel');
      for(const o of s.board.objects)if(o.labelKey)this.captions.set(o.labelKey,`Objektbeschriftung · ${pretty(o.id)}`);
    }
    if([...sel.options].some(o=>o.value===old))sel.value=old;
    this.current=null;
  }
  draw(force=false) {
    const d=this.draft(),file=this.info?.candidate?.manifest.locales.files[this.language];
    if(!force&&this.bound===d&&this.current===d?.text)return;
    this.bound=d;this.current=d?.text;
    const host=$('textRows');host.replaceChildren();
    $('localeName').textContent=this.language?languageName(this.language):'Keine Sprache';
    $('prevText').disabled=$('nextText').disabled=true;$('textCount').textContent='';
    if(!file||d?.base.path!==file){host.append(node('p','Für dieses Projekt ist keine Sprachdatei geöffnet.','empty'));return;}
    let table;
    try{table=JSON.parse(d.text);if(!table||Array.isArray(table)||typeof table!=='object')throw Error();}
    catch{host.append(node('p','Die Sprachdatei ist nicht lesbar. Unter „Projekt → Projektdateien“ kannst du sie prüfen.','empty'));return;}
    const q=$('textSearch').value.trim().toLocaleLowerCase(),scope=$('textScope').value;
    const keys=scope?new Set(this.info.navigation.flatMap(c=>c.scenes).find(s=>s.scene===scope)?.textKeys):null;
    const rows=Object.entries(table).filter(([k,v])=>(!keys||keys.has(k))&&`${k} ${JSON.stringify(v)}`.toLocaleLowerCase().includes(q));
    const pages=Math.max(1,Math.ceil(rows.length/30));this.page=Math.max(0,Math.min(pages-1,this.page));
    $('textCount').textContent=`${rows.length} ${rows.length===1?'Text':'Texte'} · ${languageName(this.language)}${pages>1?` · Seite ${this.page+1} von ${pages}`:''}`;
    $('prevText').disabled=!this.page;$('nextText').disabled=this.page+1>=pages;
    for(const [key,value] of rows.slice(this.page*30,this.page*30+30)){
      const row=node('div',null,'text-row'),caption=node('small',this.captions.get(key)??pretty(key));caption.title=key;row.append(caption);
      const variants=typeof value==='string'?[[null,value]]:Object.entries(value??{}).filter(([k,v])=>k!=='count'&&typeof v==='string');
      for(const [variant,text] of variants){
        const field=node('textarea');field.rows=1;field.value=text;field.lang=this.language;field.setAttribute('aria-label',`${caption.textContent}${variant?' · '+variant:''}`);field.dataset.key=key;
        if(variant)row.append(node('small',({one:'Einzahl',other:'Mehrzahl',zero:'Null',two:'Zwei',few:'Wenige',many:'Viele'})[variant]??variant));
        field.readOnly=!!this.info.readOnly;field.oninput=()=>{
          if(this.draft()!==d)return;
          if(variant===null)table[key]=field.value;else table[key][variant]=field.value;
          this.current=JSON.stringify(table,null,2)+(d.text.endsWith('\n')?'\n':'');
          this.edit(this.current);
        };
        row.append(field);
      }
      host.append(row);
    }
    if(!rows.length)host.append(node('p','Keine passenden Texte. Ändere die Suche oder den Bereich.','empty'));
  }
}
