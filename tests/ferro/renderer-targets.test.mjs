// Run the production renderer, including create/resize/draw/dispose, with an
// instrumented WebGL boundary. Shader compilation and visual quality are not
// simulated here; the contract under test is actual GPU resource lifetime.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {groundCoverFixture} from './ground-cover-fixture.mjs';

const source=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');
function fixture(options={}){
  const live=new Map(),created=[],deleted=[],listeners=new Map(),bindings=new Map(),windUniforms=[],localWindUniforms=[],vegetationUniforms=[],skyNights=[],instanceUploads=[],blits=[],draws=[],parameterReads=new Map();
  let serial=0,constant=256,unit=0,boundFramebuffer=null,boundRead=null,boundDraw=null,boundRenderbuffer=null,contextCalls=0;
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,
    getContext(type){assert.equal(type,'webgl2');contextCalls++;return gl;},
    addEventListener:(name,f)=>listeners.set(name,f),removeEventListener:name=>listeners.delete(name)};
  const make=kind=>{const h={kind,id:++serial};live.set(h.id,h);created.push(h);return h;};
  const remove=(kind,h)=>{if(!h)return;assert.equal(h.kind,kind);assert.ok(live.delete(h.id),'resource is deleted exactly once: '+kind+' '+h.id);deleted.push(h);};
  const constants=new Map();
  const raw={
    createFramebuffer:()=>make('Framebuffer'),deleteFramebuffer:h=>remove('Framebuffer',h),
    createTexture:()=>make('Texture'),deleteTexture:h=>remove('Texture',h),
    createRenderbuffer:()=>make('Renderbuffer'),deleteRenderbuffer:h=>remove('Renderbuffer',h),
    createBuffer:()=>make('Buffer'),deleteBuffer:h=>remove('Buffer',h),
    bufferData(target,data){options.observeIndex?.(target===gl.ELEMENT_ARRAY_BUFFER,0,data,true);instanceUploads.push({method:'bufferData',bytes:data?.byteLength||0});},
    bufferSubData(target,offset,data){options.observeIndex?.(target===gl.ELEMENT_ARRAY_BUFFER,offset,data,false);instanceUploads.push({method:'bufferSubData',bytes:data?.byteLength||0});},
    createShader:()=>make('Shader'),deleteShader:h=>remove('Shader',h),
    createProgram:()=>make('Program'),deleteProgram:h=>remove('Program',h),
    createVertexArray:()=>make('VertexArray'),deleteVertexArray:h=>remove('VertexArray',h),
    activeTexture:u=>{unit=u;},bindTexture:(target,h)=>bindings.set(unit+':'+target,h),
    texImage2D(target,level,format,width,height){const h=bindings.get(unit+':'+target);assert.ok(h);h.storage={width,height,format,samples:1};},
    texStorage3D(target,levels,format,width,height){const h=bindings.get(unit+':'+target);assert.ok(h);h.storage={width,height,format,samples:1};},
    bindRenderbuffer:(target,h)=>{boundRenderbuffer=h;},
    renderbufferStorage(target,format,width,height){assert.ok(boundRenderbuffer);boundRenderbuffer.storage={width,height,format,samples:1};},
    renderbufferStorageMultisample(target,samples,format,width,height){assert.ok(boundRenderbuffer);boundRenderbuffer.storage={width,height,format,samples};},
    bindFramebuffer:(target,h)=>{boundFramebuffer=h;if(target!==gl.DRAW_FRAMEBUFFER)boundRead=h;if(target!==gl.READ_FRAMEBUFFER)boundDraw=h;},
    blitFramebuffer:(...args)=>blits.push({read:boundRead,draw:boundDraw,args}),
    drawElementsInstanced:(mode,count,type,offset,instances)=>draws.push({kind:'world',target:boundDraw,count,offset,instances}),
    drawArrays:()=>draws.push({kind:'fullscreen',target:boundDraw}),
    framebufferTexture2D(target,attachment,texTarget,h){assert.ok(boundFramebuffer);boundFramebuffer[attachment]=h;},
    framebufferRenderbuffer(target,attachment,rbTarget,h){assert.ok(boundFramebuffer);boundFramebuffer[attachment]=h;},
    checkFramebufferStatus(){
      const color=boundFramebuffer?.[gl.COLOR_ATTACHMENT0],depth=boundFramebuffer?.[gl.DEPTH_ATTACHMENT];
      if(options.failMsaa&&color?.storage.samples>1)return -1;
      if(options.failSource&&depth?.kind==='Texture'&&color)return -1;
      if(options.failReflection&&color?.storage.width===Math.ceil(canvas.width/2)&&color.storage.height===Math.ceil(canvas.height/2))return -1;
      if(options.failShadow&&!color&&depth?.kind==='Texture')return -1;
      return gl.FRAMEBUFFER_COMPLETE;
    },
    getParameter(p){parameterReads.set(p,(parameterReads.get(p)||0)+1);if(p===gl.MAX_SAMPLES)return options.samples??4;if(p===gl.MAX_TEXTURE_SIZE||p===gl.MAX_RENDERBUFFER_SIZE)return options.maxTextureSize??4096;return 0;},
    getShaderParameter:()=>true,getProgramParameter:()=>true,getExtension:()=>null,getUniformLocation:(program,name)=>({program,name}),
    uniform2f(location,wind,time){if(location?.name==='uWindTime')windUniforms.push({program:location.program.id,wind,time});},
    uniform1f(location,value){if(location?.name==='uWindStrength')vegetationUniforms.push({name:location.name,values:[value]});if(location?.name==='uSkyNight')skyNights.push(value);},
    uniform2fv(location,values){if(location?.name==='uGroundCoverRange')vegetationUniforms.push({name:location.name,values:Array.from(values)});},
    uniform3fv(location,values){if(location?.name==='uGroundCoverEye')vegetationUniforms.push({name:location.name,values:Array.from(values)});},
    uniform1i(location,value){if(location?.name==='uLocalWindCount')localWindUniforms.push({program:location.program.id,name:location.name,values:[value]});},
    uniform4fv(location,values){if(location?.name==='uLocalWindPosition'||location?.name==='uLocalWindMotion')localWindUniforms.push({program:location.program.id,name:location.name,values:Array.from(values)});if(location?.name==='uGroundCoverDensity')vegetationUniforms.push({name:location.name,values:Array.from(values)});},
    get drawingBufferWidth(){return canvas.width;},get drawingBufferHeight(){return canvas.height;}
  };
  const gl=new Proxy(raw,{get(target,key){
    if(key in target)return target[key];
    if(/^[A-Z][A-Z_0-9]+$/.test(key)){if(!constants.has(key))constants.set(key,++constant);return constants.get(key);}
    return ()=>{};
  }});
  // WebGL starts on TEXTURE0, before the renderer makes an explicit selection.
  unit=gl.TEXTURE0;
  const context=vm.createContext({window:{devicePixelRatio:1}});
  vm.runInContext(source,context);
  options.register?.(context.FRender);
  const renderer=context.FRender.create(canvas,{msaa:4,reflections:true,shadowMapScale:2,...options.creation});
  renderer.setWorld([{shape:'box',p:[0,0,-8],s:[1,1,1],mat:3}],[],null);
  const camera={pos:[0,1,0],yaw:0,pitch:0,fov:60,far:100};
  const draw=fx=>renderer.draw(camera,[],{adaptive:false,shadows:false,bloom:true,msaa:true,reflections:true,...fx});
  const resources=kind=>Array.from(live.values()).filter(h=>h.kind===kind);
  const msaa=()=>resources('Renderbuffer').filter(h=>h.storage?.samples>1);
  const ssr=()=>resources('Texture').filter(h=>h.storage?.format===gl.DEPTH_COMPONENT24&&h.storage.width===canvas.width&&h.storage.height===canvas.height);
  return {renderer,canvas,gl,live,created,deleted,draw,resources,msaa,ssr,listeners,windUniforms,localWindUniforms,vegetationUniforms,skyNights,instanceUploads,blits,draws,parameterReads,
    get contextCalls(){return contextCalls;},
    lose(){listeners.get('webglcontextlost')({preventDefault(){}});live.clear();},
    restore(){listeners.get('webglcontextrestored')();}};
}

