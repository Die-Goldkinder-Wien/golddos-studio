"""A shared courtyard and two different visits, authored in Studio and played in the real Engine."""
import json
import os
import shutil
import tempfile
from pathlib import Path
from urllib.parse import urlencode, urljoin

from browser import workspace
from driver import browser, js


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False))


def sample(root, *, use_external=True):
    # Optional: run the same journey on a disposable copy of the real WL intro.
    if use_external and (source := os.environ.get('STUDIO_WL_SAMPLE')):
        shutil.copytree(source, root, ignore=shutil.ignore_patterns('.git'))
        return
    defs = {
        'game:sample': {'chapters':['chapter:intro'], 'entryChapter':'chapter:intro',
                        'hud':{'components':{'title':{'visibleWhen':{'type':'core:flag','params':{'key':'arrival-title','value':True}}}}}},
        'chapter:intro': {'title':'title.shared','entryScene':'scene:morning','scenes':['scene:morning'],
                          'entryProfile':'profile:morning','profiles':['profile:morning'],'flags':{'arrival-title':True}},
        'profile:morning': {'chapter':'chapter:intro','scene':'scene:morning','flags':{}},
        'location:morning': {'width':1000,'height':500,'background':'asset:room'},
        'scene:morning': {'title':'title.shared','location':'location:morning','objects':[
            {'id':'sissi','x':500,'y':380,'width':75,'height':120,'layer':2,'asset':'asset:actor','label':'sissi.label',
             'action':{'type':'core:feedback','params':{'text':'sissi.first'}}}]}
    }
    manifest = {'packageId':'court-test','packageVersion':'1.0.0','revision':'working-1','schemaSet':'1.9.0',
                'requires':{'major':1,'minMinor':9,'capabilities':{'core:feedback':1,'core:flag':1}},
                'entryGame':'game:sample','assetRegistry':'assets/registry.json','definitions':{},
                'locales':{'default':'de','required':['de','en'],'files':{'de':'de.json','en':'en.json'}}}
    for ref, fields in defs.items():
        kind, ident = ref.split(':')
        path = f'{kind}/{ident}.json'
        manifest['definitions'][ref] = path
        write(root/path, {'kind':kind, 'id':ident, **fields})
    write(root/'manifest.json', manifest)
    write(root/'assets/registry.json', {ref:{'category':'image','variants':[{'path':f'assets/{file}'}]}
                                        for ref,file in [('asset:room','room.svg'),('asset:actor','switch.svg')]})
    for file,width,height in [('room.svg',1000,500),('switch.svg',75,120)]:
        (root/'assets'/file).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}"><rect width="100%" height="100%" fill="gold"/></svg>')
    for tag in ('de','en'):
        write(root/f'{tag}.json', {'title.shared':'Hof','sissi.label':'Sissi ansehen','sissi.first':'Ankunft.','engine.completed':'Fertig'})


class Editor:
    def __init__(self, cmd):
        self.cmd = cmd

    def wait(self, condition):
        js(self.cmd, 'const until=Date.now()+15000;while(!('+condition+')){if(Date.now()>until)throw Error(document.body.innerText);await new Promise(r=>setTimeout(r,40));}')

    def idle(self):
        self.wait("document.querySelector('#appframe').getAttribute('aria-busy')==='false'")

    def click(self, selector):
        js(self.cmd,"document.querySelector(arguments[0]).scrollIntoView({block:'center',inline:'nearest'})",selector)
        element=self.cmd('/element', {'using':'css selector','value':selector})['element-6066-11e4-a52e-4f735466cecf']
        self.cmd('/element/'+element+'/click', {})
        self.idle()

    def button(self, text):
        js(self.cmd, """const host=document.querySelector(document.querySelector('#chapterDetail').getClientRects().length?'#chapterDetail':'#storyRecord');
            const b=[...host.querySelectorAll('button')].find(el=>el.textContent===arguments[0]);
            if(!b)throw Error('Missing button: '+arguments[0]);b.click();""", text)
        self.idle()

    def editor(self, view):
        self.click('#editorPicker summary')
        self.click(f'#editorChoices [data-editor="{view}"]')

    def chapter(self, ref):
        self.click(f'#chapterRows [data-ref="{ref}"] .chapter-link')

    def scene(self, ref):
        self.click(f'#sceneTable [data-scene="{ref}"] .chapter-link')

    def section(self, key):
        self.click(f'#sideChapter [data-section="{key}"]')

    def regular(self, ref):
        self.click(f'#chapterDetail [data-profile="{ref}"] input[type=radio]')
        self.click('#save')

    def detail_fields(self, **values):
        js(self.cmd, """for(const [k,v] of Object.entries(arguments[0])){
            const el=document.querySelector('#chapterDetail [name="'+k+'"]');
            el.value=v;el.dispatchEvent(new Event(el.matches('select')?'change':'input',{bubbles:true}));
        }""", values)

    def fields(self, **values):
        js(self.cmd, """for(const [k,v] of Object.entries(arguments[0])){
            const el=document.querySelector('#storyFields [name="'+k+'"]');
            if(!el)throw Error('Missing field: '+k);el.value=v;el.dispatchEvent(new Event('change'));
        }""", values)

    def save(self):
        self.click('#storySubmit')
        error=js(self.cmd,"return document.querySelector('#storyDialog').open&&document.querySelector('#storyError').textContent")
        assert not error,error
        self.wait("!document.querySelector('#storyDialog').open")


