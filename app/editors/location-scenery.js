import {t} from '../i18n.js';
import {node,pretty,inspectorHeading} from '../display.js';
import {Draft} from '../draft.js';
import {ChangeSet,positive,unique} from '../story/change-set.js';
import {action,input,select,optional,mediaChoices,choices} from '../story/form.js';
import {row} from './records.js';

// Match the Engine's back-to-front order, including ties in the layer number.
export const paintOrder=(a,b)=>(a.layer??0)-(b.layer??0)||(a.depth??a.y)-(b.depth??b.y)||(a.id<b.id?-1:a.id>b.id?1:0);
const ordered=location=>[...(location.layers??[])].sort(paintOrder);
const base='@background'; // Separate from the IDs of additional layers.
const name=id=>id===base?t('scene.baseImage'):pretty(id);
const size=({width,height})=>t('scene.pixelSize',{width,height});
const positiveNumber=value=>Number.isFinite(value)&&value>0;
const initialGeometry={x:0,y:0,width:100,height:100};

export function sceneryStage(book,location,saved=location){
  // Keep the stage usable while someone is halfway through typing a size.
  const dimensions=(entry,original)=>({
    width:positiveNumber(entry.width)?entry.width:original.width,
    height:positiveNumber(entry.height)?entry.height:original.height
  });
  const originals=new Map((saved.layers??[]).map(l=>[l.id,l]));
  return {...dimensions(location,saved),background:location.background,layers:(location.layers??[]).map(layer=>{
    const {x,y,animation}=layer,original=originals.get(layer.id)??initialGeometry;
    return {...layer,...dimensions(layer,original),x:x??original.x,y:y??original.y,
      frame:animation?book.get(animation).frames[0]:undefined};
  })};
}

class SceneryDraft extends Draft {
  constructor(book,ref){
    const saved=book.get(ref);
    super({path:book.manifest.definitions[ref],text:JSON.stringify(saved)});
    Object.assign(this,{book,ref,saved});
  }
  async save(){
    const location=JSON.parse(this.text);
    for(const entry of [location,...location.layers??[]]){
      for(const field of ['width','height'])positive(entry[field],t(`common.${field}`));
    }
    const tx=new ChangeSet(this.book);
    Object.assign(tx.update(this.ref),location);
    await tx.commit();
    this.base.text=this.text;
  }
}

