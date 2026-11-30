// Exercise production WebGPU create/draw and generated uniform layouts through
// an inert API boundary. This verifies submitted weather, not shader execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {groundCoverFixture} from './ground-cover-fixture.mjs';

async function fixture(options={}){
  const winds=[],skyNights=[],draws=[],instanceUploads=[],noop=()=>{};
  let context;
  const handle=descriptor=>({...descriptor,destroy:noop});
  const texture=descriptor=>({...handle(descriptor),createView:()=>({})});
  const pass=()=>{let label='',instances=null,indices=null;return {
    setPipeline:noop,setViewport:noop,
    setVertexBuffer(slot,buffer,offset=0,size){if(slot===1)instances={buffer,offset,size};},setIndexBuffer(buffer){indices=buffer;},
    draw:noop,drawIndexed(count,n,offset,baseVertex=0,firstInstance=0){draws.push({label,count,n,offset,firstInstance,instances,indices});},end:noop,
    setBindGroup(index,group){
      label=group.label;
      if(group.label==='sky:main'){
        const field=context.FRenderWebGPUShaders.programs.sky.uniforms.fields.find(f=>f.name==='uSkyNight');
        skyNights.push(new Float32Array(group.entries.find(e=>e.binding===0).resource.buffer.data)[field.offset/4]);return;
      }
      if(!/^(depth:|world:main$)/.test(group.label||''))return;
      const kind=group.label.split(':')[0];
      const field=context.FRenderWebGPUShaders.programs[kind].uniforms.fields.find(f=>f.name==='uWindTime');
      const data=group.entries.find(e=>e.binding===0).resource.buffer.data;
      const values=new Float32Array(data);
      const fields=context.FRenderWebGPUShaders.programs[kind].uniforms.fields;
      const offset=name=>fields.find(f=>f.name===name)?.offset/4;
      const count=offset('uLocalWindCount'),position=offset('uLocalWindPosition'),motion=offset('uLocalWindMotion'),eye=offset('uGroundCoverEye'),density=offset('uGroundCoverDensity'),range=offset('uGroundCoverRange');
      winds.push({slot:group.label,wind:values[field.offset/4],time:values[field.offset/4+1],
        count:Number.isFinite(count)?new Int32Array(data)[count]:undefined,
        positions:Array.from(values.subarray(position,position+16)),motions:Array.from(values.subarray(motion,motion+16)),
        strength:values[offset('uWindStrength')],coverEye:Array.from(values.subarray(eye,eye+3)),density:Array.from(values.subarray(density,density+4)),range:Array.from(values.subarray(range,range+2))});
    }
  };};
  const device={
    lost:new Promise(()=>{}),addEventListener:noop,destroy:noop,pushErrorScope:noop,popErrorScope:async()=>null,
    createBuffer:d=>({...handle(d),data:new ArrayBuffer(d.size)}),createTexture:texture,
    createSampler:handle,createBindGroupLayout:handle,createPipelineLayout:handle,createBindGroup:handle,
    createRenderPipeline:d=>({...handle(d),getBindGroupLayout:()=>({})}),
    createShaderModule:d=>({...handle(d),getCompilationInfo:async()=>({messages:[]})}),
    createCommandEncoder:()=>({beginRenderPass:pass,finish:()=>({}),copyTextureToTexture:noop}),
    queue:{submit:noop,writeTexture:noop,
      writeBuffer(buffer,offset,input){
        const data=ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input);
        new Uint8Array(buffer.data).set(data,offset);
        if(buffer.label==='FERRO instances')instanceUploads.push(data.byteLength);
        options.observeBuffer?.(buffer,offset);
      }
    }
  };
  const adapter={features:new Set(),requestDevice:async()=>device};
  const gpuContext={configure:noop,unconfigure:noop,getCurrentTexture:()=>texture({})};
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,
    getContext(kind){assert.equal(kind,'webgpu');return gpuContext;}};
  context=vm.createContext({devicePixelRatio:1,navigator:{gpu:{requestAdapter:async()=>adapter,getPreferredCanvasFormat:()=> 'bgra8unorm'}},
    GPUBufferUsage:{COPY_DST:1,VERTEX:2,INDEX:4,UNIFORM:8},
    GPUTextureUsage:{RENDER_ATTACHMENT:1,TEXTURE_BINDING:2,COPY_SRC:4,COPY_DST:8},
    GPUShaderStage:{VERTEX:1,FRAGMENT:2}});
  for(const file of [options.sharedOnly?'render-shared.js':'renderer.js','webgpu-shaders.js','webgpu-renderer.js'])
    vm.runInContext(readFileSync(new URL('../../src/ferro/'+file,import.meta.url),'utf8'),context);
  options.register?.(context.FRender);
  const renderer=await context.FRenderWebGPU.create(canvas,{msaa:0,reflections:false,...options.creation});
  renderer.resize('high');
  renderer.setWorld([{shape:'box',p:[0,0,-8],s:[1,2,1],mat:27}],
    [{p:[0,4,-5],color:[1,1,1],power:8,range:20}],{wind:.2});
  return {renderer,winds,skyNights,draws,instanceUploads,canvas};
}

