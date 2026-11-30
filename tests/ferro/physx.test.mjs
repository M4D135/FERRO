import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const c={console,URL,TextEncoder,TextDecoder,performance,setTimeout,clearTimeout,atob};
c.window=c;c.self=c;c.globalThis=c;vm.createContext(c);
for(const name of ['physx-runtime','physx','physics-geometry','engine'])vm.runInContext(readFileSync(new URL('../../src/ferro/'+name+'.js',import.meta.url),'utf8'),c,{filename:name+'.js'});
const F=c.FPhysX,near=(a,b,e=1e-4)=>assert(Math.abs(a-b)<=e,`${a} != ${b}`);
const [sdk,second]=await Promise.all([F.init(),F.init()]);
test('real embedded WASM initializes once without network access',()=>{
 assert.equal(sdk,second);assert.equal(F.status().version,'5.12.0');assert(F.isReady());
 assert.equal(typeof c.fetch,'undefined');assert.equal(typeof c.XMLHttpRequest,'undefined');
 assert.equal(c.FERRO.capabilities().physx,true);
});
test('two real scenes simulate gravity, contact, impulse and static removal independently',()=>{
 const a=c.FERRO.createRigidWorld(),b=F.createWorld({gravity:[0,-20,0]});
 try{
  a.setStatics([{minX:-10,maxX:10,minY:-1,maxY:0,minZ:-10,maxZ:10}]);
  const id=a.addBox([0,3,0],[.5,.5,.5],{mass:2,friction:0}),other=b.addBox([0,3,0],[.5,.5,.5]);
  for(let i=0;i<120;i++){a.step(1/60);b.step(1/60);}
  near(a.readPose(id)[1],.5,.015);assert(b.readPose(other)[1]<-20);
  a.impulse(id,[10,0,0]);a.step(1/60);near(a.readVelocity(id)[0],5,.05);
  a.setStatics([]);for(let i=0;i<30;i++)a.step(1/60);assert(a.readPose(id)[1]<0);
  a.remove(id);assert.equal(a.readPose(id),null);
 }finally{a.dispose();b.dispose();}
});
test('CCD stops a 600-unit/s body at a 0.02-unit wall, unlike discrete motion',()=>{
 for(const ccd of [false,true]){
  const w=F.createWorld({gravity:[0,0,0]});
  try{
   w.setStatics([{center:[0,0,0],half:[.01,5,5]}]);const id=w.addSphere([-1,0,0],.1,{ccd,friction:0,restitution:0});
   w.setVelocity(id,[600,0,0]);w.step(1/60);const x=w.readPose(id)[0];
   if(ccd){assert(x<-.09999&&x>-.13,'CCD body tunneled: '+x);}else assert(x>5,'control must demonstrate discrete tunneling');
  }finally{w.dispose();}
 }
});
test('capsule geometry is vertical and masks can intentionally disable contact',()=>{
 const w=F.createWorld({gravity:[0,0,0]});
 try{
  const id=w.addCapsule([0,3,0],.3,2,{mass:2}),bounds=w._bodies.get(id).actor.getWorldBounds(1);
  near(bounds.get_maximum().get_y()-bounds.get_minimum().get_y(),2,.001);
  near(bounds.get_maximum().get_x()-bounds.get_minimum().get_x(),.6,.001);
  w.setStatics([{center:[0,0,0],half:[.01,5,5]}]);const pass=w.addSphere([-1,0,0],.1,{ccd:true,mask:0});
  w.setVelocity(pass,[600,0,0]);w.step(1/60);assert(w.readPose(pass)[0]>5);
 }finally{w.dispose();}
});
test('real box sweep returns distance, normals, initial overlap and zero-motion behavior',()=>{
 const wall={minX:2.95,maxX:3.05,minY:-5,maxY:5,minZ:-5,maxZ:5};
 const q=F.sweepBox([0,0,0],[.5,.5,.5],[10,0,0],wall);assert(q.hit);near(q.distance,2.45);near(q.fraction,.245);near(q.nx,-1);
 assert(!F.sweepBox([0,0,0],[.5,.5,.5],[-10,0,0],wall).hit);
 assert(!F.sweepBox([0,0,0],[.5,.5,.5],[0,0,0],wall).hit);
 assert.equal(F.sweepBox([3,0,0],[.5,.5,.5],[1,0,0],wall).distance,0);
 assert(F.overlapBox([3,0,0],[.5,.5,.5],wall));assert(!F.overlapBox([0,0,0],[.5,.5,.5],wall));assert(F.queryCount>0);
});
test('fixed timestep, invalid arguments and disposed worlds have explicit behavior',()=>{
 const w=F.createWorld({gravity:[0,0,0]}),id=w.addBox([0,0,0],[.5,.5,.5]);w.setVelocity(id,[6,0,0]);
 assert.equal(w.step(0),false);assert.equal(w.step(1/120),false);near(w.readPose(id)[0],0);w.step(1/120);near(w.readPose(id)[0],.1);
 for(const f of [()=>w.addBox([0,0],[1,1,1]),()=>w.addBox([0,0,NaN],[1,1,1]),()=>w.addBox([0,0,0],[0,1,1]),()=>w.addBox([0,0,0],[1,1,1],{mass:0}),()=>w.addBox([0,0,0],[1,1,1],{type:'fake'}),()=>w.step(-1),()=>F.createWorld({fixedStep:0})])assert.throws(f);
 w.dispose();w.dispose();assert.throws(()=>w.step(1/60));assert.throws(()=>w.addBox([0,0,0],[1,1,1]));
});
test('kinematic bodies follow targets and ignore dynamic impulses',()=>{
 const w=F.createWorld({gravity:[0,0,0]});
 try{
  const id=w.addBox([0,0,0],[.5,.5,.5],{type:'kinematic'});
  w.impulse(id,[50,0,0]);w.setVelocity(id,[50,0,0]);w.step(1/60);near(w.readPose(id)[0],0);
  w.setKinematicTarget(id,[2,0,0,0,0,0,1]);w.step(1/60);near(w.readPose(id)[0],2);
 }finally{w.dispose();}
});
test('world resources can be repeatedly created and released',()=>{
 for(let i=0;i<20;i++){const w=F.createWorld(),id=w.addBox([0,2,0],[.5,.5,.5]);w.step(1/60);assert(w.readPose(id)[1]<2);w.dispose();}
 assert.equal(F.status().worlds,0);
});
test('the common kinematic collision path actually executes PhysX sweeps',()=>{
 const before=F.queryCount,wall={minX:3,maxX:3.02,minY:-5,maxY:5,minZ:-5,maxZ:5};
 const q=c.FPhysicsGeometry.clampBox([0,0,0],[10,0,0],[.5,.5,.5],[wall],{axis:0});
 assert(q.hit);assert(q.x<=2.5&&q.x>=2.49);assert(F.queryCount>before);
});

