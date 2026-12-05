"""Use the browser's real Back and Forward commands, including a refused Back."""
import tempfile
from pathlib import Path
from urllib.request import urlopen

from browser import workspace
from driver import browser, js
from story import Editor, sample


def main():
    with tempfile.TemporaryDirectory(prefix='studio-navigation-') as name, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp=Path(name);root=tmp/'working';sample(root,use_external=False)
        ed=Editor(cmd)
        def at(url,heading):
            ed.wait("document.querySelector('#appframe')?.getAttribute('aria-busy')==='false' && document.querySelector('#pageTitle').textContent==="+repr(heading))
            assert cmd('/url')==url,(cmd('/url'),url)
        def travel(direction,url,heading):
            cmd('/'+direction,{});at(url,heading)
        with workspace(root,tmp,logs) as url:
            with urlopen(url) as page: home=page.geturl()
            book=home+'handbook';cmd('/url',{'url':book})
            ed.click('.brand');at(home,'Startseite')
            ed.editor('chapters');overview=cmd('/url')
            ed.chapter('chapter:intro');detail=cmd('/url')
            ed.section('scenes');scenes=cmd('/url')
            assert len({home,overview,detail,scenes})==4
            ed.section('scenes')  # no extra entry
            travel('back',detail,'Einstellungen');travel('back',overview,'Kapitelübersicht');travel('back',home,'Startseite')
            cmd('/back',{});assert cmd('/url')==book
            travel('forward',home,'Startseite');travel('forward',overview,'Kapitelübersicht')
            travel('forward',detail,'Einstellungen');travel('forward',scenes,'Szenen')

            ed.section('values');values=cmd('/url')
            ed.button('Schalter anlegen');ed.fields(key='offenes-formular')
            cmd('/back',{})
            ed.wait("document.querySelector('#storyError').textContent && location.href==="+repr(values))
            assert js(cmd,"return document.querySelector('#storyDialog').open && document.querySelector('#storyFields [name=key]').value")== 'offenes-formular'
            ed.click('#storyCancel')

            # A different branch after Back drops the old Forward destination.
            travel('back',scenes,'Szenen');ed.click('tr[data-scene="scene:morning"] .chapter-link')
            ed.click('#sideScenes [data-scene-tab=objects]')
            ed.click('#board [data-object=sissi]');scene=cmd('/url')
            ed.click('#objectArt button');media=cmd('/url')
            travel('back',scene,'Hof')
            assert js(cmd,"return document.querySelector('#sceneObjects [aria-pressed=true]').dataset.object")=='sissi'
            travel('forward',media,'Medien & Animationen')
            cmd('/refresh',{});at(media,'Medien & Animationen')
            ed.click('#backContext');at(scene,'Hof')

            # Keep both the typed text and the Forward branch if Back is refused.
            ed.editor('texts');texts=cmd('/url')
            ed.editor('tools');files=cmd('/url')
            ed.click('#sideTools [data-tool=checksTool]');checks=cmd('/url')
            travel('back',files,'Projektwerkzeuge')
            travel('back',texts,'Texte & Übersetzungen')
            field='#textRows textarea[data-key="sissi.label"]'
            js(cmd,"const e=document.querySelector(arguments[0]);e.value='Noch im Entwurf';e.dispatchEvent(new Event('input'))",field)
            cmd('/back',{})
            ed.wait("document.querySelector('#message').textContent.includes('Entwurf') && location.href==="+repr(texts))
            assert js(cmd,"return document.querySelector(arguments[0]).value",field)=='Noch im Entwurf'
            ed.click('#save')
            travel('forward',files,'Projektwerkzeuge')
            travel('forward',checks,'Projektwerkzeuge');assert not js(cmd,"return document.querySelector('#checksTool').hidden")
            travel('back',files,'Projektwerkzeuge')
            travel('back',texts,'Texte & Übersetzungen');travel('back',scene,'Hof')

            # A copied detail address works without the original tab's history state.
            cmd('/url',{'url':detail});at(detail,'Einstellungen')
            assert not js(cmd,"return document.querySelector('#chapterDetail').hidden")
            ed.click('.topbar .brand');at(home,'Startseite')
            travel('back',detail,'Einstellungen')

            # The file browser has real locations too, even within the same tool.
            ed.editor('tools')
            def open_doc(path):
                ed.click(f'#definitions option[value="{path}"]');ed.click('#openDefinition')
                return cmd('/url')
            de=open_doc('de.json');en=open_doc('en.json')
            travel('back',de,'Projektwerkzeuge');assert js(cmd,"return document.querySelector('#path').textContent")=='de.json'
            travel('forward',en,'Projektwerkzeuge');assert js(cmd,"return document.querySelector('#path').textContent")=='en.json'
            print('PASS: native Back/Forward through Home, chapters, scene selection, location, texts and files; external origin, reload, contextual return and protected drafts.')


if __name__=='__main__':main()