test('WebGPU submits the same live-rank subsets to colour and sun without instance uploads',async()=>{
  let shapes;const f=await fixture({register:r=>{shapes=groundCoverFixture(r);}});
  f.canvas.clientWidth=1920;f.canvas.clientHeight=1080;f.renderer.resize(1);f.renderer.setWorld([],[],{});
  const near=Array.from({length:8},()=>shapes.mesh(40)),far=near.map(o=>({...o,shape:'qa-cover-far'}));
  f.renderer.setLots([{centre:[0,.18,-40],rayon:2,bascule:60,lodReferenceFov:60,lodReferenceHeight:1080,groundCover:true,objets:near,loin:far}]);
  const camera={pos:[0,.18,0],yaw:0,pitch:0,fov:60,far:200,sun:{center:[0,0,-40],extent:60,depth:140}},fx={time:2,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:false,groundCover:{density:[10,30,.125],distance:[65,110]}};
  f.draws.length=f.instanceUploads.length=0;f.renderer.draw(camera,[],fx);
  assert.equal(f.draws.length,2);assert.deepEqual(f.draws.map(d=>d.label),['depth:sun','world:main']);
  for(const d of f.draws){assert.equal(d.count,18);assert.equal(d.n,8);assert((d.firstInstance+d.n)*64<=(d.instances.size??d.instances.buffer.data.byteLength-d.instances.offset));assert((d.offset+d.count)*4<=d.indices.data.byteLength);}
  assert.equal(f.draws[0].offset,f.draws[1].offset);assert.equal(f.renderer.stats.triangles,96);assert.equal(f.renderer.stats.lotInstanceTests,8);
  assert.equal(f.instanceUploads.length,0);f.renderer.draw(camera,[],{...fx,time:3});assert.equal(f.instanceUploads.length,0);f.renderer.dispose();
});

test('WebGPU submits the current weather to all depth and colour uniform blocks',async()=>{
  const {renderer,winds}=await fixture();
  const camera={pos:[0,1,0],yaw:0,pitch:0,fov:60,far:100};
  for(const [time,weather,expected] of [
    [7,{pluie:1,ventX:4,ventZ:3},.76],
    [8,{pluie:0,ventX:0,ventZ:0},.2],
    [9,[0,0,0,0],.2]
  ]){
    winds.length=0;
    renderer.draw(camera,[],{time,weather,adaptive:false,shadows:true,torch:true,bloom:false});
    assert.deepEqual(winds.map(u=>u.slot),['depth:lamp0','depth:sun','depth:lamp2','world:main']);
    for(const uniform of winds){
      assert.ok(Math.abs(uniform.wind-expected)<1e-6,JSON.stringify(uniform));
      assert.equal(uniform.time,time,'same frame time in every generated uniform block');
    }
  }
  renderer.dispose();
});

