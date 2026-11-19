// Real embedded PhysX WASM. These tests never mock a solver or rewrite a pose
// after a step; forces, wheel collisions and road support come from PhysX.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const c={console,URL,TextEncoder,TextDecoder,performance,setTimeout,clearTimeout,atob};
c.window=c;c.self=c;c.globalThis=c;vm.createContext(c);
for(const name of ['physx-runtime','physx'])vm.runInContext(readFileSync(new URL('../../src/ferro/'+name+'.js',import.meta.url),'utf8'),c,{filename:name+'.js'});
const F=c.FPhysX,P=await F.init(),near=(a,b,e=1e-4)=>assert(Math.abs(a-b)<e,`${a} != ${b}`);
const quiet={gravity:[0,0,0],fixedStep:1/120,maxSubSteps:1};
const body={linearDamping:0,angularDamping:0,ccd:true};

test('600 kg mass, explicit inertia and centre of mass determine real linear/angular motion',()=>{
 const w=F.createWorld(quiet);
 try{
  const id=w.addBox([0,0,0],[1,.2,.5],{...body,mass:600,inertia:[100,200,300],centerOfMass:[-.162,.33,0],quaternion:[0,Math.sin(.3),0,Math.cos(.3)],solverIterations:[8,2]});
  const actor=w._bodies.get(id).actor;near(actor.getMass(),600);const inertia=actor.getMassSpaceInertiaTensor();near(inertia.get_x(),100);near(inertia.get_y(),200);near(inertia.get_z(),300);
  const com=actor.getCMassLocalPose().get_p();near(com.get_x(),-.162);near(com.get_y(),.33);
  for(let i=0;i<120;i++){w.force(id,[600,0,0]);w.torque(id,[0,120,0]);w.step(1/120);}
  near(w.readVelocity(id)[0],1,.002);near(w.readAngularVelocity(id)[1],.6,.002);
 }finally{w.dispose();}
});

test('a force at a world point produces the expected torque, without setting velocity or pose',()=>{
 const w=F.createWorld(quiet);
 try{
  const id=w.addBox([0,0,0],[.5,.5,.5],{...body,mass:2,inertia:[1,1,1]});
  w.force(id,[0,120,0],[1,0,0]);w.step(1/120);
  near(w.readVelocity(id)[1],.5,.001);near(w.readAngularVelocity(id)[2],1,.001);
  w.setAngularVelocity(id,[0,0,3]);near(w.readAngularVelocity(id)[2],3);
  w.setPose(id,[4,5,6,0,0,0,1]);assert.deepEqual([...w.readPose(id)],[4,5,6,0,0,0,1]);near(w.readAngularVelocity(id)[2],3);
 }finally{w.dispose();}
});

test('oriented static boxes expose their real sloped surface to raycasts',()=>{
 const w=F.createWorld(quiet);
 try{
  const angle=Math.PI/6,id=w.addBox([0,0,0],[3,.25,.5],{type:'static',quaternion:[0,0,Math.sin(angle/2),Math.cos(angle/2)],group:2,queryGroup:2});
  const hit=w.raycast([1,5,0],[0,-1,0],10,{mask:2});assert(hit.hit);assert.equal(hit.body,id);
  near(hit.y,(.25+Math.sin(angle))/Math.cos(angle),.001);near(hit.nx,-.5,.001);near(hit.ny,Math.cos(angle),.001);
 }finally{w.dispose();}
});

test('a cooked road triangle mesh supports a dynamic sphere and disappears on removal',()=>{
 const w=F.createWorld({fixedStep:1/120,maxSubSteps:1});
 try{
  const road=w.addTriangleMesh(new Float32Array([-5,-1,-5,5,1,-5,-5,-1,5,5,1,5]),new Uint32Array([0,2,1,1,2,3]),{group:1,queryGroup:1,friction:1});
  const h=w.raycast([1,5,0],[0,-1,0],10,{mask:1});assert(h.hit);assert.equal(h.body,road);near(h.y,.2,.001);near(h.nx,-.2/Math.sqrt(1.04),.001);near(h.ny,1/Math.sqrt(1.04),.001);
  const id=w.addSphere([0,2,0],.25,{...body,mass:2,friction:1});for(let i=0;i<240;i++)w.step(1/120);
  const p=w.readPose(id);assert(p[1]-.2*p[0]>.23,'sphere passed through exact road mesh');assert(p[1]-.2*p[0]<.29,'sphere never settled');
  w.remove(road);assert(!w.raycast([0,5,0],[0,-1,0],10,{mask:1}).hit);for(let i=0;i<60;i++)w.step(1/120);assert(w.readPose(id)[1]<p[1]-.5);
 }finally{w.dispose();}
});

