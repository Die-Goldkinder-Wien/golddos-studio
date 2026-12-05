import {t} from '../i18n.js';
import {node} from '../display.js';
import {action} from '../story/form.js';
import {assignableItems,inventoryEntries,ownerConfig} from '../story/inventory.js';
import {table} from './records.js';
import {describeCall} from './calls.js';

export const inventoryTabs={items:'chapters.inventoryItems',owners:'chapters.owners',recipes:'chapters.recipes'};

function toolbar(panel,key,open,disabledHint) {
  const bar=node('div',null,'chapter-table-actions'),b=action(t(key),open,'primary');
  if(disabledHint){b.disabled=true;b.title=t(disabledHint);}
  bar.append(b);panel.append(bar);
}
function listing(panel,tab,columns) {
  const list=table(t(inventoryTabs[tab]),columns,'chapter-table inventory-table');
  panel.append(list);return list.tBodies[0];
}
const note=(panel,key)=>panel.append(node('p',t(key),'subtle'));

function items(panel,book,ref,ctl) {
  const entries=inventoryEntries(book,ref),names=new Map();
  for(const {item} of entries){
    const name=book.name(item);names.set(name,(names.get(name)??0)+1);
  }
  toolbar(panel,'chapters.assignItem',()=>ctl.command('assignItem',ref),!assignableItems(book,ref).length&&'chapters.noAssignableItems');
  const rows=listing(panel,'items',['chapters.item','chapters.description']);
  for(const {slot,item,shared} of entries){
    const tr=rows.insertRow(),cell=tr.insertCell(),name=book.name(item);tr.dataset.slot=slot;
    cell.append(action(name,()=>ctl.visit({view:'objects',ref:item,chapter:ref}),'chapter-link'));
    if(shared||names.get(name)>1)cell.append(node('small',t(shared?'chapters.sharedSlot':'chapters.localSlot',{slot})));
    tr.insertCell().textContent=book.table()[book.get(item).description];
  }
  if(!entries.length)note(panel,'chapters.noItems');
}
function owners(panel,book,ref,ctl) {
  toolbar(panel,'chapters.createOwner',()=>ctl.command('createOwner',ref));
  const {owners,player}=ownerConfig(book,ref);
  const rows=listing(panel,'owners',['chapters.owner','chapters.capacity','chapters.playerInventory']);
  for(const [id,owner] of Object.entries(owners)){
    const tr=rows.insertRow();tr.dataset.owner=id;
    tr.insertCell().append(action(id,()=>ctl.command('editOwner',ref,id),'chapter-link'));
    tr.insertCell().textContent=owner.capacity??t('chapters.unlimited');
    tr.insertCell().textContent=t(id===player?'common.yes':'common.no');
  }
  if(!rows.rows.length)note(panel,'chapters.noOwners');
}
function recipes(panel,book,ref,ctl) {
  const {slots={},recipes=[]}=book.get(ref).inventory??{};
  toolbar(panel,'chapters.createRecipe',()=>ctl.command('createRecipe',ref),!Object.keys(slots).length&&'chapters.needIngredients');
  const rows=listing(panel,'recipes',['chapters.recipeLabel','chapters.inventoryItems','chapters.condition','chapters.action']);
  const ingredient=slot=>`${book.name(slots[slot])} · ${slot}`;
  for(const [i,r] of recipes.entries()){
    const tr=rows.insertRow();tr.dataset.recipe=i;
    tr.insertCell().append(action(book.table()[r.label],()=>ctl.command('editRecipe',ref,i),'chapter-link'));
    tr.insertCell().textContent=`${ingredient(r.a)} + ${ingredient(r.b)}`;
    tr.insertCell().textContent=describeCall(r.when);tr.insertCell().textContent=describeCall(r.action);
  }
  if(!recipes.length)note(panel,'chapters.noRecipes');
}

export function drawChapterInventory(host,book,ref,tab,ctl,navigate) {
  if(!tab){host.replaceChildren(node('p',t('editors.unsupported'),'subtle'));return;}
  const nav=node('nav',null,'record-tabs inventory-tabs'),panel=node('section',null,'story-record');
  nav.setAttribute('aria-label',t('chapters.inventory'));
  for(const [id,key] of Object.entries(inventoryTabs)){
    const b=action(t(key),()=>navigate({ref,detail:'inventory',tab:id}));b.dataset.inventoryTab=id;
    if(id===tab)b.setAttribute('aria-current','page');
    nav.append(b);
  }
  host.replaceChildren(nav,panel);
  ({items,owners,recipes})[tab](panel,book,ref,ctl);
}
