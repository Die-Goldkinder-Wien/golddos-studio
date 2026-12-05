"""Author chapter goals and play the automatic and explicit endings in the Engine."""
import json
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from browser import workspace
from chapter_detail import read
from driver import browser, js
from story import Editor, sample, write


chapter,scene,profile='chapter:depot','scene:depot','profile:depot'


def project(root):
    sample(root,use_external=False);m=read(root/'manifest.json');defs=m['definitions']
    def doc(ref):return read(root/defs[ref])
    def put(ref,**props):
        kind,key=ref.split(':');path=defs.setdefault(ref,f'world/{kind}/{key}.json')
        write(root/path,{'kind':kind,'id':key,**props})
    def call(kind,**params):return {'type':'core:'+kind,'params':params}
    achieve=lambda key:call('achieve',objective=key)
    run=lambda ref:call('run-event',event=ref)
    flag=call('flag',key='arrival-title',value=True);feedback=call('feedback',text='sissi.first')
    art={'width':30,'height':40,'asset':'asset:actor'}
    obj=lambda key,action:{**art,'x':40,'y':60,'id':key,'label':'label.'+key,'action':action}
    put('puzzle:bench',title='test',when=flag,incomplete='sissi.first',success=[feedback,{**achieve('survey'),'when':flag}])
    put('event:prepare',once=False,effects=[call('set-flag',key='ready',value=True)])
    put('event:photo',once=False,steps=[achieve('photo')])
    put('event:finish',once=False,steps=[feedback,call('complete-chapter')])
    put('event:unused',once=False,steps=[achieve('brief')])
    put('speaker:guide',name='label.talk')
    put('dialogue:guide',entry='start',nodes={'start':{'speaker':'speaker:guide','text':'sissi.first',
        'choices':[{'id':'ask','label':'question','steps':[achieve('photo')]}]}})
    put(scene,title='place',location='location:morning',objects=[obj('bench',call('solve',puzzle='puzzle:bench')),
        obj('talk',call('dialogue',dialogue='dialogue:guide')),obj('prepare',run('event:prepare')),
        obj('photo',run('event:photo')),obj('exit',run('event:finish')),
        {**obj('read',feedback),'when':call('objective',objective='brief',value=True)}])
    put(chapter,title='depot',scenes=[scene],entryScene=scene,profiles=[profile],entryProfile=profile,
        flags={'arrival-title':True,'ready':False},puzzles=['puzzle:bench'],
        objectives={'survey':{'label':'place'},'photo':{'label':'photo','optional':True},'brief':{'label':'brief','optional':True}},
        completion={'mode':'explicit','rewards':{'badge-id':'badge'}})
    put(profile,chapter=chapter,scene=scene,flags={},suppliedObjectives=['brief','survey'])
    game=doc(m['entryGame']);game['chapters'].append(chapter)
    game['hud'].update(shortcuts=['album'],buttons={'album':{'label':'album','chapter':chapter,'action':achieve('photo')}})
    write(root/defs[m['entryGame']],game)
    words={'depot':'Zweiter Besuch','place':'Werkstatt','test':'Werkbank prüfen','photo':'Foto entdecken','brief':'Briefing',
        'badge':'Abzeichen','album':'Album öffnen','question':'Nach dem Foto fragen','label.bench':'Werkbank','label.talk':'Archivarin',
        'label.photo':'Foto','label.read':'Briefing lesen','label.prepare':'Freigabe erteilen','label.exit':'Werkstatt verlassen',
        'engine.next':'Weiter','engine.cancel':'Beenden'}
    m['locales']['files']['fr']='fr.json'
    base=read(root/'de.json')
    for path in m['locales']['files'].values():write(root/path,{**base,**words})
    for cap in ('solve','run-event','achieve','objective','complete-chapter','set-flag','dialogue'):m['requires']['capabilities'][f'core:{cap}']=1
    write(root/'manifest.json',m)
    return doc


