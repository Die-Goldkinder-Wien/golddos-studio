"""Use inline scene settings and the scene-owned switch list from either chapter."""
import json
import tempfile
from pathlib import Path

from browser import workspace
from driver import browser, js
from story import Editor, sample, write


scene='scene:morning'
other='scene:evening'
key='arrived'


def fixture(root):
    sample(root,use_external=False)
    m=json.loads((root/'manifest.json').read_text());defs=m['definitions']
    def doc(ref):return json.loads((root/defs[ref]).read_text())
    def put(ref,**props):
        kind,id=ref.split(':')
        write(root/defs.setdefault(ref,f'{kind}/{id}.json'),{'kind':kind,'id':id,**props})
    def call(id,**params):
        m['requires']['capabilities']['core:'+id]=1
        return {'type':'core:'+id,'params':params}
    def flag(id,value=True):return call(id,key=key,value=value)
    def run(ref):return call('run-event',event=ref)
    put('event:set-arrived',once=False,effects=[flag('set-local'),flag('set-flag',False)])
    put('event:entry',once=False,steps=[run('event:set-arrived')])
    put('event:foreign',once=False,effects=[flag('set-local',False)])
    first=doc(scene);actor=first['objects'][0]
    guard=call('all',conditions=[flag('flag'),flag('local',False)])
    first['objects']=[{**actor,'action':run('event:entry'),'visibleWhen':guard}]
    first['locals']={key:{'initial':False,'restore':'retain'}};write(root/defs[scene],first)
    put(other,title='title.shared',location=first['location'],
        locals={key:{'initial':True,'restore':'reset'},'foreign':{'initial':True,'restore':'retain'}},
        objects=[{**actor,'action':run('event:foreign'),'label':'foreign','when':flag('local')}])
    put('location:terrace',width=1240,height=560,background='asset:actor')
    ch=doc('chapter:intro');ch['scenes'].append(other);ch['flags'][key]=True;write(root/defs['chapter:intro'],ch)
    put('profile:return',scene=scene,chapter='chapter:return',flags={})
    put('chapter:return',title='return',entryProfile='profile:return',profiles=['profile:return'],
        entryScene=scene,scenes=[scene],flags={**ch['flags'],key:True})
    game=doc(m['entryGame']);game['chapters'].append('chapter:return');write(root/defs[m['entryGame']],game)
    for path in m['locales']['files'].values():
        write(root/path,{**json.loads((root/path).read_text()),'return':'Rückkehr','foreign':'Fremde Szene'})
    # Configured file order needn't match the default language.
    m['locales']['files']={'en':'en.json','de':'de.json'}
    write(root/'manifest.json',m)
    return doc


