import {api} from './workflow.js';
import {createEngine} from '/web/engine/runtime.js';
import {createPresentation} from '/web/engine/render.js';

async function until(f) {
  const end=performance.now()+8000;
  do {const value=f();if(value)return value;await new Promise(r=>setTimeout(r,40));} while(performance.now()<end);
  throw Error('Expected Engine observation did not occur.');
}
export async function runScenarios(revision) {
  if (!/^[0-9a-f]{64}$/.test(revision)) throw Error('Select a saved package revision.');
  const {data}=await api('metadata'),cases=data.$scenarios??[];
  if (!Array.isArray(cases)||!cases.length) throw Error('No scenarios declared.');
  const game=document.getElementById('game'), feedback=document.getElementById('feedback');
  const report={revision,status:'passed',scenarios:[]}, root=new URL(`/dev/published/${revision}/`,location.href);
  const engine=createEngine({mode:'development',presentation:createPresentation(game,feedback)});
  for (const spec of cases) {
    let step=0;
    try {
      await engine.enter(root,{revision,chapter:spec.chapter,profile:spec.profile,scene:spec.scene});
      if (!Array.isArray(spec.steps)||!spec.steps.length) throw Error('Expected at least one test step.');
      for (const s of spec.steps) {
        step++;
        if (typeof s.click==='string') {
          const button=await until(()=>[...game.querySelectorAll('button')].find(b=>!b.disabled&&b.getClientRects().length&&b.textContent===s.click));button.click();
        } else if (typeof s.visible==='string') {
          await until(()=>game.innerText.includes(s.visible));
        } else if (typeof s.pointer==='string' && Object.hasOwn(s,'equals')) {
          const parts=s.pointer.split('/').slice(1).map(k=>k.replaceAll('~1','/').replaceAll('~0','~'));
          await until(()=>JSON.stringify(parts.reduce((v,k)=>v?.[k],engine.inspect()))===JSON.stringify(s.equals));
        } else throw Error('Unknown scenario observation.');
      }
      report.scenarios.push({name:spec.name,status:'passed',step});
    } catch(e) {report.status='failed';report.scenarios.push({name:spec.name,status:'failed',step,message:e.diagnostic?.message??e.message});}
  }
  const meta=await api('metadata');
  if(JSON.stringify(meta.data.$scenarios)!==JSON.stringify(cases))throw Error('Scenario definitions changed during verification.');
  await api('metadata','',{revision:meta.revision,data:{...meta.data,$tests:report}});
  return report;
}
const revision=new URL(location.href).searchParams.get('revision');
if(revision) runScenarios(revision).then(r=>document.getElementById('result').textContent=JSON.stringify(r,null,2))
  .catch(e=>document.getElementById('result').textContent=e.message);