test('mesh instance position/quaternion are preserved without changing its source vertices',()=>{
 const w=F.createWorld(quiet),points=[-2,0,-2,2,0,-2,-2,0,2,2,0,2],before=points.slice();
 try{
  const a=.2,id=w.addTriangleMesh(points,[0,2,1,1,2,3],{pos:[3,2,0],quaternion:[0,0,Math.sin(a/2),Math.cos(a/2)],group:1});
  const hit=w.raycast([3,5,0],[0,-1,0],10,{mask:1});assert(hit.hit);assert.equal(hit.body,id);near(hit.y,2,.001);near(hit.nx,-Math.sin(a),.001);assert.deepEqual(points,before);
 }finally{w.dispose();}
});

test('cooked raycast faceIndex maps back to input triangles after reordering and removal',()=>{
 const w=F.createWorld(quiet),vertices=[],indices=[0,0,0],order=Array.from({length:64},(_,i)=>(i*37)%64);
 for(let i=0;i<64;i++){const x=(i%8)*2,z=Math.floor(i/8)*2;vertices.push(x-.4,0,z-.4,x+.4,0,z-.4,x,0,z+.4);}
 for(const i of order)indices.push(i*3,i*3+2,i*3+1);
 try{
  const id=w.addTriangleMesh(vertices,indices,{group:1});assert.equal(w._bodies.get(id).faceRemap.length,64,'degenerate source triangle must be removed by cooking');
  for(let k=0;k<order.length;k++){
   const i=order[k],h=w.raycast([(i%8)*2,2,Math.floor(i/8)*2-.1],[0,-1,0],4,{mask:1});
   assert(h.hit);assert.equal(h.body,id);assert.equal(h.faceIndex,k+1,'source material index lost during mesh cooking');
  }
 }finally{w.dispose();}
});

test('suspension rays filter ground, exclude dynamic self and find the nearest beyond ten touches',()=>{
 const w=F.createWorld(quiet),out={};
 try{
  const road=w.addBox([0,-.5,0],[4,.5,4],{type:'static',group:1}),obstacle=w.addBox([0,2,0],[1,.5,1],{type:'static',group:2});
  const self=w.addBox([0,4,0],[1,.5,1],{...body,group:4});
  assert.equal(w.raycast([0,6,0],[0,-5,0],30,{mask:1},out),out);assert.equal(out.body,road);near(out.distance,6);
  assert.equal(w.raycast([0,6,0],[0,-1,0],30,{mask:2}).body,obstacle);
  assert(!w.raycast([0,6,0],[0,-1,0],30,{mask:4}).hit);
  assert.equal(w.raycast([0,6,0],[0,-1,0],30,{mask:4,staticOnly:false}).body,self);
  assert(!w.raycast([0,6,0],[0,-1,0],30,{mask:0},out).hit);assert.equal(out.distance,Infinity);
  for(let i=1;i<=24;i++)w.addBox([0,-i-.5,0],[1,.1,1],{type:'static',group:1});
  const many=w.raycast([0,6,0],[0,-1,0],40,{mask:1});assert(w._scratch.rayResult.getNbAnyHits()>10);assert.equal(many.body,road);near(many.distance,6);
 }finally{w.dispose();}
});

test('compound wheel shapes collide and local suspension pose changes do not teleport the chassis',()=>{
 const w=F.createWorld(quiet);
 try{
  const id=w.addCompound([0,3,0],[{type:'box',half:[1,.15,.4]},{type:'sphere',radius:.3,pose:[1,-.2,0,0,0,0,1]}],{...body,mass:600,inertia:[100,200,300],group:4});
  assert.equal(w._bodies.get(id).actor.getNbShapes(),2);const pose=[...w.readPose(id)];
  w.setShapePose(id,1,[3,0,0,0,0,0,1]);assert.deepEqual([...w.readPose(id)],pose);
  const h=w.raycast([3,5,0],[0,-1,0],10,{mask:4,staticOnly:false});assert(h.hit);assert.equal(h.body,id);near(h.y,3.3,.001);
 }finally{w.dispose();}
});

