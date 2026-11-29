import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import '../../src/ferro/renderer.js';
import '../../src/ferro/webgpu-shaders.js';
import '../../src/ferro/webgpu-renderer.js';

// Reuse the pinned EMPRISE instrumented GPU; assertions observe native copies
// and destruction rather than an internal cache flag.
const fixture=readFileSync(new URL('../hosts/emprise/tests/webgpu-renderer.mjs',import.meta.url),'utf8');
const {fakeDevice,install}=new Function('assert',fixture.slice(fixture.indexOf('const constants='),fixture.indexOf('const desc='))+'return {fakeDevice,install}')(assert);
test('immutable terrain lives until the last view on the same device releases it',async()=>{
 const f=fakeDevice(),owner=await FRenderWebGPU.create(install(f).canvas),
  mirror=await FRenderWebGPU.create(install(f).canvas,{sharedGpu:owner.gpu});
 const list=[{sommets:new Float32Array(39),indices:new Uint32Array([0,1,2])}],opt={immutable:true};
 const writes=()=>f.writes.filter(w=>w.buffer.descriptor.label.includes('terrain'));
 owner.setNappes(list,opt);const first=writes();assert.ok(first.length>=3);
 mirror.setNappes(list,opt);assert.equal(writes().length,first.length);
 owner.setNappes([]);assert.ok(first.every(w=>!w.buffer.destroyed));
 mirror.dispose();assert.ok(first.every(w=>w.buffer.destroyed));
 owner.setNappes(list,opt);assert.equal(writes().length,first.length*2);
 owner.dispose();assert.ok(writes().every(w=>w.buffer.destroyed));
});
test('two devices and a mutable view each upload their own terrain',async()=>{
 const a=fakeDevice(),b=fakeDevice(),one=await FRenderWebGPU.create(install(a).canvas),
  two=await FRenderWebGPU.create(install(b).canvas),
  mutable=await FRenderWebGPU.create(install(a).canvas,{sharedGpu:one.gpu});
 const list=[{sommets:new Float32Array(39),indices:new Uint32Array([0,1,2])}];
 one.setNappes(list,{immutable:true});two.setNappes(list,{immutable:true});
 const own=f=>f.writes.filter(w=>w.buffer.descriptor.label==='FERRO terrain vertices');
 assert.equal(own(a).length,1);assert.equal(own(b).length,1);
 mutable.setNappes(list);mutable.setNappes(list);assert.equal(own(a).length,3);
 mutable.dispose();assert.equal(own(a)[0].buffer.destroyed,false);
 assert.ok(own(a).slice(1).every(w=>w.buffer.destroyed));
 one.dispose();assert.equal(own(b)[0].buffer.destroyed,false);two.dispose();
});

test('indices de terrain opt-in à 16 bits, transfert aligné et repli 32 bits',async()=>{
 const gpu=fakeDevice(),r=await FRenderWebGPU.create(install(gpu).canvas,{compactTerrainIndices:true});
 const indices=new Uint32Array([3,1,2]);
 const nappe=(sommets,indices)=>({sommets:new Float32Array(13*sommets),indices});
 r.setNappes([nappe(4,indices),nappe(65537,new Uint32Array([65536,1,2])),nappe(4,new Uint32Array([65539,0,1]))]);
 const writes=gpu.writes.filter(w=>w.buffer.descriptor.label==='FERRO terrain indices');
 assert.deepEqual(writes.map(w=>w.size),[8,12,12]);
 assert.deepEqual(Array.from(new Uint16Array(writes[0].buffer.data,0,4)),[3,1,2,0]);
 assert.deepEqual(Array.from(new Uint32Array(writes[1].buffer.data,0,3)),[65536,1,2]);
 assert.deepEqual(Array.from(new Uint32Array(writes[2].buffer.data,0,3)),[65539,0,1]);
 assert.equal(r.stats.nappeTriangles,3);
 assert.deepEqual(Array.from(indices),[3,1,2]);
 r.dispose();
});
