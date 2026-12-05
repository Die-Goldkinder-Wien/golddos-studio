"""Read from scratch, follow a topic across languages, and return to an untouched draft."""
import tempfile
from pathlib import Path
from urllib.request import urlopen

from browser import workspace
from driver import browser, js
from story import Editor, sample


def main():
    with tempfile.TemporaryDirectory(prefix='studio-handbook-') as td, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp = Path(td); root = tmp/'source'; root.mkdir()
        with workspace(root,tmp,logs) as url:
            with urlopen(url) as page: base = page.geturl()
            book = base+'handbook'
            # The reading route also precedes project inspection when the folder is completely empty.
            with urlopen(book+'?chapter=inventory') as page:
                assert page.status==200 and b'<article id="puzzle"' in page.read()
            assert not list(root.iterdir())
            sample(root,use_external=False)
            cmd('/url',{'url':base+'?workspace=scenes&scene=scene:morning'})
            ed = Editor(cmd)
            ed.idle()
            def click(selector):
                elem = cmd('/element',{'using':'css selector','value':selector})['element-6066-11e4-a52e-4f735466cecf']
                cmd('/element/'+elem+'/click',{})
            def text(selector):
                return js(cmd,'return document.querySelector(arguments[0]).textContent',selector)
            def language(tag):
                click('#uiLanguage summary'); click(f'#uiLanguage button[value="{tag}"]')
                ed.wait(f"document.documentElement.lang==='{tag}'")
            def fits():
                return js(cmd,'return document.documentElement.scrollWidth<=document.documentElement.clientWidth')

            draft = js(cmd,"const e=document.querySelector('#editor'); e.value+='\\n'; e.dispatchEvent(new Event('input')); return e.value")
            assert js(cmd,"return document.querySelector('#state').dataset.tone")=='dirty'
            menu = '.menus details:has([data-dialog=helpDialog])'
            click(menu+' summary'); click(menu+' button')
            assert js(cmd,"return document.querySelector('#helpDialog').open")
            click('#helpDialog .dialog-close button')
            editor = cmd('/window')
            click(menu+' summary'); click(menu+' a')
            cmd('/window',{'handle':next(h for h in cmd('/window/handles') if h!=editor)})
            # A new tab can be available before Firefox has loaded the handbook.
            cmd('/timeouts',{'implicit':5000})
            cmd('/element',{'using':'css selector','value':'#reading h1'})
            assert (cmd('/url'), text('h1'))==(book,'Spielbausteine')
            assert js(cmd,"return document.querySelectorAll('.book-contents a').length")==8
            assert js(cmd,"return getComputedStyle(document.querySelector('#uiLanguage summary')).borderTopStyle")=='none'
            click('.book-primary'); click('.book-check summary'); click('a[rel=next]')
            assert cmd('/url')==book+'?chapter=cast'
            click('a[rel=prev]'); click('.book-toc a[href="#scene"]')
            click('#scene a[href$="#appearance"]')
            assert text(':target h2')=='Auftritt'
            cmd('/back',{})
            assert cmd('/url')==book+'?chapter=world#scene' and text(':target h2')=='Szene'

            index = '.book-bar a[href$="index=az"]'
            click(index); click('.book-letters a[href="#letter-C"]')
            alias = '#letter-C a[href$="#character"]'
            assert text(alias)=='Charakter → Figur'
            click(alias); assert text(':target h2')=='Figur'
            click(index)
            js(cmd,"document.querySelector('#lookup').value='Hotspot'")
            click('.book-search button')
            assert text('.book-results a')=='Anklickbare Fläche'
            language('en')
            assert cmd('/url')==book+'?q=Hotspot' and text('.book-results a')=='Clickable area'
            click('.book-results a'); language('de')
            assert cmd('/url')==book+'?chapter=cast#hit-area' and text(':target h2')=='Anklickbare Fläche'

            cmd('/window/rect',{'width':380,'height':760})
            for mode in ('light','system','dark'):
                click('#uiTheme summary'); assert fits()
                click(f'#uiTheme button[value="{mode}"]')
                assert js(cmd,"return document.documentElement.dataset.theme")==mode and fits()
            click(index); assert fits()
            click('.book-bar a[href="./handbook"]'); assert fits()
            cmd('/window/rect',{'width':1120,'height':800})
            # Follow the links as an author would, including those into the shared story library.
            for chapter,topic,view,pane in (
                ('world','chapter','chapters','chapterPage'),('world','location','places','storyPage'),
                ('world','scene','scenes','sceneOverview'),('cast','character','figures','storyPage'),
                ('cast','object','objects','storyPage'),('conversation','dialogue','dialogues','storyPage'),
                ('inventory','puzzle','interactions','storyPage'),
                ('staging','media','media','mediaPage'),('interface','translation','texts','textPage'),
                ('interface','title-screen','game-settings','gameSettingsPage'),
            ):
                cmd('/url',{'url':f'{book}?chapter={chapter}#{topic}'})
                click(f'#{topic} .book-tool')
                assert cmd('/url')==base+'?workspace='+view
                ed.idle()
                assert js(cmd,"return document.querySelector('#editorChoices [aria-current=page]')?.dataset.editor")==view
                assert js(cmd,"return !document.getElementById(arguments[0]).hidden",pane)
            cmd('/window',None,'DELETE'); cmd('/window',{'handle':editor})
            assert js(cmd,"return document.querySelector('#editor').value")==draft
            assert js(cmd,"return document.querySelector('#state').dataset.tone")=='dirty'
            print('PASS: empty folder, both Help entries, reading order, Back, aliases, language/anchor, narrow themes, ten editor links and preserved draft.')


if __name__=='__main__': main()
