import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const source=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(source.replace('globalThis.FRender=','globalThis.shaderSources={VERT,FRAG,DEPTH_FRAG};globalThis.FRender='),context);
vm.runInContext(readFileSync(new URL('../../src/ferro/webgpu-shaders.js',import.meta.url),'utf8'),context);
const S=context.FRender.shared;
const emitter=(id=0,x=0,z=0,speed=60)=>({id,p:[x,.35,z],velocity:[speed,0,0],radius:8,wake:30,strength:1});
const snapshot=frame=>({count:frame.count,positions:Array.from(frame.positions),motions:Array.from(frame.motions)});
function settled(sources,seconds=2){const wind=S.localWindState();for(let n=0;n<=seconds*60;n++)wind.update(sources,n/60);return wind;}

test('local wind is absent by default, bounded to four GPU sources and reuses its storage',()=>{
  const wind=S.localWindState(),original=wind.frame,positions=original.positions,motions=original.motions;
  wind.update(undefined,0);assert.equal(wind.select([0,0,0]).count,0);
  const sources=Array.from({length:40},(_,i)=>emitter(i,i*7,0));
  let ignoredReads=0;Object.defineProperty(sources[32],'p',{get(){ignoredReads++;throw Error('Input beyond the fixed source cap');}});
  for(let n=1;n<=120;n++){
    wind.update(sources,n/60);const frame=wind.select([0,1,0]);
    assert.equal(frame,original);assert.equal(frame.positions,positions);assert.equal(frame.motions,motions);
    assert(frame.count<=4&&frame.candidates<=32);assert(frame.count>0);
  }
  assert.equal(ignoredReads,0);assert.equal(positions.byteLength+motions.byteLength,128);
});

test('a simulation timestamp advances emitters once, independent of camera order',()=>{
  const sources=Array.from({length:12},(_,i)=>emitter(i,i*12,0)),wind=settled(sources);
  const a=snapshot(wind.select([0,1,0])),updates=wind.frame.updates;
  wind.update(sources,2);wind.select([100,1,0]);wind.update(sources,2);
  assert.deepEqual(snapshot(wind.select([0,1,0])),a);
  assert.equal(wind.frame.updates,updates,'mirror and second player do not integrate another step');
  sources[0].p[0]=5000;
  wind.update(sources,2);assert.deepEqual(snapshot(wind.select([0,1,0])),a,'emitter inputs are sampled once at a timestamp');
  wind.update(sources,2+1/60);assert.notDeepEqual(snapshot(wind.select([0,1,0])),a);
});

test('speed drives a smooth bounded force and stopping/removal releases it gradually',()=>{
  const powers=[];
  for(const speed of [0,6,18,60,120]){const wind=settled([emitter(1,0,0,speed)]);powers.push(wind.select([0,1,0]).motions[2]);}
  assert.equal(powers[0],0);for(let i=1;i<powers.length;i++)assert(powers[i]>powers[i-1]);assert(powers.at(-1)<1);
  const car=emitter(),wind=settled([car]),before=wind.select([0,1,0]).motions[2];
  car.velocity[0]=0;wind.update([car],2+1/60);let previous=wind.select([0,1,0]).motions[2];
  assert(previous<before&&previous>before*.9,'stopping cannot drop the field in one frame');
  for(let n=2;n<=180;n++){wind.update([],2+n/60);const now=wind.select([0,1,0]).motions[2];assert(now<=previous+1e-7);previous=now;}
  assert(previous<.001);
  for(let n=181;n<=360;n++)wind.update([],2+n/60);
  assert.equal(wind.select([0,1,0]).count,0);assert.equal(wind.frame.candidates,0);
});

test('changing the fourth/fifth rank fades the departing contribution without a jump',()=>{
  const sources=[emitter('a',-20,0),emitter('b',20,0),emitter('c',0,-3),emitter('d',0,3),emitter('e',0,0)];
  // The two outer candidates exchange rank as the camera crosses the group.
  for(const source of sources)source.wake=0;
  const wind=settled(sources),byPosition=frame=>{const output=new Map();for(let i=0;i<frame.count;i++)output.set(frame.positions[i*4]+','+frame.positions[i*4+2],frame.motions[i*4+2]);return output;};
  let previous=byPosition(wind.select([-5,1,0])),largestStep=0;
  for(let step=1;step<=1000;step++){
    const current=byPosition(wind.select([-5+step*.01,1,0]));
    for(const key of ['-20,0','20,0','0,-3','0,3','0,0'])largestStep=Math.max(largestStep,Math.abs((current.get(key)||0)-(previous.get(key)||0)));
    previous=current;
  }
  assert(largestStep<.02,'the fourth source approaches zero before replacement: '+largestStep);
});

test('five equidistant emitters retain local wind instead of all fading to zero',()=>{
  const positions=[[5,0],[-5,0],[0,5],[0,-5],[3,4]],sources=positions.map(([x,z],id)=>emitter(id,x,z));
  const wind=settled(sources),frame=wind.select([0,1,0]);
  assert.equal(frame.candidates,5);assert(frame.count>0&&frame.count<=4);
  assert(Array.from(frame.motions).filter((x,i)=>i%4===2).some(x=>x>.05));
});

