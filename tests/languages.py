"""Switch personal UI preferences on a live draft, then save only the selected GAME language."""
import json
import tempfile
from pathlib import Path
from urllib.request import urlopen

from browser import workspace
from driver import browser, js
from story import Editor, sample


def main():
    with tempfile.TemporaryDirectory(prefix='studio-languages-') as td, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp = Path(td); root = tmp/'source'; sample(root)
        manifest = json.loads((root/'manifest.json').read_text())
        scene = json.loads((root/manifest['definitions']['scene:morning']).read_text())
        key = scene['title']
        de, en = [root/manifest['locales']['files'][tag] for tag in ('de', 'en')]
        # Deliberately identical to a German Studio label. This text is the author's.
        original = json.loads(de.read_text()); original[key] = 'Speichern'
        de.write_text(json.dumps(original)); before = de.read_bytes(), en.read_bytes()
        with workspace(root,tmp,logs) as url:
            cmd('/url', {'url':url})
            ed = Editor(cmd)
            ed.idle()
            def choose(menu,value):
                ed.click(f'#{menu} summary'); ed.click(f'#{menu} button[value="{value}"]')
            def switch(lang): choose('uiLanguage',lang)
            def text(sel): return js(cmd,'return document.querySelector(arguments[0]).textContent',sel)
            def appearance(mode=None):
                if mode: choose('uiTheme',mode)
                return js(cmd,"""
                    const selected=document.querySelector('#uiTheme [aria-current=true]');
                    const visible=[...document.querySelectorAll('.brand img')].filter(el=>el.getClientRects().length);
                    return {choice:selected.value, logos:visible.map(el=>el.src.split('/').pop()),
                        canvas:getComputedStyle(document.documentElement).backgroundColor};
                """)
            dark=appearance()
            assert dark['choice']=='dark' and dark['logos']==['GoldDOS-Studio-dark.svg'],dark
            assert text('#pageTitle')=='Startseite' and js(cmd,"return document.querySelector('#stagePage').hidden && !document.querySelector('#editor').value")
            ed.editor('scenes');ed.scene('scene:morning')
            switch('en')
            assert text('#languageValue')=='English' and text('#themeValue')=='Dark'
            assert text('#save')=='Save' and text('#pageTitle')=='Speichern'
            assert js(cmd,"return document.documentElement.lang==='en' && document.querySelector('#menuInspector').textContent==='Show or hide properties'")
            ed.click('#sideScenes [data-scene-tab=objects]')
            ed.click('#board [data-object=sissi]'); ed.click('#appearanceAction')
            assert text('#storyTitle')=='Action for this appearance'
            assert text('[name=mode] option[value=new]')=='Write a new dialogue'
            assert js(cmd,"""const faces=await Promise.all(['Sans','Mono','Serif'].map(
                name=>document.fonts.load('16px "Liberation '+name+' Web"','GoldDOS')));
                return faces.every(group=>group.length && group.every(face=>face.status==='loaded'));""")
            ed.click('#storyCancel')
            ed.editor('chapters'); ed.click('#createChapter')
            assert text('#storyTitle')=='Create chapter' and 'Chapter name · German' in text('#storyFields')
            assert js(cmd,"return document.querySelector('[name=\"chapterName.de\"]').lang")== 'de'
            ed.click('#storyCancel')

            ed.editor('media')
            js(cmd,"const dt=new DataTransfer();dt.items.add(new File(['proof'],'proof.svg',{type:'image/svg+xml'}));const el=document.querySelector('#importFile');el.files=dt.files;el.dispatchEvent(new Event('change'));")
            switch('de')
            assert js(cmd,"return document.querySelector('#importFile').files[0].name")=='proof.svg'
            ed.click('#discardFile')
            ed.editor('texts'); ed.click('#textLanguages [data-lang=en]')
            field = 'textarea[data-key="'+key+'"]'
            js(cmd,"const search=document.querySelector('#textSearch');search.value=arguments[0];search.dispatchEvent(new Event('input'));",key)
            js(cmd,"const el=document.querySelector(arguments[0]);el.value='A different visit';el.dispatchEvent(new Event('input'));",field)
            light=appearance('light')
            assert light['logos']==['GoldDOS-Studio-light.svg'] and light['canvas']!=dark['canvas'], light
            system=appearance('system')
            expected=dark if js(cmd,"return matchMedia('(prefers-color-scheme: dark)').matches") else light
            assert (system['canvas'],system['logos'])==(expected['canvas'],expected['logos'])
            appearance('light')
            switch('en')
            assert text('#state')=='Unsaved draft' and text('#localeName')=='English'
            assert text('#themeValue')=='Light'
            assert js(cmd,"return document.querySelector(arguments[0]).value",field)=='A different visit'
            assert js(cmd,"return document.querySelector('#textLanguages [aria-current=true]').dataset.lang")== 'en'
            assert (de.read_bytes(), en.read_bytes())==before
            ed.click('#save')
            assert json.loads(en.read_text())[key]=='A different visit' and de.read_bytes()==before[0]
            ed.click('.menus details:first-child summary'); ed.click('[data-dialog=exportDialog]')
            assert text('#exportTitle')=='Export game'
            js(cmd,"document.querySelector('#exportName').value='?'")
            ed.click('#exportPackage')
            assert 'folder name' in text('#exportResult')
            ed.click('#exportDialog .dialog-close button'); switch('de')
            assert 'Ordnernamen' in text('#message')
            switch('en')
            ed.click('.topbar .brand')
            cmd('/refresh',{});ed.idle()
            assert text('#save')=='Save' and text('#pageTitle')=='Home'
            ed.editor('scenes');ed.scene('scene:morning'); assert text('#pageTitle')=='Speichern'
            assert appearance()==light
            with urlopen(url) as fresh: assert fresh.headers['Content-Language']=='de'
            print('PASS: both Studio logos and local fonts load; Dark / Light / System and DE / EN preserve the draft; preferences survive reload.')


if __name__=='__main__': main()
