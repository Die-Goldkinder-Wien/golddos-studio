"""Author chapter two, follow its scoped tools and launch its *regular* Engine profile."""
import json
import tempfile
from pathlib import Path
from browser import workspace
from driver import browser, js
from story import Editor, sample, write


def read(path): return json.loads(path.read_text())


def fixture(root,tags,second=False,legacy=False):
    sample(root,use_external=False)
    m=read(root/'manifest.json');defs=m['definitions'];words=read(root/'de.json')
    def put(ref,**fields):
        kind,key=ref.split(':');path=defs.setdefault(ref,f'world/{key}-{kind}.json')
        write(root/path,{'kind':kind,'id':key,**fields})
    game=read(root/defs[m['entryGame']]);first=read(root/defs['chapter:intro'])
    if legacy:
        m['schemaSet']='1.0.0';m['requires']['minMinor']=0
        m['requires']['capabilities']={}
        scene=read(root/defs['scene:morning']);scene['objects']=[];write(root/defs['scene:morning'],scene)
        game.pop('hud');first.pop('title')
    if second:
        game['chapters'].append('chapter:port')
        put('location:pier',width=480,height=240,background='asset:water')
        for key in ('dock','walk'):
            put(f'scene:{key}',title=f'title.{key}',location='location:pier',objects=[])
            put(f'profile:{key}',scene=f'scene:{key}',chapter='chapter:port',flags={})
        put('chapter:port',title='title.dock',scenes=['scene:walk','scene:dock'],profiles=['profile:walk','profile:dock'],
            entryScene='scene:dock',entryProfile='profile:dock',flags={'arrival-title':False,'port-open':True},
            inventory={'slots':{'fare':'item:ticket'},'player':'traveler','owners':{'traveler':{}}},
            puzzles=['puzzle:gate'],variables={'fare':{'initial':0},'signal':{'initial':'red'},'crossed':{'initial':False}})
        first['inventory']={'slots':{'coin':'item:coin'},'player':'guest','owners':{'guest':{}}}
        first['puzzles']=['puzzle:lock']
        for key in ('ticket','coin'):put('item:'+key,name='text.'+key,description='sissi.first')
        for key in ('gate','lock'):
            put('puzzle:'+key,title='text.'+key,when={'type':'core:flag','params':{'key':'arrival-title','value':True}},
                success=[{'type':'core:feedback','params':{'text':'sissi.first'}}],incomplete='sissi.first')
        registry=read(root/m['assetRegistry'])
        (root/'assets/water.svg').write_bytes((root/'assets/room.svg').read_bytes())
        registry['asset:water']={'category':'image','variants':[{'path':'assets/water.svg'}]}
        write(root/m['assetRegistry'],registry)
        words.update({'title.dock':'Port','title.walk':'Promenada','text.ticket':'Bilet','text.coin':'Moneta','text.gate':'Brama','text.lock':'Zamek'})
    write(root/defs[m['entryGame']],game);write(root/defs['chapter:intro'],first)
    m['locales']={'default':'pl','files':{tag:f'words/{tag}.json' for tag in tags}}
    if not legacy:m['locales']['required']=tags
    for tag,path in m['locales']['files'].items():write(root/path,words)
    write(root/'manifest.json',m)
    return m


