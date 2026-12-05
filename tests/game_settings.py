"""Exercise the shared settings draft through the editor, then inspect the saved sources."""
import json
import tempfile
from pathlib import Path

from browser import workspace
from driver import browser, js
from story import Editor, sample, write


def main():
    with tempfile.TemporaryDirectory(prefix='studio-game-') as name, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp=Path(name);root=tmp/'working';sample(root,use_external=False)
        def read(path):return json.loads((root/path).read_text())
        manifest=read('manifest.json')
        manifest['locales']['files']['fr']='fr.json'
        write(root/'manifest.json',manifest)
        file=manifest['definitions'][manifest['entryGame']]
        original=read(file)
        original.update(title='title.shared',saves={'slots':{'camp':'save.camp'},'auto':'camp',
                        'acceptFrom':[{'schemaSet':'1.8.0','revision':'published-1'}]})
        original['hud'].update(layout={'mode':'flow','status':'above'},compactLayout={'mode':'overlay'},
                               buttons={'begin':{'command':'start'}},menu={'pages':{'title':{'buttons':['begin']}}},
                               stylesheet='hud.css')
        (root/'hud.css').write_text(':root { --ink: #123456; }\n')
        write(root/file,original)
        for tag in manifest['locales']['files']:
            table=read('de.json' if tag=='fr' else f'{tag}.json')
            table['save.camp']='Campement' if tag=='fr' else ' Camp '
            write(root/f'{tag}.json',table)
        ed=Editor(cmd)
        def section(page):ed.click(f'#gameSettingsNav [data-page="{page}"]')
        def at(page):
            ed.wait(f"document.querySelector('#gameSettingsNav [data-page={page}]')?.getAttribute('aria-current')==='true' && !document.querySelector('#gameSettingsPage').hidden")
            ed.idle()
        def field(name):return '#gameSettingsPage [name="'+name+'"]'
        def value(name):return js(cmd,'return document.querySelector(arguments[0]).value',field(name))
        def change(name,text,index=0):
            js(cmd,"""const el=document.querySelectorAll(arguments[0])[arguments[2]];
                if(!el?.getClientRects().length||el.disabled)throw Error('Field unavailable: '+arguments[0]);
                el.value=arguments[1];el.dispatchEvent(new Event(el.matches('select')?'change':'input',{bubbles:true}));""",
               field(name),text,index)
        def save():
            ed.click('#save')
            assert js(cmd,"return document.querySelector('#state').dataset.tone")=='saved',js(cmd,"return document.querySelector('#message').textContent")
        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.idle();ed.editor('game-settings');at('general')
            assert js(cmd,"return document.querySelector('#gameSettingsNav [data-page=web]').hidden")
            assert not js(cmd,"return document.querySelector('#gameSettingsPage details').open")
            ed.click('#gameSettingsPage summary')
            titles={'de':'Der Besuch','en':'The visit','fr':'La visite'}
            for tag,title in titles.items():change('title.'+tag,title)
            section('display');display=cmd('/url');change('layout','overlay')
            section('saves');saves=cmd('/url')
            change('slotName.de','Lager');ed.click('#gameSettingsPage summary');change('slotName.fr','Bivouac')
            cmd('/back',{});at('display');assert cmd('/url')==display and value('layout')=='overlay'
            cmd('/back',{});at('general');assert value('title.fr')=='La visite'
            cmd('/forward',{});at('display');cmd('/forward',{});at('saves')
            assert value('slotName.de')=='Lager' and read(file)==original
            save()
            game=read(file)
            expected=json.loads(json.dumps(original));expected['hud']['layout']['mode']='overlay'
            assert game['title']!='title.shared';expected['title']=game['title']
            assert game==expected
            for tag,title in titles.items():assert read(tag+'.json')[game['title']]==title
            assert read('de.json')['title.shared']=='Hof'
            assert [read(tag+'.json')['save.camp'] for tag in titles]==['Lager',' Camp ','Bivouac']
            cmd('/refresh',{});at('saves')
            assert cmd('/url')==saves and value('slotName.de')=='Lager' and value('auto')=='camp'
            cmd('/url',{'url':display});at('display')
            locales={p:p.read_bytes() for p in root.glob('*.json')}
            change('layout','');save();del expected['hud']['layout']['mode']
            assert read(file)==expected and all(p.read_bytes()==b for p,b in locales.items())
            section('saves')
            ed.click('#gameSettingsPage > button');change('slotName.de','Reserve',1)
            change('manual','yes')
            option=js(cmd,"return document.querySelector('#gameSettingsPage [name=auto]').options[2].value")
            change('auto',option);save();added=read(file)['saves']
            assert added['manual'] and added['auto']=='reserve' and set(added['slots'])=={'camp','reserve'}
            ed.click('#gameSettingsPage fieldset:nth-child(2) button');save()
            remaining=read(file)['saves']
            assert 'auto' not in remaining and remaining['slots']==original['saves']['slots']
            assert remaining['acceptFrom']==original['saves']['acceptFrom']
            assert read('manifest.json')['schemaSet']=='1.9.0' and 'web' not in read(file)
            assert js(cmd,"return document.querySelector('#gameSettingsPage fieldset button').disabled")
            print('PASS: three project languages, shared draft and title key isolation; history, direct link, reload, layout, stable slot IDs, manual/auto saving and preserved HUD/acceptFrom.')

        # 1.5 supports a translated title, but neither layout.mode nor save slots.
        legacy=tmp/'legacy';sample(legacy,use_external=False)
        m=json.loads((legacy/'manifest.json').read_text())
        m['schemaSet']='1.5.0';m['requires']['minMinor']=5
        del m['locales']['required'];write(legacy/'manifest.json',m)
        game=json.loads((legacy/file).read_text());game['hud']={'layout':{'controls':'below'}}
        write(legacy/file,game)
        with workspace(legacy,tmp,logs) as url:
            cmd('/url',{'url':url+'?workspace=game-settings'});at('general')
            before=json.loads((legacy/file).read_text())
            change('title.de','Der Hof');section('display')
            assert not js(cmd,"return !!document.querySelector('#gameSettingsPage select')")
            section('saves')
            assert not js(cmd,"return !!document.querySelector('#gameSettingsPage button')")
            save();game=json.loads((legacy/file).read_text())
            assert json.loads((legacy/'de.json').read_text())[game.pop('title')]=='Der Hof'
            assert game==before
            print('PASS: schema 1.5 exposes only the title and preserves the legacy definition.')


if __name__=='__main__':main()
