import {t,uiLanguage} from '../i18n.js';
import {node} from '../display.js';
import {action,select} from '../story/form.js';
import {GoalDraft} from '../story/goal-draft.js';
import {chapterActions} from '../story/chapter-actions.js';
import {chapterTabs,table} from './records.js';
import {completionFields,nameEditor} from './completion-fields.js';

const tabs={objectives:'chapters.goalsTab',completion:'chapters.completion'};

export class ChapterGoals {
  constructor(book,ref,{story,edit,navigate}) {
    Object.assign(this,{book,ref,story,edit,navigate,editing:null,draft:new GoalDraft(book,ref)});
  }
  change(apply) {
    const v=this.draft.values;apply(v);this.edit(JSON.stringify(v),true,this.draft);
  }
  links(sources) {
    const list=node('ul',null,'puzzle-triggers');
    for(const source of sources){
      // HUD actions live in the game document, not a scene or record editor.
      const route=source.route??{view:'tools',tool:'filesTool',file:this.book.manifest.definitions[source.owner]};
      const link=action(source.labels.join(' → '),()=>this.story.visit(route,
        ()=>this.story.openCommand('progressionAction',source.owner,{...source,route})),'chapter-link');
      const li=node('li');li.append(link);list.append(li);
    }
    return list;
  }
  mount(host) {
    if(!this.goalsPanel||this.language!==uiLanguage){
      this.language=uiLanguage;this.earned=new Map();this.finish=[];
      for(const src of chapterActions(this.book,this.ref,'core:achieve','core:complete-chapter')){
        if(src.call.type==='core:complete-chapter'){this.finish.push(src);continue;}
        const id=src.call.params.objective;
        if(!this.earned.has(id))this.earned.set(id,[]);
        this.earned.get(id).push(src);
      }
      this.goalsPanel=node('section',null,'story-record');
      this.endPanel=node('section',null,'story-record completion-panel');
      this.syncEnd=completionFields(this.endPanel,this);
      this.goalFields();this.last=null;
    }
    const nav=chapterTabs('goals',tabs,this.tab,tab=>this.navigate({ref:this.ref,detail:'goals',tab}));
    host.replaceChildren(nav,this.goalsPanel,this.endPanel);
    this.goalsPanel.hidden=this.tab!=='objectives';this.endPanel.hidden=this.tab!=='completion';
    this.sync();
  }
  openGoal(index) {
    this.editing=index;this.goalFields();this.last=null;this.sync();
    this.goalsPanel.querySelector(index===null?'button':'input')?.focus();
  }
  goalFields() {
    const panel=this.goalsPanel,i=this.editing;panel.replaceChildren();
    if(i!==null&&this.draft.values.goals[i]){
      panel.append(node('h2',t(this.draft.values.goals[i].id?'chapters.editGoal':'chapters.addGoal')));
      const sync=nameEditor(panel,this.book,'objective','chapters.goalName',(tag,text)=>this.change(v=>{v.goals[i].names[tag]=text;}));
      const kind=select(panel,'optional',t('chapters.goalType'),[['no',t('chapters.requiredGoal')],['yes',t('chapters.extraGoal')]]);
      kind.onchange=()=>this.change(v=>{v.goals[i].optional=kind.value==='yes';});
      const buttons=node('div',null,'story-buttons');
      buttons.append(action(t('chapters.toGoals'),()=>this.openGoal(null)),
        action(t('editors.remove'),()=>{this.openGoal(null);this.change(v=>v.goals.splice(i,1));}));
      panel.append(buttons);
      this.syncGoals=v=>{const g=v.goals[i];if(g){sync(g.names);kind.value=g.optional?'yes':'no';}else this.openGoal(null);};
      return;
    }
    this.editing=null;
    const bar=node('div',null,'chapter-table-actions');
    bar.append(action(t('chapters.addGoal'),()=>{
      const i=this.draft.values.goals.length;
      this.change(v=>v.goals.push({id:null,names:{},optional:false}));this.openGoal(i);
    },'primary'));
    const list=table(t('chapters.goalsTab'),['chapters.goal','chapters.kind','chapters.earnedBy'],'chapter-table goals-table');
    const empty=node('p',t('chapters.noChapterObjectives'),'subtle');panel.append(bar,list,empty);
    let drawn;
    this.syncGoals=v=>{
      const key=JSON.stringify(v.goals);if(key===drawn)return;drawn=key;
      const body=list.tBodies[0];body.replaceChildren();empty.hidden=!!v.goals.length;
      v.goals.forEach((g,i)=>{
        const tr=body.insertRow();if(g.id)tr.dataset.goal=g.id;
        tr.insertCell().append(action(g.names[this.book.language]||t('chapters.newGoal'),()=>this.openGoal(i),'chapter-link'));
        tr.insertCell().textContent=t(g.optional?'chapters.extraGoal':'chapters.requiredGoal');
        const cell=tr.insertCell(),sources=this.earned.get(g.id);
        cell.append(sources?.length?this.links(sources):node('span',t('chapters.noTrigger'),'subtle'));
      });
    };
  }
  sync() {
    if(this.last===this.draft.text)return;
    this.last=this.draft.text;const v=this.draft.values;
    this.syncGoals(v);this.syncEnd(v);
  }
}
