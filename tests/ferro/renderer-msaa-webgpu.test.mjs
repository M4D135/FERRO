// 0.3.87-sols.2 — Fluide ↔ Détaillé à taille constante : resize() libère les cibles multiéchantillonnées. Frontière
// WebGPU inerte qui note chaque destroy() et vérifie, passe par passe, les vues et les groupes liés, comme la
// validation de Chrome (« Destroyed texture used in a submit »). Les nuanceurs ne sont pas exécutés.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

async function fixture(){
 const passes=[],stale=[],noop=()=>{};
 const handle=d=>({...d,destroy:noop});
 const texture=d=>{const t={...d,destroyed:false,destroy(){t.destroyed=true;}};t.createView=()=>({texture:t});return t;};
 const check=(pass,what,view)=>{if(view?.texture?.destroyed)stale.push(pass+' · '+what);};
 const pass=d=>{
  passes.push(d.label);
  for(const a of d.colorAttachments||[]){check(d.label,'couleur',a?.view);check(d.label,'résolution',a?.resolveTarget);}
  check(d.label,'profondeur',d.depthStencilAttachment?.view);
  return {setPipeline:noop,setViewport:noop,setScissorRect:noop,setVertexBuffer:noop,setIndexBuffer:noop,end:noop,draw:noop,drawIndexed:noop,
   setBindGroup(i,g){for(const e of g.entries)check(d.label,'groupe '+(g.label||'sans nom'),e.resource);}};
 };
 const device={
  lost:new Promise(()=>{}),addEventListener:noop,destroy:noop,pushErrorScope:noop,popErrorScope:async()=>null,
  createBuffer:d=>({...handle(d),data:new ArrayBuffer(d.size)}),createTexture:texture,
  createSampler:handle,createBindGroupLayout:handle,createPipelineLayout:handle,
  // Un groupe fige ses ressources à sa création, comme en WebGPU.
  createBindGroup:d=>({label:d.label,entries:d.entries.map(e=>({...e}))}),
  createRenderPipeline:d=>({...handle(d),getBindGroupLayout:()=>({})}),
  createShaderModule:d=>({...handle(d),getCompilationInfo:async()=>({messages:[]})}),
  createCommandEncoder:()=>({beginRenderPass:pass,finish:()=>({}),
   copyTextureToTexture(a,b){check('copie','source',{texture:a.texture});check('copie','cible',{texture:b.texture});}}),
  queue:{submit:noop,writeBuffer:noop,writeTexture:noop,onSubmittedWorkDone:()=>Promise.resolve()}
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
 const renderer=await context.FRenderWebGPU.create(canvas,{msaa:4,reflections:true,naturalLighting:true});
 renderer.resize('high');
 return {renderer,passes,stale};
}

const camera={pos:[0,1.6,0],yaw:0,pitch:0,fov:60,far:120};
const world=[{shape:'box',p:[0,-1,-12],s:[6,.5,6],r:[0,0,0],mat:8}];
// Profils de DESERT : Détaillé = MSAA 4× et reflets ; Fluide = contours lus sur la profondeur, sans MSAA.
const mode=detail=>({time:1,adaptive:false,shadows:false,bloom:true,msaa:detail,reflections:detail,optique:{contours:!detail,contact:{force:.94}}});

test('Fluide ↔ Détaillé à taille constante : aucune passe ne lit une cible multiéchantillonnée libérée',async()=>{
 const f=await fixture();f.renderer.setWorld(world,[],{sunDirection:[.45,.8,.35]});
 for(const detail of [true,false,true,false,true]){
  f.passes.length=0;f.renderer.draw(camera,[],mode(detail));
  assert.equal(f.renderer.stats.msaa,detail?4:0);
  assert.equal(f.passes.includes('FERRO résolution photographique'),detail,'la finition optique résout elle-même le MSAA');
 }
 assert.deepEqual(f.stale,[]);
});
