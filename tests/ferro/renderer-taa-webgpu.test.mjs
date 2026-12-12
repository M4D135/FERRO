// 0.3.60 — anticrénelage temporel (TAA), opt-in par fx.taa. Frontière WebGPU inerte : on vérifie les passes, les copies,
// les uniformes écrits et le basculement du MSAA, pas l'exécution des nuanceurs (le banc navigateur des jeux s'en charge).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

async function fixture(creation={}){
  const passes=[],copies=[],buffers=[],draws=[],noop=()=>{};
  const handle=d=>({...d,destroy:noop});
  const texture=d=>({...handle(d),createView:()=>({texture:d})});
  const pass=descriptor=>{passes.push(descriptor.label);let pipeline=null;return {
    setPipeline(p){pipeline=p;},setBindGroup:noop,setViewport:noop,setScissorRect:noop,setVertexBuffer:noop,setIndexBuffer:noop,end:noop,
    draw(){draws.push({pass:descriptor.label,pipeline:pipeline?.label});},
    drawIndexed(){draws.push({pass:descriptor.label,pipeline:pipeline?.label});}};};
  const device={
    lost:new Promise(()=>{}),addEventListener:noop,destroy:noop,pushErrorScope:noop,popErrorScope:async()=>null,
    createBuffer:d=>{const b={...handle(d),data:new ArrayBuffer(d.size)};buffers.push(b);return b;},createTexture:texture,
    createSampler:handle,createBindGroupLayout:handle,createPipelineLayout:handle,createBindGroup:handle,
    createRenderPipeline:d=>({...handle(d),getBindGroupLayout:()=>({})}),
    createShaderModule:d=>({...handle(d),getCompilationInfo:async()=>({messages:[]})}),
    createCommandEncoder:()=>({beginRenderPass:pass,finish:()=>({}),copyTextureToTexture:(a,b)=>copies.push([a.texture,b.texture])}),
    queue:{submit:noop,writeTexture:noop,onSubmittedWorkDone:()=>Promise.resolve(),
      writeBuffer(buffer,offset,input){
        const data=ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input);
        new Uint8Array(buffer.data).set(data,offset);
      }}
  };
  const adapter={features:new Set(),requestDevice:async()=>device};
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,
    getContext:()=>({configure:noop,unconfigure:noop,getCurrentTexture:()=>texture({label:'canvas'})})};
  const context=vm.createContext({devicePixelRatio:1,setTimeout,clearTimeout,
    navigator:{gpu:{requestAdapter:async()=>adapter,getPreferredCanvasFormat:()=>'bgra8unorm'}},
    GPUBufferUsage:{COPY_DST:1,VERTEX:2,INDEX:4,UNIFORM:8},
    GPUTextureUsage:{RENDER_ATTACHMENT:1,TEXTURE_BINDING:2,COPY_SRC:4,COPY_DST:8},
    GPUShaderStage:{VERTEX:1,FRAGMENT:2}});
  for(const file of ['renderer.js','webgpu-shaders.js','webgpu-renderer.js'])
    vm.runInContext(readFileSync(new URL('../../src/ferro/'+file,import.meta.url),'utf8'),context);
  const renderer=await context.FRenderWebGPU.create(canvas,{msaa:4,reflections:false,...creation});
  renderer.resize('high');
  // Le manifeste vient d'un autre royaume (vm) : copie JSON pour les comparaisons strictes.
  const programs=JSON.parse(JSON.stringify(context.FRenderWebGPUShaders.programs));
  // Lit un champ d'uniformes dans le dernier tampon écrit pour cette liaison (programme:emplacement).
  const uniform=(key,field,count)=>{
    const [name]=key.split(':'),f=programs[name].uniforms.fields.find(x=>x.name===field);
    const b=buffers.filter(x=>x.label===key).at(-1);assert(b,'tampon '+key);
    return Array.from(new Float32Array(b.data,f.offset,count));
  };
  return {renderer,passes,copies,draws,uniform,programs};
}

