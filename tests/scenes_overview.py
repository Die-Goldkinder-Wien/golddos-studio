"""Find, create and edit independent scenes, then assign one without changing another visit."""
import json
import tempfile
from pathlib import Path

from browser import workspace
from chapter_scenes import fixture
from driver import browser, js
from story import Editor


def main():
    with tempfile.TemporaryDirectory() as td, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp=Path(td); root=tmp/'working';chapter,doc=fixture(root);ed=Editor(cmd)
        def manifest():return json.loads((root/'manifest.json').read_text())
        def rows():return js(cmd,"return [...document.querySelectorAll('#sceneTable tbody tr')].map(tr=>[...tr.cells].map(td=>td.textContent))")
        def filter(id,value):
            js(cmd,"const e=document.getElementById(arguments[0]);e.value=arguments[1];e.dispatchEvent(new Event(e.type==='search'?'input':'change'))",id,value)
        def sort(i):ed.click(f'#sceneTable th:nth-child({i}) button')
        def media():
            ed.click('#sceneMediaList')
            return js(cmd,"return [...document.querySelectorAll('#sceneSectionPage .media-table tbody button')].map(e=>e.textContent)")
        def check_return(label,crumb):
            for tab in ('settings','paths','actions','flags'):
                ed.click(f'#sceneSections [data-scene-tab={tab}]')
                assert js(cmd,"return [...document.querySelectorAll('#backContext,#sideScenes .chapter-return button')].filter(b=>b.getClientRects().length).map(b=>[b.id,b.textContent])")==[['toSceneOverview',label]]
                assert js(cmd,"return document.querySelector('#breadcrumb').textContent")==crumb
        before=manifest();chapters=[doc(c) for c in ('chapter:intro',chapter)]
        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.idle();ed.click('#homeEditors [data-editor=scenes]')
            assert js(cmd,"return document.querySelector('#pageTitle').textContent")=='Szenenübersicht'
            assert [r[0] for r in rows()]==['Depot','Galerie','Hof','Kai']
            assert len({r[1] for r in rows()})==1 and rows()[2][2]=='Erster Besuch, Rückkehr'
            filter('sceneChapterFilter','-');assert not rows()
            ed.click('#createScene');ed.fields(**{'sceneName.de':'Hof am Morgen','sceneName.en':'Morning courtyard'})
            ed.save();ref='scene:hof-am-morgen'
            defs=manifest()['definitions'];assert set(defs)-set(before['definitions'])=={ref}
            assert [doc(c) for c in ('chapter:intro',chapter)]==chapters
            assert js(cmd,"return document.querySelector('#pageTitle').textContent")=='Hof am Morgen'
            assert js(cmd,"return document.querySelector('#launch').disabled")
            def tooltip():
                return js(cmd,"const hint=document.querySelector('#scenePlayHint');return hint.getClientRects().length ? hint.innerText : ''")
            reason='Für diese Szene ist kein direkter Einstieg verfügbar.'
            assert not tooltip()
            button=cmd('/element',{'using':'css selector','value':'#launch'})
            cmd('/actions',{'actions':[{'type':'pointer','id':'mouse','actions':[{'type':'pointerMove','origin':button,'x':0,'y':0}]}]})
            assert tooltip()==reason
            cmd('/actions',{'actions':[{'type':'pointer','id':'mouse','actions':[{'type':'pointerMove','x':0,'y':0}]}]})
            assert not tooltip()
            js(cmd,"document.querySelector('#sceneTestControl').focus()")
            assert tooltip()==reason
            assert media()==['asset:room']
            ed.click('[data-scene-tab=settings]')
            ed.click('#sceneNameSettings > summary')
            js(cmd,"const f=document.querySelector('#sceneSettingsInspector [lang=de]');f.value='Hof bei Nacht';f.dispatchEvent(new Event('input'))")
            ed.click('#save')
            assert js(cmd,"return document.querySelector('#pageTitle').textContent")=='Hof bei Nacht',js(cmd,"return document.querySelector('#message').textContent")
            cmd('/refresh',{});ed.idle()
            assert js(cmd,"return document.querySelector('#pageTitle').textContent")=='Hof bei Nacht'
            ed.click('#toSceneOverview');sort(3)
            assert rows()[0][0]=='Hof bei Nacht' and rows()[0][2]=='Noch keinem Kapitel zugeordnet'
            sort(3);assert rows()[-1][0]=='Hof bei Nacht'
            filter('sceneChapterFilter',chapter);filter('sceneSearch','of');sort(2)
            assert [r[0] for r in rows()]==['Hof']
            ed.scene('scene:morning');cmd('/refresh',{});ed.idle()
            assert media()==['asset:actor','asset:room']
            ed.click('#sceneSectionPage th:first-child button')
            def media_ids():
                return js(cmd,"return [...document.querySelectorAll('#sceneSectionPage tbody button')].map(e=>e.textContent)")
            assert media_ids()==['asset:room','asset:actor']
            js(cmd,"const q=document.querySelector('#sceneSectionPage input[type=search]');q.value='ACTOR';q.dispatchEvent(new Event('input'))")
            assert media_ids()==['asset:actor']
            check_return('← Zur Szenenübersicht','Arbeitsbereich / Szenen');ed.click('#toSceneOverview')
            assert [r[0] for r in rows()]==['Hof']
            assert js(cmd,"return document.querySelector('#sceneChapterFilter').value") == chapter
            assert js(cmd,"return document.querySelector('#sceneSearch').value")=='of'
            assert js(cmd,"return document.querySelector('#sceneTable th:nth-child(2)').getAttribute('aria-sort')")=='ascending'
            assert js(cmd,"return document.querySelector('#save').disabled")
            filter('sceneChapterFilter','-');ed.scene(ref);ed.click('#toSceneOverview')
            ed.editor('chapters');ed.chapter(chapter);ed.section('scenes');ed.button('Szene zuordnen')
            ed.fields(existing=ref);ed.save();ed.click(f'#chapterDetail [data-scene="{ref}"] .chapter-link')
            ed.click('#toSceneOverview')
            assert js(cmd,"return document.querySelector('#localChapterName').textContent")=='Rückkehr'
            assert js(cmd,"return document.querySelector('#chapterDetail').dataset.section")=='scenes'
            for ref,name in [('chapter:intro','Erster Besuch'),(chapter,'Rückkehr')]:
                ed.click('#toChapterOverview');ed.chapter(ref);ed.section('scenes');source=cmd('/url')
                ed.click('#chapterDetail [data-scene="scene:morning"] .chapter-link')
                check_return(f'← Zu den Szenen von „{name}“',f'Kapitel / {name}')
                ed.click('#toSceneOverview');assert cmd('/url')==source
            ed.click('#chapterDetail [data-scene="scene:quay"] .chapter-link')
            assert media()==['asset:room']
            ed.click('#sceneSectionPage .media-table tbody button');ed.click('#backContext')
            assert js(cmd,"return document.querySelector('#sceneMediaList').getAttribute('aria-current')")=='true'
            for tab in ('settings','paths','actions','flags'):
                ed.click(f'#sceneSections [data-scene-tab={tab}]')
                assert js(cmd,"return [...document.querySelectorAll('button')].filter(b=>b.innerText==='Szene testen' && b.getClientRects().length).map(b=>b.closest('nav')?.id)")==['sideScenes']
            ed.click('#launch')
            js(cmd,"document.querySelector('#inspectPreview').click()");ed.idle()
            inspection=json.loads(js(cmd,"return document.querySelector('#inspection').textContent"))
            assert inspection['context']=={'chapter':chapter,'scene':'scene:quay','profile':'profile:away'}
            print('PASS: shared location, shared and standalone scenes, empty list creation, editing, search/filter/sort and both return paths.')


if __name__=='__main__':main()
