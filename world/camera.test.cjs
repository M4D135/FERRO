const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Camera=require('./ferro-camera.js');
const anchor=Object.freeze({x:3,y:2,z:-1,yaw:0,pitch:0});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} ≠ ${b}`);
const open=(origin,unit,limit)=>limit;
const wall=z=>(origin,unit,limit)=>unit[2]>.99?Math.min(limit,z):limit;

test('Caméra · même API autonome en CommonJS et dans la page',()=>{
  const context=vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'ferro-camera.js'),'utf8'),context);
  assert.deepEqual(Object.keys(context),['FerroCamera']);
  assert.equal(globalThis.FerroCamera,undefined);
  assert.equal(Camera.version,'0.4.0');
  assert.equal(context.FerroCamera.version,Camera.version);
  assert.deepEqual(JSON.parse(JSON.stringify(context.FerroCamera.rigs)),Camera.rigs);
  assert.ok(Object.isFrozen(Camera.rigs.heavy));
  assert.equal(context.FerroCamera.create().distance,0);
});

test('Caméra · le pivot, la hauteur des yeux et le zoom sont propres à chaque instance',()=>{
  const a=Camera.create({distance:5.4,shoulder:0,height:0,eye:1.55}),b=Camera.create();
  const subjective=a.frame(anchor,()=>assert.fail('Sonde inutile en vue subjective'),0);
  assert.deepEqual(subjective.pos,[3,3.55,-1]);
  a.reset(true);b.reset(true);
  assert.deepEqual(a.frame(anchor).pos,[3,3.55,4.4]);
  a.zoom(11);
  close(a.frame(anchor,open,.1).distance,11-(11-5.4)*Math.exp(-1.2));
  a.reset(true);assert.equal(a.distance,11);
  assert.equal(b.distance,3.2);
  assert.equal(Camera.rigs.heavy.distance,3.2);
  assert.deepEqual(subjective.pos,[3,3.55,-1]);
  assert.throws(()=>a.zoom(NaN),RangeError);
  assert.throws(()=>a.zoom(-1),RangeError);
  assert.throws(()=>Camera.create({height:Infinity}),RangeError);
  assert.equal(a.frame(anchor).distance,11);
  a.set(false);assert.equal(a.frame(anchor,open,1).thirdPerson,false);
  assert.equal(a.distance,0);
});

test('Caméra · chaque sonde du faisceau protège un coin, même après rotation',()=>{
  for(let contact=0;contact<5;contact++){
    const c=Camera.create();c.reset(true);
    const offsets=[],frame=c.frame({...anchor,yaw:Math.PI/2},(o,d,far)=>{
      close(d[0],-1);close(d[1],0);close(d[2],0);close(far,3.38);
      offsets.push([o[2]-anchor.z,o[1]-3.62]);
      return offsets.length-1===contact?.56:far;
    },0);
    assert.equal(offsets.length,5);
    [[0,0],[-.16,0],[.16,0],[0,-.16],[0,.16]].forEach(([x,y],i)=>{
      close(offsets[i][0],x);close(offsets[i][1],y);
    });
    close(frame.clearance,.38);close(frame.pos[0],2.62);assert.equal(frame.thirdPerson,false);
  }
});

test('Caméra · contraction immédiate et dégagement à durée égale de 20 à 120 Hz',()=>{
  for(const hz of [20,60,120]){
    const c=Camera.create();c.reset(true);
    assert.equal(c.frame(anchor).thirdPerson,true);
    close(c.frame(anchor,wall(.5),0).clearance,.32);
    for(const dt of [-1,0,NaN])close(c.frame(anchor,open,dt).clearance,.32);
    let f;
    for(let i=0;i<hz/4;i++)f=c.frame(anchor,open,1/hz);
    close(f.clearance,3.2-(3.2-.32)*Math.exp(-3));assert.equal(f.thirdPerson,true);
    close(c.frame(anchor,wall(.3),0).clearance,.12);
    c.reset(true);assert.equal(c.frame(anchor).clearance,3.2);
  }
});

test('Caméra · le corps ne clignote pas lorsque la marge oscille autour du seuil',()=>{
  const c=Camera.create();c.reset(true);
  const next=clearance=>c.frame(anchor,wall(clearance+.18),1).thirdPerson;
  assert.equal(next(.75),false);assert.equal(next(.88),true);
  assert.equal(next(.75),true);assert.equal(next(.62),false);
  assert.equal(next(.75),false);
});

test('Caméra · le déport latéral se limite indépendamment du recul et conserve le cadrage',()=>{
  const c=Camera.create({height:0});c.reset(true);
  const f=c.frame(anchor,(_,d,far)=>d[0]>.9?.4:d[2]<0?16:far,2,{actorRange:(o,d,far)=>{
    assert.deepEqual(o,[3,3.62,-1]);close(Math.hypot(...d),1);assert.equal(far,16);
    return 8;
  }});
  close(f.clearance,3.2);close(f.pos[0],3.22);close(f.range,8);
  close(f.pos[0]+Math.tan(f.yaw)*(f.pos[2]-anchor.z+f.range),anchor.x);
  close(f.pitch,0);
});

test('Caméra · la garde au sol suit un terrain plus élevé sans déplacer le sujet',()=>{
  const c=Camera.create();c.reset(true);
  const f=c.frame({...anchor,pitch:1.14},()=>Infinity,1,{ground:()=>2.8});
  close(f.pos[1],3.1);assert.ok(Number.isFinite(f.pitch));
  const b=c.frame(anchor,open,1,{profile:'light'});
  close(b.pos[0],anchor.x);close(b.distance,2.7);
});