def main():
    with tempfile.TemporaryDirectory(prefix='studio-scene-settings-') as name,tempfile.TemporaryFile() as logs,browser() as cmd:
        tmp=Path(name);root=tmp/'working';doc=fixture(root);ed=Editor(cmd)
        settings='#sceneSettingsInspector';list_id='#sceneFlagsPage'
        original=doc(scene);foreign=doc(other);chapters=[doc(c) for c in ('chapter:intro','chapter:return')]
        def tab(id):ed.click(f'#sideScenes [data-scene-tab={id}]')
        def visible(selector):return js(cmd,"return !!document.querySelector(arguments[0])?.checkVisibility()",selector)
        def text(selector):return js(cmd,"return document.querySelector(arguments[0]).textContent",selector)
        def active():return js(cmd,"return document.querySelector('#sideScenes [aria-current=true]').dataset.sceneTab")
        def rows():return js(cmd,"return [...document.querySelectorAll('#sceneFlagsPage tr[data-value]')].map(tr=>[...tr.cells].map(td=>td.textContent))")
        def row(id):return f'{list_id} tr[data-value="{id}"]'
        def field(id):return js(cmd,"return document.querySelector(`#storyFields [name=${arguments[0]}]`).value",id)
        def modal():return js(cmd,"return document.querySelector('#storyDialog').open")
        def from_chapter(ref):
            ed.editor('chapters');ed.chapter(ref);ed.section('scenes')
            ed.click(f'#chapterDetail [data-scene="{scene}"] .chapter-link')
            assert active()=='settings' and visible(settings) and visible('#board')
            tab('flags')
        with workspace(root,tmp,logs) as url:
            cmd('/window/rect',{'width':1360,'height':900})
            cmd('/url',{'url':url});ed.idle();ed.editor('scenes')
            assert visible('#sceneOverview'),text('#validation')
            ed.scene(scene)
            assert active()=='settings' and visible(settings) and not modal()
            assert js(cmd,"return document.querySelector('#sceneSections button').dataset.sceneTab==='settings' && !document.querySelector('[data-scene-tab=canvas],#editThisScene')")
            assert js(cmd,"return [...document.querySelectorAll('#sceneSettingsInspector input')].map(e=>[e.lang,e.checkVisibility()])")==[
                ['de',False],['en',False]]
            name_toggle='#sceneNameSettings > summary';place_toggle='#sceneLocationSettings > summary'
            assert text(f'{settings} h2')=='Einstellungen'
            assert [text(name_toggle),text(place_toggle)]==['Szenenname','Schauplatz']
            assert not visible('#sceneLocation')
            ed.click(place_toggle)
            assert not visible(f'{settings} input[lang=de]') and visible('#sceneLocation')
            ed.click(name_toggle);ed.click(place_toggle)
            assert visible(f'{settings} input[lang=de]') and not visible('#sceneLocation')
            ed.click(place_toggle)
            translations='#sceneNameSettings details > summary'
            assert text(translations)=='Übersetzungen'
            ed.click(translations)
            js(cmd,"""for(const [tag,value] of Object.entries({de:'Ankunftshof',en:'Arrival courtyard'})){
                const e=document.querySelector(`#sceneSettingsInspector input[lang=${tag}]`);e.value=value;e.dispatchEvent(new Event('input'));
            }""")
            ed.click('#sceneLocation option[value="location:terrace"]')
            assert visible('#board') and text('#boardSize')=='1240 × 560' and doc(scene)==original
            ed.click(place_toggle)
            ed.click('#save')
            assert not visible('#sceneLocation') and visible(f'{settings} input[lang=en]')
            new_scene=doc(scene);assert new_scene=={**original,'title':new_scene['title'],'location':'location:terrace'}
            assert doc(other)==foreign and text('#pageTitle')=='Ankunftshof'
            for tag,title in [('de','Ankunftshof'),('en','Arrival courtyard')]:
                words=json.loads((root/f'{tag}.json').read_text())
                assert words[new_scene['title']]==title and words[original['title']]=='Hof'

            tab('flags');assert active()=='flags' and visible(list_id) and not visible('#inspector') and not visible('#board')
            assert js(cmd,"return [...document.querySelectorAll('#sceneFlagsPage th')].map(th=>th.textContent)")==[
                'Kennung','Anfangswert','Bei der Rückkehr','Verwendung']
            assert rows()==[[key,'Aus','Wert beibehalten','2 Fundstellen']]
            ed.click(row(key)+' .chapter-link')
            assert field('key')==key and js(cmd,"return document.querySelector('#storyFields [name=key]').readOnly")
            ed.fields(restore='reset');ed.click('#storyCancel')
            assert rows()[0][2]=='Wert beibehalten' and doc(scene)==new_scene
            ed.click(row(key)+' .chapter-link');ed.fields(restore='reset');ed.save()
            assert rows()[0][2]=='Auf Anfangswert setzen' and doc(scene)['locals'][key]=={'initial':False,'restore':'reset'}
            ed.click(f'{list_id} .value-heading button')
            ed.fields(key=key);ed.click('#storySubmit')
            assert modal() and 'bereits' in text('#storyError')
            ed.fields(key='reserve',initial='true',restore='retain');ed.save()
            expected=[[key,'Aus','Auf Anfangswert setzen','2 Fundstellen'],['reserve','Ein','Wert beibehalten','Keine Verwendung']]
            cmd('/refresh',{});ed.idle();assert rows()==expected
            tab('settings')
            assert js(cmd,"return Object.fromEntries([...document.querySelectorAll('#sceneSettingsInspector input')].map(e=>[e.lang,e.value]))")=={
                'de':'Ankunftshof','en':'Arrival courtyard'}
            assert js(cmd,"return document.querySelector('#sceneLocation').value")=='location:terrace'
            tab('flags');ed.click(row(key)+' .chapter-disclosure');expanded=cmd('/url')
            links=js(cmd,"return [...document.querySelectorAll('#sceneFlagsPage .value-uses button')].map(b=>b.textContent)")
            assert len(links)==2 and 'Set Arrived' in links[0] and 'Fremde Szene' not in ' '.join(links),links
            ed.click('#sceneFlagsPage .value-uses li button')
            assert modal() and field('type')=='core:set-local' and field('key')==key
            ed.click('#storyCancel');ed.click('#backContext');assert cmd('/url')==expanded
            ed.click('#sceneFlagsPage .value-uses ul:last-child li button')
            assert modal() and field('type')=='core:local' and field('key')==key
            assert js(cmd,"return [...document.querySelectorAll('#storyFields datalist option')].map(o=>o.value)")==[key,'reserve']
            ed.click('#storyCancel');ed.click('#toSceneOverview');assert cmd('/url')==expanded
            for ref in ('chapter:intro','chapter:return'):
                from_chapter(ref);assert rows()==expected
            ed.click(row(key)+' .chapter-link');ed.click('#storyFields [name=remove]');ed.click('#storySubmit')
            assert modal() and 'wird verwendet' in text('#storyError')
            ed.click('#storyCancel')
            ed.click(row('reserve')+' .chapter-link');ed.click('#storyFields [name=remove]');ed.save()
            assert rows()==expected[:1] and list(doc(scene)['locals'])==[key]
            assert [doc(c) for c in ('chapter:intro','chapter:return')]==chapters and doc(other)==foreign
            print('PASS: inline settings, shared header Save, scoped scene flags, dialog save/cancel and source links.')


if __name__=='__main__':main()
