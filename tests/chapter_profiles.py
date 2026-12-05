"""Author and play two distinct profiles of chapter two, in the same scene."""
import json
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from browser import workspace
from chapter_detail import fixture, read
from driver import browser, js
from story import Editor, write


chapter,plain,away='chapter:port','profile:dock','profile:walk'
dock,walk='scene:dock','scene:walk'


def project(root):
    m=fixture(root,['pl'],second=True);defs=m['definitions']
    defs['item:key']='items/key.json'
    write(root/defs['item:key'],{'kind':'item','id':'key','name':'key.name','description':'sissi.first','limit':3})
    words=root/m['locales']['files']['pl']
    write(words,{**read(words),'key.name':'Klucz','permit.label':'Zezwolenie','reward.label':'Odznaka'})
    ch=read(root/defs[chapter]);ch['inventory']['owners']['porter']={}
    ch['inventory']['slots']['pier-key']='item:key'
    ch.update(objectives={'permit':{'label':'permit.label'}},completion={'mode':'automatic','rewards':{'badge':'reward.label'}})
    write(root/defs[chapter],ch)
    for ref,point in [(dock,'gangway'),(walk,'bridge')]:
        path=root/defs[ref];write(path,{**read(path),'entries':{point:{}}})
    write(root/'manifest.json',m)
    return lambda ref:read(root/read(root/'manifest.json')['definitions'][ref])


