"""Browser acceptance against a read-only Engine release. Only temporary copies are edited."""
import json
import os
import shutil
import subprocess
import tempfile
import time
import urllib.request
from urllib.parse import urljoin
from contextlib import contextmanager
from pathlib import Path
from driver import browser, js

STUDIO=Path(__file__).resolve().parents[1]
ENGINE=Path(os.environ['GOLDDOS_ENGINE']).resolve()


@contextmanager
def workspace(root, tmp, log):
    if os.environ.get('STUDIO_TEST_HOST')=='apache':
        from apache_host import apache_workspace
        with apache_workspace(STUDIO,ENGINE,root,tmp,log) as url:
            yield url
        return
    env={**os.environ,'GOLDDOS_HOST':'127.0.0.1','GOLDDOS_PORT':'0','GOLDDOS_CACHE':str(tmp/'cache'),'GOLDDOS_EXPORT_DIR':str(tmp/'out')}
    (tmp/'out').mkdir(exist_ok=True)
    with subprocess.Popen(['php',str(STUDIO/'studio.php'),str(root)],env=env,stdout=subprocess.PIPE,stderr=log,text=True) as proc:
        try:
            proc.stdout.readline()
            url=proc.stdout.readline().split()[0]
            for _ in range(50):
                try:
                    with urllib.request.urlopen(url+'api/project',timeout=1) as r: json.load(r)
                    break
                except OSError: time.sleep(.05)
            yield url
        finally: proc.terminate();proc.wait(timeout=8)


def assert_game_started(cmd):
    result=js(cmd,"const until=Date.now()+10000;while(!document.querySelector('#game button')&&Date.now()<until)await new Promise(r=>setTimeout(r,50));return {buttons:document.querySelectorAll('#game button').length,feedback:document.querySelector('#feedback').textContent};")
    assert result['buttons'] and not result['feedback'],result