test('GL submits indexed live-rank runs once per view and reuses buffers through colour, sun and restoration',()=>{
  let shapes;const f=fixture({register:r=>{shapes=groundCoverFixture(r);}});
  f.canvas.clientWidth=1920;f.canvas.clientHeight=1080;f.renderer.resize(1);f.renderer.setWorld([],[],{});
  const near=Array.from({length:8},()=>shapes.mesh(40)),far=near.map(o=>({...o,shape:'qa-cover-far'}));
  f.renderer.setLots([{centre:[0,.18,-40],rayon:2,bascule:60,lodReferenceFov:60,lodReferenceHeight:1080,groundCover:true,objets:near,loin:far}]);
  const camera={pos:[0,.18,0],yaw:0,pitch:0,fov:60,far:200,sun:{center:[0,0,-40],extent:60,depth:140}},fx={time:2,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:false,msaa:false,reflections:false,groundCover:{density:[10,30,.125],distance:[65,110]}};
  f.draws.length=f.instanceUploads.length=0;f.renderer.draw(camera,[],fx);
  const calls=f.draws.filter(d=>d.kind==='world');assert.equal(calls.length,2);assert(calls.every(d=>d.count===18&&d.instances===8));
  assert.equal(f.renderer.stats.triangles,96);assert.equal(f.renderer.stats.lotInstanceTests,8,'colour and sun share the same run preparation');
  assert.equal(f.instanceUploads.length,0);const offsets=calls.map(d=>d.offset),buffers=f.resources('Buffer').slice();
  for(let i=0;i<5;i++)f.renderer.draw(camera,[],{...fx,time:3+i});
  assert.deepEqual(f.resources('Buffer'),buffers);assert.equal(f.instanceUploads.length,0);
  f.lose();f.restore();f.draws.length=0;f.renderer.draw(camera,[],fx);
  assert.deepEqual(f.draws.filter(d=>d.kind==='world').map(d=>d.offset),offsets,'restored index buffers include every subset');
  f.renderer.dispose();assert.equal(f.live.size,0);
});

