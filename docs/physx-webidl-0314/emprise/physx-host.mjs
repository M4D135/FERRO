// The actual installed EMPRISE modules and embedded WASM, without city data.
// This exercises the public host API and the existing native sweep bridge.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root=process.argv[2],lock=JSON.parse(fs.readFileSync(root+'/FERRO.lock.json','utf8'));
const c={console,URL,TextEncoder,TextDecoder,performance,setTimeout,clearTimeout,atob};
c.window=c;c.self=c;c.globalThis=c;vm.createContext(c);
for(const name of ['physx-runtime','physx','physics-geometry','engine'])
 vm.runInContext(fs.readFileSync(root+'/src/ferro/'+name+'.js','utf8'),c,{filename:name+'.js'});
assert.equal(c.FERRO.version,lock.version);await c.FERRO.initPhysics();assert(c.FPhysX.isReady());
const first=c.FERRO.createRigidWorld({fixedStep:1/120,maxSubSteps:1});
const second=c.FERRO.createRigidWorld({gravity:[0,0,0],fixedStep:1/120,maxSubSteps:1});
const report={ferro:lock.version,runtime:c.FPhysX.status().version};
try{
 first.addBox([0,-.5,0],[5,.5,5],{type:'static'});
 const capsule=first.addCapsule([0,3,0],.28,1.8,{mass:80,ccd:true});
 for(let i=0;i<240;i++)first.step(1/120);
 const settled=first.readPose(capsule);assert(settled[1]>.89&&settled[1]<.92);
 report.capsuleCentreY=settled[1];
 second.addBox([0,0,0],[.01,4,4],{type:'static'});
 const sphere=second.addSphere([-1,0,0],.1,{mass:2,ccd:true,friction:0});
 second.setVelocity(sphere,[600,0,0]);second.step(1/120);
 report.ccdCentreX=second.readPose(sphere)[0];assert(report.ccdCentreX<-.09999);
 const before=c.FPhysX.status().queryCount;
 const hit=c.FPhysicsGeometry.clampBox([-2,1,0],[4,1,0],[.25,.25,.25],
  [{minX:0,maxX:.02,minY:0,maxY:3,minZ:-3,maxZ:3}]);
 assert(hit.hit);assert(hit.x<-.249);assert(c.FPhysX.status().queryCount>before);
 report.clampedX=hit.x;report.nativeSweeps=c.FPhysX.status().queryCount-before;
 first.dispose();assert(second.readPose(sphere));second.step(1/120);
 report.otherWorldSurvivesDisposal=true;
}finally{first.dispose();second.dispose();}
assert.equal(c.FPhysX.status().worlds,0);c.FPhysX.dispose();
console.log(JSON.stringify({passed:true,...report,scope:'Installed modules and real embedded WASM; no city/game scene, browser or GPU measurement'},null,2));
