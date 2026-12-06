"""Assign a scene's location, then edit scenery only in the location editor."""
import json
import tempfile
from pathlib import Path

from browser import workspace
from driver import browser, js
from story import Editor, sample, write


def fixture(root):
    sample(root,use_external=False)
    m=json.loads((root/'manifest.json').read_text());defs=m['definitions']
    def doc(ref):return json.loads((root/defs[ref]).read_text())
    def put(ref,**data):
        kind,id=ref.split(':')
        write(root/defs.setdefault(ref,f'{kind}/{id}.json'),{'kind':kind,'id':id,**data})
    put('location:morning',width=1100,height=480,background='asset:room',layers=[
        {'id':'rear','asset':'asset:actor','x':120,'y':20,'width':340,'height':280,'layer':0},
        {'id':'front','asset':'asset:actor','x':180,'y':100,'width':360,'height':240,'layer':0},
    ])
    put('location:terrace',width=1240,height=520,background='asset:terrace')
    s=doc('scene:morning');p=s['objects'][0]
    put('entity:guide',category='character',template={k:p[k] for k in ('width','height','asset','label','action')})
    s['objects']=[{'id':p['id'],'x':p['x'],'y':p['y'],'layer':2,'entity':'entity:guide'}]
    s['walker']={'asset':'asset:actor','start':[500,380],'bounds':[20,300,1040,170],'width':75,'height':120,'speed':80}
    s['entries']={'west':{'cameraLeft':25,'positions':{'sissi':[320,380]}}}
    write(root/defs['scene:morning'],s)
    put('scene:evening',title='title.shared',location='location:morning',objects=[])
    ch=doc('chapter:intro');ch['scenes'].append('scene:evening');write(root/defs['chapter:intro'],ch)
    registry=json.loads((root/m['assetRegistry']).read_text())
    registry['asset:banner']={'category':'image','variants':[{'path':'assets/banner.svg'}]}
    registry['asset:terrace']={'category':'image','variants':[{'path':'assets/terrace.svg'}]}
    write(root/m['assetRegistry'],registry)
    (root/'assets/banner.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="320"><rect width="100%" height="100%" fill="navy"/></svg>')
    (root/'assets/terrace.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="520"><rect width="100%" height="100%" fill="teal"/></svg>')
    put('animation:banner',frames=[{'asset':'asset:banner','ms':200}])
    write(root/'manifest.json',m)
    return doc