test('GL uses the colour camera for every vegetation pass and clears opt-in controls on the next view',()=>{
  const f=fixture();f.renderer.setWorld([{shape:'box',p:[0,0,-8],s:[1,.4,1],mat:27,windResponsive:true,groundCover:true}],[],{night:.7});
  f.draw({time:2,windStrength:1.3,groundCover:{density:[25,90,.125],distance:[250,420]},shadows:true,torch:true,reflections:false,msaa:false,bloom:false});
  for(const name of ['uWindStrength','uGroundCoverEye','uGroundCoverDensity','uGroundCoverRange']){
    const entries=f.vegetationUniforms.filter(u=>u.name===name);assert(entries.length>=2,name+' reaches shadow and colour');
    for(const entry of entries)assert.deepEqual(entry.values,entries[0].values);
    if(name==='uGroundCoverEye')assert.deepEqual(entries[0].values,[0,1,0]);
    if(name==='uGroundCoverDensity')assert.equal(entries[0].values[3],1);
  }
  assert(f.skyNights.length>0);assert(f.skyNights.every(value=>value===.7));
  f.vegetationUniforms.length=0;f.skyNights.length=0;f.renderer.setEnvironment({night:0});
  f.draw({time:2,shadows:true,reflections:false,msaa:false,bloom:false});
  const disabled=f.vegetationUniforms.filter(u=>u.name==='uGroundCoverDensity');
  assert(disabled.length>=2);for(const entry of disabled)assert.deepEqual(entry.values,[0,0,1,0]);
  assert(f.skyNights.every(value=>value===0));f.renderer.dispose();
});