def main():
    with tempfile.TemporaryDirectory(prefix='studio-chapter-profiles-') as name,tempfile.TemporaryFile() as logs,browser() as cmd:
        tmp=Path(name);root=tmp/'working';doc=project(root);ed=Editor(cmd)
        row=lambda ref:f'#chapterDetail tr[data-profile="{ref}"]'
        tab=lambda key:ed.click(f'#profileSections [data-profile-tab={key}]')
        text=lambda selector:js(cmd,'return document.querySelector(arguments[0]).innerText',selector)
        def options(field):return js(cmd,"return [...document.querySelector('#chapterDetail [name='+arguments[0]+']').options].map(o=>o.value)",field)
        def route():return {k:v[0] for k,v in parse_qs(urlsplit(cmd('/url')).query).items()}
        def marked(scene):
            ed.section('scenes')
            assert js(cmd,"return [...document.querySelectorAll('tr[data-scene]:has(.start-scene)')].map(tr=>tr.dataset.scene)")==[scene]
            assert js(cmd,"return [...document.querySelectorAll('tr[data-scene]:has(button:disabled)')].map(tr=>tr.dataset.scene)")==[scene]
            ed.section('profiles')
        def play(button,profile,has_key):
            before=doc(chapter);editor=cmd('/window')
            ed.click(button)
            assert js(cmd,"return document.querySelector('#runningRevision').textContent===document.querySelector('#savedRevision').textContent"),text('#message')
            # Use Studio's protocol inspector without navigating away from an
            # unsaved detail tab. Read the Engine reply, not the UI's selection.
            js(cmd,"document.querySelector('#inspectPreview').click()");ed.idle()
            inspection=json.loads(js(cmd,"return document.querySelector('#inspection').textContent"))
            assert inspection['context']=={'chapter':chapter,'profile':profile,'scene':dock},inspection['context']
            assert [(i['slot'],i['owner'],i['count'],i['earned'],i['supplied']) for i in inspection['inventory']]==(
                [('pier-key','traveler',1,0,1)] if has_key else [])
            state=inspection['state']
            assert [(i['owner'],i['supplied']) for i in state['earned']['items']]==([('traveler',1),('porter',2)] if has_key else [])
            assert state['objectives']=={'earned':[],'supplied':['permit'] if has_key else []}
            assert not state['earned']['completed'] and inspection['progression']['rewards']==[]
            assert state['effectiveFlags']['arrival-title']==has_key and state['effectiveFlags']['port-open']
            assert inspection['entry']['point']==('gangway' if has_key else None),(inspection['entry'],doc(profile))
            [engine]=[h for h in cmd('/window/handles') if h!=editor]
            cmd('/window',{'handle':engine});cmd('/window',None,'DELETE');cmd('/window',{'handle':editor})
            assert doc(chapter)==before

        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.idle();ed.editor('chapters');ed.chapter(chapter);ed.section('profiles')
            overview=cmd('/url');original=doc(chapter);first=doc('chapter:intro')
            assert js(cmd,"return document.querySelector('#chapterSections [aria-current=true]').dataset.section")=='profiles'
            assert js(cmd,"return [...document.querySelectorAll('#chapterDetail input:checked')].map(r=>r.value)")==[plain]
            ed.button('Startsituation anlegen')
            assert route()['tab']=='entry' and text('#pageTitle')=='Neue Startsituation'
            assert js(cmd,"return document.querySelector('#sideChapter').hidden && document.querySelector('#testProfile').disabled")
            assert options('startScene')==[walk,dock] and text('#breadcrumb')=='Kapitel / Port'
            assert text('#chapterDetail [name=entry] option')=='Standard der Szene'
            ed.detail_fields(profileName='Spätschicht',entry='gangway');ed.detail_fields(startScene=walk)
            assert options('entry')==['','bridge'] and js(cmd,"return document.querySelector('[name=entry]').value")==''
            ed.detail_fields(startScene=dock);ed.detail_fields(entry='gangway')
            tab('inventory');assert 'Keine Gegenstände mitgegeben' in text('#profileSections')
            ed.button('Gegenstand mitgeben');assert '1 Gegenstand mitgegeben' in text('#profileSections')
            assert options('slot')==['fare','pier-key'] and options('owner')==['traveler','porter']
            ed.detail_fields(slot='pier-key',count='4')
            tab('flags');ed.detail_fields(**{'flag.arrival-title':'true','flag.port-open':'false'})
            tab('objectives');ed.click('#chapterDetail input[value=permit]')
            assert 'Zezwolenie' in text('#chapterDetail') and '1 Ziel mitgegeben' in text('#profileSections')
            ed.click('#save')  # Item limit of three, rejected by the Engine across tabs.
            assert doc(chapter)==original and 'ITEM.LIMIT' in text('#message') and route()['profile']=='new'
            assert not js(cmd,"return document.querySelector('#save').disabled")

            tab('inventory');ed.detail_fields(count='1')
            # First row defaults to the chapter's player; a second stack belongs to another owner.
            ed.button('Gegenstand mitgeben')
            js(cmd,"""const row=document.querySelectorAll('#chapterDetail fieldset')[1];
                for(const [name,value] of [['slot','pier-key'],['owner','porter'],['count','2']]){
                  const el=row.querySelector('[name='+name+']');el.value=value;el.dispatchEvent(new Event(name==='count'?'input':'change'));
                }""")
            ed.click('#chapterDetail fieldset:last-child button');assert '1 Gegenstand mitgegeben' in text('#profileSections')
            js(cmd,"document.querySelector('#undoEdit').click()");assert '3 Gegenstände mitgegeben' in text('#profileSections')
            tab('entry');tab('flags');here=cmd('/url')
            js(cmd,"window.prompts=[];window.confirm=msg=>{window.prompts.push(msg);return false;}")
            cmd('/back',{});ed.wait("document.querySelector('#chapterDetail [name=profileName]')?.value==='Spätschicht'")
            cmd('/forward',{});ed.wait("document.querySelector('#chapterDetail [name=\"flag.port-open\"]')?.value==='false'")
            assert not js(cmd,"return window.prompts.length")
            ed.click('#toProfiles');assert cmd('/url')==here and js(cmd,"return window.prompts.length")==1
            ed.detail_fields(**{'flag.port-open':''});tab('objectives')
            ed.click('#uiLanguage summary');ed.click('#uiLanguage button[value=en]')
            assert text('#chapterDetail h2')=='Supplied objectives' and '3 items supplied' in text('#profileSections')
            ed.click('#uiLanguage summary');ed.click('#uiLanguage button[value=de]')
            # A concurrent chapter change may not partially create a new profile/name.
            manifest=root/'manifest.json';before=manifest.read_bytes()
            file=root/read(manifest)['definitions'][chapter];saved=file.read_bytes();file.write_bytes(saved+b'\n')
            ed.click('#save')
            assert 'geändert' in text('#message') and manifest.read_bytes()==before and file.read_bytes()==saved+b'\n'
            assert not (root/'_studio/story-names.json').exists() and not list((root/'story/profile').glob('*.json'))
            file.write_bytes(saved);ed.click('#save')
            alt=doc(chapter)['profiles'][-1]
            assert doc(chapter)=={**original,'profiles':[*original['profiles'],alt]} and alt not in original['profiles']
            assert route()['profile']==alt and route()['tab']=='objectives' and text('#pageTitle')=='Spätschicht'
            assert doc(alt)['items']==[{'slot':'pier-key','count':1},{'slot':'pier-key','owner':'porter','count':2}]
            assert doc(alt)['entry']=='gangway' and doc(alt)['flags']=={'arrival-title':True} and doc(alt)['suppliedObjectives']==['permit']
            cmd('/refresh',{});ed.wait("document.querySelector('#chapterDetail input[value=permit]')?.checked")
            assert js(cmd,"return document.querySelector('#regularProfileHint').hidden")

            # Both launch locations for *both* profiles. Even a different scene in the
            # detail draft or a pending regular radio uses the saved profile's context.
            tab('entry');ed.detail_fields(startScene=walk);play('#testProfile',alt,True)
            assert js(cmd,"return document.querySelector('[name=startScene]').value")==walk
            js(cmd,"document.querySelector('#undoEdit').click()");ed.click('#toProfiles')
            assert cmd('/url')==overview
            ed.click(row(away)+' input[type=radio]')
            for ref in (plain,alt):play(row(ref)+' td:last-child button',ref,ref==alt)
            js(cmd,"document.querySelector('#undoEdit').click()")
            ed.click(row(plain)+' .chapter-link')
            assert not js(cmd,"return document.querySelector('#regularProfileHint').hidden")
            play('#testProfile',plain,False);ed.click('#toProfiles')
            for key in ('inventory','flags','objectives'):
                ed.click(row(alt)+' .chapter-link');assert route()['tab']=='entry';tab(key)
                ed.click('#toProfiles');assert cmd('/url')==overview

            ed.regular(away);assert (doc(chapter)['entryProfile'],doc(chapter)['entryScene'])==(away,walk)
            marked(walk);ed.click(row(away)+' .chapter-link');ed.detail_fields(startScene=dock);ed.detail_fields(entry='gangway');ed.click('#save')
            assert doc(away)['scene']==doc(chapter)['entryScene']==dock and doc(chapter)['entryProfile']==away and doc(away)['entry']=='gangway'
            ed.click('#toProfiles');marked(dock)
            # A pasted URL cannot open a profile registered in a different chapter.
            cmd('/url',{'url':overview+'&profile=profile%3Amorning&tab=flags'});ed.idle()
            assert cmd('/url')==overview and doc('chapter:intro')==first
            print('PASS: shared cross-section profile draft, validation/conflict and history; four real Engine launches with/without the key, supplied versus earned objectives/rewards, regular profile and scene marker.')


if __name__=='__main__':main()