test('offset wheel-to-wheel contact generates real vertical impulse and movement',()=>{
 const w=F.createWorld({...quiet,contacts:true}),wheel=[{type:'sphere',radius:.5}];
 try{
  const a=w.addCompound([-1.1,0,0],wheel,{...body,mass:600,inertia:[100,100,100],friction:0});
  const b=w.addCompound([0,.5,0],wheel,{...body,mass:600,inertia:[100,100,100],friction:0});
  w.setVelocity(a,[6,0,0]);let verticalImpulse=0;
  for(let i=0;i<30;i++){w.step(1/120);for(let k=0;k<w.contacts.count;k++){const p=w.contacts.points[k];assert([a,b].includes(p.a)&&[a,b].includes(p.b));verticalImpulse+=Math.abs(p.iy);}}
  assert(verticalImpulse>10,'no native vertical contact impulse');assert(w.readVelocity(b)[1]>.1,'wheel contact did not lift second actor');assert(w.readPose(b)[1]>.51);
 }finally{w.dispose();}
});

test('cooked cylindrical convex wheels preserve width and produce native wheel-to-wheel lift',()=>{
 const w=F.createWorld({...quiet,contacts:true}),vertices=[];
 for(const z of [-.14,.14])for(let i=0;i<16;i++){const a=i*Math.PI/8;vertices.push(.29*Math.cos(a),.29*Math.sin(a),z);}
 const before=vertices.slice(),wheel=[{type:'convex',vertices,group:4,mask:6}];
 try{
  const a=w.addCompound([-.8,0,0],wheel,{...body,mass:600,inertia:[100,100,100],friction:0});
  const b=w.addCompound([0,.25,0],wheel,{...body,mass:600,inertia:[100,100,100],friction:0});
  const face=w.raycast([-.8,0,1],[0,0,-1],2,{mask:4,staticOnly:false});assert(face.hit);near(face.z,.14,.001);
  assert(!w.raycast([-.8,1,.2],[0,-1,0],2,{mask:4,staticOnly:false}).hit,'cylinder must not have the lateral reach of a sphere');
  assert(!w.raycast([-.8+.28,.28,1],[0,0,-1],2,{mask:4,staticOnly:false}).hit,'convex cylinder must not behave as a box');
  w.setVelocity(a,[6,0,0]);let verticalImpulse=0;
  for(let i=0;i<25;i++){w.step(1/120);for(let k=0;k<w.contacts.count;k++)verticalImpulse+=Math.abs(w.contacts.points[k].iy);}
  assert(verticalImpulse>10);assert(w.readVelocity(b)[1]>.1);assert(w.readPose(b)[1]>.26);assert.deepEqual(vertices,before);
  w.remove(a);w.remove(b);assert(!w.raycast([0,0,1],[0,0,-1],2,{mask:4,staticOnly:false}).hit);
 }finally{w.dispose();}
});

test('native contact normals point b to a and impulses act on a, with bounded reusable output',()=>{
 const w=F.createWorld({fixedStep:1/120,contacts:true,maxContactPoints:1});
 try{
  const floor=w.addBox([0,-.5,0],[5,.5,5],{type:'static'}),id=w.addBox([0,2,0],[.5,.5,.5],{...body,mass:2});
  const state=w.contacts,point=state.points[0];let seen=false,dropped=false;
  for(let i=0;i<120;i++){
   w.step(1/120);assert.equal(w.contacts,state);assert.equal(w.contacts.points[0],point);assert(w.contacts.count<=1);dropped||=w.contacts.dropped>0;
   if(w.contacts.count){seen=true;const p=point,sign=p.a===id?1:-1;assert(p.a===floor||p.b===floor);assert(sign*p.ny>.99);assert(sign*p.iy>=0);assert(Number.isFinite(p.separation));}
  }
  assert(seen);assert(dropped,'contact truncation must be reported');assert.equal(w.contacts.error,null);
 }finally{w.dispose();}
});

test('a fast CCD impact exposes its real native impulse without tunnelling',()=>{
 const w=F.createWorld({...quiet,contacts:true});
 try{
  const wall=w.addBox([0,0,0],[.01,5,5],{type:'static'}),id=w.addSphere([-1,0,0],.1,{...body,mass:2,friction:0});
  w.setVelocity(id,[600,0,0]);w.step(1/120);assert(w.readPose(id)[0]<-.09999);assert(w.contacts.count>0);
  let impulse=0;for(let k=0;k<w.contacts.count;k++){const p=w.contacts.points[k];assert([id,wall].includes(p.a)&&[id,wall].includes(p.b));impulse+=p.a===id?p.ix:-p.ix;}
  near(impulse,-1200,.1);
 }finally{w.dispose();}
});

