"""Asset handoff, rejection, batch semantics and recoverability on real fixtures."""
import json
import shutil
import tempfile
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import urlopen
from browser import ENGINE, workspace
from driver import browser, js


def main():
    with tempfile.TemporaryDirectory(prefix='studio-php-assets-') as td,tempfile.TemporaryFile() as logs,browser() as cmd:
        tmp=Path(td); root=tmp/'source';shutil.copytree(ENGINE/'web/content-test/workshop',root)
        with workspace(root,tmp,logs) as url:
            with urlopen(url,timeout=10) as entry: automation=urljoin(entry.geturl(),'automation.html')
            cmd('/url',{'url':automation})
            check=js(cmd,"""
              const w=await import('./workflow.js'),p=await w.inspect(),a=p.assets.find(a=>a.id==='asset:lamps');
              if (!a.uses.some(u=>u.animation)||!p.assets.some(a=>a.type==='audio')||!p.assets.some(a=>a.type==='model'))throw Error('Missing Engine dependencies');
              const file=new File(['<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="red"/></svg>'],'red.svg',{type:'image/svg+xml'});
              const first={id:'asset:front',index:0,file},second={id:'asset:back',index:0,file};
              let invalid=false;try{await w.assignFiles(p,[first,{...second,file:new File(['broken'],'bad.png')}]);}catch{invalid=true;}
              if(!invalid||(await w.inspect()).savedRevision!==p.savedRevision)throw Error('Invalid batch modified source');
              const saved=await w.assignFiles(p,[first,second]);
              const ids=['asset:front','asset:back'],paths=ids.map(id=>saved.registry[id].variants[0].path);
              let conflict=false;try{await w.assignFiles(p,[first]);}catch(e){conflict=e.code==='CONFLICT'}
              const m=await w.api('metadata');
              await w.api('metadata','',{revision:m.revision,data:{'asset:front':{status:'approved',assignmentRevision:saved.assets.find(x=>x.id==='asset:front').assignmentRevision}}});
              const valid=await w.validate(saved.candidate,'production');
              return {same:paths[0]===paths[1],conflict,valid,uses:a.uses.length};
            """)
            assert check['same'] and check['conflict'] and check['valid']['status']=='passed' and check['uses']>1,check
            print('PASS: Engine animation/model/audio manifest, batch rejection, two stable IDs share one blob, stale replacement conflict.')
            reg=root/'assets/registry.json'; original=json.loads(reg.read_text())
            gone=root/'assets/workshop.svg';gone.unlink()
            check=js(cmd,"const w=await import('./workflow.js'),p=await w.inspect();return {resolution:p.assets.find(a=>a.id==='asset:room').availability,production:(await w.validate(p.candidate,'production')).status};")
            assert check=={'resolution':'placeholder','production':'failed'},check
            del original['asset:room'];reg.write_text(json.dumps(original))
            check=js(cmd,"""
              const w=await import('./workflow.js'),p=await w.inspect(),a=p.assets.find(x=>x.id==='asset:room');
              if(p.savedRevision||a?.type!=='unregistered')throw Error('Unregistered requirement not identified');
              const repair=new File(['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle r="3"/></svg>'],'repair.svg',{type:'image/svg+xml'});
              const fixed=await w.assignFiles(p,[{id:a.id,index:0,category:'image',file:repair}]);return fixed.report.status;
            """)
            assert check=='passed',check
            print('PASS: missing mandatory image → development placeholder, production blocker; missing registry row repaired through manual assignment.')
            # A delivery declaration from the Engine is not an artwork review.
            m=json.loads((root/'manifest.json').read_text());m['schemaSet']='1.8.0';m['requires']['minMinor']=8
            (root/'manifest.json').write_text(json.dumps(m));regdata=json.loads(reg.read_text())
            regdata['asset:room']['production']={'status':'review'};reg.write_text(json.dumps(regdata))
            cmd('/url',{'url':url})
            state=js(cmd,"""
              const el=id=>document.getElementById(id);
              const wait=async f=>{const end=Date.now()+15000;while(!f()){if(Date.now()>end)throw Error(document.body.innerText);await new Promise(r=>setTimeout(r,40));}};
              await wait(()=>el('savedRevision').textContent.length===64&&el('appframe').getAttribute('aria-busy')==='false');
              document.querySelector('#editorPicker summary').click();document.querySelector('#editorChoices [data-editor=media]').click();
              await wait(()=>!el('mediaPage').hidden);
              document.querySelector('[data-asset="asset:room"]').click();
              if(el('runtimeStatus').value!=='review')throw Error('Missing Engine status');
              const w=await import('./workflow.js'),before=await w.inspect(),prod=await w.validate(before.candidate,'production');
              el('runtimeStatus').value='final';el('setRuntimeStatus').click();await wait(()=>el('message').textContent==='Lieferstatus gespeichert.');
              const after=await w.inspect();return {before:prod.status,after:(await w.validate(after.candidate,'production')).status};
            """)
            assert state=={'before':'failed','after':'passed'},state
            print('PASS: Engine-declared delivery status blocks production until explicitly changed; browser uses released enum.')

if __name__=='__main__':main()
