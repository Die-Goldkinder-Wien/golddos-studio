"""Verify chapter membership, the regular profile, and edits at real transition sources."""
import json
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from browser import workspace
from driver import browser, js
from story import Editor, sample, write


def fixture(root):
    sample(root,use_external=False)
    m=json.loads((root/'manifest.json').read_text());defs=m['definitions']
    def doc(ref):return json.loads((root/defs[ref]).read_text())
    def put(ref,**props):
        kind,key=ref.split(':');path=defs.setdefault(ref,f'world/{kind}/{key}.json')
        write(root/path,{'kind':kind,'id':key,**props})
    for cap in ('transition','dialogue','run-event'):m['requires']['capabilities']['core:'+cap]=1
    labels={'chapter.one':'Erster Besuch','chapter.two':'Rückkehr','gallery':'Galerie','quay':'Kai','annex':'Depot',
        'gate':'Werkstatttür','lever':'Hebel','talk':'Gespräch am Tor','reply':'Den Umweg nehmen','bye':'Bis bald!',
        'role':'Bote','sign':'Schild','silent':'Nur ansehen','read':'Rückseite lesen',
        'engine.next':'Weiter','engine.cancel':'Beenden'}
    for file in m['locales']['files'].values():write(root/file,{**json.loads((root/file).read_text()),**labels})
    def call(kind,**params):return {'type':'core:'+kind,'params':params}
    def exit(target,**extra):return call('transition',scene='scene:'+target,**extra)
    gate=doc('scene:morning')['objects'][0];art={k:gate[k] for k in ('width','height','asset')}
    obj=lambda key,action:{**art,'id':key,'x':30,'y':60,'label':key,'action':action}
    put('entity:sign',category='object',template={**art,'label':'sign','action':exit('quay'),
        'verbs':{'read':{'label':'read','action':exit('gallery')}}})
    put('scene:morning',title='title.shared',location='location:morning',objects=[
        obj('gate',exit('gallery',entry='arch')),obj('lever',exit('gallery')),obj('talk',call('dialogue',dialogue='dialogue:gate')),
        {'id':'sign','entity':'entity:sign','x':70,'y':80},
        {'id':'silent','entity':'entity:sign','x':90,'y':80,'label':'silent','action':call('feedback',text='sissi.first'),'verbs':{}}])
    for key in ('gallery','quay','annex'):put('scene:'+key,title=key,location='location:morning',objects=[],**({'entries':{'arch':{}}} if key=='gallery' else {}))
    put('speaker:guide',name='role')
    put('dialogue:gate',entry='hello',nodes={
        'hello':{'speaker':'speaker:guide','text':'sissi.first','choices':[{'id':'detour','label':'reply','next':'farewell',
            'steps':[call('run-event',event='event:outer')]}]},
        'farewell':{'speaker':'speaker:guide','text':'bye'},
        'unused':{'speaker':'speaker:guide','text':'silent','after':[exit('quay')]}},
        onComplete=[exit('gallery')])
    put('event:outer',once=False,steps=[call('run-event',event='event:inner')])
    put('event:inner',once=False,steps=[call('feedback',text='sissi.first'),
        {**exit('gallery'),'when':call('flag',key='arrival-title',value=True)}])
    put('event:unlinked',once=False,steps=[exit('quay')])
    ch='chapter:return';scenes=['scene:quay','scene:morning','scene:gallery']
    for key,scene in [('early','morning'),('late','morning'),('away','quay')]:
        put('profile:'+key,chapter=ch,scene='scene:'+scene,flags={})
    put(ch,title='chapter.two',scenes=scenes,profiles=['profile:early','profile:late','profile:away'],
        entryScene='scene:morning',entryProfile='profile:late',flags={'arrival-title':True})
    first=doc('chapter:intro');first.update(title='chapter.one',scenes=[*scenes,'scene:annex']);write(root/defs['chapter:intro'],first)
    game=doc(m['entryGame']);game['chapters'].append(ch);write(root/defs[m['entryGame']],game)
    write(root/'manifest.json',m)
    return ch,doc


