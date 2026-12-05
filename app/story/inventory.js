import {unique,slug} from './change-set.js';

const emptyInventory=(player='player')=>({player,owners:{[player]:{}},slots:{}});
export const ensureInventory=(chapter,player)=>chapter.inventory??=emptyInventory(player);

// Shared player slots are available in every chapter. They are never copied
// into the authored slot map (recipe ingredients and entry items use local IDs).
export function inventoryEntries(book,ref) {
  const entries=(slots,shared)=>Object.entries(slots??{}).map(([slot,item])=>({slot,item,shared}));
  return [...entries(book.get(ref).inventory?.slots,false),...entries(book.game.sharedItems,true)];
}
export function assignableItems(book,ref) {
  const present=new Set(inventoryEntries(book,ref).map(e=>e.item));
  return book.refs('item').filter(item=>!present.has(item));
}
export function ownerConfig(book,ref) {
  // The Engine supplies an implicit player owner for a shared-only inventory.
  return book.get(ref).inventory??(book.game.sharedItems?emptyInventory():{owners:{}});
}

// An appearance in a shared scene needs the same slot name in every owning
// chapter. Never change an existing slot's meaning to make that happen.
export function itemSlot(tx,item,chapters) {
  const shared=Object.entries(tx.book.game.sharedItems??{}).find(([,ref])=>ref===item);
  if(shared)return shared[0];
  const inv=chapters.map(ch=>ensureInventory(tx.update(ch)));
  const compatible=k=>inv.every(i=>!Object.hasOwn(i.slots,k)||i.slots[k]===item)&&!Object.hasOwn(tx.book.game.sharedItems??{},k);
  const reuse=inv.flatMap(i=>Object.entries(i.slots)).find(([k,r])=>r===item&&compatible(k));
  const slot=reuse?.[0]??unique(slug(tx.doc(item).id),k=>!compatible(k));
  for(const i of inv)i.slots[slot]=item;
  return slot;
}

export function pickup(tx,scene,obj,item){
  const slot=itemSlot(tx,item,tx.book.chaptersOf(scene));
  tx.capability('core:give');tx.capability('core:run-event');
  const event=tx.create('event',`${tx.doc(scene).id}-${obj.id}-pickup`,{once:true,effects:[{type:'core:give',params:{slot}}]});
  obj.action={type:'core:run-event',params:{event}};
}
