"""Verify puzzle membership and the distinct, chapter-local actions that attempt each puzzle."""
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from browser import workspace
from chapter_detail import read
from driver import browser, js
from story import Editor, sample, write


yard,intro='chapter:yard','chapter:intro'
lock,spare,seen='puzzle:lock','puzzle:spare','puzzle:seen'
mechanism='event:mechanism'


def project(root):
    sample(root,use_external=False)
    m=read(root/'manifest.json');defs=m['definitions']
    def doc(ref):return read(root/defs[ref])
    def put(ref,**fields):
        kind,key=ref.split(':');path=defs.setdefault(ref,f'world/{kind}/{key}.json')
        write(root/path,{'kind':kind,'id':key,**fields})
    def call(kind,**params):return {'type':'core:'+kind,'params':params}
    solve=lambda ref:call('solve',puzzle=ref)
    run=lambda ref:call('run-event',event=ref)
    flag=call('flag',key='arrival-title',value=True);feedback=call('feedback',text='sissi.first')
    for ref in (lock,spare,seen):put(ref,title=ref.split(':')[1],when=flag,incomplete='sissi.first',success=[feedback])
    put(mechanism,once=False,steps=[solve(lock)])
    put('event:lever',once=False,steps=[run(mechanism)])
    put('event:unused',once=False,steps=[solve(seen)])
    put('view:instructions',title='instructions',entry='start',pages={'start':{'text':'sissi.first'}})
    open_view=call('open-view',view='view:instructions')
    put('event:arrival',once=False,steps=[open_view])
    put('speaker:guide',name='guide')
    put('dialogue:foreman',entry='start',nodes={
        'start':{'speaker':'speaker:guide','text':'question','choices':[{'id':'try','label':'reply','steps':[run(mechanism)]}]},
        'unused':{'speaker':'speaker:guide','text':'question','after':[solve(seen)]}})
    art={'width':30,'height':40,'asset':'asset:actor'}
    obj=lambda key,action:{**art,'x':40,'y':60,'id':key,'label':key,'action':action}
    put('entity:door',category='object',template={**art,'label':'door','action':solve(lock)})
    put('scene:yard',title='outside',location='location:morning',objects=[
        {'id':'door','entity':'entity:door','x':60,'y':60},
        {'id':'fake','entity':'entity:door','x':30,'y':20,'action':feedback,'label':'paint'},
        {**obj('lever',run('event:lever')),'when':call('not',condition=call('solved',puzzle=seen))},
        obj('foreman',call('dialogue',dialogue='dialogue:foreman'))])
    put('profile:yard',chapter=yard,scene='scene:yard',flags={})
    put('item:gauge',name='gauge',description='sissi.first',action=solve(lock))
    put(yard,title='yard',scenes=['scene:yard'],entryScene='scene:yard',profiles=['profile:yard'],entryProfile='profile:yard',
        flags={'arrival-title':True},puzzles=[lock,seen],inventory={'player':'tester','owners':{'tester':{}},'slots':{'meter':'item:gauge'}})
    station=obj('console',feedback);station['verbs']={'test':{'label':'button','action':solve(lock)}}
    put('scene:morning',title='control',location='location:morning',objects=[station],onEnter={'first':'event:arrival'})
    write(root/defs[intro],{**doc(intro),'puzzles':[spare,lock]})
    game=doc(m['entryGame']);game['chapters'].append(yard)
    game['hud'].update(shortcuts=['remote'],buttons={'remote':{'label':'remote','chapter':yard,'page':'controls'},
         'check':{'label':'check','action':solve(lock)},'unused':{'label':'paint','chapter':yard,'action':solve(seen)},
         'guidebook':{'label':'instructions','action':open_view}},menu={'pages':{'controls':{'buttons':['check','guidebook']}}})
    write(root/defs[m['entryGame']],game)
    words={'lock':'Tor entriegeln','spare':'Siegel prüfen','seen':'Code notieren','guide':'Werkmeister','question':'Was soll ich tun?',
        'reply':'Das Schloss prüfen','door':'Werkstatttür','lever':'Hebel','paint':'Attrappe','foreman':'Werkmeister','gauge':'Messgerät',
        'control':'Leitstand','console':'Pult','button':'Prüftaste drücken','yard':'Werkstattbesuch','outside':'Vor der Werkstatt',
         'remote':'Fernsteuerung','check':'Torprüfung','instructions':'Anleitung','engine.next':'Weiter','engine.cancel':'Beenden'}
    for path in m['locales']['files'].values():write(root/path,{**read(root/path),**words})
    for cap in ('solve','solved','run-event','dialogue','not','open-view'):m['requires']['capabilities']['core:'+cap]=1
    write(root/'manifest.json',m)
    return doc