test('ground-cover lot LOD and distance changes reuse static instance buffers',()=>{
  const f=fixture();f.renderer.resize('high');f.renderer.setWorld([],[],{});
  const near=Array.from({length:8},(_,i)=>({shape:'box',p:[i*.01,.2,-30],s:[.01,.4,.01],mat:27,windResponsive:true,groundCover:true}));
  f.renderer.setLots([{centre:[0,.2,-30],rayon:2,bascule:60,lodReferenceFov:60,lodReferenceHeight:1080,groundCover:true,objets:near,loin:near.slice(0,1)}]);
  const controls={windStrength:1,groundCover:{density:[25,90,.125],distance:[250,420]},shadows:false,bloom:false,msaa:false,reflections:false};
  f.draw({...controls,time:1});const buffers=f.resources('Buffer').slice();assert.equal(f.renderer.stats.instances,8);
  f.instanceUploads.length=0;const camera={pos:[0,1,0],yaw:0,pitch:0,fov:60,far:600};
  f.renderer.draw({...camera,pos:[0,1,35]},[],{...controls,time:2});assert.equal(f.renderer.stats.instances,1);
  f.renderer.draw({...camera,pos:[0,1,250]},[],{...controls,time:3});assert.equal(f.renderer.stats.lotsVisibles,0);
  assert.equal(f.instanceUploads.length,0,'camera, wind and density thresholds never repack the meadow');
  assert.deepEqual(f.resources('Buffer'),buffers);f.renderer.dispose();
});

test('MSAA and SSR capabilities reserve no optional targets before use, including Medium draws',()=>{
  const f=fixture();
  f.renderer.resize('medium');
  assert.equal(f.msaa().length,0);assert.equal(f.ssr().length,0);
  const count=f.created.length;
  for(let i=0;i<20;i++)f.draw({msaa:false,reflections:false});
  assert.equal(f.created.length,count,'disabled effects do not allocate on their first or later frame');
  assert.equal(f.renderer.stats.msaa,0);assert.equal(f.renderer.stats.reflections,false);
  f.renderer.dispose();assert.equal(f.live.size,0);
});

test('High allocates on first use and quality changes release targets without recreating the context',()=>{
  const f=fixture();f.renderer.resize('high');
  const programs=f.resources('Program'),buffers=f.resources('Buffer');
  f.draw();assert.equal(f.msaa().length,2);assert.equal(f.ssr().length,1);
  assert.equal(f.renderer.stats.msaa,4);assert.equal(f.renderer.stats.reflections,true);
  const count=f.created.length,previous=[...f.msaa(),...f.ssr()];
  for(let i=0;i<10;i++)f.draw();assert.equal(f.created.length,count,'stable frames reuse the targets');
  f.renderer.resize('medium');
  assert.ok(previous.every(h=>!f.live.has(h.id)));
  f.draw({msaa:false,reflections:false});assert.equal(f.msaa().length,0);assert.equal(f.ssr().length,0);
  f.renderer.resize('high');f.draw();assert.equal(f.msaa().length,2);assert.equal(f.ssr().length,1);
  assert.deepEqual(f.resources('Program'),programs);assert.deepEqual(f.resources('Buffer'),buffers);
  assert.equal(f.contextCalls,1);
  f.renderer.dispose();f.renderer.dispose();assert.equal(f.live.size,0);
});

test('alternating views reuse optional targets, sustained inactivity releases them and reactivation works',()=>{
  const f=fixture();f.renderer.resize('auto');f.draw();
  const targets=[...f.msaa(),...f.ssr()],count=f.created.length;
  for(let i=0;i<30;i++){f.draw({msaa:false,reflections:false});f.draw();}
  assert.equal(f.created.length,count,'one disabled view must not force the next view to reallocate');
  for(let i=0;i<119;i++)f.draw({msaa:false,reflections:false});
  assert.ok(targets.every(h=>f.live.has(h.id)));assert.equal(f.renderer.stats.msaa,0);assert.equal(f.renderer.stats.reflections,false);
  f.draw({msaa:false,reflections:false});
  assert.ok(targets.every(h=>!f.live.has(h.id)));assert.equal(f.msaa().length,0);assert.equal(f.ssr().length,0);
  f.draw();assert.equal(f.msaa().length,2);assert.equal(f.ssr().length,1);
  assert.ok(f.created.length>count);
  f.renderer.dispose();assert.equal(f.live.size,0);
});