def main():
    with tempfile.TemporaryDirectory(prefix='studio-chapter-scenes-') as name,tempfile.TemporaryFile() as logs,browser() as cmd:
        tmp=Path(name);root=tmp/'working';chapter,doc=fixture(root);ed=Editor(cmd)
        row=lambda s:f'#chapterDetail tr[data-scene="scene:{s}"]'
        panel='#chapterDetail tr:not([hidden]) > td > .transition-panel'
        def table():return js(cmd,"return [...document.querySelectorAll(arguments[0]+' .transition-table tbody tr')].map(tr=>[tr.cells[0].textContent,tr.cells[1].textContent])",panel)
        def click_exit(fragment):
            matches=[i+1 for i,(label,_) in enumerate(table()) if fragment in label]
            assert len(matches)==1,(fragment,table())
            ed.click(panel+f' .transition-table tbody tr:nth-child({matches[0]}) button')
            assert js(cmd,"return document.querySelector('#storyDialog').open")
        def at_list(url):
            ed.wait("document.querySelector('#pageTitle').textContent==='Szenen' && !document.querySelector('#storyDialog').open && document.querySelector('#appframe').getAttribute('aria-busy')==='false'")
            assert cmd('/url')==url and table()
        def start(profile,scene):
            ch=doc(chapter);assert (ch['entryProfile'],ch['entryScene'])==('profile:'+profile,'scene:'+scene)
            status=js(cmd,"return [...document.querySelectorAll('#chapterDetail tr[data-scene]')].map(tr=>[tr.dataset.scene,!!tr.querySelector('.start-scene'),tr.cells[2].querySelector('button').disabled])")
            assert [r[0] for r in status if r[1]]==[ch['entryScene']] and all(r[1]==r[2] for r in status)
        def choose(profile):
            ed.section('profiles');ed.regular('profile:'+profile);ed.section('scenes')
        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.idle();ed.editor('chapters')
            assert js(cmd,"return !document.querySelector('#chapterOverview').hidden"),js(cmd,"return document.querySelector('#validation').textContent")
            ed.chapter(chapter);ed.section('scenes');start('late','morning')
            assert 'Auch in: Erster Besuch' in js(cmd,"return document.querySelector(arguments[0]).innerText",row('morning'))
            before=doc(chapter);first=doc('chapter:intro')
            ed.button('Szene zuordnen');assert js(cmd,"return [...document.querySelector('#storyFields [name=existing]').options].map(o=>o.value)")==['scene:annex']
            ed.save();assert doc(chapter)=={**before,'scenes':[*before['scenes'],'scene:annex']}
            ed.click(row('annex')+' .scene-disclosure');assert js(cmd,"return document.querySelector(arguments[0]).innerText",panel).endswith('Keine Übergänge eingerichtet')
            ed.click(row('annex')+' td:last-child button');ed.save()
            assert doc(chapter)==before and doc('chapter:intro')==first and doc('scene:annex')['title']=='annex'
            choose('early');start('early','morning');choose('late');start('late','morning')
            choose('away');start('away','quay');choose('late');start('late','morning')
            ed.click(row('morning')+' .chapter-link')
            assert parse_qs(urlsplit(cmd('/url')).query)['chapter']==[chapter]
            ed.click('#toSceneOverview');start('late','morning')
            ed.click(row('morning')+' .scene-disclosure');expanded=cmd('/url')
            initial=table();assert len(initial)==6 and sum(target=='Galerie' for _,target in initial)==5,initial
            assert not any('Nur ansehen' in label or 'Unlinked' in label for label,_ in initial)
            assert doc(chapter)==before

            click_exit('Werkstatttür')
            assert js(cmd,"return document.querySelector('#sceneObjects [aria-pressed=true]').dataset.object")=='gate'
            assert js(cmd,"return document.querySelector('#storyFields [name=entry]').value")=='arch'
            ed.fields(destination='scene:quay');ed.save();ed.click('#toSceneOverview');at_list(expanded)
            assert ('Werkstatttür','Kai') in map(tuple,table()) and ('Hebel','Galerie') in map(tuple,table())
            assert doc('scene:morning')['objects'][0]['action']['params']=={'scene':'scene:quay'}

            original=doc('event:inner');click_exit('Den Umweg nehmen')
            assert parse_qs(urlsplit(cmd('/url')).query)['ref']==['event:inner']
            ed.fields(destination='scene:quay');ed.save();cmd('/back',{});at_list(expanded)
            original['steps'][1]['params']['scene']='scene:quay';assert doc('event:inner')==original
            assert next(target for label,target in table() if 'Den Umweg nehmen' in label)=='Kai'
            click_exit('beenden');assert parse_qs(urlsplit(cmd('/url')).query)['workspace']==['dialogues']
            ed.fields(destination='scene:quay');ed.save();ed.click('#backContext');at_list(expanded)
            assert doc('dialogue:gate')['onComplete'][0]['params']['scene']=='scene:quay'
            click_exit('Rückseite lesen');assert parse_qs(urlsplit(cmd('/url')).query)['ref']==['entity:sign']
            cmd('/back',{});at_list(expanded)
            cmd('/refresh',{});at_list(expanded);start('late','morning')
            ed.click('#uiLanguage summary');ed.click('#uiLanguage button[value=en]')
            assert js(cmd,"return document.querySelector(arguments[0]+' h3').textContent",panel)=='Transitions'
            assert doc(chapter)==before and doc('chapter:intro')==first
            ed.click(row('morning')+' .chapter-link')
            assert js(cmd,"return document.querySelector('#toSceneOverview').textContent")=='← Back to scenes in “Rückkehr”'
            ed.click('#toSceneOverview')
            assert cmd('/url')==expanded and table()
            ed.editor('scenes');ed.click('#createScene')
            assert not js(cmd,"return !!document.querySelector('#storyFields [name=chapter]')")
            ed.fields(**{'sceneName.de':'Am Fluss','sceneName.en':'By the river'});ed.save()
            assert doc(chapter)==before and doc('chapter:intro')==first
            assert js(cmd,"return document.querySelector('#pageTitle').textContent")=='Am Fluss'
            print('PASS: shared scene, two profiles in one scene, start marker and detach lock, pure assignment, scene creation, and exact object/event/dialogue exits with expanded return.')


if __name__=='__main__':main()