const camera={pos:[0,1.6,0],yaw:0,pitch:0,fov:60,far:120};
const sun={sunDirection:[.45,.8,.35]};
const world=[{shape:'box',p:[0,-1,-12],s:[6,.5,6],r:[0,0,0],mat:8}];
const spark={shape:'sphere',p:[0,1,-5],s:[.2,.2,.2],r:[0,0,0],mat:0,fx:true,alpha:.5,color:[1,.6,.2]};
const frame=(f,fx,cam=camera,dynamic=[])=>{f.passes.length=f.copies.length=f.draws.length=0;f.renderer.draw(cam,dynamic,{time:1,adaptive:false,shadows:false,bloom:true,msaa:true,...fx});};

test('le shader TAA est un programme natif embarqué, profondeur lue sans filtrage',async()=>{
  const {programs}=await fixture();
  assert.equal(programs.taa.source,'native');
  assert.deepEqual(programs.taa.textures.map(t=>[t.name,t.sampleType]),[['uCurrent','float'],['uHistory','float'],['uDepth','depth'],['uPrevDepth','depth']]);
  assert.deepEqual(programs.taa.uniforms.fields.map(f=>f.name),['uTexel','uJitter','uReset','uResolution','uReproject']);
  assert(programs.world.uniforms.fields.some(f=>f.name==='uFrameNoise'),'le fondu des modèles reçoit le décalage d’image');
});

test('sans fx.taa le rendu reste celui de la 0.3.59 : MSAA, aucune passe ni copie TAA, motif de fondu fixe',async()=>{
  const f=await fixture();f.renderer.setWorld(world,[],sun);
  frame(f,{});const vp1=f.uniform('world:main','uViewProjection',16);
  frame(f,{},camera,[spark]);
  assert.equal(f.renderer.stats.taa,false);assert.equal(f.renderer.stats.msaa,4);
  assert(!f.passes.includes('FERRO taa')&&!f.passes.includes('FERRO scene effects'));
  assert.equal(f.copies.length,0);
  assert.deepEqual(f.uniform('world:main','uViewProjection',16),vp1,'aucune gigue');
  assert.deepEqual(f.uniform('world:main','uFrameNoise',1),[0]);
  assert(f.draws.some(d=>d.pass==='FERRO scene'&&/^FERRO fx/.test(d.pipeline)),'les particules restent dans la passe de scène');
});

test('avec fx.taa : MSAA coupé, gigue, résolution puis copie, particules après la résolution et hors historique',async()=>{
  const f=await fixture();f.renderer.setWorld(world,[],sun);
  frame(f,{taa:true},camera,[spark]);
  assert.equal(f.renderer.stats.taa,true);assert.equal(f.renderer.stats.msaa,0);
  const order=['FERRO scene','FERRO taa','FERRO scene effects'].map(l=>f.passes.indexOf(l));
  assert(order.every(i=>i>=0)&&order[0]<order[1]&&order[1]<order[2],'scène, TAA, effets : '+f.passes.join(' > '));
  assert.equal(f.copies.length,2,'historique vers la scène, profondeur vers celle de l’image suivante');
  assert.deepEqual(f.copies.map(([a])=>a.format).sort(),['depth32float','rgba16float']);
  assert(f.draws.some(d=>d.pass==='FERRO scene effects'&&/^FERRO fx/.test(d.pipeline)));
  assert(!f.draws.some(d=>d.pass==='FERRO scene'&&/^FERRO fx/.test(d.pipeline)),'aucune particule dans l’historique');
  assert(f.draws.some(d=>d.pass==='FERRO taa'&&/^FERRO taa:1:/.test(d.pipeline)));
  const vp1=f.uniform('world:main','uViewProjection',16);
  frame(f,{taa:true});
  const vp2=f.uniform('world:main','uViewProjection',16);
  assert.notDeepEqual(vp2,vp1,'la projection change d’une image à l’autre (Halton)');
  const jitter=f.uniform('taa:b','uJitter',2);
  assert(jitter.every(v=>Math.abs(v)>0&&Math.abs(v)<=1/360),'gigue sous le pixel : '+jitter);
  assert(Math.abs(f.uniform('world:main','uFrameNoise',1)[0]-.61803398875)<1e-5,'décalage du fondu à la 2e image');
});