test('without an explicit MSAA request, no bloom and Low preserve the legacy allocation policy',()=>{
  for(const scenario of ['no-bloom','low','disabled']){
    const f=fixture(scenario==='disabled'?{creation:{msaa:0,reflections:false}}:{});
    f.renderer.resize(scenario==='low'?'low':'high');f.draw({bloom:scenario!=='no-bloom',msaa:undefined});
    assert.equal(f.msaa().length,0,scenario);assert.equal(f.ssr().length,0,scenario);
    assert.equal(f.renderer.stats.msaa,0);assert.equal(f.renderer.stats.reflections,false);
    f.renderer.dispose();assert.equal(f.live.size,0);
  }
});

test('explicit MSAA without bloom resolves the rendered scene to the screen, including Low',()=>{
  for(const quality of ['low','high',.8]){
    const f=fixture();f.renderer.resize(quality);
    const textures=f.resources('Texture').length;
    f.draw({bloom:false,msaa:true,reflections:false});
    assert.equal(f.renderer.stats.msaa,4);assert.equal(f.renderer.stats.bloom,false);
    assert.equal(f.renderer.stats.reflections,false);assert.equal(f.msaa().length,2);
    assert.equal(f.resources('Texture').length,textures+(quality==='low'?1:0),'single-sample RGBA8 resolve reuses post colour outside Low');
    const world=f.draws.filter(d=>d.kind==='world');assert.ok(world.length>0);
    const [resolved,presented]=f.blits.slice(-2);
    assert.equal(world.at(-1).target,resolved.read,'the actual rendered scene is resolved');
    assert.equal(resolved.read[f.gl.COLOR_ATTACHMENT0].storage.samples,4);
    assert.equal(resolved.draw[f.gl.COLOR_ATTACHMENT0].storage.format,f.gl.RGBA8);
    assert.equal(presented.read,resolved.draw);
    assert.equal(presented.draw,null,'only a single-sample copy presents to the default framebuffer');
    assert.deepEqual(resolved.args.slice(0,8),[0,0,f.canvas.width,f.canvas.height,0,0,f.canvas.width,f.canvas.height]);
    assert.equal(f.draws.filter(d=>d.kind==='fullscreen').length,0,'no bloom/composition pass is secretly enabled');
    const count=f.created.length;
    for(let n=0;n<20;n++)f.draw({bloom:false,msaa:true,reflections:false});
    assert.equal(f.created.length,count);assert.equal(f.contextCalls,1);
    f.draw({bloom:false,msaa:false,reflections:false});assert.equal(f.renderer.stats.msaa,0);
    f.renderer.dispose();assert.equal(f.live.size,0);
  }
});

test('MSAA resolves to the scene target before bloom or composition and still respects creation limits',()=>{
  for(const compose of [false,true]){
    const f=fixture({creation:{composition:compose}});f.renderer.resize(1);
    f.draw({bloom:!compose,msaa:true,reflections:false});
    const resolved=f.blits.at(-1);
    assert.ok(resolved.draw,'post-processing must read the resolved scene texture');
    assert.equal(resolved.draw[f.gl.COLOR_ATTACHMENT0].kind,'Texture');
    assert.ok(f.draws.some(d=>d.kind==='fullscreen'&&d.target===null));
    assert.equal(f.renderer.stats.bloom,!compose);
    f.renderer.dispose();assert.equal(f.live.size,0);
  }
  for(const config of [{creation:{msaa:0}},{samples:1},{failMsaa:true}]){
    const f=fixture(config);f.renderer.resize('low');f.draw({bloom:false,msaa:true,reflections:false});
    assert.equal(f.renderer.stats.msaa,0);assert.equal(f.msaa().length,0);
    assert.equal(f.blits.length,0);assert.ok(f.draws.filter(d=>d.kind==='world').every(d=>d.target===null));
    f.renderer.dispose();assert.equal(f.live.size,0);
  }
});