def main():
    with tempfile.TemporaryDirectory(prefix='studio-chapters-') as td, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp=Path(td); root=tmp/'source'; sample(root)
        def manifest(): return json.loads((root/'manifest.json').read_text())
        def doc(ref): return json.loads((root/manifest()['definitions'][ref]).read_text())
        intro=doc('scene:morning')
        original=next(o for o in intro['objects'] if o['id']=='sissi')
        locale=json.loads((root/manifest()['locales']['files']['de']).read_text())
        arrival=locale[original['action']['params']['text']]
        scene_title=locale[intro['title']]
        ed=Editor(cmd)
        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url})
            ed.idle();ed.editor('scenes');ed.scene('scene:morning')
            ed.click('#sideScenes [data-scene-tab=objects]')
            ed.click('#board [data-object=sissi]');ed.click('#promoteObject');ed.save()
            stored=next(o for o in doc('scene:morning')['objects'] if o['id']=='sissi')
            ref=stored['entity']
            resolved={**doc(ref)['template'],**stored};del resolved['entity']
            assert resolved==original, 'Promotion changed the original appearance'
            ed.editor('chapters');ed.click('#createChapter')
            ed.fields(**{'chapterName.de':'Rückkehr','chapterName.en':'Return','sceneName.de':'Am Tor','sceneName.en':'At the gate'})
            ed.save()
            target=json.loads(js(cmd,"return document.querySelector('#profile').value"))
            chapter,scene=target['chapter'],target['scene']
            assert doc(scene)['location']==intro['location'] and doc(target['profile'])['chapter']==chapter
            ed.editor('figures');ed.click('.figure-table tbody button');ed.click('[data-section=appearances]')
            ed.button('In Szene platzieren');ed.fields(figure=ref);ed.save()
            ed.click('#appearanceAction')
            ed.fields(**{'mode':'new','line.de':'Wir treffen uns am Tor.\nBis morgen!','line.en':'Meet me at the gate.\nUntil tomorrow!',
                         'actionLabel.de':'Am Tor sprechen','actionLabel.en':'Talk at the gate'})
            ed.save()
            obj=doc(scene)['objects'][0];assert obj['entity']==ref and obj['action']['type']=='core:dialogue'
            assert obj['label']!=doc(ref)['template']['label'] and doc('scene:morning')['objects'][0]['label']==original['label']
            assert 'core:dialogue' in manifest()['requires']['capabilities'] and obj['action']!=stored['action']
            print('PASS: existing appearance promoted without changing its behaviour; second chapter/scene/profile and independent dialogue saved.')

            # Create an independent location, switch only this visit to it and back.
            ed.editor('places');ed.click('.place-table tbody .chapter-link');ed.button('Schauplatz bearbeiten')
            ed.fields(placeName='Werkstättenhof');ed.save()
            assert json.loads((root/'_studio/story-names.json').read_text())['names'][intro['location']]=='Werkstättenhof'
            uses=js(cmd,"return document.querySelector('#storyRecord').innerText")
            assert scene_title in uses and 'Am Tor' in uses,uses
            ed.click('#newStoryItem');ed.fields(placeName='Depot',width='800',height='400');ed.save()
            assert doc('location:depot')['width']==800
            ed.editor('places')
            assert js(cmd,"return document.querySelector('#pageTitle').textContent")=='Schauplatzübersicht'
            assert js(cmd,"const lead=document.querySelector('#storyLead');return lead.hidden && !lead.textContent")
            js(cmd,"const q=document.querySelector('#storyRecord input[type=search]');q.value='DEP';q.dispatchEvent(new Event('input'))")
            ed.click('.place-table th:first-child button')
            overview=cmd('/url')
            assert js(cmd,"return [...document.querySelectorAll('.place-table tbody button')].map(b=>b.textContent)")==['Depot']
            ed.click('.place-table tbody button');cmd('/refresh',{});ed.idle();ed.click('#toLibraryOverview')
            assert cmd('/url')==overview and js(cmd,"return document.querySelector('#storyRecord input').value")=='DEP'
            ed.editor('figures');ed.click('#newStoryItem')
            ed.fields(figureName='Kollegin',width='55',height='110');ed.save()
            ed.button('Vorlage bearbeiten');ed.fields(height='125');ed.save()
            assert doc('entity:kollegin')['template']['height']==125
            ed.editor('chapters');ed.chapter(chapter);ed.section('scenes')
            ed.click(f'tr[data-scene="{scene}"] .chapter-link')
            ed.click('#sceneLocationSettings > summary')
            ed.click('#sceneLocation option[value="location:depot"]');ed.click('#save')
            assert doc(scene)['location']=='location:depot' and doc('scene:morning')['location']==intro['location']
            ed.click(f'#sceneLocation option[value="{intro["location"]}"]');ed.click('#save')

            ed.editor('chapters');ed.chapter('chapter:intro');ed.section('scenes')
            ed.button('Szene zuordnen');ed.fields(existing=scene);ed.save()
            assert set(doc('chapter:intro')['scenes'])=={'scene:morning',scene}
            assert 'Auch in:' in js(cmd,"return document.querySelector('#chapterDetail').innerText")
            old_start=doc('chapter:intro')['entryProfile']
            ed.section('profiles');ed.button('Startsituation anlegen');ed.detail_fields(profileName='Zweiter Einstieg',startScene=scene);ed.click('#save')
            assert doc('chapter:intro')['entryProfile']==old_start
            ed.click('#toProfiles');ed.regular(doc('chapter:intro')['profiles'][-1])
            assert doc(doc('chapter:intro')['entryProfile'])['scene']==scene
            ed.regular(old_start)
            assert doc('chapter:intro')['entryProfile']==old_start
            ed.section('scenes');ed.click(f'tr[data-scene="{scene}"] td:last-child button');ed.save()
            assert doc('chapter:intro')['scenes']==['scene:morning'] and doc(chapter)['scenes']==[scene]
            assert doc(doc('chapter:intro')['entryProfile'])['scene']=='scene:morning'

            # A colleague saves after a form opened. Keep that content and the typed form;
            # don't leave behind any of the new dependent files.
            ed.editor('scenes');ed.click('#createScene');ed.fields(**{'sceneName.de':'Staler Entwurf'})
            before=set(root.rglob('*.json'))
            game=root/manifest()['definitions'][manifest()['entryGame']]
            external=game.read_bytes()+b'\n';game.write_bytes(external)
            ed.click('#storySubmit')
            assert js(cmd,"return document.querySelector('#storyDialog').open && document.querySelector('#storyError').textContent.includes('geändert')")
            assert game.read_bytes()==external and set(root.rglob('*.json'))==before
            ed.click('#storyCancel')
            print('PASS: shared place usage, scene assignment/removal and stale multi-file form without partial writes.')

            cmd('/url',{'url':url})
            ed.idle()
            exported=js(cmd,"const w=await import('./workflow.js');return await w.exportSaved(await w.inspect(),'story-check');")
            assert set(exported['verifiedLanguages'])=={'de','en'} and not (Path(exported['destination'])/'_studio').exists()
            release=urljoin(cmd('/url'),exported['preview'])
            for ch,sc,tag in [(chapter,scene,'en'),('chapter:intro','scene:morning','de')]:
                cmd('/url',{'url':release+'?'+urlencode({'chapter':ch,'lang':tag})})
                ed.wait(f"""document.querySelector('[data-id="{sc}"] canvas')""")
                js(cmd,"""const end=Date.now()+18000,btn=()=>document.querySelector('button[data-id=sissi]');
                    while(!btn() || btn().disabled || document.querySelector('[data-busy=true]')){if(Date.now()>end)throw Error(document.body.innerText);await new Promise(r=>setTimeout(r,50));}btn().click();""")
                if ch==chapter:
                    ed.wait("document.querySelector('[data-ui=line]')?.textContent==='Meet me at the gate.'")
                    js(cmd,"document.querySelector('dialog[open] [data-id=next]').click()")
                    ed.wait("document.querySelector('[data-ui=line]')?.textContent==='Until tomorrow!'")
                else:
                    ed.wait("document.querySelector('[data-ui=status]')?.textContent==="+json.dumps(arrival))
            print('PASS: production game plays the return dialogue in English and the original encounter in German.')


if __name__=='__main__': main()