test('historique : remise à zéro à la première image, sur coupe de caméra et à la demande ; reprojection identité à l’arrêt',async()=>{
  const f=await fixture();f.renderer.setWorld(world,[],sun);
  frame(f,{taa:true});assert.equal(f.uniform('taa:a','uReset',1)[0],1,'première image');
  frame(f,{taa:true});assert.equal(f.uniform('taa:b','uReset',1)[0],0,'caméra immobile');
  const [,,a,b]=f.uniform('taa:b','uReset',4),near=b/(a-1),far=b/(a+1);
  assert(near>0&&far>near&&Math.abs(far-120)<1,'zw = projection[10] et [14] : proche '+near+', lointain '+far);
  const m=f.uniform('taa:b','uReproject',16),identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  assert(m.every((v,i)=>Math.abs(v-identity[i])<1e-4),'reprojection identité : '+m.map(v=>v.toFixed(3)));
  frame(f,{taa:true},{...camera,pos:[20,1.6,0]});assert.equal(f.uniform('taa:a','uReset',1)[0],1,'saut de 20 m');
  frame(f,{taa:true},{...camera,pos:[20,1.6,0]});assert.equal(f.uniform('taa:b','uReset',1)[0],0);
  frame(f,{taa:true,taaReset:true},{...camera,pos:[20,1.6,0]});assert.equal(f.uniform('taa:a','uReset',1)[0],1,'fx.taaReset');
  // Un rendu secondaire sans TAA (rétroviseur) entre deux images ne touche pas l'historique ; un trou de temps, si.
  frame(f,{taa:true},{...camera,pos:[20,1.6,0]});
  frame(f,{},{...camera,pos:[20,1.6,-3],yaw:3});frame(f,{taa:true},{...camera,pos:[20,1.6,0]});
  assert.equal(f.uniform('taa:a','uReset',1)[0],0,'rétroviseur intercalé : historique conservé (7e image TAA, emplacement a)');
  frame(f,{taa:true,time:1.5},{...camera,pos:[20,1.6,0]});
  assert.equal(f.uniform('taa:b','uReset',1)[0],1,'0,5 s sans image TAA : historique remis à zéro (8e, emplacement b)');
});

test('cockpit sous TAA : dessiné après la résolution, sans gigue, dans une cible 4× remplie par l’image résolue',async()=>{
  const f=await fixture();f.renderer.setWorld(world,[],sun);
  const wheel={shape:'box',p:[0,1.2,-.6],s:[.3,.3,.05],r:[0,0,0],mat:3,overlay:true};
  frame(f,{taa:true},camera,[wheel]);frame(f,{taa:true},camera,[wheel]);
  const passes=f.passes,taa=passes.indexOf('FERRO taa'),close=passes.indexOf('FERRO close weapon');
  assert(taa>=0&&close>taa,'cockpit après la résolution : '+passes.join(' > '));
  const drawn=f.draws.filter(d=>d.pass==='FERRO close weapon');
  assert(/^FERRO copy .*:4$/.test(drawn[0].pipeline),'la cible 4× reçoit d’abord l’image résolue : '+drawn[0].pipeline);
  assert(drawn.slice(1).length&&drawn.slice(1).every(d=>/^FERRO world:4:/.test(d.pipeline)),'habitacle en 4 échantillons : '+drawn.map(d=>d.pipeline));
  assert.equal(f.renderer.stats.msaa,0,'la scène reste sans MSAA');
  // Matrice du cockpit sans gigue : la même aux deux images, quand celle du monde change.
  const a1=f.uniform('world:overlay','uViewProjection',16);frame(f,{taa:true},camera,[wheel]);
  assert.deepEqual(f.uniform('world:overlay','uViewProjection',16),a1);
});

test('qualité basse : fx.taa est ignoré',async()=>{
  const f=await fixture();f.renderer.setWorld(world,[],sun);f.renderer.resize('low');
  frame(f,{taa:true});
  assert.equal(f.renderer.stats.taa,false);assert(!f.passes.includes('FERRO taa'));
});
