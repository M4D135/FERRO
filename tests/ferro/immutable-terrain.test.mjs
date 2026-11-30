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

test('staged WebGPU terrain is invisible, shared on its device and freed on last release',async()=>{
 const f=fakeDevice(),owner=await FRenderWebGPU.create(install(f).canvas),
  mirror=await FRenderWebGPU.create(install(f).canvas,{sharedGpu:owner.gpu});
 const input=[null,1,2].map(n=>n===null?null:{sommets:new Float32Array(39),indices:new Uint32Array([0,1,2])});
 const writes=()=>f.writes.filter(w=>w.buffer.descriptor.label.includes('terrain'));
 owner.setNappes([]);mirror.setNappes([]);
 const a=owner.preparerNappesEnAttente(input),b=mirror.preparerNappesEnAttente(input);
 assert.equal(a.preparer(0),false);assert.equal(a.preparer(2),true);assert.equal(b.preparer(2),false);
 assert.equal(a.preparer(-1),false);assert.equal(b.preparer(1.5),false);assert.equal(b.preparer(1),true);
 assert.equal(owner.stats.nappeTriangles,0);assert.equal(mirror.stats.nappeTriangles,0);
 const copies=writes().slice();assert.equal(copies.filter(w=>w.buffer.descriptor.label==='FERRO terrain indices').length,2);
 owner.setNappes(input,{immutable:true,staticBounds:true,preparation:a});assert.equal(owner.stats.nappeTriangles,2);
 mirror.setNappes(input,{immutable:true,staticBounds:true,preparation:b});assert.equal(mirror.stats.nappeTriangles,2);
 assert.equal(writes().length,copies.length);a.liberer();b.liberer();owner.dispose();
 assert(copies.every(w=>!w.buffer.destroyed));mirror.dispose();assert(copies.every(w=>w.buffer.destroyed));
});

test('staged WebGPU instances match immediate colour and shadow submission across multiple poses',async()=>{
 const dev=fakeDevice(),a=await FRenderWebGPU.create(install(dev).canvas),b=await FRenderWebGPU.create(install(dev).canvas,{sharedGpu:a.gpu});
 const scene={sunDirection:[.4,.8,.3]},mesh=(z,mat)=>({shape:'box',p:[0,1,z],s:[1,2,1],mat,color:[.2,.55,.4]});
 const src=[null,{centre:[0,1,-8],rayon:4,objets:[mesh(-8,1)],loin:[mesh(-8,2)]},
  {centre:[0,1,10],rayon:4,objets:[mesh(10,3)],loin:[mesh(10,4)]}];
 const cam=(z,a)=>({pos:[0,1.6,z],yaw:a,pitch:0,near:.15,far:180}),views=[cam(0,0),cam(0,Math.PI),cam(10,Math.PI/3)];
 const draw=(r,c)=>{r.draw(c,[],{time:4});return dev.submissions.at(-1).map(pass=>[pass.descriptor.label,pass.draws.map(d=>d.args)]);};
 const labels=()=>dev.writes.filter(w=>w.buffer.descriptor.label==='FERRO instances');a.setWorld([],[],scene);b.setWorld([],[],scene);
 const empty=draw(a,views[0]),p=a.preparerLotsEnAttente(src,scene);assert.equal(p.preparer(0),false);
 const first=labels().length;assert.equal(p.preparer(2),true);assert.equal(p.preparer(1),true);assert.equal(p.preparer(1),false);
 const before=labels().length;assert.equal(before-first,4);assert.deepEqual(draw(a,views[0]),empty);
 a.setLots(src,{staticBounds:true,progressif:true,preparation:p});p.liberer();assert.equal(a.preparerLot(0),false);assert.equal(a.preparerLot(1),false);
 assert.equal(labels().length,before);b.setLots(src,{staticBounds:true,progressif:true});
 assert.equal(b.preparerLot(2),true);assert.equal(b.preparerLot(1),true);assert.equal(labels().length,before+4);
 for(const c of views)assert.deepEqual(draw(a,c),draw(b,c));
 assert.notDeepEqual(draw(a,views[0]),empty);
 a.dispose();b.dispose();assert(dev.allocated.every(o=>o.destroyed));
});

test('staged WebGPU cancellation, refreshed instances and device loss release unadopted buffers',async()=>{
 const f=fakeDevice();let lost;f.device.lost=new Promise(resolve=>{lost=resolve;});
 const a=await FRenderWebGPU.create(install(f).canvas),shape={shape:'box',p:[0,0,-6],s:[1,1,1],mat:2};
 const list=[{objets:[shape]}],terrain=[{sommets:new Float32Array(39),indices:new Uint32Array([0,1,2])}];
 const p=a.preparerLotsEnAttente(list);assert.equal(p.preparer(0),true);const first=f.writes.at(-1).buffer;
 list[0].objets=[{...shape,mat:3}];
 a.setLots(list,{progressif:true,preparation:p});assert(first.destroyed);assert.equal(a.preparerLot(0),true);assert.equal(p.preparer(0),false);
 for(let i=0;i<4;i++){const canceled=a.preparerNappesEnAttente(terrain);assert.equal(canceled.preparer(0),true);const last=f.writes.at(-1).buffer;
  canceled.liberer();canceled.liberer();assert(last.destroyed);}
 const t=a.preparerNappesEnAttente(terrain),l=a.preparerLotsEnAttente(list);assert(t.preparer(0));assert(l.preparer(0));
 const last=f.writes.at(-1).buffer;lost({reason:'unknown',message:'test'});await Promise.resolve();
 assert(last.destroyed);assert.equal(l.preparer(0),false);assert.equal(t.preparer(0),false);
 t.liberer();a.dispose();assert(f.allocated.every(x=>x.destroyed));
});

test('a failed staged upload can be retried by another view without losing its earlier mesh',async()=>{
 const f=fakeDevice(),owner=await FRenderWebGPU.create(install(f).canvas),
  mirror=await FRenderWebGPU.create(install(f).canvas,{sharedGpu:owner.gpu});
 const list=[0,1].map(()=>({sommets:new Float32Array(39),indices:new Uint32Array([0,1,2])}));
 const a=owner.preparerNappesEnAttente(list),b=mirror.preparerNappesEnAttente(list);
 assert(a.preparer(0));const previous=f.writes.map(w=>w.buffer),before=f.allocated.length;
 const write=f.device.queue.writeBuffer;
 f.device.queue.writeBuffer=(buffer,...rest)=>{if(buffer.descriptor.label==='FERRO terrain indices')throw Error('device upload failure');write(buffer,...rest);};
 assert.throws(()=>b.preparer(1),/device upload failure/);f.device.queue.writeBuffer=write;
 assert(f.allocated.slice(before).every(r=>r.destroyed));assert(previous.every(r=>!r.destroyed));
 assert(a.preparer(1));b.liberer();owner.setNappes(list,{immutable:true,preparation:a});
 assert.equal(owner.stats.nappeTriangles,2);owner.dispose();mirror.dispose();assert(f.allocated.every(r=>r.destroyed));
});
