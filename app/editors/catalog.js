// Record workspaces share a list and a revision-checked form host. The catalogue
// gives each collection its own vocabulary, selection, renderer and creation form.
import {drawCharacter,notesForm,roleForm} from './characters.js';
import {drawObject,propForm,itemForm,inventoryForm} from './objects.js';
import {drawDialogue,speakerForm,dialogueForm,lineForm,replyForm} from './dialogues.js';
import {drawSequence,eventForm,puzzleForm} from './sequences.js';
import {drawView,viewForm,pageForm} from './detail-views.js';
import {drawAnimation,animationForm} from './animation.js';
import {progressionActionForm} from './progression-action.js';
import {assignItemForm,ownerForm,recipeForm} from './inventory-forms.js';
import {assignPuzzleForm} from './chapter-puzzles.js';
import {transitionTargetForm} from './transition-target.js';
import {hitForm} from './stage.js';
import {chapterForm,createSceneForm,sceneForm,sceneHooksForm,scenePathsForm,assignSceneForm,detachForm} from '../story/chapter-forms.js';
import {flagsForm,variableForm} from './value-forms.js';
import {placeForm} from '../story/place-form.js';
import {figureForm,placementForm,promotionForm,interactionForm} from '../story/figure-forms.js';

function collection(kind,title,add,command,refs=book=>book.refs(kind)){
  return {kind,title,add,command,refs};
}
export const sections={
  places:{title:'story.places',lead:'story.placesIntro',groups:[
    collection('location','story.places','story.addPlace','place')]},
  figures:{title:'story.figures',lead:'characters.lead',draw:drawCharacter,groups:[
    collection('entity','story.figures','story.addFigure','figure',b=>b.characters())]},
  objects:{title:'editors.objects',lead:'objects.lead',draw:drawObject,groups:[
    collection('entity','objects.props','objects.addProp','prop',b=>b.objects()),
    collection('item','objects.items','objects.addItem','item')]},
  dialogues:{title:'editors.dialogues',lead:'conversations.lead',draw:drawDialogue,groups:[
    collection('dialogue','editors.dialogues','conversations.create','dialogue'),
    collection('speaker','characters.roles','characters.createRole','speaker')]},
  interactions:{title:'editors.interactions',lead:'rules.lead',draw:(body,book,ref,ctl)=>
    (book.get(ref).kind==='view'?drawView:drawSequence)(body,book,ref,ctl),groups:[
    collection('event','rules.events','rules.addEvent','event'),collection('puzzle','rules.puzzles','rules.addPuzzle','puzzle'),
    collection('view','rules.views','rules.addView','view')]},
  clips:{title:'editors.clips',lead:'editors.clipLead',draw:drawAnimation,groups:[
    collection('animation','editors.clips','editors.addClip','animation')]}
};

// [edit title, factory, optional create title]. Factories receive host, snapshot,
// record reference, optional detail and current scene context.
export const commands={
  chapter:['story.addChapter',(h,b,ref,_,c)=>chapterForm(h,b,c.location)],
  flags:['chapters.editFlag',flagsForm],createFlag:['chapters.createFlag',flagsForm],
  variable:['chapters.editVariable',variableForm],createVariable:['chapters.createVariable',variableForm],
  scene:['story.editScene',sceneForm],
  sceneHooks:['scene.events',sceneHooksForm],scenePaths:['scene.paths',scenePathsForm],
  assignScene:['chapters.assignScene',assignSceneForm],createScene:['chapters.createScene',createSceneForm],
  transitionTarget:['chapters.editTransition',transitionTargetForm],
  detach:['story.detach',detachForm],place:['story.editPlace',placeForm,'story.addPlace'],
  figure:['story.editFigure',figureForm,'story.addFigure'],
  placeFigure:['story.placeFigure',(h,b,ref,_,c)=>placementForm(h,b,c.chapter,c.scene,ref)],
  placeProp:['objects.place',(h,b,ref,_,c)=>placementForm(h,b,c.chapter,c.scene,ref,true)],
  placeFigureHere:['story.placeFigure',(h,b,ref,_,c)=>placementForm(h,b,c.chapter,c.scene,ref,false,true)],
  placePropHere:['objects.place',(h,b,ref,_,c)=>placementForm(h,b,c.chapter,c.scene,ref,true,true)],
  promote:['story.promote',(h,b,_,detail,c)=>promotionForm(h,b,c.scene,c.object)],
  promoteProp:['objects.promote',(h,b,_,detail,c)=>promotionForm(h,b,c.scene,c.object,true)],
  interaction:['story.interaction',(h,b,_,detail,c)=>interactionForm(h,b,c.scene,c.object)],
  hit:['stage.shape',hitForm],
  progressionAction:['chapters.editProgressAction',progressionActionForm],progressionCondition:['chapters.editCondition',progressionActionForm],
  notes:['characters.editNotes',notesForm],role:['characters.linkRole',roleForm],
  prop:['objects.editProp',propForm,'objects.addProp'],item:['objects.editItem',itemForm,'objects.addItem'],
  inventory:['objects.inChapter',inventoryForm],speaker:['characters.editRole',speakerForm,'characters.createRole'],
  assignItem:['chapters.assignItem',assignItemForm],createOwner:['chapters.createOwner',ownerForm],editOwner:['chapters.editOwner',ownerForm],
  assignPuzzle:['chapters.assignPuzzle',assignPuzzleForm],
  createRecipe:['chapters.createRecipe',recipeForm],editRecipe:['chapters.editRecipe',recipeForm],
  dialogue:['conversations.settings',dialogueForm,'conversations.create'],line:['conversations.line',lineForm],
  reply:['conversations.reply',replyForm],event:['rules.editEvent',eventForm,'rules.addEvent'],
  puzzle:['rules.editPuzzle',puzzleForm,'rules.addPuzzle'],view:['rules.editView',viewForm,'rules.addView'],
  page:['rules.page',pageForm],animation:['editors.editClip',animationForm,'editors.addClip']
};
