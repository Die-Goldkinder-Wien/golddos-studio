"""Assign slots, edit chapter inventory rules, then use one recipe both ways in the real game menu."""
import json
import tempfile
from pathlib import Path

from browser import workspace
from chapter_detail import read
from driver import browser, js
from story import Editor, sample, write


chapter,regular,trial='chapter:yard','profile:regular','profile:trial'


def project(root):
    sample(root,use_external=False)
    m=read(root/'manifest.json');defs=m['definitions']
    def doc(ref):return read(root/defs[ref])
    def put(ref,**fields):
        kind,key=ref.split(':');path=defs.setdefault(ref,f'work/{kind}-{key}.json')
        write(root/path,{'kind':kind,'id':key,**fields})
    for key in ('lamp','cell','old-cell'):
        put('item:'+key,name='name.'+key,description='desc.'+key,**({'states':['empty','ready'],'limit':2} if key=='lamp' else {}))
    put('scene:bench',title='yard',location='location:morning',objects=[])
    put(regular,scene='scene:bench',chapter=chapter,flags={})
    put(trial,scene='scene:bench',chapter=chapter,flags={'testing':True},items=[{'slot':'work-light'}])
    put('event:connect',once=False,effects=[{'type':'core:item-state','params':{'slot':'work-light','state':'ready'}}])
    put(chapter,title='yard',scenes=['scene:bench'],entryScene='scene:bench',profiles=[regular,trial],entryProfile=regular,
        flags={'arrival-title':True,'testing':False},inventory={'player':'pocket','owners':{'pocket':{}},
        'slots':{'work-light':'item:lamp','reserve-light':'item:lamp'},'recipes':[{'a':'reserve-light','b':'reserve-light',
        'label':'spares','action':{'type':'core:feedback','params':{'text':'sissi.first'}}}]})
    game=doc(m['entryGame']);game['chapters'].append(chapter);game['sharedItems']={'cell':'item:old-cell'}
    write(root/defs[m['entryGame']],game);m['requires']['capabilities']['core:item-state']=1;write(root/'manifest.json',m)
    for path in m['locales']['files'].values():
        write(root/path,{**read(root/path),'yard':'Werft','spares':'Ersatz vergleichen','name.lamp':'Arbeitslampe','desc.lamp':'Lampe für die Werkbank.',
            'name.cell':'Akkuzelle','desc.cell':'Geladene Zelle.','name.old-cell':'Reisezelle','desc.old-cell':'Für unterwegs.'})
    return doc


