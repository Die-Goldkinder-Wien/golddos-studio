"""Author a pickup, a speaking character, a branching dialogue and a puzzle across editors."""
import json
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urljoin, urlsplit
from browser import workspace
from driver import browser, js
from story import Editor, sample


def main():
    with tempfile.TemporaryDirectory(prefix='studio-editors-') as td, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp=Path(td); root=tmp/'sample'; sample(root)
        def doc(ref):
            manifest=json.loads((root/'manifest.json').read_text())
            return json.loads((root/manifest['definitions'][ref]).read_text())
        ed=Editor(cmd)
        def fields(**values): ed.fields(**values)
        def kind(name): ed.click(f'#storyKinds [data-kind="{name}"]')
        def current(): return js(cmd,"return document.querySelector('#editorChoices [aria-current=page]')?.dataset.editor")
        object_lists={
            'item':('Inventargegenstände','Inventargegenstand anlegen'),
            'entity':('Szenengegenstände','Szenengegenstand anlegen')}
        dialogue_lists={
            'dialogue':('Dialoge','Dialog anlegen'),
            'speaker':('Sprechrollen','Neue Sprechrolle anlegen')}
        interaction_lists={
            'event':('Ereignisse','Ereignis anlegen'),
            'puzzle':('Rätsel','Rätsel anlegen'),
            'view':('Detailansichten','Detailansicht anlegen')}
        def list_nav(lists,active):
            assert js(cmd,"""return [...document.querySelectorAll('#sideStory button')].filter(b=>b.checkVisibility()).map(b=>[
              b.dataset.kind,b.textContent,b.getAttribute('aria-current')
            ])""")==[[kind,title,'page' if active==kind else 'false'] for kind,(title,_) in lists.items()]
            assert js(cmd,"""const boxes=[...document.querySelectorAll('#storyKinds button')].map(b=>b.getBoundingClientRect());
              return boxes.every((b,i)=>!i || b.x===boxes[0].x && b.width===boxes[0].width && b.top>=boxes[i-1].bottom)
            """)
        def check_list(lists,active):
            list_nav(lists,active)
            title,add=lists[active]
            columns=['Name','Kapitel'] if active=='item' else ['Name','Szenen','Kapitel']
            assert js(cmd,"""return [document.querySelector('#pageTitle').textContent,document.querySelector('#newStoryItem').textContent,
              [...document.querySelectorAll('#storyRecord th')].map(th=>th.textContent),document.querySelector('#storyLead').hidden]
            """)==[title,add,columns,True]
            assert parse_qs(urlsplit(cmd('/url')).query)['kind']==[active]
        def list_rows():
            return {r[0]:r[1:] for r in js(cmd,"return [...document.querySelectorAll('#storyRecord tbody tr')].map(tr=>[...tr.cells].map(td=>td.textContent))")}
        def filter_list(query,chapter):
            js(cmd,"""const q=document.querySelector('#storyRecord input[type=search]'),ch=document.querySelector('#storyRecord select');
              q.value=arguments[0];ch.value=arguments[1];q.dispatchEvent(new Event('input'))
            """,query,chapter)
        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url}); ed.idle()
            assert current() is None and js(cmd,"return document.querySelectorAll('#editorChoices button').length")==11
            ed.click('#homeEditors [data-editor=tools]');assert current()=='tools'
            ed.editor('scenes');ed.scene('scene:morning')
            ed.click('#sideScenes [data-scene-tab=objects]')
            draft=js(cmd,"const e=document.querySelector('#editor');e.value+='\\n';e.dispatchEvent(new Event('input'));return e.value")
            ed.editor('objects')
            assert current()=='scenes' and js(cmd,"return document.querySelector('#editor').value")==draft
            ed.click('.menus details:nth-child(2) summary');ed.click('#undoEdit')
            ed.editor('media');ed.click('#mediaClips');ed.click('#newStoryItem')
            fields(name='Winken',frameDuration='120');ed.save()
            assert doc('animation:winken')['frames'][0]['ms']==120 and current()=='media'
            ed.editor('figures');ed.click('#newStoryItem')
            fields(figureName='Mira',stateName='Winken')
            js(cmd,"const b=[...document.querySelectorAll('#storyFields button')].find(e=>e.textContent===arguments[0]);if(!b)throw Error('Missing button');b.click()", 'Zustand hinzufügen')
            ed.save();ed.click('[data-section=profile]');ed.button('Steckbrief bearbeiten')
            fields(personality='Geduldig',motivation='Die Tür öffnen',voice='Stellt Gegenfragen');ed.save()
            ed.click('[data-section=role]');ed.button('Sprechrolle zuordnen');fields(speaker='new')
            fields(**{'roleName.de':'Mira','roleName.en':'Mira','speaking':'winken'});ed.save()
            assert doc('entity:mira')['template']['sprite']['speaker']=='speaker:mira'
            assert json.loads((root/'_studio/story-names.json').read_text())['characters']['entity:mira']['personality']=='Geduldig'

            ed.editor('dialogues');check_list(dialogue_lists,'dialogue')
            assert 'Mira' not in list_rows()
            kind('speaker');check_list(dialogue_lists,'speaker')
            ed.click('#newStoryItem')
            fields(**{'roleName.de':'Stimme aus dem Off','roleName.en':'Voice off screen'});ed.save()
            assert doc('speaker:stimme-aus-dem-off')['kind']=='speaker'
            list_nav(dialogue_lists,'speaker')
            kind('dialogue');ed.click('#newStoryItem')
            fields(**{'name':'Am Fenster','speaker':'speaker:mira','line.de':'Wer ist da?','line.en':'Who is there?'});ed.save()
            ed.button('Antwort hinzufügen')
            fields(**{'reply.de':'Nur ich.','reply.en':'Just me.','line.de':'Komm herein.','line.en':'Come in.'});ed.save()
            d=doc('dialogue:am-fenster');choice=d['nodes'][d['entry']]['choices'][0]
            assert d['nodes'][choice['next']]['speaker']=='speaker:mira'
            ed.editor('figures')
            js(cmd,"const q=document.querySelector('#storyRecord input[type=search]');q.value='mira';q.dispatchEvent(new Event('input'))")
            ed.click('.figure-table th:first-child button');overview=cmd('/url')
            ed.click('.figure-table tbody button');ed.click('#toLibraryOverview');assert cmd('/url')==overview
            ed.click('.figure-table tbody button');ed.click('[data-section=appearances]');ed.button('Dialog öffnen')
            assert current()=='dialogues' and js(cmd,"return document.querySelector('[name=currentLine]').value")==d['entry']
            ed.click('#backContext');assert current()=='figures'

            ed.editor('objects');check_list(object_lists,'item')
            ed.click('#newStoryItem')
            fields(**{'name.de':'Schlüssel','name.en':'Key','description.de':'Aus Messing','description.en':'Made of brass','states':'alt\npoliert'})
            ed.save();item='item:schlussel';assert doc(item)['states']==['alt','poliert']
            kind('entity');check_list(object_lists,'entity');assert 'Schlüssel' not in list_rows()
            ed.click('#newStoryItem')
            fields(**{'name':'Fundschlüssel','category':'collectible','label.de':'Aufheben','label.en':'Pick up',
                      'message.de':'Ein Schlüssel.','message.en':'A key.'});ed.save()
            ed.button('In Szene platzieren');ed.save();assert current()=='scenes'
            ed.click('#appearanceAction');fields(mode='pickup',item=item);ed.save()
            placed=next(o for o in doc('scene:morning')['objects'] if o.get('entity')=='entity:fundschlussel')
            pickup=doc(placed['action']['params']['event'])
            slot=pickup['effects'][0]['params']['slot']
            assert pickup['once'] and doc('chapter:intro')['inventory']['slots'][slot]==item
            ed.click('#openEncounter');assert current()=='interactions'
            list_nav(interaction_lists,'event');ed.click('#backContext')
            assert js(cmd,"return document.querySelector('#sceneObjects [aria-pressed=true]').dataset.object")==placed['id']

            ed.click('#editHit');fields(shape='rect',width='48',height='40');ed.save()
            hit=next(o for o in doc('scene:morning')['objects'] if o['id']==placed['id'])['region']
            assert (hit['width'],hit['height'])==(48,40)
            ed.editor('interactions');check_list(interaction_lists,'event')
            rect=cmd('/window/rect');cmd('/window/rect',{'width':600,'height':rect['height']})
            assert js(cmd,"return matchMedia('(max-width:41rem)').matches")
            list_nav(interaction_lists,'event')
            cmd('/window/rect',{'width':rect['width'],'height':rect['height']})
            ed.click('#newStoryItem')
            fields(name='Klopfen',**{'message.de':'Es klopft.','message.en':'Someone knocks.'});ed.save()
            assert doc('event:klopfen')['steps'][0]['type']=='core:feedback'
            list_nav(interaction_lists,'event')
            kind('view');check_list(interaction_lists,'view');assert 'Klopfen' not in list_rows()
            ed.click('#newStoryItem')
            fields(**{'name.de':'Notiz','name.en':'Note','pageText.de':'Hinter dem Fenster.','pageText.en':'Behind the window.'});ed.save()
            ed.button('Seite hinzufügen');fields(**{'pageText.de':'Die Rückseite','pageText.en':'The reverse'});ed.save()
            assert len(doc('view:notiz')['pages'])==2
            kind('puzzle');check_list(interaction_lists,'puzzle');assert 'Notiz' not in list_rows()
            ed.click('#newStoryItem')
            fields(**{'name.de':'Tür öffnen','name.en':'Open door','key':'arrival-title','incomplete.de':'Noch nicht.',
                      'incomplete.en':'Not yet.','message.de':'Offen!','message.en':'Open!'});ed.save()
            p=doc('puzzle:tur-offnen')
            assert p['when']=={'type':'core:flag','params':{'key':'arrival-title','value':True}}
            assert 'puzzle:tur-offnen' in doc('chapter:intro')['puzzles']
            kind('puzzle');filter_list('TÜR ÖFFNEN','chapter:intro')
            ed.click('.interaction-table th:last-child button');puzzle_url=cmd('/url')
            assert list(list_rows())==['Tür öffnen'] and list_rows()['Tür öffnen'][0]=='—'
            kind('view');filter_list('NOTIZ','-')
            ed.click('.interaction-table th:first-child button');details_url=cmd('/url')
            kind('puzzle')
            assert cmd('/url')==puzzle_url and list(list_rows())==['Tür öffnen']
            ed.click('.interaction-table tbody button');list_nav(interaction_lists,'puzzle');kind('puzzle')
            assert cmd('/url')==puzzle_url and list(list_rows())==['Tür öffnen']
            kind('view')
            assert cmd('/url')==details_url and list_rows()=={'Notiz':['—','—']}
            ed.editor('chapters');ed.chapter('chapter:intro');ed.section('goals');ed.button('Ziel anlegen')
            ed.detail_fields(**{'objective.de':'Brief finden','objective.en':'Find the letter','optional':'yes'});ed.click('#save')
            assert doc('chapter:intro')['objectives']['brief-finden']['optional']
            ed.editor('scenes');ed.scene('scene:morning');ed.click('#sideScenes [data-scene-tab=objects]')
            ed.click('#sceneObjects [data-object=sissi]')
            ed.click('#appearanceAction');fields(mode='existing',dialogue='dialogue:am-fenster');ed.save()
            ed.click('#openEncounter');assert current()=='dialogues'
            ed.editor('texts')
            ed.click('.text-row .text-origin');assert current()=='dialogues'
            ed.click('#backContext');assert current()=='texts'
            ed.editor('dialogues');check_list(dialogue_lists,'dialogue')
            rows=list_rows();usage=rows['Am Fenster']
            assert '—' not in usage and {'Mira','Stimme aus dem Off'}.isdisjoint(rows)
            filter_list('FENSTER','chapter:intro')
            ed.click('.dialogue-table th:nth-child(2) button');dialogue_url=cmd('/url')
            ed.click('.dialogue-table tbody button');list_nav(dialogue_lists,'dialogue')
            ed.button('Sprechrolle öffnen');list_nav(dialogue_lists,'speaker')
            assert parse_qs(urlsplit(cmd('/url')).query)['ref']==['speaker:mira']
            ed.click('#backContext');list_nav(dialogue_lists,'dialogue');kind('dialogue')
            assert cmd('/url')==dialogue_url and list(list_rows())==['Am Fenster']
            kind('speaker');check_list(dialogue_lists,'speaker')
            rows=list_rows()
            assert rows['Mira']==usage and rows['Stimme aus dem Off']==['—','—'] and 'Am Fenster' not in rows
            filter_list('OFF','-')
            ed.click('.dialogue-table th:first-child button');role_url=cmd('/url')
            kind('dialogue')
            assert cmd('/url')==dialogue_url and list(list_rows())==['Am Fenster']
            kind('speaker')
            assert cmd('/url')==role_url and list(list_rows())==['Stimme aus dem Off']
            ed.click('.dialogue-table tbody button');cmd('/refresh',{});ed.idle();list_nav(dialogue_lists,'speaker')
            kind('speaker')
            assert cmd('/url')==role_url and list(list_rows())==['Stimme aus dem Off']
            ed.editor('objects');check_list(object_lists,'item')
            rows=list_rows();assigned=rows['Schlüssel']
            assert assigned!=['—'] and 'Fundschlüssel' not in rows
            filter_list('SCHLÜSSEL','chapter:intro')
            ed.click('.object-table th:last-child button');inventory_url=cmd('/url')
            params=parse_qs(urlsplit(inventory_url).query)
            assert [params[k][0] for k in ('query','filter','sort')]==['SCHLÜSSEL','chapter:intro','+1']
            ed.click('.object-table tbody button');cmd('/refresh',{});ed.idle();list_nav(object_lists,'item')
            kind('item')
            assert cmd('/url')==inventory_url and list(list_rows())==['Schlüssel']
            kind('entity');check_list(object_lists,'entity')
            rows=list_rows()
            assert rows['Fundschlüssel'][0]!='—' and rows['Fundschlüssel'][1:]==assigned
            assert 'Schlüssel' not in rows and 'Mira' not in rows
            filter_list('FUND','chapter:intro')
            ed.click('.object-table th:nth-child(2) button');scene_objects_url=cmd('/url')
            ed.click('.object-table tbody button');list_nav(object_lists,'entity');kind('entity')
            assert cmd('/url')==scene_objects_url and list(list_rows())==['Fundschlüssel']
            kind('item')
            assert cmd('/url')==inventory_url and list(list_rows())==['Schlüssel']
            ed.editor('game-settings')
            assert current()=='game-settings'
            report=js(cmd,"const w=await import('./workflow.js');return await w.exportSaved(await w.inspect(),'editors');")
            assert set(report['verifiedLanguages'])=={'de','en'}
            assert not (Path(report['destination'])/'_studio').exists()
            release=urljoin(cmd('/url'),report['preview'])
            cmd('/url',{'url':release+'?chapter=chapter:intro&lang=en'})
            ed.wait("document.querySelector('button[data-id=sissi]') && !document.querySelector('button[data-id=sissi]').disabled")
            js(cmd,"document.querySelector('button[data-id=sissi]').click()")
            ed.wait("document.querySelector('[data-ui=line]')?.textContent==='Who is there?'")
            js(cmd,"[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Just me.').click()")
            ed.wait("document.querySelector('[data-ui=line]')?.textContent==='Come in.'")
            print('PASS: eleven editors; character design, timed animation, inventory pickup, hit area, objectives, puzzle, detail pages, contextual return and English dialogue branch in the exported game.')


if __name__=='__main__':main()
