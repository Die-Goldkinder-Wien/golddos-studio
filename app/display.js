// Presentation-only labels. Stored IDs, language tags and contract values stay intact.
export const $ = id => document.getElementById(id);
export function node(tag,text,className) {
  const el=document.createElement(tag);
  if(text!=null)el.textContent=text;
  if(className)el.className=className;
  return el;
}
export function pretty(value) {
  const words=String(value??'').replace(/^\w+:/,'').replace(/[-_.]+/g,' ').trim();
  return words.replace(/(^|\s)\p{L}/gu,letter=>letter.toLocaleUpperCase('de'));
}
export function languageName(tag) {
  try {return new Intl.DisplayNames(['de'],{type:'language'}).of(tag);}catch{return tag;}
}
export const labelOf = value => labels[value]??value;
const labels={
  image:'Bild',audio:'Ton',model:'3D-Modell',font:'Schrift',unregistered:'Noch ohne Zuordnung',
  required:'Benötigt',optional:'Optional',unreferenced:'Ohne Einsatzort',available:'Vorhanden',
  placeholder:'Platzhalter',invalid:'Fehlerhaft',missing:'Fehlt',unreviewed:'Ungeprüft',
  'in production':'In Arbeit','ready for review':'Zur Abnahme',approved:'Freigegeben',
  passed:'Bestanden',failed:'Fehlgeschlagen',pending:'Prüfung offen',development:'Bearbeitung',
  prototype:'Prototyp',production:'Produktion',planned:'Geplant',review:'Zur Abnahme',final:'Fertig',
  closed:'Geschlossen',connecting:'Verbindet …',active:'Spielt',idle:'Bereit',
  disconnected:'Getrennt',incompatible:'Nicht kompatibel',background:'Hintergrund',layer:'Bildebene',
  object:'Objekt',frame:'Animationsbild',cutout:'Animationsteil',cue:'Ton',fall:'Im Fall',standing:'Standbild'
};
