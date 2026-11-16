import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const context=vm.createContext({});
vm.runInContext(readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8'),context);
const S=context.FRender.shared,revisioned={revisionedMeshes:true};
const mesh=i=>({shape:'box',p:[i%19*3.1,.25+i%4,i%11*2.7],s:[.8+i%3,.5,1.2],r:[0,i*.03,0],color:[.2,.4,.7],mat:i%7,emissive:i%3*.1,detail:i%3});
const scene=n=>Array.from({length:n},(_,i)=>mesh(i));
const rows=index=>Buffer.from(S.packIndexed(index.entries).values.buffer);
const noSnapshots=index=>assert(index.entries.every(e=>e.sourceState===null));
const strictSnapshots=index=>assert(index.entries.every(e=>Array.isArray(e.sourceState)&&e.sourceState.length===21));
function equivalent(index,meshes,env=null){
  const fresh=S.spatialIndex(meshes,env);
  assert.deepEqual(rows(index),rows(fresh));
  assert.deepEqual(Array.from(index.entries,e=>[e.mesh,e.p.join(','),e.radius,e.detail]),Array.from(fresh.entries,e=>[e.mesh,e.p.join(','),e.radius,e.detail]));
  for(const eye of [[0,0,0],[19,2,17],[90,0,-5]]){
    assert.deepEqual(Array.from(index.query(eye,[26,20,12]),e=>e.mesh),Array.from(fresh.query(eye,[26,20,12]),e=>e.mesh));
  }
}
const delta=(before,after,splices)=>({...revisioned,meshDelta:{before,after,splices,full:false}});

test('initial revisioned index omits all value snapshots and preserves packed bytes and queries',()=>{
  const meshes=scene(10000),strict=S.spatialIndex(meshes,null),lean=S.spatialIndex(meshes,null,undefined,revisioned);
  strictSnapshots(strict);noSnapshots(lean);assert.deepEqual(rows(lean),rows(strict));
  equivalent(lean,meshes);
});

test('revised pose, material and color rebuild complete metadata without snapshots',()=>{
  const meshes=scene(160),index=S.spatialIndex(meshes,null,undefined,revisioned),prior=index.entries[5];
  Object.assign(meshes[5],{p:[91,2,-8],s:[3,4,5],r:[.1,.2,.3],color:[.9,.7,.1],mat:8,emissive:.4,detail:2,ground:true,renderRevision:1});
  S.spatialIndex(meshes,null,index,revisioned);
  assert.notEqual(index.entries[5],prior);noSnapshots(index);equivalent(index,meshes);
});

test('sparse mesh deltas omit snapshots for inserted entries and retain exact order',()=>{
  const before=scene(160),index=S.spatialIndex(before,null,undefined,revisioned),added=[mesh(320),mesh(321)],after=[...before.slice(0,5),...added,...before.slice(8)];
  S.spatialIndex(after,null,index,delta(before,after,[{start:5,deleteCount:3,items:added}]));
  assert.equal(index.delta.fast,true);noSnapshots(index);equivalent(index,after);
  const unchanged=after.slice();S.spatialIndex(unchanged,null,index,delta(after,unchanged,[]));
  assert.equal(index.delta.fast,true);noSnapshots(index);equivalent(index,unchanged);
});

test('switching from strict to revisioned releases old snapshots even with an empty delta',()=>{
  const before=scene(160),index=S.spatialIndex(before,null),oldEntries=index.entries.slice(),after=before.slice();
  strictSnapshots(index);
  S.spatialIndex(after,null,index,delta(before,after,[]));
  assert.equal(index.delta.fast,true);noSnapshots(index);
  assert(index.entries.every((e,i)=>e===oldEntries[i]));equivalent(index,after);
  const next=[...after,mesh(999)];S.spatialIndex(next,null,index,delta(after,next,[{start:after.length,deleteCount:0,items:next.slice(-1)}]));
  assert.equal(index.delta.fast,true);noSnapshots(index);equivalent(index,next);
});

test('a first explicit delta releases strict snapshots without rereading retained mesh fields',()=>{
  const before=scene(160),index=S.spatialIndex(before,null),added=mesh(400),after=[...before,added];
  for(const item of before)for(const key of ['p','s','r','color','renderRevision']){
    const value=item[key];Object.defineProperty(item,key,{configurable:true,get(){throw Error('Retained mesh reread: '+key);}});
    Object.defineProperty(item,'restore_'+key,{configurable:true,value});
  }
  S.spatialIndex(after,null,index,delta(before,after,[{start:before.length,deleteCount:0,items:[added]}]));
  assert.equal(index.delta.fast,true);noSnapshots(index);
  for(const item of before)for(const key of ['p','s','r','color','renderRevision']){
    Object.defineProperty(item,key,{configurable:true,writable:true,value:item['restore_'+key]});delete item['restore_'+key];
  }
  equivalent(index,after);
});

test('returning to strict mode detects unrevisioned mutations, then keeps strict checking',()=>{
  const meshes=scene(160),index=S.spatialIndex(meshes,null,undefined,revisioned);
  Object.assign(meshes[2],{p:[-20,10,12],s:[4,8,2],r:[.6,.8,.2],color:[.99,.44,.11],mat:10,emissive:.7,detail:1,ground:true,terrain:'stone',region:'indoor'});
  S.spatialIndex(meshes,null,index);strictSnapshots(index);equivalent(index,meshes);
  const previous=index.entries[2];meshes[2].p[0]=37;meshes[2].color[1]=.87;meshes[3].shape='sphere';
  S.spatialIndex(meshes,null,index);assert.notEqual(index.entries[2],previous);strictSnapshots(index);equivalent(index,meshes);
});

test('revisioned duplicate, reorder, scene replacement and invalid-delta fallbacks stay exact',()=>{
  const a=scene(80),index=S.spatialIndex(a,null,undefined,revisioned);
  for(const list of [[...a,a[2]],[...a].reverse(),a.slice(0,12),scene(28),[]]){
    S.spatialIndex(list,null,index,{...revisioned,meshDelta:{before:[],after:list,full:false,splices:[]}});
    assert.equal(index.delta.fast,false);noSnapshots(index);equivalent(index,list);
  }
});

test('world and background partitions both support the initial opt-in contract',()=>{
  const meshes=scene(12);meshes[3].backgroundWater=true;
  const partition=S.partitionWorld(meshes);
  for(const list of [partition.world,partition.background]){
    const index=S.spatialIndex(list,null,undefined,revisioned);noSnapshots(index);equivalent(index,list);
  }
});