def main():
    with tempfile.TemporaryDirectory(prefix='studio-chapter-inventory-') as name,tempfile.TemporaryFile() as logs,browser() as cmd:
        tmp=Path(name);root=tmp/'working';doc=project(root);ed=Editor(cmd)
        def tab(key):ed.click(f'#chapterDetail [data-inventory-tab={key}]')
        def active(key):ed.wait(f"document.querySelector('.inventory-tabs [aria-current=page]')?.dataset.inventoryTab==='{key}' && document.querySelector('#appframe').getAttribute('aria-busy')==='false'")
        def text(selector):return js(cmd,'return document.querySelector(arguments[0]).innerText',selector)
        def set_value(selector,value):js(cmd,"const e=document.querySelector(arguments[0]);e.value=arguments[1];e.dispatchEvent(new Event('change',{bubbles:true}))",selector,value)
        def inventory_chapters():
            return js(cmd,"return Object.fromEntries([...document.querySelectorAll('.object-table tbody tr')].map(tr=>[tr.cells[0].textContent,tr.cells[1].textContent]))")
        def inspection():
            js(cmd,"document.querySelector('#inspectPreview').click()");ed.idle()
            return json.loads(js(cmd,"return document.querySelector('#inspection').textContent"))
        def play(first,partner):
            editor=cmd('/window');ed.click('#testProfile')
            start=inspection()
            assert start['context']=={'chapter':chapter,'profile':trial,'scene':'scene:bench'}
            assert [(i['slot'],i['owner'],i.get('state')) for i in start['inventory']]==[('work-light','locker','empty'),('cell-2','locker',None)]
            [engine]=[h for h in cmd('/window/handles') if h!=editor];cmd('/window',{'handle':engine})
            def press(selector):
                button=cmd('/element',{'using':'css selector','value':selector})['element-6066-11e4-a52e-4f735466cecf']
                cmd('/element/'+button+'/click',{})
            press('[data-ui=menu-toggle]')
            for id in ('inventory',first,'combine'):press(f'dialog[open] button[data-id="{id}"]')
            recipe='dialog[data-page=combine] button[data-id="recipe/1"]'
            assert text(recipe)==f'{partner} · Zelle einsetzen'
            press(recipe);ed.wait("!document.querySelector('dialog[open]') && document.querySelector('[data-ui=scene]').dataset.busy==='false'")
            cmd('/window',{'handle':editor});result=inspection()
            assert {i['slot']:(i['count'],i.get('state')) for i in result['inventory']}=={'work-light':(1,'ready'),'cell-2':(1,None)}
            cmd('/window',{'handle':engine});cmd('/window',None,'DELETE');cmd('/window',{'handle':editor})

        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.idle();ed.editor('objects')
            rows=inventory_chapters()
            assert rows['Arbeitslampe']=='Werft' and rows['Akkuzelle']=='—' and set(rows['Reisezelle'].split(', '))=={'Hof','Werft'}
            set_value('#storyRecord select','chapter:intro')
            assert list(inventory_chapters())==['Reisezelle']
            set_value('#storyRecord select','-')
            assert list(inventory_chapters())==['Akkuzelle']
            ed.editor('chapters');ed.chapter(chapter);ed.section('inventory');active('items')
            items_url=cmd('/url');before=doc(chapter);profiles=[doc(regular),doc(trial)];first=doc('chapter:intro')
            assert js(cmd,"return document.querySelector('#chapterSections [aria-current=true]').dataset.section")=='inventory'
            assert js(cmd,"return [...document.querySelectorAll('.inventory-tabs button')].map(b=>b.textContent)")==['Gegenstände','Besitzer','Kombinationen']
            for slot in ('work-light','reserve-light'):
                assert slot in text(f'tr[data-slot="{slot}"] small') and text(f'tr[data-slot="{slot}"] td:last-child')=='Lampe für die Werkbank.'
            assert 'Kapitelübergreifend' in text('tr[data-slot=cell]')
            ed.button('Gegenstand zuordnen');assert js(cmd,"return [...document.querySelector('#storyFields [name=item]').options].map(o=>o.value)")==['item:cell']
            ed.save();active('items')
            assert doc(chapter)=={**before,'inventory':{**before['inventory'],'slots':{**before['inventory']['slots'],'cell-2':'item:cell'}}}
            assert profiles==[doc(regular),doc(trial)]
            ed.click('tr[data-slot="cell-2"] .chapter-link')
            assert text('#storyKinds [aria-current=page]')=='Inventargegenstände'
            ed.button('Inventargegenstand bearbeiten')
            ed.fields(**{'description.de':'Eine volle Akkuzelle.'});ed.save()
            ed.click('#backContext');active('items');assert cmd('/url')==items_url and 'Eine volle Akkuzelle.' in text('tr[data-slot="cell-2"]')

            tab('owners');ed.button('Besitzer anlegen');ed.fields(owner='locker',capacity='3');ed.save()
            def owner():ed.click('tr[data-owner=locker] .chapter-link')
            assert doc(chapter)['inventory']['player']=='pocket'
            owner();ed.fields(capacity='');ed.click('#storyFields [name=player]');ed.save()
            assert doc(chapter)['inventory']['owners']['locker']=={} and 'Unbegrenzt' in text('tr[data-owner=locker]')
            owner();ed.fields(capacity='2');ed.save()
            cmd('/refresh',{});active('owners')
            assert text('tr[data-owner=locker] td:last-child')=='Ja' and doc(chapter)['inventory']['owners']=={'pocket':{},'locker':{'capacity':2}}
            tab('recipes');cmd('/back',{});active('owners');cmd('/forward',{});active('recipes')
            ed.button('Kombination anlegen')
            assert js(cmd,"return [...document.querySelector('#storyFields [name=a]').options].map(o=>o.value)")==['work-light','reserve-light','cell-2']
            ed.fields(a='cell-2',b='work-light',**{'recipeLabel.de':'Zelle einsetzen','recipeLabel.en':'Fit the cell'})
            set_value('#storyFields > fieldset [name=type]','core:run-event');ed.fields(event='event:connect');ed.save()
            old,r=doc(chapter)['inventory']['recipes']
            assert old==before['inventory']['recipes'][0] and 'when' not in r and r['action']=={'type':'core:run-event','params':{'event':'event:connect'}}
            ed.click('tr[data-recipe="1"] .chapter-link')
            when='#storyFields details:has(> label > select[name=type])'
            ed.click(when+' summary');set_value(when+' [name=type]','core:flag')
            ed.fields(key='testing',value='true');ed.save()
            cmd('/refresh',{});active('recipes')
            stored=doc(chapter)['inventory']['recipes']
            assert stored==[old,{**r,'when':{'type':'core:flag','params':{'key':'testing','value':True}}}]
            assert (r['a'],r['b'])==('cell-2','work-light') and read(root/'en.json')[r['label']]=='Fit the cell'
            assert profiles==[doc(regular),doc(trial)] and doc('chapter:intro')==first
            ed.click('#uiLanguage summary');ed.click('#uiLanguage button[value=en]')
            assert text('.inventory-tabs [aria-current=page]')=='Combinations' and 'Zelle einsetzen' in text('tr[data-recipe="1"]')
            ed.click('#uiLanguage summary');ed.click('#uiLanguage button[value=de]')

            ed.section('profiles');ed.click(f'[data-profile="{trial}"] .chapter-link');ed.click('[data-profile-tab=inventory]')
            ed.button('Gegenstand mitgeben');set_value('#chapterDetail fieldset:last-child [name=slot]','cell-2');ed.click('#save')
            assert doc(trial)['items']==[{'slot':'work-light'},{'slot':'cell-2'}] and doc(regular)==profiles[0]
            play('cell-2','Arbeitslampe');play('work-light','Akkuzelle')
            assert doc(chapter)['entryProfile']==regular and doc(chapter)['inventory']['recipes']==stored
            print('PASS: chapter item assignment without supply, stable duplicate and shared slots, editor return, owner capacities/player, and a saved conditional recipe played in both orders.')


if __name__=='__main__':main()