test('reusable pose/velocity outputs and hot-path native temporaries stay bounded',()=>{
 const w=F.createWorld(quiet),pose=new Float32Array(7),velocity=new Float32Array(3),angular=new Float32Array(3),hit={};
 try{
  w.addBox([0,-2,0],[5,.2,5],{type:'static',group:1});const id=w.addBox([0,0,0],[.2,.2,.2],{...body,mass:1});
  const once=()=>{w.force(id,[0,0,0],[0,0,0]);w.torque(id,[0,0,0]);w.setShapePose(id,0,[0,0,0,0,0,0,1]);w.readPose(id,pose);w.readVelocity(id,velocity);w.readAngularVelocity(id,angular);w.raycast([0,2,0],[0,-1,0],10,{mask:1},hit);};
  for(let i=0;i<20;i++)once();const sizes=()=>[P.PxVec3,P.PxTransform,P.PxQuat,P.PxRaycastHit].map(type=>Object.keys(P.getCache(type)).length),before=sizes();
  for(let i=0;i<1000;i++)once();assert.deepEqual(sizes(),before);
  assert.equal(w.readPose(id,pose),pose);assert.equal(w.readVelocity(id,velocity),velocity);assert.equal(w.readAngularVelocity(id,angular),angular);
 }finally{w.dispose();}
});

test('borrowed WebIDL caches stay bounded across varied scene teardown, contacts and cooking',()=>{
 const classes=['PxVec3','PxTransform','PxQuat','PxRaycastHit','PxBoundedData','PxTriangleMesh','PxContactPair','PxContactPairHeader','PxContactPairPoint','PxRigidDynamic','PxRigidStatic','PxRigidActor','PxActor','PxShape','PxMaterial','PxScene','PxFilterData'];
 const counts=()=>Object.fromEntries(classes.map(name=>[name,Object.keys(P.getCache(P[name])).length]));
 const before=counts();
 for(let round=0;round<72;round++){
  const w=F.createWorld({contacts:true,fixedStep:1/120,maxSubSteps:1});
  try{
   w.addTriangleMesh([-5,0,-5,5,0,-5,-5,0,5,5,0,5],[0,2,1,1,2,3],{group:1});
   const ids=[];for(let i=0;i<1+round%12;i++)ids.push(w.addBox([i*.1,2+i,0],[.4,.4,.4],body));
   for(let step=0;step<100;step++){
    w.step(1/120);w.raycast([0,10,0],[0,-1,0],20,{staticOnly:false});
    for(const id of ids){w.readPose(id);w.readVelocity(id);w.readAngularVelocity(id);}
   }
  }finally{w.dispose();}
  if((round+1)%24===0){const after=counts();for(const name of classes)assert(after[name]<=before[name],`${name} kept dead native wrappers: ${before[name]} -> ${after[name]}`);}
 }
});

test('disposing one scene preserves shared borrowed wrappers still used by another',()=>{
 const first=F.createWorld(quiet),second=F.createWorld(quiet);
 try{
  const a=first.addBox([1,2,3],[.4,.4,.4],body),b=second.addBox([4,5,6],[.4,.4,.4],body);
  first.readPose(a);second.readPose(b);
  // The binding's by-value transform getter borrows a native scratch view
  // shared across calls. Its wrapper is still live for the second world.
  const shared=second._bodies.get(b).actor.getGlobalPose(),cache=P.getCache(P.PxTransform),pointer=shared.ptr;
  assert.equal(cache[pointer],shared);first.dispose();assert.equal(cache[pointer],shared);
  assert.deepEqual([...second.readPose(b)],[4,5,6,0,0,0,1]);
  second.force(b,[120,0,0]);second.step(1/120);assert(second.readVelocity(b)[0]>.9);
  second.dispose();assert.notEqual(cache[pointer],shared,'last owner must evict the borrowed wrapper, without destroying native scratch storage');
 }finally{first.dispose();second.dispose();}
});

test('invalid geometry/configuration fails explicitly, while existing APIs remain usable',()=>{
 const w=F.createWorld(quiet);
 try{
  const count=w._bodies.size;
  for(const f of [()=>w.addBox([0,0,0],[1,1,1],{quaternion:[0,0,0,0]}),()=>w.addBox([0,0,0],[1,1,1],{inertia:[1,0,1]}),()=>w.addBox([0,0,0],[1,1,1],{solverIterations:[0,1]}),()=>w.addCompound([0,0,0],[{type:'cylinder',radius:1}]),()=>w.addTriangleMesh([0,0,0,1,0,0,0,0,1],[0,1,3]),()=>w.addTriangleMesh([0,0,0,1,0,0,0,0,1],[0,2,1],{type:'dynamic'}),()=>w.raycast([0,0,0],[0,0,0],1)])assert.throws(f);
  assert.equal(w._bodies.size,count);const id=w.addSphere([0,0,0],.3);w.impulse(id,[1,0,0]);w.step(1/120);assert(w.readPose(id)[0]>0);
 }finally{w.dispose();}
 assert.equal(F.status().worlds,0);
});