test('retired worlds release a bounded number of actors and may be disposed synchronously mid-retirement',()=>{
 const w=F.createWorld({contacts:true}), live=F.createWorld();
 try{
  const floor={minX:-1,maxX:1,minY:-1,maxY:0,minZ:-1,maxZ:1};
  w.setStatics([floor,floor]);
  for(let i=0;i<7;i++) w.addBox([0,i+1,0],[.25,.25,.25]);
  const id=live.addBox([0,3,0],[.5,.5,.5]);
  const count=()=>w._bodies.size+w._statics.length;
  assert.throws(()=>w.disposeStep(0),/positive/);
  assert.equal(count(),9);
  for(const n of [6,3,0]){
   assert.equal(w.disposeStep(3),n===0);
   assert.equal(count(),n);
   assert.throws(()=>w.step(1/60),/disposed/);
   live.step(1/60);
  }
  assert(live.readPose(id)[1]<3);
  assert.equal(w.disposeStep(1),true);
  assert.equal(live.disposeStep(1),true);
 }finally{w.dispose();live.dispose();}
 const partial=F.createWorld();
 try{
  for(let i=0;i<3;i++)partial.addBox([i,1,0],[.5,.5,.5]);
  assert.equal(partial.disposeStep(1),false);
 }finally{partial.dispose();}
 assert.equal(partial.disposeStep(1),true);
});