export class LocationScenery {
  constructor(host,{edit,changed}){
    Object.assign(this,{host,edit,changed,selection:null});
  }
  attach(book,ref,reset){
    if(this.draft?.ref!==ref||(!this.draft.dirty&&this.draft.book!==book))this.draft=new SceneryDraft(book,ref);
    this.book=book;
    if(reset||this.selection&&this.selection!==base&&!this.location.layers?.some(l=>l.id===this.selection))this.selection=null;
  }
  get location(){
    const text=this.draft.text;
    if(this.parsed!==text){this.parsed=text;this.data=JSON.parse(text);}
    return this.data;
  }
  get stage(){
    return sceneryStage(this.book,this.location,this.draft.saved);
  }
  change(apply){
    if(this.locked)return;
    const location=JSON.parse(this.draft.text);
    apply(location);this.edit(JSON.stringify(location),true,this.draft);
  }
  choose(id){
    if(this.selection===id)return;
    const previous=this.selection;
    const panel=this.host.closest('.inspector');
    if(!previous)this.listTop=panel.scrollTop;
    this.selection=id;this.mount();
    this.changed();
    panel.scrollTop=id?0:this.listTop;
    (id?this.host.querySelector('.chapter-return button'):this.rowButtons.get(previous))?.focus({preventScroll:true});
  }
  add(){
    if(this.locked)return;
    const layers=this.location.layers??[],id=unique('ebene',key=>layers.some(l=>l.id===key));
    const layer=layers.length?Math.max(...layers.map(l=>l.layer))+1:0;
    this.change(location=>(location.layers??=[]).push({id,asset:location.background,...initialGeometry,layer}));
    this.choose(id);
  }
  remove(){
    if(this.locked||!this.selection||this.selection===base)return;
    const id=this.selection;
    this.choose(null);
    this.change(location=>{location.layers=location.layers.filter(l=>l.id!==id);});
    this.host.querySelector('[data-scenery-edit=add]')?.focus({preventScroll:true});
  }
  move(id,step){
    this.change(location=>{
      const stack=ordered(location),i=stack.findIndex(l=>l.id===id),j=i+step;
      if(i<0||j<0||j>=stack.length)return;
      const ranks=stack.map(l=>l.layer);
      [stack[i],stack[j]]=[stack[j],stack[i]];
      // Reassign the existing ranks. Ties need distinct ranks so that changing
      // a layer's position can't undo the artist's explicitly chosen order.
      let previous=-Infinity;
      stack.forEach((layer,n)=>{layer.layer=previous=Math.max(ranks[n],previous+1);});
      location.layers=stack;
    });
    const buttons=this.orderButtons.get(id);
    const next=buttons?.find(b=>Number(b.dataset.step)===step&&!b.disabled)??this.rowButtons.get(id);
    next?.focus({preventScroll:true});
  }
  mount(keepOpen=false){
    const expanded=new Set(keepOpen?[...this.host.querySelectorAll('details[open]')].map(e=>e.dataset.section):[]);
    this.host.replaceChildren();
    this.last=null;
    if(!this.selection){
      this.host.append(inspectorHeading(t('scene.sceneryLayers')));
      this.list=node('div');this.host.append(this.list);
      if(this.book.schema.$defs.location.properties.layers){
        const add=action(t('places.addLayer'),()=>this.add());
        add.dataset.sceneryEdit='add';this.host.append(add);
      }
    }else{
      this.list=null;
      const back=node('div',null,'side-options chapter-return');
      back.append(action(t('scene.toSceneryLayers'),()=>this.choose(null),'menu-entry'));
      this.host.append(back,inspectorHeading(name(this.selection)));
      const fold=(id,label)=>{
        const section=optional(this.host,t(label));
        section.dataset.section=id;section.open=expanded.has(id);
        return section;
      };
      const isBase=this.selection===base;
      const image=fold('image','labels.image');
      const geometry=fold('size',isBase?'scene.scenerySize':'scene.layerGeometry');
      const dimensions=node('small',null,'layer-size');geometry.firstElementChild.append(dimensions);
      const images=select(image,'image',t('scene.assignedImage'),mediaChoices(this.book,this.book.images()));
      const entry=location=>isBase?location:location.layers.find(l=>l.id===this.selection);
      const imageKey=isBase?'background':'asset',fields=[];
      images.onchange=()=>this.change(location=>{entry(location)[imageKey]=images.value;});
      const numbers=(host,keys)=>{
        const grid=node('div',null,'form-grid');host.append(grid);
        for(const [key,label] of keys){
          const field=input(grid,key,t(label),'',{type:'number'});
          if(key==='parallax'){field.min=0;field.max=2;}
          const dimension=key==='width'||key==='height';
          if(dimension)field.min=0;
          field.oninput=()=>this.change(location=>{
            entry(location)[key]=Number.isFinite(field.valueAsNumber)?field.valueAsNumber:null;
          });
          fields.push({key,field,dimension,label});
        }
      };
      numbers(geometry,[...(isBase?[]:[['x','places.left'],['y','places.top']]),
        ['width','common.width'],['height','common.height']]);
      let animation;
      if(!isBase){
        const movement=fold('movement','scene.layerMovement');
        numbers(movement,[['parallax','scene.parallax']]);
        animation=select(movement,'animation',t('places.animation'),[['',t('common.none')],...choices(this.book,this.book.refs('animation'))]);
        animation.onchange=()=>this.change(location=>{
          const layer=entry(location);
          if(animation.value)layer.animation=animation.value;else delete layer.animation;
        });
        const remove=action(t('places.removeLayer'),()=>this.remove());
        remove.dataset.sceneryEdit='remove';this.host.append(remove);
      }
      this.syncFields=()=>{
        const layer=entry(this.location);
        images.value=layer[imageKey];
        if(animation)animation.value=layer.animation??'';
        for(const {key,field,dimension,label} of fields){
          const value=key==='parallax'&&!Object.hasOwn(layer,key)?1:layer[key];
          if((Number.isFinite(field.valueAsNumber)?field.valueAsNumber:null)!==value)field.value=value??'';
          if(dimension)field.setCustomValidity(positiveNumber(value)?'':t('story.positive',{field:t(label)}));
        }
        dimensions.textContent=size(isBase?this.stage:this.stage.layers.find(l=>l.id===this.selection));
      };
    }
    this.sync(this.locked);
  }
  sync(locked){
    this.locked=!!locked;
    // Undoing the creation of the selected layer returns to the stack.
    if(this.selection&&this.selection!==base&&!this.location.layers?.some(l=>l.id===this.selection)){
      this.selection=null;this.mount();return;
    }
    if(this.last!==this.draft.text){
      this.last=this.draft.text;
      if(this.list){
        const layers=ordered(this.location).reverse();
        this.rowButtons=new Map();this.orderButtons=new Map();
        const layerRow=(id,i)=>{
          const label=name(id),open=action(label,()=>this.choose(id),'chapter-link');
          this.rowButtons.set(id,open);
          const buttons=id===base?[]:[1,-1].map((step,n)=>{
            const b=action(step===1?'↑':'↓',()=>this.move(id,step));
            const caption=t(step===1?'scene.layerForward':'scene.layerBackward',{name:label});
            b.title=caption;b.setAttribute('aria-label',caption);
            b.dataset.step=step;b.dataset.edge=String(n===0?i===0:i===layers.length-1);
            return b;
          });
          this.orderButtons.set(id,buttons);
          const item=row(open,null,buttons);item.dataset.layer=id;
          return item;
        };
        this.list.replaceChildren(...layers.map(({id},i)=>layerRow(id,i)),layerRow(base));
      }else this.syncFields();
    }
    for(const control of this.host.querySelectorAll('input,select,[data-step],[data-scenery-edit]'))
      control.disabled=this.locked||control.dataset.edge==='true';
  }
  layerId(layer){
    return layer?.id??base;
  }
  layerName(id){return name(id);}
}