test('shadow resolution changes at draw time without resetting colour targets, geometry or context',()=>{
  const f=fixture();f.renderer.resize(1);
  const programs=f.resources('Program'),buffers=f.resources('Buffer');
  const colourTargets=f.resources('Framebuffer').filter(h=>h[f.gl.COLOR_ATTACHMENT0]);
  const draw=scale=>f.draw({bloom:false,msaa:false,reflections:false,shadows:true,shadowMapScale:scale});
  draw(1);assert.equal(f.renderer.stats.shadowTileSize,512);assert.equal(f.renderer.stats.shadowMapSize,1024);
  const atlas=f.resources('Texture').find(h=>h.storage?.format===f.gl.DEPTH_COMPONENT24);
  draw(2);assert.equal(f.renderer.stats.shadowTileSize,1024);assert.equal(f.renderer.stats.shadowMapSize,2048);
  assert.ok(!f.live.has(atlas.id),'the replaced depth atlas is released');
  const count=f.created.length;for(let n=0;n<20;n++)draw(2);
  assert.equal(f.created.length,count,'same scale does not allocate repeatedly');
  draw(1);assert.equal(f.renderer.stats.shadowMapSize,1024);
  assert.deepEqual(f.resources('Framebuffer').filter(h=>h[f.gl.COLOR_ATTACHMENT0]),colourTargets);
  assert.deepEqual(f.resources('Program'),programs);assert.deepEqual(f.resources('Buffer'),buffers);
  assert.equal(f.contextCalls,1);f.renderer.dispose();assert.equal(f.live.size,0);
});

test('shadows can override Low, are off immediately, and release their cached atlas after prolonged inactivity',()=>{
  const f=fixture();f.renderer.resize('low');
  f.draw({bloom:false,msaa:false,reflections:false,shadows:true,shadowMapScale:1});
  assert.equal(f.renderer.stats.shadows,true);assert.equal(f.renderer.stats.shadowMapSize,1024);
  const atlas=f.resources('Texture').find(h=>h.storage?.format===f.gl.DEPTH_COMPONENT24);
  const off=()=>f.draw({bloom:false,msaa:false,reflections:false,shadows:false});
  off();assert.equal(f.renderer.stats.shadows,false);assert.equal(f.renderer.stats.shadowMapSize,0);assert.equal(f.renderer.stats.shadowTileSize,0);
  assert.ok(f.live.has(atlas.id),'keep the cache for another camera in the next frame');
  for(let n=1;n<120;n++)off();assert.ok(!f.live.has(atlas.id));
  f.draw({bloom:false,msaa:false,reflections:false,shadows:true,shadowMapScale:2});
  assert.equal(f.renderer.stats.shadowMapSize,2048);
  f.draw({bloom:false,msaa:false,reflections:false,shadows:undefined});
  assert.equal(f.renderer.stats.shadows,false,'Low without an explicit request keeps its historical default');
  f.renderer.dispose();assert.equal(f.live.size,0);
});

test('shadow scale obeys creation capability and texture limits; failed allocations are not repeated',()=>{
  for(const [options,size] of [[{creation:{shadowMapScale:1}},1024],[{maxTextureSize:1024},1024],[{failShadow:true},0]]){
    const f=fixture(options);f.renderer.resize(1);
    const draw=()=>f.draw({bloom:false,msaa:false,reflections:false,shadows:true,shadowMapScale:2});
    draw();assert.equal(f.renderer.stats.shadowMapSize,size);
    const count=f.created.length;for(let n=0;n<20;n++)draw();assert.equal(f.created.length,count);
    f.renderer.dispose();assert.equal(f.live.size,0);
  }
});

