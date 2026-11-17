// Run the production renderer, including create/resize/draw/dispose, with an
// instrumented WebGL boundary. Shader compilation and visual quality are not
// simulated here; the contract under test is actual GPU resource lifetime.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');
function fixture(options={}){
  const live=new Map(),created=[],deleted=[],listeners=new Map(),bindings=new Map(),windUniforms=[];
  let serial=0,constant=256,unit=0,boundFramebuffer=null,boundRenderbuffer=null,contextCalls=0;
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
    createShader:()=>make('Shader'),deleteShader:h=>remove('Shader',h),
    createProgram:()=>make('Program'),deleteProgram:h=>remove('Program',h),
    createVertexArray:()=>make('VertexArray'),deleteVertexArray:h=>remove('VertexArray',h),
    activeTexture:u=>{unit=u;},bindTexture:(target,h)=>bindings.set(unit+':'+target,h),
    texImage2D(target,level,format,width,height){const h=bindings.get(unit+':'+target);assert.ok(h);h.storage={width,height,format,samples:1};},
    texStorage3D(target,levels,format,width,height){const h=bindings.get(unit+':'+target);assert.ok(h);h.storage={width,height,format,samples:1};},
    bindRenderbuffer:(target,h)=>{boundRenderbuffer=h;},
    renderbufferStorage(target,format,width,height){assert.ok(boundRenderbuffer);boundRenderbuffer.storage={width,height,format,samples:1};},
    renderbufferStorageMultisample(target,samples,format,width,height){assert.ok(boundRenderbuffer);boundRenderbuffer.storage={width,height,format,samples};},
    bindFramebuffer:(target,h)=>{boundFramebuffer=h;},
    framebufferTexture2D(target,attachment,texTarget,h){assert.ok(boundFramebuffer);boundFramebuffer[attachment]=h;},
    framebufferRenderbuffer(target,attachment,rbTarget,h){assert.ok(boundFramebuffer);boundFramebuffer[attachment]=h;},
    checkFramebufferStatus(){
      const color=boundFramebuffer?.[gl.COLOR_ATTACHMENT0],depth=boundFramebuffer?.[gl.DEPTH_ATTACHMENT];
      if(options.failMsaa&&color?.storage.samples>1)return -1;
      if(options.failSource&&depth?.kind==='Texture'&&color)return -1;
      if(options.failReflection&&color?.storage.width===Math.ceil(canvas.width/2)&&color.storage.height===Math.ceil(canvas.height/2))return -1;
      return gl.FRAMEBUFFER_COMPLETE;
    },
    getParameter(p){if(p===gl.MAX_SAMPLES)return options.samples??4;if(p===gl.MAX_TEXTURE_SIZE||p===gl.MAX_RENDERBUFFER_SIZE)return 4096;return 0;},
    getShaderParameter:()=>true,getProgramParameter:()=>true,getExtension:()=>null,getUniformLocation:(program,name)=>({program,name}),
    uniform2f(location,wind,time){if(location?.name==='uWindTime')windUniforms.push({program:location.program.id,wind,time});},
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
  const renderer=context.FRender.create(canvas,{msaa:4,reflections:true,shadowMapScale:2,...options.creation});
  renderer.setWorld([{shape:'box',p:[0,0,-8],s:[1,1,1],mat:3}],[],null);
  const camera={pos:[0,1,0],yaw:0,pitch:0,fov:60,far:100};
  const draw=fx=>renderer.draw(camera,[],{adaptive:false,shadows:false,bloom:true,msaa:true,reflections:true,...fx});
  const resources=kind=>Array.from(live.values()).filter(h=>h.kind===kind);
  const msaa=()=>resources('Renderbuffer').filter(h=>h.storage?.samples>1);
  const ssr=()=>resources('Texture').filter(h=>h.storage?.format===gl.DEPTH_COMPONENT24&&h.storage.width===canvas.width&&h.storage.height===canvas.height);
  return {renderer,canvas,gl,live,created,deleted,draw,resources,msaa,ssr,listeners,windUniforms,
    get contextCalls(){return contextCalls;},
    lose(){listeners.get('webglcontextlost')({preventDefault(){}});live.clear();},
    restore(){listeners.get('webglcontextrestored')();}};
}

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

test('no bloom, Low or disabled creation capabilities do not allocate unused effects',()=>{
  for(const scenario of ['no-bloom','low','disabled']){
    const f=fixture(scenario==='disabled'?{creation:{msaa:0,reflections:false}}:{});
    f.renderer.resize(scenario==='low'?'low':'high');f.draw({bloom:scenario!=='no-bloom'});
    assert.equal(f.msaa().length,0,scenario);assert.equal(f.ssr().length,0,scenario);
    assert.equal(f.renderer.stats.msaa,0);assert.equal(f.renderer.stats.reflections,false);
    f.renderer.dispose();assert.equal(f.live.size,0);
  }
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
