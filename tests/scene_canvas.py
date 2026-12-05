"""Author a local door override and follow it to a named entrance in the real Engine."""
import json
import tempfile
from pathlib import Path

from browser import workspace
from driver import browser, js
from story import Editor, sample, write


def main():
    with tempfile.TemporaryDirectory() as td, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp=Path(td);root=tmp/'working';sample(root,use_external=False)
        def read(path):return json.loads((root/path).read_text())
        m=read('manifest.json');defs=m['definitions'];start='scene:morning'
        def doc(ref):return read(defs[ref])
        def put(ref,**props):
            kind,id=ref.split(':');file=defs.setdefault(ref,f'{kind}/{id}.json')
            write(root/file,{'kind':kind,'id':id,**props})
        template=dict(asset='asset:actor',label='door',width=80,height=120,
                      action={'type':'core:feedback','params':{'text':'sissi.first'}})
        put('entity:door',category='object',template=template)
        put('entity:guest',category='character',template=template)
        put(start,title='title.shared',location='location:morning',objects=[{'id':'door','entity':'entity:door','x':300,'y':380}])
        put('scene:hall',title='hall',location='location:morning',
            objects=[{'id':'guest','entity':'entity:guest','x':200,'y':380}],
            entries={'west':{'positions':{'guest':[240,380]}}})
        ch=doc('chapter:intro');ch['scenes'].append('scene:hall');write(root/defs['chapter:intro'],ch)
        for file in m['locales']['files'].values():write(root/file,{**read(file),'door':'Tür','hall':'Halle'})
        write(root/'manifest.json',m)
        ed=Editor(cmd)
        def section(tab):ed.click(f'#sceneSections [data-scene-tab={tab}]')
        def title():return js(cmd,"return document.querySelector('#pageTitle').textContent")
        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.idle();ed.editor('scenes');ed.scene(start)
            ed.editor('figures');ed.click('.figure-table tbody button');ed.click('[data-section=appearances]')
            ed.button('In Szene platzieren')
            ed.fields(figure='entity:guest');ed.save()
            assert js(cmd,"return document.querySelector('#board [aria-pressed=true]').dataset.object")=='guest'
            ed.click('#allSceneObjects');ed.click('#sceneObjects [data-object=door]')
            for id,value in [('objectWidth',85),('objectHeight',110),('objectLayer',3),('posX',310)]:
                js(cmd,"const e=document.getElementById(arguments[0]);e.value=arguments[1];e.dispatchEvent(new Event('input'))",id,value)
            ed.click('#save')
            ed.click('#board [data-object=door]');ed.click('#editHit')
            ed.fields(shape='rect',width=60,height=90);ed.save()
            ed.click('#appearanceAction');ed.fields(mode='transition',destination='scene:hall',entry='west');ed.save()
            door=doc(start)['objects'][0]
            assert [door[k] for k in ('x','width','height','layer')]==[310,85,110,3]
            assert door['region']['width']==60 and door['region']['height']==90
            assert door['action']=={'type':'core:transition','params':{'scene':'scene:hall','entry':'west'}}
            assert doc('entity:door')['template']==template
            cmd('/refresh',{});ed.idle();section('actions')
            assert 'Halle, west' in js(cmd,"return document.querySelector('#sceneSectionPage').innerText")
            ed.click('#sceneSectionPage tbody button')
            assert js(cmd,"return ['mode','destination','entry'].map(k=>document.querySelector('#storyFields [name='+k+']').value)")==['transition','scene:hall','west']
            ed.click('#storyCancel')
            studio=cmd('/window');ed.click('#launch')
            [engine]=[h for h in cmd('/window/handles') if h!=studio]
            cmd('/window',{'handle':engine})
            ed.wait("document.querySelector('[data-ui=actions] button[data-id=door]:enabled')")
            btn=cmd('/element',{'using':'css selector','value':'[data-ui=actions] button[data-id=door]'})['element-6066-11e4-a52e-4f735466cecf']
            cmd('/element/'+btn+'/click',{})
            ed.wait("document.querySelector('[data-id=\"scene:hall\"] canvas')")
            cmd('/window',{'handle':studio});ed.idle()
            ed.editor('tools');ed.click('#sideTools [data-tool=previewTool]')
            ed.click('#preview details summary');ed.click('#inspectPreview')
            inspection=json.loads(js(cmd,"return document.querySelector('#inspection').textContent"))
            assert inspection['context']['scene']=='scene:hall' and inspection['entry']['point']=='west'
            ed.editor('chapters');ed.chapter('chapter:intro');ed.section('scenes')
            ed.click('#chapterDetail [data-scene="scene:hall"] .chapter-link')
            section('paths');ed.click('#sceneSectionPage button')
            ed.fields(camera=0,entryx=270);ed.save()
            assert doc('scene:hall')['entries']['west']=={'cameraLeft':0,'positions':{'guest':[270,380]}}
            section('settings');ed.click('#editThisScene')
            js(cmd,"[...document.querySelectorAll('#storyFields button')].find(b=>b.textContent==='Schalter anlegen').click()")
            ed.fields(localKey='arrived',localInitial='true',localRestore='retain');ed.save()
            assert doc('scene:hall')['locals']=={'arrived':{'initial':True,'restore':'retain'}}
            ed.click('#toSceneOverview')
            assert title()=='Szenen' and js(cmd,"return document.querySelector('#chapterDetail').dataset.section")=='scenes'
            print('PASS: placement, both selection paths, local geometry/hit/action overrides, exact action link, playable named entrance and chapter return.')


if __name__=='__main__':main()
