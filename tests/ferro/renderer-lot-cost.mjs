// Optional CPU comparison of the production lot methods; no GPU/FPS inference.
// node tests/ferro/renderer-lot-cost.mjs BASELINE_RENDERER BASELINE_WEBGPU OUTPUT
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
const [oldGL,oldGPU,output]=process.argv.slice(2);
if(!oldGL||!oldGPU||!output)throw Error('Baseline renderer, baseline WebGPU and output paths required');
const current=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8'),gpu=readFileSync(new URL('../../src/ferro/webgpu-renderer.js',import.meta.url),'utf8');
const c={};vm.createContext(c);vm.runInContext(current,c);const S=c.FRender.shared;
const lots=Array.from({length:512},(_,i)=>{
  const near={id:i,detail:'near'},far={id:i,detail:'far'};
  return {centre:[(i%32-16)*18,0,-Math.floor(i/32)*18],rayon:24,bascule:90,lodReferenceFov:60,lodReferenceHeight:1080,
    tampon:{},tamponLoin:{},paquet:near,paquetLoin:far,near:{batch:near},far:{batch:far}};
});
const eye=[3,1,2],axes=S.cameraAxes({yaw:.14,pitch:-.04}),v=Math.tan(Math.PI/6),h=v*16/9,far=6000,canvas={height:1080};
const inside=e=>Math.abs(e.p[0])<100+e.radius&&Math.abs(e.p[2]+80)<100+e.radius;
const extract=(source,start,end,scope)=>new Function('scope','with(scope){return ('+source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start))).trim()+');}')(scope);
const results=[];
for(const backend of ['webgl2','webgpu']){
  const selections=[];
  for(const mode of ['before','after']){
    let sink=0,record=false;const selected=[],lotView=S.lotViewState();
    const renderBatch=backend==='webgl2'?(batch,buffer,upload,shadow)=>{sink+=batch.id;if(record)selected.push([batch.id,batch.detail,shadow]);}:(pass,batch,buffer,shadow)=>{sink+=batch.id;if(record)selected.push([batch.id,batch.detail,shadow]);};
    const scope={S,lotDetailDistance:S.lotDetailDistance,visible:S.visible,lots,lotView,canvas,renderBatch};
    const source=mode==='before'?readFileSync(backend==='webgl2'?oldGL:oldGPU,'utf8'):backend==='webgl2'?current:gpu;
    const draw=backend==='webgl2'?extract(source,'function dessinerLots(','    // BITUME : désindexer',scope):extract(source,'function renderLots(',' function freeTargets',scope);
    const run=()=>{
      if(mode==='after')lotView.prepare(lots,eye,v,canvas.height);
      const accept=mode==='after'?inside:l=>inside({p:l.centre,radius:l.rayon});
      if(backend==='webgl2'){draw(eye,axes,0,v,0,accept);draw(eye,axes,h,v,far);}
      else{draw(null,eye,axes,0,v,0,accept);draw(null,eye,axes,h,v,far);}
    };
    record=true;run();record=false;selections.push(selected);
    for(let i=0;i<250;i++)run();const samples=[];
    for(let batch=0;batch<60;batch++){const start=performance.now();for(let i=0;i<100;i++)run();samples.push((performance.now()-start)/100);}
    samples.sort((a,b)=>a-b);
    results.push({backend,mode,lots:lots.length,passes:2,draws:selected.length,cpuMedianMs:samples[30],cpuP95Ms:samples[57],distanceEvaluations:lots.length*(mode==='before'?2:1),sink});
  }
  assert.deepEqual(selections[0],selections[1],'exact lot order, LOD and pass selection: '+backend);
}
const report={scope:'Production lot traversal on 512 fixed lots and two passes. CPU instrumentation only; no GPU/FPS claim.',sameSelections:true,results};
writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
