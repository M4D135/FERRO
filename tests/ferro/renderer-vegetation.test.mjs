import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const source=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(source.replace('globalThis.FRender=','globalThis.shaders={VERT,FRAG,DEPTH_FRAG,POST_VERT,SKY_FRAG};globalThis.FRender='),context);
vm.runInContext(readFileSync(new URL('../../src/ferro/webgpu-shaders.js',import.meta.url),'utf8'),context);
const S=context.FRender.shared,tangent=Math.tan(Math.PI/6);

test('vegetation controls reuse storage, scale with projected size, and reset between views',()=>{
  const state=S.vegetationFrame(),frame=state.frame,eye=frame.eye,density=frame.density,range=frame.range;
  const fx={windStrength:1.4,groundCover:{density:[25,90,1/8],distance:[250,420]}};
  assert.equal(state.update(fx,[1,2,3],tangent,1080),frame);
  assert.deepEqual(Array.from(frame.density),[25,90,1/8,1]);assert.deepEqual(Array.from(frame.range),[250,420]);
  assert.deepEqual(Array.from(frame.eye),[1,2,3]);assert.equal(frame.strength,1.4);
  for(let n=0;n<200;n++)state.update(fx,[n,2,3],tangent*.5,540);
  assert.equal(frame.eye,eye);assert.equal(frame.density,density);assert.equal(frame.range,range);
  assert.deepEqual(Array.from(frame.density),[25,90,1/8,1]);
  state.update({},[0,0,0],tangent,1080);assert.equal(frame.enabled,false);assert.equal(frame.strength,1);
  assert.deepEqual(Array.from(frame.density),[0,0,1,0]);assert.deepEqual(Array.from(frame.range),[0,0]);
  for(const invalid of [null,{}, {density:[0,NaN,.125]}, {distance:[2,1]}, {distance:[0,Infinity]}]){
    state.update({windStrength:Infinity,groundCover:invalid},[0,0,0],tangent,1080);
    assert.equal(frame.enabled,false);assert.equal(frame.strength,1);
  }
  state.update({windStrength:3},[0,0,0],tangent,1080);assert.equal(frame.strength,2);
  state.update({windStrength:-1},[0,0,0],tangent,1080);assert.equal(frame.strength,0);
});

test('all eight blade ranks are balanced and stay stable inside their local cell',()=>{
  const counts=Array(8).fill(0);
  for(let x=0;x<32;x++)for(let z=0;z<32;z++){
    const rank=S.groundCoverRank((x+.5)/32-.5,(z+.5)/32-.5);counts[rank]++;
    for(const offset of [.01,.2,.8,.99])assert.equal(S.groundCoverRank((x+offset)/32-.5,(z+offset)/32-.5),rank);
  }
  assert.deepEqual(counts,Array(8).fill(128));
});

test('ground-cover lots switch only after density fade and keep their full conservative range',()=>{
  const cover=S.vegetationFrame().update({groundCover:{density:[25,90,.125],distance:[250,420]}},[0,0,0],tangent,1080);
  const near={centre:[0,0,-100],rayon:24,bascule:60,groundCover:true,lodReferenceFov:60,lodReferenceHeight:1080};
  // L'hystérésis de la bascule des lots (lot A, 12/12/2026) retarde le passage au niveau lointain
  // jusqu'à seuil + 8 % : la sphère « far » doit être au-delà de la bande pour éprouver le sous-ensemble
  // lointain exact (distance 101 ≥ sortie 97,2 pour un seuil de densité 90).
  const far={...near,centre:[0,0,-125]},edge={...near,centre:[0,0,-443]},outside={...near,centre:[0,0,-445]},ordinary={...near,groundCover:false,portee:700};
  const records=S.lotViewState().prepare([near,far,edge,outside,ordinary],[0,0,0],tangent,1080,cover);
  assert.equal(records[0].near,true,'near sphere still intersects the density transition');
  assert.equal(records[1].near,false,'all instances have reached the exact far subset');
  assert(records[2].distance<=records[2].range);assert(records[3].distance>records[3].range);
  assert.equal(records[4].range,700);assert.equal(records[4].near,false);
});