def main():
    with browser() as cmd:
        ed=Editor(cmd)
        def text(selector):return js(cmd,'return document.querySelector(arguments[0]).innerText',selector)
        def type_title(tag,value):
            js(cmd,"const e=document.querySelector('[name=\"chapterName.'+arguments[0]+'\"]');e.value=arguments[1];e.dispatchEvent(new Event('input',{bubbles:true}))",tag,value)
        def open_chapter(ref):
            ed.editor('chapters')
            assert text('#pageTitle')=='Kapitelübersicht',js(cmd,"return document.querySelector('#validation').textContent")
            ed.chapter(ref)
        for tags,legacy in [(['fr','pl','sv','it'],False),(['pl'],False),(['pl','fr'],True)]:
            multi=len(tags)==4
            with tempfile.TemporaryDirectory(prefix='studio-chapter-detail-') as name,tempfile.TemporaryFile() as logs:
                tmp=Path(name);root=tmp/'working';m=fixture(root,tags,multi,legacy)
                ref='chapter:port' if multi else 'chapter:intro'
                def doc(r):return read(root/m['definitions'][r])
                with workspace(root,tmp,logs) as url:
                    cmd('/url',{'url':url});ed.idle();open_chapter(ref)
                    assert text('#pageTitle')=='Einstellungen'
                    assert js(cmd,"return [...document.querySelectorAll('#chapterSections button')].map(b=>b.textContent)")==[
                        'Einstellungen','Szenen','Startsituationen','Inventar','Rätsel','Ziele & Abschluss','Schalter & Variablen']
                    assert js(cmd,"return [...document.querySelectorAll('#chapterDetail input[lang]')].map(e=>[e.lang,e.checkVisibility()])")==[
                        ['pl',True],*[[tag,False] for tag in tags if tag!='pl']]
                    assert js(cmd,"return !!document.querySelector('#chapterDetail details')")== (len(tags)>1)
                    assert text('#chapterAccessHint')=='Spielende können dieses Kapitel über die Kapitelauswahl starten.'
                    original=doc(ref);game=doc(m['entryGame'])
                    titles={'pl':'Drugi brzeg','fr':'Autre rive','sv':'Andra sidan','it':'Altra riva'}
                    type_title('pl',titles['pl'])
                    if len(tags)>1:
                        assert text('#chapterDetail summary')=='Übersetzungen';ed.click('#chapterDetail summary')
                        for tag in tags:
                            if tag!='pl':type_title(tag,titles[tag])
                    ed.click('#chapterDetail [name=playerAccessible]')
                    assert doc(ref)==original
                    ed.click('#uiLanguage summary');ed.click('#uiLanguage button[value=en]')
                    assert text('#pageTitle')=='Settings' and js(cmd,"return document.querySelector('[name=\"chapterName.pl\"]').value")==titles['pl']
                    ed.click('#uiLanguage summary');ed.click('#uiLanguage button[value=de]')
                    if len(tags)==1:
                        # A locale changed outside Studio: neither the chapter nor a
                        # partial title update may land. Keep the form available.
                        path=root/m['locales']['files']['pl'];before=path.read_bytes()
                        path.write_bytes(before+b'\n');ed.click('#save')
                        assert doc(ref)==original and path.read_bytes()==before+b'\n'
                        assert 'geändert' in text('#message') and js(cmd,"return document.querySelector('[name=\"chapterName.pl\"]').value")==titles['pl']
                        path.write_bytes(before)
                    ed.click('#save');assert doc(ref)['playerAccessible'] is False
                    assert js(cmd,"return document.querySelector('#localChapterName').textContent")==titles['pl'] and text('#breadcrumb')=='Kapitel / '+titles['pl'],(text('#localChapterName'),text('#breadcrumb'),text('#message'))
                    if legacy:
                        assert 'title' not in doc(ref)
                        assert read(root/'_studio/story-names.json')['names'][ref]==titles['pl']
                    else:
                        key=doc(ref)['title'];assert key!=original['title']  # scene still owns the original key
                        for tag in tags:assert read(root/m['locales']['files'][tag])[key]==titles[tag]
                    assert doc(m['entryGame'])==game
                    ed.click('#toChapterOverview');assert titles['pl'] in text('#chapterRows')
                    ed.chapter(ref);cmd('/refresh',{});ed.idle()
                    assert js(cmd,"return !document.querySelector('[name=playerAccessible]').checked && Object.fromEntries([...document.querySelectorAll('#chapterDetail input[lang]')].map(e=>[e.lang,e.value]))")=={t:titles[t] for t in tags}
                    if legacy:
                        ed.section('inventory');assert 'gewählten Spielversion' in text('#chapterDetail')
                        ed.section('values');assert 'gewählten Spielversion' in text('#chapterDetail') and 'Variable anlegen' not in text('#chapterDetail')
                        ed.button('arrival-title');ed.fields(initial='false');ed.save()
                        assert doc(ref)['flags']['arrival-title'] is False and 'variables' not in doc(ref)
                        ed.section('profiles');ed.click('[data-profile="profile:morning"] .chapter-link')
                        assert js(cmd,"return [...document.querySelectorAll('#profileSections button')].map(b=>b.dataset.profileTab)")==['entry','flags']
                        assert not js(cmd,"return !!document.querySelector('#chapterDetail [name=entry]')")
                        ed.click('[data-profile-tab=flags]');ed.detail_fields(**{'flag.arrival-title':'false'});ed.click('#save')
                        assert doc('profile:morning')=={'kind':'profile','id':'morning','chapter':ref,'scene':'scene:morning','flags':{'arrival-title':False}}
                    if not multi:continue

                    ed.section('scenes');assert 'Promenada' in text('#chapterDetail') and 'Port' in text('#chapterDetail') and 'Hof' not in text('#chapterDetail')
                    ed.section('inventory');assert 'Bilet' in text('#chapterDetail') and 'Moneta' not in text('#chapterDetail')
                    ed.click('tr[data-slot=fare] .chapter-link');ed.button('Im Kapitel verwenden');assert js(cmd,"return document.querySelector('#storyFields [name=chapter]').value")==ref
                    assert not js(cmd,"return !!document.querySelector('#storyFields [name=profile]')")
                    ed.save()
                    assert doc(ref)['inventory']['slots']=={'fare':'item:ticket'} and 'items' not in doc('profile:dock')
                    ed.click('#backContext');assert text('#pageTitle')=='Inventar'
                    ed.section('puzzles');assert 'Brama' in text('#chapterDetail') and 'Zamek' not in text('#chapterDetail')
                    ed.click('tr[data-puzzle="puzzle:gate"] td:first-child .chapter-link');ed.button('Rätsel bearbeiten');assert js(cmd,"return document.querySelector('#storyFields [name=chapter]').value")==ref
                    ed.fields(**{'incomplete.pl':'Jeszcze nie'});ed.save()
                    assert doc('chapter:intro')['puzzles']==['puzzle:lock'] and doc(ref)['puzzles']==['puzzle:gate']
                    ed.click('#backContext');assert text('#pageTitle')=='Rätsel'
                    ed.section('values');values=text('#chapterDetail');assert all(s in values for s in ('port-open','Ganzzahl','"red"','Ja/Nein'))
                    ed.button('Schalter anlegen');ed.fields(key='laterne',initial='true');ed.save()
                    assert doc(ref)['flags']['laterne'] and 'laterne' not in doc('chapter:intro')['flags']
                    ed.section('goals');ed.click('[data-goals-tab=completion]');ed.detail_fields(nextChapter='chapter:intro');ed.click('#save')
                    assert doc(ref)['completion']['nextChapter']=='chapter:intro'
                    ed.section('profiles');assert 'Regulärer Kapitelstart' in text('#chapterDetail')
                    ed.regular('profile:walk')
                    assert (doc(ref)['entryProfile'],doc(ref)['entryScene'])==('profile:walk','scene:walk')
                    ed.regular('profile:dock')
                    assert (doc(ref)['entryProfile'],doc(ref)['entryScene'])==('profile:dock','scene:dock')
                    ed.section('media');assets=text('#chapterDetail');assert 'asset:water' in assets and 'asset:room' not in assets and 'asset:actor' not in assets
                    # The unrelated scene editor and first listed test profile both point elsewhere.
                    ed.click('#testChapter')
                    assert ref in js(cmd,"return document.querySelector('#previewState').textContent"),text('#message')
                    ed.click('.menus details:nth-child(3) summary');ed.click('.menus [data-tool=previewTool]')
                    ed.click('#preview details summary');ed.click('#inspectPreview')
                    ctx=json.loads(text('#inspection'))['context']
                    assert (ctx['chapter'],ctx['scene'],ctx['profile'])==(ref,'scene:dock','profile:dock'),ctx
                    editor=cmd('/window');other=next(h for h in cmd('/window/handles') if h!=editor)
                    cmd('/window',{'handle':other});cmd('/window',None,'DELETE');cmd('/window',{'handle':editor})
                    assert doc(m['entryGame'])==game
        print('PASS: second chapter, scoped scenes/items/puzzles/flags/completion/media, regular profile verified in the running Engine; Polish-only, four-language and legacy titles saved and reloaded.')


if __name__=='__main__':main()