test('WebGPU shares vegetation coverage camera across colour/shadows and resets it for another view',async()=>{
  const {renderer,winds,skyNights}=await fixture(),camera={pos:[7,2,3],yaw:0,pitch:0,fov:60,far:500};
  renderer.setEnvironment({night:.7});renderer.draw(camera,[],{time:3,windStrength:1.4,groundCover:{density:[25,90,.125],distance:[250,420]},shadows:true,torch:true,bloom:false});
  const first=winds[0];assert(winds.length>=2);
  for(const value of winds){
    for(const key of ['strength','coverEye','density','range'])assert.deepEqual(value[key],first[key]);
  }
  assert.deepEqual(first.coverEye,[7,2,3]);assert.equal(first.density[3],1);assert(Math.abs(first.strength-1.4)<1e-6);
  assert(skyNights.length>0&&skyNights.every(v=>Math.abs(v-.7)<1e-6));
  winds.length=0;renderer.setEnvironment({night:0});renderer.draw({...camera,pos:[-7,1,0]},[],{time:3,shadows:true,bloom:false});
  for(const value of winds){assert.deepEqual(value.density,[0,0,1,0]);assert.deepEqual(value.range,[0,0]);assert.equal(value.strength,1);}
  assert.equal(skyNights.at(-1),0);renderer.dispose();
});

test('WebGPU writes identical local wind to every generated depth and colour block, with stable multi-view time',async()=>{
  const {renderer,winds}=await fixture(),camera={pos:[0,1,0],yaw:0,pitch:0,fov:60,far:100};
  const windSources=[{id:'car',p:[0,.35,-8],velocity:[60,0,0],radius:8,wake:30}];
  renderer.draw(camera,[],{time:1,windSources,shadows:true,torch:true,bloom:false});
  assert.equal(winds.length,4);const frame=winds.map(({count,positions,motions})=>({count,positions,motions}));
  assert.equal(frame[0].count,1);for(const state of frame)assert.deepEqual(state,frame[0]);
  const gpuBuffers=renderer.stats.gpuBuffers;winds.length=0;
  renderer.draw({...camera,pos:[1,1,0]},[],{time:1,windSources,shadows:true,torch:true,bloom:false});
  assert.equal(renderer.stats.windUpdates,1);assert.equal(renderer.stats.gpuBuffers,gpuBuffers);
  for(const {count,positions,motions} of winds)assert.deepEqual({count,positions,motions},frame[0]);
  renderer.setWorld([],[],null);winds.length=0;renderer.draw(camera,[],{time:2,shadows:false,bloom:false});
  assert.equal(winds.at(-1).count,0);assert(winds.at(-1).positions.every(x=>x===0));assert(winds.at(-1).motions.every(x=>x===0));
  renderer.dispose();
});

test('WebGPU toggles the entire index buffer and restores original meadow slots on update',async()=>{
  let source,ordinary,indices,full,changed=false;
  const f=await fixture({creation:{indexRegisteredShapes:true},register(R){
    groundCoverFixture(R);source=R.shared.geometry();ordinary=R.shared.groundCoverGeometry(source);
    full=source.ranges['qa-cover-near'];
  },observeBuffer(buffer){
    if(buffer.label==='FERRO indices')indices=new Uint32Array(buffer.data,0,ordinary.indices.length);
    if(changed&&buffer.label==='FERRO geometry'){
      for(const r of [full,...ordinary.records.get('qa-cover-near').ranges]){
        const i=r.offset/4;
        assert.deepEqual(Array.from(indices.subarray(i,i+r.count)),Array.from(ordinary.indices.subarray(i,i+r.count)));
      }
    }
  }});
  const compact=indices.slice();
  assert.ok(f.renderer.stats.primitiveIndexStats.registered.reused>0);
  f.renderer.setPrimitiveIndexing(false);
  assert.deepEqual(Array.from(indices),Array.from(ordinary.indices),'expanded base and every subset');
  f.renderer.setPrimitiveIndexing(true);assert.deepEqual(indices,compact);
  const a=full.offset/4,values=source.vertices.slice(a*6,(a+full.count)*6);
  for(let i=0;i<full.count;i++)values[i*6]+=.02*i;
  changed=true;f.renderer.updateShape('qa-cover-near',values);
  const afterEdit=indices.slice();f.renderer.setPrimitiveIndexing(false);
  f.renderer.setPrimitiveIndexing(true);assert.deepEqual(indices,afterEdit);
  f.renderer.dispose();
});