test('teleports, invalid data and rewind cannot leave an unbounded trail or nonfinite uniform',()=>{
  const car=emitter(),wind=settled([car]);wind.select([0,0,0]);
  car.p[0]=4000;wind.update([car],2+1/60);
  assert.equal(wind.select([2000,0,0]).count,0,'a wake never spans the displacement between frames');
  const near=wind.select([4000,0,0]);assert.equal(near.count,1);assert.equal(near.positions[0],4000);assert(near.motions[3]<=48);
  wind.update([{p:[NaN,0,0],velocity:[1,0,0]},null,{p:[0,0,0],velocity:[Infinity,0,0]}],3);
  for(const value of [...wind.select([4000,0,0]).positions,...wind.frame.motions])assert(Number.isFinite(value));
  wind.update([],0);assert.equal(wind.select([4000,0,0]).count,0,'rewinding starts a fresh simulation state');
});

test('only explicit short-vegetation flags react; packing and conservative bounds preserve old meshes',()=>{
  const original={shape:'box',p:[1,2,3],s:[2,.7,2],mat:27,color:[.2,.4,.1],surface:'object',outdoor:true};
  const responsive={...original,windResponsive:true},ordinary=S.surfaceFlags(original,null);
  assert.equal(S.surfaceFlags(responsive,null),ordinary+8);
  for(const packer of [S.pack,S.instancePacker()]){
    const packed=packer([original,responsive],null);
    assert.equal(packed.groups.length,1);assert.equal(packed.values[11],ordinary);assert.equal(packed.values[27],ordinary+8);
  }
  const base=S.metadata(original),bent=S.metadata(responsive);
  assert.equal(base.radius,Math.hypot(...original.s)/2);assert(bent.radius>=base.radius+original.s[1]*1.49);
  assert.match(context.shaderSources.VERT,/mod\(floor\(iRotation\.w\*\.25\),2\.\)/,'the new flag cannot change object surface coordinates');
});

test('generated WebGPU world/depth retain the canonical vertex deformation and bounded uniform layout',()=>{
  const {VERT,FRAG,DEPTH_FRAG}=context.shaderSources;
  for(const [name,fragment] of [['world',FRAG],['depth',DEPTH_FRAG]]){
    const shader=context.FRenderWebGPUShaders.programs[name];
    assert.equal(shader.sourceSha256,createHash('sha256').update(VERT+fragment).digest('hex'),name+' generated source checksum');
    for(const name of ['uLocalWindPosition','uLocalWindMotion']){
      const field=shader.uniforms.fields.find(f=>f.name===name);assert(field);assert.equal(field.type,'vec4');assert.equal(field.count,4);assert.equal(field.arrayStride,16);
    }
    assert.equal(shader.uniforms.fields.find(f=>f.name==='uLocalWindCount').type,'int');
    assert.match(shader.vertex,/fn localVegetationWind\(/);
  }
  assert.match(VERT,/root\*root\*min\(height,2\.\)/,'root y=-.5 has exactly zero local displacement');
});

test('lots share one allocation-free distance/LOD preparation between depth and colour',()=>{
  const lots=Array.from({length:256},(_,i)=>({centre:[i*9,0,-i*7],rayon:24,bascule:90,lodReferenceFov:60,lodReferenceHeight:1080}));
  const state=S.lotViewState(),eye=[12,2,8],tangent=Math.tan(Math.PI/6),first=state.prepare(lots,eye,tangent,1080),entry=first[15],bounds=entry.bounds;
  for(const record of first){
    const l=record.lot,expected=Math.sqrt((l.centre[0]-eye[0])**2+(l.centre[1]-eye[1])**2+(l.centre[2]-eye[2])**2)-l.rayon;
    assert.equal(record.distance,expected);assert.equal(record.near,expected<S.lotDetailDistance(l,tangent,1080));
  }
  assert.equal(state.records,first,'both renderer passes consume the same prepared records');
  for(let i=0;i<100;i++){eye[0]+=.1;assert.equal(state.prepare(lots,eye,tangent,1080),first);assert.equal(first[15],entry);assert.equal(entry.bounds,bounds);}
  state.reset();assert.equal(first.length,0,'detaching lots releases references before another frame');
});

test('fixed lot visibility keeps input order, live ground-cover range and distant sun casters',()=>{
  const lots=Array.from({length:256},(_,i)=>({
    centre:[0,0,-i*8],rayon:2,portee:i%3===0?36:78,
    bascule:30,groundCover:i%3===0,ombre:i%4!==0
  }));
  const eye=[0,0,0],axes=S.cameraAxes({yaw:0,pitch:0}),radii={};
  S.setFrustumRadii(radii,1,1);
  const views=[S.lotViewState(),S.lotViewState()];
  views.forEach((v,i)=>v.reset(lots,true,!!i));
  const select=(view,shadow)=>{
    const accept=shadow?b=>b.p[2]-b.radius< -900:null;
    return Array.from(view.candidates(accept,axes,1,1,3000,radii,shadow))
      .filter(e=>shadow?e.lot.ombre&&accept(e.bounds):e.distance<=e.range&&S.visible(e.bounds,eye,axes,1,1,3000,radii))
      .map(e=>[e.index,e.near]);
  };
  for(const range of [180,0,52]){
    const cover={enabled:true,range:[10,range],density:[8,24,1,1]};
    views.forEach(v=>v.prepare(lots,eye,1,1080,cover));
    assert.deepEqual(select(views[1],false),select(views[0],false));
    assert(views[1].distanceTests<views[0].distanceTests);
    assert.deepEqual(select(views[1],true),select(views[0],true));
    eye[2]-=6;
  }
});
