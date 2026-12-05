"""Designer's path: select art in the scene, replace it, edit a translation and play the export."""
import json
import shutil
import tempfile
from pathlib import Path
from browser import ENGINE, workspace, assert_game_started
from driver import browser, js


def main():
    with tempfile.TemporaryDirectory(prefix='studio-design-') as td,tempfile.TemporaryFile() as logs,browser() as cmd:
        tmp=Path(td); root=tmp/'source'
        shutil.copytree(ENGINE/'web/content-test',root,ignore=shutil.ignore_patterns('adventure','workshop','sternwarte','probeauftrag'))
        manifest=json.loads((root/'manifest.json').read_text())
        manifest['locales']['files']['en']='locales/en.json'
        (root/'manifest.json').write_text(json.dumps(manifest))
        shutil.copy2(root/'locales/de.json',root/'locales/en.json')
        original=(root/'locales/de.json').read_bytes()
        replacement=tmp/'schalter.svg'
        replacement.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><rect width="100" height="60" fill="orange"/></svg>')
        def find(sel):
            return cmd('/element',{'using':'css selector','value':sel})['element-6066-11e4-a52e-4f735466cecf']
        def click(sel): cmd('/element/'+find(sel)+'/click',{})
        def wait(expr):
            return js(cmd,'const end=Date.now()+15000;while(!('+expr+')){if(Date.now()>end)throw Error(document.body.innerText);await new Promise(r=>setTimeout(r,40));}return true;')
        with workspace(root,tmp,logs) as url:
            cmd('/window/rect',{'width':1280,'height':800})
            cmd('/url',{'url':url+'?workspace=scenes&scene=scene:a&tab=objects'})
            wait("!document.querySelector('#launch').disabled && document.querySelector('#board [data-object=switch] img')?.naturalWidth")
            handle=find('#board [data-object=switch]')
            cmd('/actions',{'actions':[{'id':'mouse','type':'pointer','parameters':{'pointerType':'mouse'},'actions':[
                {'type':'pointerMove','duration':0,'origin':{'element-6066-11e4-a52e-4f735466cecf':handle},'x':0,'y':0},
                {'type':'pointerDown','button':0},{'type':'pointerMove','duration':150,'origin':'pointer','x':24,'y':4},{'type':'pointerUp','button':0}]}]})
            wait("!document.querySelector('#save').disabled && Number(document.querySelector('#posX').value)>600")
            click('.menus details:nth-child(2) summary');click('#undoEdit')
            wait("document.querySelector('#save').disabled && Number(document.querySelector('#posX').value)===600")
            click('#objectArt .art-link')
            assert js(cmd,"return document.querySelector('#assetList').value")=='asset:switch'
            cmd('/element/'+find('#importFile')+'/value',{'text':str(replacement)})
            wait("!document.querySelector('#pendingImage').hidden && !document.querySelector('#replaceAsset').disabled")
            click('#replaceAsset')
            wait("document.querySelector('#message').textContent.includes('schalter.svg')")
            asset=json.loads((root/'assets/registry.json').read_text())['asset:switch']['variants'][0]['path']
            assert (root/asset).read_bytes()==replacement.read_bytes()
            click('#editorPicker summary');click('#editorChoices [data-editor=texts]')
            wait("!document.querySelector('#textPage').hidden && !document.querySelector('#textLanguages').inert")
            click('#textLanguages [data-lang=en]')
            wait("document.querySelector('#localeName').textContent==='Englisch' && !document.querySelector('#textRows').inert")
            field=find('#textRows textarea[data-key="scene.a"]')
            cmd('/element/'+field+'/clear',{})
            cmd('/element/'+field+'/value',{'text':'Switch room'})
            click('#save')
            wait("document.querySelector('#message').textContent==='In der Arbeitskopie gespeichert.'")
            assert json.loads((root/'locales/en.json').read_text())['scene.a']=='Switch room'
            assert (root/'locales/de.json').read_bytes()==original
            cmd('/window/rect',{'width':390,'height':780})
            assert js(cmd,"return document.documentElement.scrollWidth<=window.innerWidth"),'horizontal overflow'
            click('.menus details:first-child summary');click('[data-dialog=exportDialog]')
            cmd('/element/'+find('#exportName')+'/clear',{})
            cmd('/element/'+find('#exportName')+'/value',{'text':'grafikprobe'})
            click('#exportPackage')
            wait("!document.querySelector('#openRelease').hidden")
            cmd('/url',{'url':js(cmd,"return document.querySelector('#openRelease').href+'?lang=en'")})
            assert_game_started(cmd)
            assert (tmp/'out/grafikprobe/content'/asset).read_bytes()==replacement.read_bytes()
            print('PASS: scene artwork → media replacement → English text save → export from project menu → playable game.')


if __name__=='__main__':main()