test('WebGPU-only entry preserves a 0.12 mm cockpit offset at kilometre 32', async()=>{
  const delta=.00012,eye=[32000.5,422,-15000];
  for(const relative of [false,true]){
    const f=await fixture({sharedOnly:true,creation:{cameraRelativeOverlay:relative}});
    f.renderer.setWorld([],[],{});
    const p=[eye[0]+delta,eye[1]-.1,eye[2]-.5];
    f.renderer.draw({pos:eye,yaw:0,pitch:0},[{shape:'box',p,s:[.02,.02,.02],overlay:true,mat:1}],
      {msaa:false,bloom:false,shadows:false,torch:false});
    const draw=f.draws.find(d=>d.label==='world:overlay');
    assert.ok(draw);
    const data=new Float32Array(draw.instances.buffer.data,draw.instances.offset+64*draw.firstInstance,16);
    assert.equal(data[0],Math.fround(relative?p[0]-eye[0]:p[0]));
    assert.equal(data[2],relative?-.5:Math.fround(p[2]));
    assert.deepEqual(p,[eye[0]+delta,eye[1]-.1,eye[2]-.5]);
    f.renderer.dispose();
  }
});

test('WebGPU honors explicit low-quality MSAA and shadow atlas settings without bloom',async()=>{
  const {renderer}=await fixture({sharedOnly:true,creation:{msaa:4,shadowMapScale:2}});
  renderer.resize('low');
  const draw=fx=>{
    renderer.draw({pos:[0,1.6,0],yaw:0,pitch:0},[],{bloom:false,torch:false,sunOnly:true,...fx});
    const {msaa,shadows,shadowMapSize,shadowTileSize,bloom}=renderer.stats;
    return [msaa,shadows,shadowMapSize,shadowTileSize,bloom];
  };
  assert.deepEqual(draw({}),[0,false,0,0,false]);
  assert.deepEqual(draw({msaa:true,shadows:true,shadowMapScale:1}),[4,true,1024,512,false]);
  assert.deepEqual(draw({msaa:false,shadows:true,shadowMapScale:2}),[0,true,2048,1024,false]);
  assert.deepEqual(draw({msaa:true,shadows:false}),[4,false,0,0,false]);
  assert.deepEqual(draw({}),[0,false,0,0,false]);
  renderer.dispose();
});

test('WebGPU sends accepted surface meshes once to their original depth layer',async()=>{
  const {renderer}=await fixture({sharedOnly:true,creation:{msaa:4,cameraRelativeOverlay:true}});
  const camera={pos:[12000,600,340],yaw:0,pitch:0,fov:60,near:.12,overlayNear:.01};
  const glass={shape:'box',p:[12000,600,336],s:[1,1,1],fx:true,alpha:.4,surfaceVerre:true};
  const world={...glass},cockpit={...glass,overlay:true},rejected={...glass,surfaceVerre:false};
  const collected=[],layers=[];
  const surfaceGPU={collecter(mesh){collected.push(mesh);return mesh.surfaceVerre;},
    dessiner(pass,v,overlay){
      assert.equal(typeof pass.draw,'function');assert.equal(v.format,'rgba16float');assert.equal(v.lineaire,true);assert.equal(v.depthFormat,'depth32float');
      assert.deepEqual(Array.from(v.oeil),camera.pos);assert.equal(v.vp.length,16);assert.ok(v.ciel&&v.horizon&&v.brouillard);
      layers.push({overlay,vp:Array.from(v.vp),origin:v.origine&&Array.from(v.origine),samples:v.samples});
      return {drawCalls:1,triangles:2,instances:1};
    }};
  const fx={surfaceGPU,bloom:false,msaa:true,shadows:false};
  renderer.draw(camera,[world,cockpit,rejected,{...world,fx:false}],fx);
  assert.deepEqual(collected,[world,cockpit,rejected]);assert.deepEqual(layers.map(l=>[l.overlay,l.origin,l.samples]),[[false,null,4],[true,camera.pos,4]]);
  assert.notDeepEqual(layers[0].vp,layers[1].vp);assert.equal(renderer.stats.fxInstances,3);
  layers.length=0;renderer.draw(camera,[cockpit],{...fx,msaa:false});
  assert.deepEqual(layers.map(l=>[l.overlay,l.samples]),[[true,1]]);assert.equal(renderer.stats.fxInstances,1);
  layers.length=0;renderer.draw(camera,[rejected],fx);assert.equal(layers.length,0);assert.equal(renderer.stats.fxInstances,1);
  renderer.dispose();
});