def main():
    with tempfile.TemporaryDirectory(prefix='studio-php-browser-') as td, tempfile.TemporaryFile() as log, browser() as cmd:
        tmp=Path(td); root=tmp/'source'
        shutil.copytree(ENGINE/'web/content-test',root,ignore=shutil.ignore_patterns('adventure','workshop','sternwarte','probeauftrag'))
        with workspace(root,tmp,log) as url:
            cmd('/url',{'url':url+'?workspace=scenes&scene=scene:a'})
            js(cmd,"await new Promise((ok,no)=>{const ready=()=>document.querySelector('#savedRevision')?.textContent.length===64;if(ready())return ok();const ob=new MutationObserver(()=>{if(ready()){ob.disconnect();ok()}});ob.observe(document.body,{subtree:true,childList:true,attributes:true});setTimeout(()=>{ob.disconnect();no(Error(document.body.innerText))},12000)});return true;")
            proof=js(cmd,"""
              const {api,inspect,checkDraft,saveDraft}=await import('./workflow.js'),{Draft}=await import('./draft.js'),p=await inspect();
              const d=new Draft(await api('document','scenes/a.json')); const before=d.base.text;d.text=before.replace('location:shared','location:absent');
              const {report}=await checkDraft(d,p);let rejected=false;try{await saveDraft(d,p)}catch(e){rejected=e.report?.status==='failed'}
              if(!rejected || (await api('document',d.base.path)).text!==before)throw Error('Invalid save mutated source');
              d.text=before.replace('"x": 600','"x": 320');await saveDraft(d,p);
              return {report,p:(await inspect()).savedRevision};
            """)
            assert proof['report']['diagnostics'][0]['code']=='REF.MISSING' and proof['report']['diagnostics'][0]['pointer']=='/location',proof
            assert json.loads((root/'scenes/a.json').read_text())['objects'][0]['x']==320
            print('PASS: PHP workspace + browser Engine validator; invalid link rejected at /location; scene edit saved.')
            # Use a real activation, especially on browsers that block script-only popups.
            origin_handle=cmd('/window')
            def click(selector):
                element=cmd('/element',{'using':'css selector','value':selector})['element-6066-11e4-a52e-4f735466cecf']
                cmd('/element/'+element+'/click',{})
            click('.menus details:first-child summary');click('#rescan')
            js(cmd,"const end=Date.now()+10000;while(document.querySelector('#savedRevision').textContent!==arguments[0]||document.querySelector('#launch').disabled){if(Date.now()>end)throw Error(document.body.innerText);await new Promise(r=>setTimeout(r,40));}return true;",proof['p'])
            click('#launch')
            js(cmd,"const end=Date.now()+12000;while(document.querySelector('#runningRevision').textContent!==arguments[0]){if(Date.now()>end)throw Error(document.querySelector('#previewDiagnostic').textContent);await new Promise(r=>setTimeout(r,40));}return true;",proof['p'])
            preview_handle=next(h for h in cmd('/window/handles') if h!=origin_handle)
            cmd('/window',{'handle':preview_handle})
            session=js(cmd,"return new URLSearchParams(location.hash.slice(1)).get('session')")
            cmd('/window',{'handle':origin_handle})
            combo=js(cmd,"""
              const w=await import('./workflow.js'); const info=await w.inspect(),{Preview}=await import('./preview.js');
              const p=new Preview(()=>{});p.pair(arguments[0]);window.probeController=p;
              const active=await p.connect(info);
              const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="500"><rect width="1000" height="500" fill="#ee55dd"/></svg>';
              const changed=await w.assignFiles(info,[{file:new File([svg],'room.svg',{type:'image/svg+xml'}),id:'asset:room',index:0}]);
              const refreshed=await p.change('refresh',changed.savedRevision);
              const inspection=await p.request('inspect',{});
              const exp=await w.exportSaved(changed,'proof');
              const raw=await w.api('document','scenes/a.json'),scene=JSON.parse(raw.text);
              scene.objects[0].x+=20;await w.saveDraft({base:raw,text:JSON.stringify(scene)},changed);
              const moved=await w.inspect();let refused=false;
              try{await p.change('refresh',moved.savedRevision)}catch(e){refused=e.diagnostic?.code==='RESET_REQUIRED'&&p.running===changed.savedRevision;}
              if (!refused)throw Error('Expected unchanged running revision after incompatible refresh');
              await p.change('reset',moved.savedRevision);
              return {before:active.runningRevision,after:refreshed.runningRevision,revision:changed.savedRevision,export:exp,inspected:!!inspection.inspection};
            """,session)
            assert combo['before']!=combo['after']==combo['revision'] and combo['inspected'],combo
            assert (tmp/'out/proof/content/manifest.json').exists()
            cmd('/window',{'handle':preview_handle})
            pixel=js(cmd,"await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const c=document.querySelector('canvas');return [...c.getContext('2d').getImageData(c.width/2,c.height/10,1,1).data]")
            assert pixel==[238,85,221,255],pixel
            cmd('/window',None,'DELETE')
            cmd('/window',{'handle':origin_handle})
            disconnected=js(cmd,"const p=window.probeController;try{await p.request('status',{});}catch{}const state=p.state;p.close();return state;")
            assert disconnected=='disconnected',disconnected
            print('PASS: paired Engine, inspect, image refresh/pixels, rejected scene change, reset, disconnection and production export.')
            m=json.loads((root/'manifest.json').read_text());g=json.loads((root/'game.json').read_text())
            for minor in range(9):
                m['schemaSet']=f'1.{minor}.0';m['requires']['minMinor']=minor
                if minor==8:
                    g['hud']={'stylesheet':'theme.css'};(root/'theme.css').write_text('.gd-ui button {color:#eeeeee;}')
                    (root/'game.json').write_text(json.dumps(g))
                    m['notices']=['NOTICE.txt'];(root/'NOTICE.txt').write_text('Demo notice')
                (root/'manifest.json').write_text(json.dumps(m))
                result=js(cmd,"const w=await import('./workflow.js'),p=await w.inspect();return {status:p.report,version:p.schemaSet,revision:p.savedRevision};")
                assert result['status']['status']=='passed' and result['revision'],result
            exp=js(cmd,"const w=await import('./workflow.js');return await w.exportSaved(await w.inspect(),'theme');")
            assert all((Path(exp['destination'])/f).exists() for f in ('theme.css','NOTICE.txt'))
            assert (Path(exp['destination'])/'manifest.json').read_bytes()==(root/'manifest.json').read_bytes()
            cmd('/url',{'url':urljoin(cmd('/url'),exp['preview'])})
            assert_game_started(cmd)
            print('PASS: nine schema sets 1.0–1.8, 1.8 stylesheet and notice exported, game starts at the release verification URL.')
        # Serve exported bytes with the actual production runtime, independently of Studio.
        site=tmp/'static';site.mkdir()
        for f in ('engine','contracts','vendor','index.html'): (site/f).symlink_to(ENGINE/'web'/f)
        (site/'content').symlink_to(tmp/'out/theme/content')
        from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
        from functools import partial
        import threading
        class Quiet(SimpleHTTPRequestHandler):
            def log_message(self,*a): pass
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(site)))
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        try:
            cmd('/url',{'url':f'http://127.0.0.1:{server.server_port}/'})
            assert_game_started(cmd)
            print('PASS: exported 1.8 package starts in production with Studio stopped.')
        finally: server.shutdown(); server.server_close()
        for sample in ['adventure','workshop','probeauftrag','sternwarte']:
            folder=tmp/sample;folder.mkdir();shutil.copytree(ENGINE/'web/content-test'/sample,folder/'src')
            with workspace(folder/'src',folder,log) as url:
                cmd('/url',{'url':url})
                p=js(cmd,"const w=await import('./workflow.js'),p=await w.inspect();return {r:p.report,id:p.savedRevision,assets:p.assets?.length,contexts:p.contexts?.length};")
                assert p['id'] and p['assets'] and p['contexts'],p
                print('PASS: official',sample,'fixture; chapter handoff and scene contexts.')

if __name__=='__main__': main()
