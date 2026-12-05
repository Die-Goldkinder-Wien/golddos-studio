import {t,problem} from '../i18n.js';
import {node} from '../display.js';
import {input,select,choices,words,optional,group} from '../story/form.js';
import {assignableItems,ensureInventory,itemSlot,ownerConfig} from '../story/inventory.js';
import {conditionField,callField} from './calls.js';

const route=(ref,tab)=>({view:'chapters',ref,detail:'inventory',tab});

export function assignItemForm(host,book,ref) {
  const available=assignableItems(book,ref);
  if(!available.length)throw problem('chapters.noAssignableItems');
  const pick=select(host,'item',t('chapters.item'),choices(book,available));
  host.append(node('p',t('chapters.assignItemHint'),'subtle'));
  return tx=>{
    if(!available.includes(pick.value))throw problem('story.rescan');
    itemSlot(tx,pick.value,[ref]);return route(ref,'items');
  };
}

export function ownerForm(host,book,ref,id) {
  const {owners,player}=ownerConfig(book,ref),existing=id!==undefined;
  const key=input(host,'owner',t('chapters.ownerId'),id);
  key.readOnly=existing;
  if(!existing)host.append(node('p',t('chapters.ownerIdHint'),'subtle'));
  const limit=input(host,'capacity',t('chapters.capacity'),existing?owners[id].capacity??'':'',{type:'number',required:false});
  const {minimum,maximum}=book.schema.$defs.quantity;
  Object.assign(limit,{min:minimum,max:maximum,step:1});
  host.append(node('p',t('chapters.capacityHint'),'subtle'));
  const label=node('label',null,'check'),use=node('input');use.type='checkbox';use.name='player';
  use.checked=use.disabled=!player||id===player;
  label.append(use,node('span',t('chapters.usePlayer')));host.append(label);
  return tx=>{
    const owner=existing?id:key.value;
    if(!new RegExp(book.schema.$defs.slug.pattern).test(owner))throw problem('chapters.ownerIdHint');
    if(!existing&&Object.hasOwn(owners,owner))throw problem('chapters.duplicateOwner',{id:owner});
    const inv=ensureInventory(tx.update(ref),player??owner);
    const record=inv.owners[owner]=existing?{...owners[id]}:{};
    if(limit.value==='')delete record.capacity;else record.capacity=limit.valueAsNumber;
    if(use.checked)inv.player=owner;
    return route(ref,'owners');
  };
}

export function recipeForm(host,book,ref,index) {
  const chapter=book.get(ref),inv=chapter.inventory,old=inv?.recipes?.[index];
  const slots=Object.entries(inv?.slots??{}).map(([id,item])=>[id,`${book.name(item)} · ${id}`]);
  if(!slots.length)throw problem('chapters.needIngredients');
  const a=select(host,'a',t('chapters.ingredientA'),slots,old?.a);
  const b=select(host,'b',t('chapters.ingredientB'),slots,old?.b??slots[1]?.[0]);
  host.append(node('p',t('chapters.ingredientHint'),'subtle'));
  const label=words(host,book,'recipeLabel',t('chapters.recipeLabel'),{key:old?.label});
  const when=conditionField(optional(host,t('rules.onlyWhen')),book,old?.when,true,chapter);
  const actionBox=group(host,t('chapters.action'));
  const run=callField(actionBox,book,old?.action,{kinds:['action'],chapter});
  actionBox.append(node('p',t('chapters.recipeEffectHint',{event:t('rules.run-event'),step:t('rules.item-state'),editor:t('editors.interactions')}),'subtle'));
  return tx=>{
    if(!Object.hasOwn(inv.slots,a.value)||!Object.hasOwn(inv.slots,b.value))throw problem('chapters.needIngredients');
    const recipes=tx.update(ref).inventory.recipes??=[],i=index??recipes.length,path=`recipe.${i}`;
    // Keep the actual index (including zero). A single Engine rule serves both
    // orders; independent rules for the same pair can have different conditions.
    const recipe={a:a.value,b:b.value,label:tx.text(ref,`${path}.label`,label(),old?.label)};
    const condition=when(tx,ref,`${path}.when`);if(condition)recipe.when=condition;
    recipe.action=run(tx,ref,`${path}.action`);recipes[i]=recipe;
    return route(ref,'recipes');
  };
}