test('shadow texture limits are cached across frames and refreshed when the context is restored',()=>{
  const options={maxTextureSize:4096},f=fixture(options),reads=()=>f.parameterReads.get(f.gl.MAX_TEXTURE_SIZE)||0;
  assert.equal(reads(),1,'read the texture limit during context initialization');
  f.renderer.resize(1);
  const draw=()=>f.draw({bloom:false,msaa:false,reflections:false,shadows:true,shadowMapScale:2});
  for(let n=0;n<40;n++)draw();
  f.canvas.clientWidth=800;draw();
  assert.equal(f.renderer.stats.shadowMapSize,2048);
  assert.equal(reads(),1,'neither stable views nor an image resize queries the GL limit');
  options.maxTextureSize=1024;f.lose();f.restore();draw();
  assert.equal(reads(),2,'restoration refreshes limits for a possibly different GPU');
  assert.equal(f.renderer.stats.shadowMapSize,1024);
  for(let n=0;n<10;n++)draw();assert.equal(reads(),2);
  f.renderer.dispose();assert.equal(f.live.size,0);
});

test('unsupported MSAA and incomplete SSR targets are cleaned up and not retried every frame',()=>{
  for(const failure of [{samples:1,failSource:true},{failMsaa:true,failReflection:true}]){
    const f=fixture(failure);f.renderer.resize('high');f.draw();
    const count=f.created.length;
    assert.equal(f.msaa().length,0);assert.equal(f.ssr().length,0);
    assert.equal(f.renderer.stats.msaa,0);assert.equal(f.renderer.stats.reflections,false);
    for(let i=0;i<20;i++)f.draw();assert.equal(f.created.length,count,'failed allocation remains cached for this size');
    f.canvas.clientWidth=800;f.draw();assert.ok(f.created.length>count,'a new size may retry allocation');
    f.renderer.dispose();assert.equal(f.live.size,0,'partial allocation leaves no orphaned target');
  }
});

test('context restoration discards old target handles and resumes lazy allocation',()=>{
  const f=fixture();f.renderer.resize('high');f.draw();
  const old=[...f.msaa(),...f.ssr()];
  f.lose();f.restore();
  assert.equal(f.renderer.stats.contextLost,false);assert.equal(f.renderer.stats.msaa,0);
  f.draw({msaa:false,reflections:false});assert.equal(f.msaa().length,0);assert.equal(f.ssr().length,0);
  f.draw();assert.equal(f.msaa().length,2);assert.equal(f.ssr().length,1);
  assert.ok(old.every(h=>!f.live.has(h.id)));
  f.renderer.dispose();assert.equal(f.live.size,0);
});

test('current weather drives identical wind in sun, lamp, torch and colour passes',()=>{
  const f=fixture();f.renderer.resize('high');
  f.renderer.setWorld([{shape:'box',p:[0,0,-8],s:[1,2,1],mat:27}],
    [{p:[0,4,-5],color:[1,1,1],power:8,range:20}],{wind:.2});
  for(const [time,weather,expected] of [
    [7,{pluie:1,ventX:4,ventZ:3},.76],
    [8,{pluie:0,ventX:0,ventZ:0},.2],
    [9,[0,0,0,0],.2]
  ]){
    f.windUniforms.length=0;
    f.draw({time,weather,shadows:true,torch:true,bloom:false});
    assert.equal(f.windUniforms.length,4,'lamp, sun, torch and world each receive wind');
    assert.equal(new Set(f.windUniforms.map(u=>u.program)).size,2,'depth and world programs both run');
    for(const uniform of f.windUniforms){
      assert.ok(Math.abs(uniform.wind-expected)<1e-12,JSON.stringify(uniform));
      assert.equal(uniform.time,time,'all passes use this frame, without one-frame lag');
    }
  }
  f.renderer.dispose();assert.equal(f.live.size,0);
});

