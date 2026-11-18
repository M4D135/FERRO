import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const rendererSource=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');
const gpuSource=readFileSync(new URL('../../src/ferro/webgpu-renderer.js',import.meta.url),'utf8');
const context=vm.createContext({});vm.runInContext(rendererSource,context);
const S=context.FRender.shared;
// Execute the production scene-change methods with inert GPU handles. This
// exercises reference release before another frame, without a browser/device.
function method(source,start,end,scope){
  const at=source.indexOf(start),to=source.indexOf(end,at+start.length);
  assert(at>=0&&to>at,'production method boundaries');
  return new Function('scope','with(scope){return ('+source.slice(at,to).trim()+');}')(scope);
}
function fixture(){
  const old=[{shape:'box',p:[1,2,3],s:[1,2,1],r:[0,0,0],mat:3}],index=S.spatialIndex(old,null),buffer={},fx={shape:'sphere',p:[1,2,3],s:[1,1,1],alpha:.6};
  const fxPack=S.effectsPacker();fxPack([fx],null,[0,0,0]);
  const deleted=[],uploads=[],effectCalls=[],chunk={buffer,entries:index.entries},scope={
    S,...S,localWind:S.localWindState(),partitionState:null,environment:null,world:old,worldIndex:index,backgroundIndex:index,lights:old,
    worldBatch:S.pack(old),shadowLight:old,actorLightPlan:old,stats:{contextLost:false},worldRevision:4,indexRevision:2,
    viewCache:old,torchCache:old,sunCache:old,chunks:new Map([['old',chunk]]),chunkCategories:new WeakMap(),chunkState:{index,epoch:index.delta.epoch},
    lampCasters:old,staticCaches:[{entries:index.entries,batch:S.packIndexed(index.entries)}],
    ordinary:[old[0]],overlay:[old[0]],particles:[fx],overlayParticles:[fx],pdrLots:[old],pdrSlots:[{buffer,lot:old,batch:old,version:1}],probeBatch:old,probeKey:'old',
    packFx(...args){effectCalls.push(args);return fxPack(...args);},packOverlayFx(...args){effectCalls.push(args);return S.pack([]);},
    governor:{reset(){}},autoScale:.7,disposed:false,worldBuffer:{},
    gl:{ARRAY_BUFFER:1,STATIC_DRAW:2,deleteBuffer(b){deleted.push(b);},bindBuffer(){},bufferData(...args){uploads.push(args);}},
    freeBuffer(b){deleted.push(b);},ensureSlot(){throw Error('No buffer allocation is needed to clear the world');}
  };
  return {scope,old,index,buffer,deleted,uploads,effectCalls};
}
function assertReleased(f){
  const s=f.scope;
  assert.equal(s.world.length,0);assert.equal(s.worldIndex.entries.length,0);assert.equal(s.backgroundIndex.entries.length,0);
  assert.notEqual(s.worldIndex,f.index);assert.notEqual(s.chunkState.index,f.index);
  assert.equal(s.chunks.size,0);assert.deepEqual(f.deleted,[f.buffer]);
  assert.equal(s.shadowLight,null);assert.equal(s.actorLightPlan,null);assert.equal(s.lampCasters.length,0);
  assert(s.staticCaches.every(c=>c.entries.length===0&&c.batch.values.length===0));
  for(const name of ['ordinary','overlay','particles','overlayParticles'])assert.equal(s[name].length,0,name);
  assert(s.pdrSlots.every(slot=>slot.lot===null));
  assert(f.effectCalls.length>0&&f.effectCalls.every(args=>args[0].length===0));
  assert.equal(s.stats.staticTotal,0);assert.equal(s.disposed,false);
}

test('WebGL setWorld(empty) releases old chunk index and frame references immediately',()=>{
  const f=fixture(),setWorld=method(rendererSource,'function setWorld(meshes,points,atmosphere,setOptions) {','    function updateWorld(',f.scope);
  setWorld([],[],null,{revisionedMeshes:true});assertReleased(f);
  assert.equal(f.scope.chunkState.index,null);assert.equal(f.scope.chunkState.epoch,0);
  assert.equal(f.scope.viewCache,null);assert.equal(f.scope.torchCache,null);assert.equal(f.scope.sunCache,null);
  assert.equal(f.scope.probeBatch,null);assert.equal(f.scope.probeKey,'');assert.equal(f.scope.pdrLots.length,0);
  assert.equal(f.uploads.length,1);assert.equal(f.uploads[0][1].byteLength,0);
  const replacement=[{shape:'box',p:[8,2,1],s:[2,1,3],r:[0,0,0],mat:4}];
  setWorld(replacement,[],null,{revisionedMeshes:true});
  assert.equal(f.scope.worldIndex.entries[0].mesh,replacement[0]);assert.equal(f.scope.worldIndex.entries[0].sourceState,null);
});

test('WebGL clears references even while its context is lost and skips the GPU upload',()=>{
  const f=fixture();f.scope.stats.contextLost=true;
  method(rendererSource,'function setWorld(meshes,points,atmosphere,setOptions) {','    function updateWorld(',f.scope)([],[],null);
  assertReleased(f);assert.equal(f.uploads.length,0);
});

test('WebGPU setWorld(empty) synchronously rebuilds an empty chunk plan and drops frame references',()=>{
  const f=fixture();
  f.scope.rebuildChunks=method(gpuSource,'function rebuildChunks(){',' function drawChunks(',f.scope);
  method(gpuSource,'function setWorld(meshes,points,atmosphere,setOptions){',' function updateWorld(',f.scope)([],[],null,{revisionedMeshes:true});
  assertReleased(f);assert.equal(f.scope.chunkState.index,f.scope.worldIndex);
  assert(f.scope.pdrSlots.every(slot=>slot.batch===null));assert.equal(f.effectCalls.length,2);
});