test('shear is opt-in, survives both packers and world reconciliation, and expands bounds',()=>{
  const base={shape:'box',p:[0,.4,0],s:[4,.8,6],r:[.2,.3,.4],mat:27,emissive:.7,outdoor:true};
  const ground={...base,groundCover:true,groundShear:-3,windResponsive:true};
  for(const pack of [S.pack,S.instancePacker()]){
    const value=pack([base,ground],{outdoorZones:[]}).values;
    assert(Math.abs(value[7]-.7)<1e-6);assert.equal(value[23],-3);assert.equal(value[27],26);
  }
  const index=S.spatialIndex([ground],null);assert.equal(index.entries[0].row[7],-3);
  ground.groundShear=2;S.spatialIndex([ground],null,index);assert.equal(index.entries[0].row[7],2);
  const bound=S.metadata(ground).radius;
  assert(bound>=Math.hypot(6,.8,6)/2+2.3*.8-1e-12);
  assert.equal(S.metadata(base).radius,Math.hypot(...base.s)/2);
});

test('canonical generated shaders expose matching coverage and night without another pass',()=>{
  const {VERT,FRAG,DEPTH_FRAG,POST_VERT,SKY_FRAG}=context.shaders;
  for(const [name,vertex,fragment] of [['world',VERT,FRAG],['depth',VERT,DEPTH_FRAG],['sky',POST_VERT,SKY_FRAG]]){
    const generated=context.FRenderWebGPUShaders.programs[name];
    assert.equal(generated.sourceSha256,createHash('sha256').update(vertex+fragment).digest('hex'));
    const fields=new Set(generated.uniforms.fields.map(f=>f.name));
    for(const field of name==='sky'?['uSkyNight']:['uWindStrength','uGroundCoverEye','uGroundCoverDensity','uGroundCoverRange'])assert(fields.has(field),name+': '+field);
    // 0.3.38 (LOT 0.2 of FERRO 0.4): ground cover rejects on the masked pipeline only. The opaque world fragment holds
    // no discard and the opaque depth pass has no fragment stage.
    if(name!=='sky'){
      assert.match(generated.fragmentMasked,/fn groundCoverDiscard/);
      if(name==='world')assert.doesNotMatch(generated.fragment,/\bdiscard\b/);else assert.equal(generated.fragment,null);
    }
  }
  for(const input of [undefined,NaN,Infinity,-2,0])assert.equal(S.environmentInfo({night:input}).night,0);
  assert.equal(S.environmentInfo({night:2}).night,1);assert.equal(S.environmentInfo({night:.45}).night,.45);
});

test('software environment changes relight cached faces without reading or rebuilding their geometry',()=>{
  const paints=[],noop=()=>{},gradient={addColorStop:noop};
  const ctx=new Proxy({fillStyle:'',fill(){paints.push(this.fillStyle);},createLinearGradient:()=>gradient,createRadialGradient:()=>gradient},{get:(target,key)=>key in target?target[key]:noop});
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,getContext:kind=>kind==='2d'?ctx:null};
  const c=vm.createContext({window:{devicePixelRatio:1}});vm.runInContext(source,c);
  const renderer=c.FRender.create(canvas),position=[0,1,-5];let positionReads=0;
  const mesh={shape:'box',get p(){positionReads++;return position;},s:[2,2,2],mat:25,outdoor:true};
  const day={skyTop:[.2,.4,.6],skyBottom:[.6,.7,.8],sunColor:[1,.9,.7],ambient:[.3,.35,.3],night:0};
  renderer.setWorld([mesh],[],day);const camera={pos:[0,1,0],yaw:0,pitch:0,fov:60};
  renderer.draw(camera,[],{});assert(paints.length>0);const original=paints.slice();
  paints.length=0;positionReads=0;
  renderer.setEnvironment({...day,ambient:[.005,.008,.015],sunColor:[.01,.02,.04],night:1});renderer.draw(camera,[],{});
  assert.equal(positionReads,0,'cached topology and transformed vertices stay intact');
  assert.equal(paints.length,original.length);assert.notDeepEqual(paints,original,'daylight cannot remain frozen in fixedLight');
  paints.length=0;renderer.setEnvironment(day);renderer.draw(camera,[],{});assert.deepEqual(paints,original);
  renderer.dispose();
});