test('local wind uploads identical bounded sources to GL colour and all depth passes without instance uploads',()=>{
  const f=fixture();f.renderer.resize('high');
  f.renderer.setWorld([{shape:'box',p:[0,0,-8],s:[2,.7,2],mat:27,windResponsive:true}],
    [{p:[0,4,-5],color:[1,1,1],power:8,range:20}],{wind:.2});
  const sources=[{id:1,p:[0,.35,-8],velocity:[60,0,0],radius:8,wake:30}];
  f.draw({time:1,windSources:sources,shadows:true,torch:true});
  const initialBuffers=f.resources('Buffer').slice(),uploads=f.localWindUniforms.splice(0);
  assert.equal(uploads.length,12,'count and two fixed vec4 arrays in four passes');
  assert.equal(new Set(uploads.map(u=>u.program)).size,2);
  for(let offset=3;offset<uploads.length;offset+=3)for(let field=0;field<3;field++){
    assert.equal(uploads[offset+field].name,uploads[field].name);
    assert.deepEqual(uploads[offset+field].values,uploads[field].values);
  }
  assert.equal(f.renderer.stats.windSources,1);assert.equal(f.renderer.stats.windUpdates,1);
  f.instanceUploads.length=0;
  f.draw({time:1,windSources:sources,shadows:true,torch:true});
  assert.equal(f.renderer.stats.windUpdates,1);assert.deepEqual(f.resources('Buffer'),initialBuffers);
  assert.equal(f.instanceUploads.length,0,'source updates do not re-upload static grass or geometry');
  assert.deepEqual(f.localWindUniforms,uploads,'same simulation frame gives the same source values');
  f.draw({time:1+1/60,windSources:sources,shadows:true,torch:true});
  assert.equal(f.renderer.stats.windUpdates,2);assert.equal(f.instanceUploads.length,0,'advancing the wind still uploads only uniforms');
  f.renderer.setWorld([],[],null);f.localWindUniforms.length=0;
  f.draw({time:2,shadows:false});
  assert(f.localWindUniforms.some(u=>u.name==='uLocalWindCount'&&u.values[0]===0),'world replacement clears the old active GPU source count');
  f.renderer.dispose();assert.equal(f.live.size,0);
});

test('registered indices are restored before edits and survive WebGL context loss',()=>{
  let source,expected,range,data,updated=false;
  const f=fixture({creation:{indexRegisteredShapes:true},register(R){
    groundCoverFixture(R);source=R.shared.geometry();range=source.ranges['qa-cover-near'];
    expected=R.shared.groundCoverGeometry(source);
  },observeIndex(element,offset,values,replacement){
    if(element&&replacement&&values.length===expected.indices.length)data=new Uint32Array(values);
    else if(element&&!replacement&&data)data.set(values,offset/4);
    else if(!element&&!replacement&&updated){
      const cover=expected.records.get('qa-cover-near');
      for(const r of [range,...cover.ranges]){
        const a=r.offset/4,b=a+r.count;
        assert.deepEqual(Array.from(data.subarray(a,b)),Array.from(expected.indices.subarray(a,b)));
      }
    }
  }});
  const first=range.offset/4,original=source.vertices.slice(first*6,(first+range.count)*6);
  assert.notDeepEqual(Array.from(data.subarray(first,first+range.count)),Array.from(expected.indices.subarray(first,first+range.count)));
  updated=true;f.renderer.updateShape('qa-cover-near',original);updated=false;
  const before=data.slice();f.lose();
  const far=source.ranges['qa-cover-far'];
  f.renderer.updateShape('qa-cover-far',source.vertices.slice(far.offset/4*6,(far.offset/4+far.count)*6));
  f.restore();
  assert.deepEqual(data.subarray(first,first+range.count),before.subarray(first,first+range.count));
  assert.deepEqual(Array.from(data.slice(far.offset/4,far.offset/4+far.count)),Array.from(expected.indices.slice(far.offset/4,far.offset/4+far.count)));
  f.renderer.dispose();
});