def main():
    with tempfile.TemporaryDirectory(prefix='studio-chapter-puzzles-') as name,tempfile.TemporaryFile() as logs,browser() as cmd:
        tmp=Path(name);root=tmp/'working';doc=project(root);ed=Editor(cmd)
        row=lambda puzzle:f'#chapterDetail tr[data-puzzle="{puzzle}"]'
        def paths(puzzle):return js(cmd,"return [...document.querySelectorAll(arguments[0]+' li')].map(e=>e.textContent)",row(puzzle))
        def cell(puzzle):return js(cmd,"return document.querySelector(arguments[0]+' td:last-child').textContent",row(puzzle))
        def overview_rows():
            return {r[0]:r[1:] for r in js(cmd,"return [...document.querySelectorAll('.interaction-table tbody tr')].map(tr=>[...tr.cells].map(td=>td.textContent))")}
        def chapter(ref):
            ed.chapter(ref);ed.section('puzzles')
            assert js(cmd,"return document.querySelector('#chapterSections [aria-current=true]').dataset.section")=='puzzles'
        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.idle();ed.editor('interactions')
            rows=overview_rows()
            assert rows['Arrival']==['Leitstand','Hof'] and rows['Mechanism']==['Vor der Werkstatt','Werkstattbesuch']
            assert rows['Unused']==['—','—']
            ed.click('#storyKinds [data-kind=view]');scenes,chapters=overview_rows()['Anleitung']
            assert scenes=='Leitstand' and set(chapters.split(', '))=={'Hof','Werkstattbesuch'}
            ed.click('#storyKinds [data-kind=puzzle]');rows=overview_rows()
            scenes,chapters=rows['Tor entriegeln']
            assert set(scenes.split(', '))=={'Leitstand','Vor der Werkstatt'} and set(chapters.split(', '))=={'Hof','Werkstattbesuch'}
            assert rows['Siegel prüfen']==['—','Hof'] and rows['Code notieren']==['—','Werkstattbesuch']
            ed.editor('chapters')
            assert js(cmd,"return !document.querySelector('#chapterOverview').hidden"),js(cmd,"return document.querySelector('#validation').textContent")
            chapter(intro);other=paths(lock)
            assert other==['Leitstand → Pult → Prüftaste drücken'],other
            ed.click('#toChapterOverview');chapter(yard);overview=cmd('/url');initial=paths(lock)
            assert len(initial)==5 and 'Vor der Werkstatt → Werkstatttür anklicken' in initial,initial
            assert any('Hebel anklicken' in p and 'Mechanism' in p for p in initial)
            assert any('Das Schloss prüfen' in p and 'Mechanism' in p for p in initial)
            assert 'Inventar → Messgerät untersuchen' in initial and any('Torprüfung' in p for p in initial)
            assert cell(seen)=='Noch kein Auslöser'  # condition, disconnected dialogue line, unused event and button

            ch=doc(yard);file=root/read(root/'manifest.json')['definitions'][yard]
            def other_files():return {p:p.read_bytes() for p in root.rglob('*') if p.is_file() and p!=file}
            before=other_files();ed.button('Rätsel zuordnen')
            assert js(cmd,"return [...document.querySelector('#storyFields [name=puzzle]').options].map(o=>o.value)")==[spare]
            ed.save();assert doc(yard)=={**ch,'puzzles':[*ch['puzzles'],spare]} and other_files()==before
            assert cell(spare)=='Noch kein Auslöser' and paths(lock)==initial
            ed.click(row(spare)+' td:first-child button')
            route=parse_qs(urlsplit(cmd('/url')).query)
            assert [route[k][0] for k in ('workspace','ref','chapter')]==['interactions',spare,yard]
            assert js(cmd,"return document.querySelector('#storyKinds [aria-current=page]').dataset.kind")=='puzzle'
            ed.click('#backContext');assert cmd('/url')==overview

            # Both origins of the shared event must move, but the independent
            # door, inventory and remote actions must stay with their puzzle.
            i=next(i for i,p in enumerate(initial,1) if 'Hebel anklicken' in p)
            ed.click(row(lock)+f' li:nth-child({i}) button')
            assert parse_qs(urlsplit(cmd('/url')).query)['ref']==[mechanism]
            ed.button('Ereignis bearbeiten');ed.fields(puzzle=spare);ed.save()
            ed.click('#backContext');assert cmd('/url')==overview
            changed=[p for p in initial if 'Mechanism' in p]
            assert len(changed)==2 and paths(spare)==changed and paths(lock)==[p for p in initial if p not in changed]
            assert cell(seen)=='Noch kein Auslöser' and doc(mechanism)['steps'][0]['params']['puzzle']==spare
            cmd('/refresh',{});ed.idle();assert paths(spare)==changed
            ed.click('#uiLanguage summary');ed.click('#uiLanguage button[value=en]')
            assert cell(seen)=='No trigger yet' and 'Vor der Werkstatt → Click Werkstatttür' in paths(lock)
            ed.click('#toChapterOverview');chapter(intro);assert paths(lock)==other and paths(spare)==[]
            print('PASS: membership-only assignment without a trigger; distinct chapter-scoped solve attempts through objects, events, dialogue, inventory and HUD; saved trigger edit and contextual return.')


if __name__=='__main__':main()
