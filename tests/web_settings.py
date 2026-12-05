"""Author metadata through Studio; inspect the portable release built by the installed Engine."""
import json
import subprocess
import tempfile
from pathlib import Path

from browser import ENGINE, workspace
from driver import browser, js
from story import Editor, sample, write


def main():
    with tempfile.TemporaryDirectory(prefix='studio-web-') as name, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp=Path(name);root=tmp/'working';sample(root,use_external=False)
        def read(path):return json.loads((root/path).read_text())
        m=read('manifest.json');m['schemaSet']='1.10.0';m['requires']['minMinor']=10
        write(root/'manifest.json',m)
        path=m['definitions'][m['entryGame']]
        original=read(path);original['title']='title.shared';write(root/path,original)
        ed=Editor(cmd)
        def section(page):ed.click(f'#gameSettingsNav [data-page="{page}"]')
        def field(name):return '#gameSettingsPage [name="'+name+'"]'
        def prop(name,p):return js(cmd,'return document.querySelector(arguments[0])[arguments[1]]',field(name),p)
        def change(name,text):
            js(cmd,"""const el=document.querySelector(arguments[0]);
                if(el.matches(':disabled')||!el.getClientRects().length)throw Error('Field unavailable: '+arguments[0]);
                el.value=arguments[1];el.dispatchEvent(new Event(el.matches('select')?'change':'input',{bubbles:true}));""",
               field(name),text)
        def translated(name,de,en):
            change(name+'.de',de)
            js(cmd,"document.querySelector(arguments[0]).closest('details').querySelector('summary').click()",field(name+'.en'))
            change(name+'.en',en)
        def save():
            ed.click('#save')
            assert js(cmd,"return document.querySelector('#state').dataset.tone")=='saved',js(cmd,"return document.querySelector('#message').textContent")
        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.idle();ed.editor('game-settings');section('web')
            assert read(path)==original and js(cmd,"return document.querySelector('#save').disabled")
            tab='web.tabTitle';share='web.share.title'
            assert prop(tab+'.de','placeholder')=='Verwendet den Spieltitel: Hof'
            translated(tab,'Kurzer Tab','Short tab')
            section('general');section('web')
            assert prop(share+'.de','placeholder')=='Verwendet den Spieltitel: Hof'
            save();cmd('/refresh',{});ed.idle()
            assert prop(tab+'.en','value')=='Short tab'
            js(cmd,"document.querySelector(arguments[0]).closest('fieldset').querySelector('button').click()",field(tab+'.de'))
            save();assert read(path)==original
            section('general');translated('title','Die Werkstatt','The workshop')
            section('web')
            assert prop(tab+'.de','placeholder')=='Verwendet den Spieltitel: Die Werkstatt'
            assert prop(share+'.en','placeholder')=='Verwendet den Spieltitel: The workshop'
            translated('web.description','Bauen & spielen','Build and play')
            assert prop('web.share.description.en','placeholder')=='Verwendet die Kurzbeschreibung: Build and play'
            change('web.favicon','asset:room')
            ed.wait("document.querySelector('.web-thumbnail img')?.naturalWidth===1000")
            change('web.favicon','asset:actor')
            ed.wait("document.querySelector('.web-thumbnail img')?.naturalWidth===75")
            change('web.appleTouchIcon','asset:room');change('web.share.image','asset:actor')
            # The Engine enforces the image/alt pair and plain-text contract on Save.
            ed.click('#save');assert read(path)==original
            translated('web.share.imageAlt','Figur','Character')
            change('web.description.de','Anzahl {count}')
            ed.click('#save');assert read(path)==original
            change('web.description.de','Bauen & spielen');save()
            stored=read(path);web=stored['web']
            assert set(web)=={'description','favicon','appleTouchIcon','share'}
            assert web['favicon']=='asset:actor' and web['share']['image']=='asset:actor'
            assert read('en.json')[web['share']['imageAlt']]=='Character'
            de,en=(root/'de.json').read_bytes(),(root/'en.json').read_bytes()
            change('web.favicon','');save()
            del web['favicon']
            assert read(path)==stored and (root/'de.json').read_bytes()==de and (root/'en.json').read_bytes()==en
            change('web.favicon','asset:room');save()
            out=tmp/'portable'
            subprocess.run(['node',ENGINE/'tools/release.mjs',root,out],check=True)
            html=(out/'index.html').read_text()
            for tag in ('<html lang="de">','<title>Die Werkstatt</title>','rel="icon" href="./content/assets/room.svg"',
                        'rel="apple-touch-icon" href="./content/assets/room.svg"','name="description" content="Bauen &amp; spielen"',
                        'property="og:title" content="Die Werkstatt"','name="twitter:title" content="Die Werkstatt"',
                        'property="og:description" content="Bauen &amp; spielen"','name="twitter:description" content="Bauen &amp; spielen"',
                        'property="og:type" content="website"','name="twitter:card" content="summary"'):
                assert tag in html,tag
            assert not any(tag in html for tag in ('rel="canonical"','property="og:url"','og:image','twitter:image'))
            change('web.share.image','');save()
            assert 'share' not in read(path)['web']
            print('PASS: translated overrides, inherited titles/descriptions, image replacement/removal, validation and portable Engine HTML.')


if __name__=='__main__':main()