def main():
    with tempfile.TemporaryDirectory(prefix='studio-scene-scenery-') as name, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp=Path(name);root=tmp/'working';doc=fixture(root);ed=Editor(cmd)
        place='location:morning';terrace='location:terrace';scene='scene:morning'
        original=doc(place);original_scene=doc(scene);other=doc('scene:evening');original_terrace=doc(terrace)
        panel='#sceneryInspector'
        def tab(id):ed.click(f'#sideScenes [data-scene-tab="{id}"]')
        def set_value(name,value,event='input'):
            js(cmd,"const e=document.querySelector(`#sceneryInspector [name=${arguments[0]}]`);e.value=arguments[1];e.dispatchEvent(new Event(arguments[2],{bubbles:true}))",name,value,event)
        def stack():
            return js(cmd,"return [...document.querySelectorAll('#sceneryInspector [data-layer]')].map(e=>e.dataset.layer)")
        def canvas_order():
            return js(cmd,"return [...document.querySelectorAll('#board [data-scenery-layer]')].map(e=>e.dataset.sceneryLayer)")
        def geom(id):
            return js(cmd,"""const stage=document.querySelector('#board'),board=stage.getBoundingClientRect();
              const [width,height]=stage.style.aspectRatio.split('/').map(Number);
              const art=document.querySelector(`#board [data-scenery-layer="${arguments[0]}"]`).getBoundingClientRect();
              return [Math.round(art.width/board.width*width),Math.round(art.height/board.height*height)];""",id)
        def framing():
            return js(cmd,"""const b=document.querySelector('#board'),r=b.getBoundingClientRect();
              return [b===window.initialBoard,r.left+window.scrollX,r.top+window.scrollY,r.width,r.height];""")
        def layer(id):ed.click(f'{panel} [data-layer="{id}"] .chapter-link')
        def close_layer():ed.click(f'{panel} .chapter-return button')
        def size():ed.click(f'{panel} [data-section=size] summary')
        def visible(selector):return js(cmd,"return !!document.querySelector(arguments[0])?.checkVisibility()",selector)
        def heading(title):
            assert js(cmd,"""return [...document.querySelectorAll('#inspector .inspector-head')].filter(e=>e.checkVisibility()).map(e=>[
              e.querySelector('h2').textContent,e.querySelector('svg use')?.getAttribute('href'),getComputedStyle(e).borderBottomStyle
            ])""")==[[title,'#i-panel','solid']]
        def place_choice():return js(cmd,"return document.querySelector('#sceneLocation').value")
        def canvas_size():return js(cmd,"return document.querySelector('#board').style.aspectRatio")
        def background():return js(cmd,"return document.querySelector('#board [data-scenery-layer=\"@background\"] img').src.split('/').pop()")

        with workspace(root,tmp,logs) as url:
            cmd('/window/rect',{'width':1440,'height':900})
            cmd('/url',{'url':url});ed.idle();ed.editor('scenes');ed.scene(scene)
            heading('Einstellungen')
            assert js(cmd,"""const left=document.querySelector('.sidebar').getBoundingClientRect();
              const right=document.querySelector('#inspector').getBoundingClientRect();
              return Math.abs(left.top-right.top)<1 && Math.abs(left.bottom-right.bottom)<1;"""),'Inspector must fill its column even with a short layer list'
            assert visible('#sceneLocationSettings > summary') and not visible('#sceneLocation') and not visible(panel) and place_choice()==place
            assert js(cmd,"return Array.from(document.querySelector('#sceneLocation').options,o=>[o.value,o.text])")==[
                [place,'Morning'],[terrace,'Terrace']]
            assert canvas_order()==['@background','rear','front'] and canvas_size()=='1100 / 480'
            assert not visible('#board button[data-scenery-layer]')
            assert not visible('#board [data-object]') and not visible('#board .path-marker')
            js(cmd,"window.initialBoard=document.querySelector('#board')")
            frame=framing()
            tab('paths')
            assert framing()==frame and visible('#board .walker-start') and visible('#board .entry-position')
            assert visible('#inspector #sceneSectionPage')
            heading('Wege & Eingänge')
            tab('actions');heading('Aktionen & Übergänge')
            tab('media');heading('Medienliste')
            tab('settings');assert framing()==frame and not visible('#board .path-marker')
            ed.click('#sceneLocationSettings > summary')
            ed.click(f'#sceneLocation option[value="{terrace}"]')
            assert place_choice()==terrace and canvas_size()=='1240 / 520' and background()=='terrace.svg'
            assert doc(scene)==original_scene
            js(cmd,"document.querySelector('#undoEdit').click()")
            assert place_choice()==place and background()=='room.svg'
            js(cmd,"document.querySelector('#redoEdit').click()")
            assert place_choice()==terrace and background()=='terrace.svg'
            tab('objects');heading('Eigenschaften')
            ed.click('#sceneObjects [data-object=sissi]')
            assert js(cmd,"return ['posX','posY'].map(id=>document.getElementById(id).valueAsNumber)")==[500,380]
            assert canvas_size()=='1240 / 520'
            tab('settings');ed.click('#save')
            switched={**original_scene,'location':terrace}
            assert doc(scene)==switched and doc('scene:evening')==other
            assert doc(place)==original and doc(terrace)==original_terrace
            cmd('/refresh',{});ed.idle()
            assert place_choice()==terrace and background()=='terrace.svg'

            ed.editor('places');ed.click('.place-table tbody tr:first-child .chapter-link')
            heading('Bildebenen')
            assert not visible('#sceneLocation') and canvas_size()=='1100 / 480'
            assert stack()==['front','rear','@background']
            layer('front')
            heading('Front')
            assert visible('#board .scenery-highlight') and not stack()
            assert js(cmd,"return [...document.querySelectorAll('#sceneryInspector details')].map(e=>[e.dataset.section,e.open])")==[
                ['image',False],['size',False],['movement',False]]
            ed.click(f'{panel} [data-section=image] summary');set_value('image','asset:banner','change')
            ed.wait("document.querySelector('#board [data-scenery-layer=front] img')?.naturalWidth===1200")
            size();set_value('width','300');set_value('height','80')
            assert geom('front')==[300,80] and geom('@background')==[1100,480]
            assert js(cmd,"return document.querySelector('#sceneryInspector .layer-size').textContent")=='300 × 80 px'
            ed.click(f'{panel} [data-section=movement] summary')
            assert js(cmd,"return document.querySelector('#sceneryInspector [name=parallax]').valueAsNumber")==1
            set_value('parallax','0.6');set_value('animation','animation:banner','change')
            close_layer()
            assert stack()==['front','rear','@background'] and not visible('#board .scenery-highlight')
            ed.click(f'{panel} [data-layer=front] [data-step="-1"]')
            assert stack()==['rear','front','@background'] and canvas_order()==['@background','front','rear']
            js(cmd,"document.querySelector('#undoEdit').click()")
            assert stack()==['front','rear','@background']
            js(cmd,"document.querySelector('#redoEdit').click()")
            assert stack()==['rear','front','@background']
            assert doc(place)==original

            layer('@background');size();set_value('width','0')
            assert not js(cmd,"return document.querySelector('#sceneryInspector [name=width]').validity.valid")
            ed.click('#save')
            assert doc(place)==original and js(cmd,"return document.querySelector('#message').dataset.tone")=='error'
            set_value('width','1100');close_layer()
            ed.click('#save')
            location=doc(place);assert (location['width'],location['height'])==(1100,480)
            assert [l['id'] for l in location['layers']]==['front','rear'] and location['layers'][0]['layer']<location['layers'][1]['layer']
            front=location['layers'][0]
            assert (front['asset'],front['width'],front['height'],front['parallax'],front['animation'])==('asset:banner',300,80,0.6,'animation:banner')
            assert doc(scene)==switched and doc('scene:evening')==other and doc(terrace)==original_terrace
            cmd('/refresh',{});ed.idle();assert geom('front')==[300,80] and stack()==['rear','front','@background']
            ed.click('#board [data-scenery-layer=rear]');assert visible('#board .scenery-highlight')
            close_layer()
            ed.click(f'{panel} [data-scenery-edit=add]')
            assert visible('#board [data-scenery-layer=ebene]')
            js(cmd,"document.querySelector('#undoEdit').click()")
            assert stack()==['rear','front','@background']
            js(cmd,"document.querySelector('#redoEdit').click()")
            assert stack()==['ebene','rear','front','@background']
            ed.click('#save')
            assert any(l['id']=='ebene' for l in doc(place)['layers'])
            layer('ebene');ed.click(f'{panel} [data-scenery-edit=remove]')
            assert stack()==['rear','front','@background']
            layer('@background')
            ed.click(f'{panel} [data-section=image] summary');set_value('image','asset:banner','change')
            size();set_value('width','1120');set_value('height','500')
            assert canvas_size()=='1120 / 500'
            ed.click('#save')
            assert doc(place)=={**location,'background':'asset:banner','width':1120,'height':500}
            ed.editor('scenes');ed.scene('scene:evening')
            assert place_choice()==place and canvas_size()=='1120 / 500' and background()=='banner.svg'
            assert geom('front')==[300,80] and canvas_order()==['@background','front','rear'] and not visible(panel)
            ed.click('#toSceneOverview');ed.scene(scene)
            assert place_choice()==terrace and canvas_size()=='1240 / 520' and background()=='terrace.svg'
            assert doc(scene)==switched and doc('scene:evening')==other and doc(terrace)==original_terrace
            print('PASS: scene-only location assignment, immediate preview, undo, and isolated shared scenery edits with the inline layer stack.')


if __name__=='__main__':main()
