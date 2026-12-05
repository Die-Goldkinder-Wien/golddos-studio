"""Author-facing controls, revision conflicts, release gates, and CI on disposable projects."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urljoin
from browser import ENGINE, STUDIO, workspace
from driver import browser,js


def main():
    with tempfile.TemporaryDirectory(prefix='studio-php-workflow-') as td, tempfile.TemporaryFile() as log:
        tmp=Path(td); root=tmp/'source'
        shutil.copytree(ENGINE/'web/content-test',root,ignore=shutil.ignore_patterns('adventure','workshop','sternwarte','probeauftrag'))
        with workspace(root,tmp,log) as url:
            with browser() as cmd:
                cmd('/url',{'url':url+'?workspace=scenes&scene=scene:a&tab=objects'})
                out=js(cmd,"""
                  const el=id=>document.getElementById(id);
                  const until=async f=>{const end=Date.now()+15000;while(!f()){if(Date.now()>end)throw Error(document.body.innerText);await new Promise(r=>setTimeout(r,40));}};
                  await until(()=>document.querySelector('#board [data-object=switch]')&&!el('launch').disabled);
                  if(el('editor').getClientRects().length || el('pageTitle').textContent!=='Raum A')throw Error('Expected the actual scene, not the source file');
                  document.querySelector('#board [data-object=switch]').click();
                  const x=el('posX');x.value=405;x.dispatchEvent(new Event('input'));
                  el('undoEdit').click();if(Number(x.value)!==600)throw Error('Undo did not restore position');
                  el('redoEdit').click();if(Number(x.value)!==405)throw Error('Redo did not restore edit');
                  el('save').click();await until(()=>el('message').textContent==='In der Arbeitskopie gespeichert.');
                  x.value=406;x.dispatchEvent(new Event('input'));
                  return {scope:el('scope').value,draft:el('editor').value};
                """)
                file=root/'scenes/a.json';disk=file.read_text();assert json.loads(disk)['objects'][0]['x']==405
                assert out['scope']=='scene:a' and json.loads(out['draft'])['objects'][0]['x']==406
                file.write_text(disk+'\n')
                r=js(cmd,"""
                  const el=id=>document.getElementById(id);el('save').click();
                  const end=Date.now()+10000;while(el('conflictBar').hidden){if(Date.now()>end)throw Error(el('message').textContent);await new Promise(r=>setTimeout(r,40));}
                  document.querySelector('#conflictBar button').click();
                  return {draft:el('editor').value,disk:el('external').textContent,disabled:el('save').disabled};
                """)
                assert r['disabled'] and r['draft']==out['draft'] and r['disk']==file.read_text()
                print('PASS: visual scene → select object → position/undo/redo → save; stale external edit keeps both versions.')
                cmd('/url',{'url':urljoin(cmd('/url'),'automation.html')})
                r=js(cmd,"""
                  const w=await import('./workflow.js'), p=await w.inspect(),base=await w.api('document','scenes/b.json');
                  const proposal=await w.prepare([{path:'scenes/b.json',base:base.revision,text:base.text+'\\n'},{path:'notes/design.txt',base:null,text:'new note'}]);
                  if((await w.api('fingerprint','notes/design.txt')).revision!==null)throw Error('Proposal already applied');
                  await w.accept(proposal);const c=await w.api('revert','',{id:proposal.ticket});await w.accept(c);
                  const before=await w.api('metadata');
                  const scenario=[{name:'Complete the chapter',chapter:'chapter:one',profile:'profile:fresh',scene:'scene:a',steps:[
                    {click:'Schalter betätigen'},{click:'Nach Raum B'},{pointer:'/context/scene',equals:'scene:b'},{click:'Kapitel abschließen'},{pointer:'/state/earned/completed',equals:true}]}];
                  await w.api('metadata','',{revision:before.revision,data:{$policy:{tests:true},$scenarios:scenario}});
                  let blocked=false;try{await w.exportSaved(p,'pending')}catch(e){blocked=e.messageKey==='export.testsPending'}
                  return {blocked,same:(await w.api('document','scenes/b.json')).revision===base.revision,missing:(await w.api('fingerprint','notes/design.txt')).revision===null};
                """)
                assert r=={'blocked':True,'same':True,'missing':True},r
                print('PASS: proposed batch, explicit acceptance and reversal; mandatory scenario gate blocks export.')
            ci=[sys.executable,str(STUDIO/'tests/ci.py'),url]
            good=subprocess.run([*ci,'--scenarios','--export','ci-proof'],capture_output=True,text=True,timeout=140)
            assert good.returncode==0,(good.stdout,good.stderr)
            report=json.loads(good.stdout)
            assert report['functional']['scenarios'][0]['status']=='passed' and (tmp/'out/ci-proof/content/manifest.json').exists()
            print('PASS: optional CI verifies mandatory progression through real Engine, JSON result, success exit and verified export.')
            scene=json.loads(file.read_text());scene['location']='location:missing';file.write_text(json.dumps(scene))
            bad=subprocess.run([*ci,'--scope','scene:a'],capture_output=True,text=True,timeout=120)
            assert bad.returncode==1 and json.loads(bad.stdout)['diagnostics'][0]['pointer']=='/location',(bad.stdout,bad.stderr)
            print('PASS: CI reports failed scene reference with machine-readable pointer and non-zero exit.')

if __name__=='__main__': main()