def main():
    with tempfile.TemporaryDirectory(prefix='studio-chapter-goals-') as name,tempfile.TemporaryFile() as logs,browser() as cmd:
        tmp=Path(name);root=tmp/'working';doc=project(root);ed=Editor(cmd)
        row=lambda id:f'.goals-table tr[data-goal="{id}"]'
        tab=lambda key:ed.click(f'[data-goals-tab={key}]')
        mode=lambda key:ed.click(f'.completion-mode input[value={key}]')
        text=lambda selector:js(cmd,'return document.querySelector(arguments[0]).innerText',selector)
        paths=lambda id:js(cmd,"return [...document.querySelectorAll(arguments[0]+' li')].map(e=>e.textContent)",row(id))
        def link(id,fragment):
            [n]=[n for n,p in enumerate(paths(id),1) if fragment in p];ed.click(row(id)+f' li:nth-child({n}) button')
            assert js(cmd,"return document.querySelector('#storyDialog').open")
        def set_value(selector,value):
            js(cmd,"const e=document.querySelector(arguments[0]);e.value=arguments[1];e.dispatchEvent(new Event(e.matches('select')?'change':'input',{bubbles:true}))",selector,value)
        def inspect():
            js(cmd,"document.querySelector('#inspectPreview').click()");ed.idle()
            return json.loads(js(cmd,"return document.querySelector('#inspection').textContent"))
        def play(automatic):
            studio=cmd('/window');ed.click('#testChapter')
            start=inspect();assert start['context']=={'chapter':chapter,'profile':profile,'scene':scene} and not start['progression']['rewards']
            [engine]=[h for h in cmd('/window/handles') if h!=studio]
            def act(id):
                cmd('/window',{'handle':engine})
                el=cmd('/element',{'using':'css selector','value':f'[data-ui=actions] button[data-id="{id}"]'})['element-6066-11e4-a52e-4f735466cecf']
                cmd('/element/'+el+'/click',{});ed.wait("document.querySelector('[data-ui=scene]').dataset.busy==='false'")
                cmd('/window',{'handle':studio});return inspect()
            assert start['state']['objectives']=={'earned':[],'supplied':['brief','survey']}
            earned=act('bench')
            assert earned['state']['objectives']['earned']==['survey'] and not earned['state']['earned']['completed']
            ready=act('prepare')
            if automatic:
                finished=ready;assert finished['state']['objectives']['earned']==['survey']
            else:
                assert ready['chapters'][chapter]['status']=='active' and not ready['progression']['rewards']
                later=act('photo');assert later['state']['objectives']['earned']==['survey','photo'] and not later['state']['earned']['completed']
                finished=act('exit')
            assert finished['state']['earned']['completed'] and finished['chapters'][chapter]['rewards']==['badge-id','fahrkarte']
            cmd('/window',{'handle':engine});cmd('/window',None,'DELETE');cmd('/window',{'handle':studio})

        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.idle();ed.editor('chapters');ed.chapter('chapter:intro');ed.section('goals')
            tab('completion');assert text('.completion-actions')=='Noch keine Abschlusshandlung eingerichtet'
            mode('automatic');mode('explicit');assert js(cmd,"return document.querySelector('#save').disabled")
            ed.click('#toChapterOverview');ed.chapter(chapter);ed.section('goals');goals=cmd('/url')
            assert js(cmd,"return document.querySelector('#chapterSections [aria-current=true]').dataset.section")=='goals'
            assert js(cmd,"return [...document.querySelectorAll('.goals-table th')].map(e=>e.textContent)")==['Ziel','Art','Wird erreicht durch']
            original=doc(chapter);puzzle=doc('puzzle:bench');sources=paths('survey')
            assert len(sources)==1 and 'Werkbank prüfen' in sources[0] and 'Schritt 2' in sources[0]
            assert len(paths('photo'))==3 and 'Noch kein Auslöser' in text(row('brief'))
            ed.click(row('survey')+' td:first-child button')
            ed.detail_fields(**{'objective.de':'Werkstatt untersuchen','objective.en':'Survey the workshop','objective.fr':"Explorer l’atelier"})
            tab('completion');completion=cmd('/url');mode('automatic');ed.detail_fields(nextChapter='chapter:intro')
            assert js(cmd,"return document.querySelector('.completion-actions').hidden")
            cond='[data-fold=condition]';awards='[data-fold=rewards]'
            ed.click(cond+' > summary');set_value(cond+' select[name=type]','core:all')
            for i,key in enumerate(('ready','arrival-title'),1):set_value(f'{cond} .editor-row:nth-child({i}) [name=key]',key)
            ed.click(awards+' > summary');ed.detail_fields(**{'reward.de':'Werkstattabzeichen','reward.en':'Workshop badge'})
            ed.button('Belohnung anlegen')
            for lang,value in [('de','Fahrkarte'),('en','Ticket'),('fr','Billet')]:set_value(f'{awards} fieldset:last-child [name="reward.{lang}"]',value)
            assert doc(chapter)==original and read(root/'de.json')['badge']=='Abzeichen'
            tab('objectives');assert js(cmd,"return document.querySelector('[name=\"objective.fr\"]').value")=="Explorer l’atelier"
            ed.button('← Zur Zielliste');assert paths('survey')==sources
            tab('completion')
            assert js(cmd,"return document.querySelector('[data-fold=condition] .editor-row [name=key]').value")=='ready'
            ed.click('#save');assert cmd('/url')==completion
            saved=doc(chapter);c=saved['completion'];renamed=saved['objectives']['survey']['label']
            assert set(saved['objectives'])==set(original['objectives']) and renamed!='place' and doc('puzzle:bench')==puzzle
            assert read(root/'en.json')[renamed]=='Survey the workshop' and read(root/'fr.json')[renamed]=="Explorer l’atelier"
            assert read(root/'de.json')['place']=='Werkstatt' and c['nextChapter']=='chapter:intro'
            assert set(c['rewards'])=={'badge-id','fahrkarte'} and read(root/'en.json')[c['rewards']['badge-id']]=='Workshop badge'
            assert c['when']=={'type':'core:all','params':{'conditions':[{'type':'core:flag','params':{'key':k,'value':True}} for k in ('ready','arrival-title')]}}
            cmd('/refresh',{});ed.idle();tab('objectives');assert cmd('/url')==goals and paths('survey')==sources

            # Retarget just the nested achieve, leave its guard/sibling intact;
            # the reverse link must move immediately, then restore it for play.
            for old,new in [('survey','photo'),('photo','survey')]:
                link(old,'Werkbank prüfen');assert parse_qs(urlsplit(cmd('/url')).query)['ref']==['puzzle:bench']
                ed.fields(objective=new);ed.save();ed.click('#backContext');assert cmd('/url')==goals
                assert doc('puzzle:bench')['success']==[puzzle['success'][0],{**puzzle['success'][1],'params':{'objective':new}}]
                assert any('Werkbank prüfen' in s for s in paths(new)) and not any('Werkbank prüfen' in s for s in paths(old))
            link('photo','Nach dem Foto fragen');assert parse_qs(urlsplit(cmd('/url')).query)['detail']==['start']
            ed.click('#storyCancel');ed.click('#backContext')
            link('photo','Album öffnen');assert text('#path')=='game/sample.json'
            ed.save();ed.click('#backContext');assert cmd('/url')==goals
            play(True)
            tab('completion');mode('explicit');ed.click('#save')
            ed.click('.completion-actions li button')
            assert js(cmd,"return document.querySelector('#storyDialog').open && document.querySelector('#storyFields [name=type]').value")=='core:complete-chapter'
            assert parse_qs(urlsplit(cmd('/url')).query)['ref']==['event:finish']
            ed.save();ed.click('#backContext');assert cmd('/url')==completion
            play(False)
            print('PASS: stable translated goal/reward IDs, cross-tab draft, nested condition, editable exact actions and returns; both completion modes and first-completion rewards in the running Engine.')


if __name__=='__main__':main()
