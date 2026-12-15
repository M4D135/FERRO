// 0.3.39 — LOT 0.3 de FERRO 0.4 : scène WebGPU en radiance linéaire HDR, halo Dual-Kawase et composition unique.
// Frontière WebGPU inerte : vérifie les formats, les passes, les pipelines et les uniformes soumis, pas l'exécution des
// nuanceurs. Le banc tests/ferro/hdr-webgpu.py exécute post.wgsl et compare ses pixels sur le vrai moteur de Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const source=file=>readFileSync(new URL('../../src/ferro/'+file,import.meta.url),'utf8');
const f32=Math.fround;

async function fixture({features=[],creation={}}={}){
  const passes=[],textures=[],pipelines=[],noop=()=>{};let requested=null;
  const handle=d=>({...d,destroy:noop});
  const texture=d=>{const t={...handle(d),createView:()=>({texture:t})};textures.push(t);return t;};
  const uniforms=group=>{const buffer=group?.entries?.find(e=>e.binding===0)?.resource?.buffer;return buffer?new Float32Array(buffer.data.slice(0)):null;};
  const pass=descriptor=>{const record={label:descriptor.label,attachment:descriptor.colorAttachments[0],depth:descriptor.depthStencilAttachment,draws:[]};passes.push(record);let pipeline=null,group=null;return {
    setPipeline(p){pipeline=p;},setBindGroup(index,g){group=g;},setViewport:noop,setScissorRect:noop,setIndexBuffer:noop,setVertexBuffer:noop,end:noop,
    draw(count){record.draws.push({count,pipeline,group,uniforms:uniforms(group)});},
    drawIndexed(count,n=1){record.draws.push({count,n,pipeline,group,indexed:true});}};};
  const device={
    features:new Set(features),limits:{maxTextureDimension2D:8192},
    lost:new Promise(()=>{}),addEventListener:noop,destroy:noop,pushErrorScope:noop,popErrorScope:async()=>null,
    createBuffer:d=>({...handle(d),data:new ArrayBuffer(d.size)}),createTexture:texture,
    createSampler:handle,createBindGroupLayout:handle,createPipelineLayout:handle,createBindGroup:handle,
    createRenderPipeline:d=>{const p={...handle(d),getBindGroupLayout:()=>({})};pipelines.push(p);return p;},
    createShaderModule:d=>({...handle(d),getCompilationInfo:async()=>({messages:[]})}),
    createCommandEncoder:()=>({beginRenderPass:pass,finish:()=>({}),copyTextureToTexture:noop}),
    queue:{submit:noop,writeTexture:noop,onSubmittedWorkDone:()=>Promise.resolve(),
      writeBuffer(buffer,offset,input){
        const data=ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input);
        new Uint8Array(buffer.data).set(data,offset);
      }}
  };
  const adapter={features:new Set(features),requestDevice:async d=>{requested=d.requiredFeatures;return device;}};
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,
    getContext:()=>({configure:noop,unconfigure:noop,getCurrentTexture:()=>texture({label:'canvas'})})};
  const context=vm.createContext({devicePixelRatio:1,setTimeout,clearTimeout,
    navigator:{gpu:{requestAdapter:async()=>adapter,getPreferredCanvasFormat:()=>'bgra8unorm'}},
    GPUBufferUsage:{COPY_DST:1,VERTEX:2,INDEX:4,UNIFORM:8},
    GPUTextureUsage:{RENDER_ATTACHMENT:1,TEXTURE_BINDING:2,COPY_SRC:4,COPY_DST:8},
    GPUShaderStage:{VERTEX:1,FRAGMENT:2}});
  for(const file of ['renderer.js','webgpu-shaders.js','webgpu-renderer.js'])vm.runInContext(source(file),context);
  const renderer=await context.FRenderWebGPU.create(canvas,{msaa:0,...creation});
  renderer.resize('high');
  const programs=context.FRenderWebGPUShaders.programs;
  // Valeur d'un uniforme du programme post au moment du tracé.
  const value=(draw,name)=>{const field=programs.post.uniforms.fields.find(f=>f.name===name);assert(field,name);
    const n=field.type==='float'?1:Number(field.type.slice(-1));const at=field.offset/4;return n===1?draw.uniforms[at]:Array.from(draw.uniforms.slice(at,at+n));};
  return {renderer,passes,textures,pipelines,programs,value,requested:()=>requested,
    frame(fx={}){passes.length=0;renderer.draw({pos:[0,1.6,0],yaw:0,pitch:0,fov:60,far:200},[{shape:'box',p:[0,1,-5],s:[1,1,1],r:[0,0,0],mat:1}],{time:1,adaptive:false,shadows:false,torch:false,...fx});return passes;}};
}
const fullscreen=passes=>passes.filter(p=>p.draws.length===1&&p.draws[0].count===3&&!p.draws[0].indexed&&p.label!=='FERRO scene');

test('the HDR scene format follows reflections and the rg11b10ufloat-renderable feature',async()=>{
  const cases=[[['rg11b10ufloat-renderable'],{reflections:false},'rg11b10ufloat'],[['rg11b10ufloat-renderable'],{},'rgba16float'],
    [[],{reflections:false},'rgba16float'],[[],{msaa:4,reflections:false},'rgba16float']];
  for(const [features,creation,format] of cases){
    const f=await fixture({features,creation});
    assert.deepEqual(Array.from(f.requested()).includes('rg11b10ufloat-renderable'),features.length>0);
    assert.equal(f.renderer.gpu.format,format);assert.equal(f.renderer.stats.sceneFormat,format);assert.equal(f.renderer.gpu.lineaire,true);
    f.frame({bloom:true,msaa:creation.msaa===4});
    const scene=f.textures.filter(t=>t.size?.width===640&&t.size?.height===360&&t.format!=='depth32float');
    assert(scene.length>=1&&scene.every(t=>t.format===format),'scène et MSAA en '+format);
    if(creation.msaa===4)assert(scene.some(t=>t.sampleCount===4),'cible MSAA au format HDR');
    // Le blanc de repli reste un RGBA8 : il est rempli octet par octet.
    assert.equal(f.textures.find(t=>t.size?.width===1&&t.size?.height===1&&t.format!=='depth32float').format,'rgba8unorm');
    // Le monde, le ciel, les effets et le halo rendent tous au format de la scène ; seule la composition vise le canvas.
    const targets=f.pipelines.filter(p=>p.fragment?.targets?.length).map(p=>[p.label,p.fragment.targets[0].format]);
    for(const [label,target] of targets){
      if(/^FERRO (world|sky|fx):/.test(label))assert.equal(target,format,label);
      if(/^FERRO post:/.test(label))assert(target===format||target==='bgra8unorm',label);
    }
    f.renderer.dispose();
  }
});

test('bloom runs a Dual-Kawase chain at 1/4 to 1/32 and a single composition writes the canvas',async()=>{
  const f=await fixture({features:['rg11b10ufloat-renderable'],creation:{reflections:false}});
  const passes=fullscreen(f.frame({bloom:true,damage:.4,pulse:1.7,brightness:3}));
  assert.deepEqual(passes.map(p=>p.label),['FERRO bloom prefilter','FERRO bloom down 1','FERRO bloom down 2','FERRO bloom down 3',
    'FERRO bloom up 3','FERRO bloom up 2','FERRO bloom up 1','FERRO present']);
  const sizes=passes.slice(0,4).map(p=>[p.attachment.view.texture.size.width,p.attachment.view.texture.size.height]);
  assert.deepEqual(sizes,[[160,90],[80,45],[40,23],[20,12]]);
  // Réduction vers un niveau vide ; l'élargissement s'ajoute au niveau supérieur sans toucher à son alpha.
  for(const p of passes.slice(0,4))assert.equal(p.attachment.loadOp,'clear',p.label);
  for(const [i,p] of passes.slice(4,7).entries()){
    assert.equal(p.attachment.loadOp,'load',p.label);assert.equal(p.attachment.view.texture,passes[2-i].attachment.view.texture,p.label);
    const pipeline=p.draws[0].pipeline;assert.equal(pipeline.label,'FERRO post additive rg11b10ufloat');
    assert.deepEqual(JSON.parse(JSON.stringify(pipeline.fragment.targets[0].blend)),{color:{srcFactor:'one',dstFactor:'one',operation:'add'},alpha:{srcFactor:'zero',dstFactor:'one',operation:'add'}});
  }
  assert.deepEqual(passes.map(p=>f.value(p.draws[0],'uPass')),[0,1,1,1,2,2,2,3]);
  const [prefilter,down1,,down3,up3,,up1,present]=passes.map(p=>p.draws[0]);
  assert.deepEqual(f.value(prefilter,'uTexel'),[f32(1/640),f32(1/360)]);
  assert.deepEqual(f.value(down1,'uTexel'),[f32(1/160),f32(1/90)]);assert.deepEqual(f.value(down3,'uTexel'),[f32(1/40),f32(1/23)]);
  assert.deepEqual(f.value(up3,'uTexel'),[f32(1/20),f32(1/12)]);assert.deepEqual(f.value(up1,'uTexel'),[f32(1/80),f32(1/45)]);
  // Seuils de 0.3.38 (0,56 et 0,86 affichés) ramenés en radiance par l'inverse de la courbe historique.
  const [low,high]=f.value(prefilter,'uBloomKnee');assert(Math.abs(low-.294476)<1e-5&&Math.abs(high-1.931441)<1e-5,low+' '+high);
  assert.equal(f.value(prefilter,'uExposure'),f32(.870119));
  // Composition : AgX par défaut, gris moyen calibré, effets d'écran de 0.3.38.
  assert.equal(present.pipeline.label.split(':')[6],'bgra8unorm');assert.equal(passes.at(-1).attachment.view.texture.label,'canvas');
  assert.equal(f.value(present,'uTonemap'),1);assert.equal(f.value(present,'uExposure'),f32(.870119));
  assert.equal(f.value(present,'uBloomStrength'),f32(1/4));assert.deepEqual(f.value(present,'uBloomTexel'),[f32(1/160),f32(1/90)]);
  assert.equal(f.value(present,'uReflections'),0);assert.equal(f.value(present,'uVignette'),f32(.59));
  assert.deepEqual(f.value(present,'uScreenEffects'),[f32(.4),1,2,1]);assert.deepEqual(f.value(present,'uResolution'),[640,360]);
  assert.equal(f.renderer.stats.tonemap,'agx');assert.equal(f.renderer.stats.bloomLevels,4);
  f.renderer.dispose();
});

test('screen space reflections read the prefiltered receiver tiles and mix in linear radiance',async()=>{
  const f=await fixture({creation:{}});
  const all=f.frame({bloom:true,reflections:true}),passes=fullscreen(all).map(p=>p.label);
  assert.equal(f.renderer.stats.reflections,true);
  assert.deepEqual(passes.slice(0,3),['FERRO bloom prefilter','FERRO screen space reflections','FERRO bloom down 1']);
  const ssr=all.find(p=>p.label==='FERRO screen space reflections').draws[0].group.entries;
  const prefilter=all.find(p=>p.label==='FERRO bloom prefilter').attachment.view;
  assert(ssr.some(e=>e.resource===prefilter),'uReceiverTiles est le niveau 1/4 du préfiltre');
  const present=all.at(-1).draws[0];assert.equal(f.value(present,'uReflections'),1);
  const reflection=all.find(p=>p.label==='FERRO screen space reflections').attachment.view;
  assert(present.group.entries.some(e=>e.resource===reflection),'la composition lit la texture des reflets');
  f.renderer.dispose();
});

test('without bloom the composition still tonemaps; tonemap and exposure follow creation and frame overrides',async()=>{
  const f=await fixture({creation:{tonemap:'ferro',exposure:2,bloomStrength:.6,vignette:.8,dither:false,reflections:false}});
  let passes=fullscreen(f.frame({bloom:false}));
  assert.deepEqual(passes.map(p=>p.label),['FERRO present']);
  let present=passes[0].draws[0];
  assert.equal(f.value(present,'uPass'),3);assert.equal(f.value(present,'uTonemap'),0);assert.equal(f.value(present,'uExposure'),2);
  assert.equal(f.value(present,'uBloomStrength'),0);assert.equal(f.value(present,'uVignette'),f32(.8));
  assert.deepEqual(f.value(present,'uScreenEffects'),[0,0,1,0]);assert.equal(f.renderer.stats.bloomLevels,0);
  present=fullscreen(f.frame({bloom:false,tonemap:'aces',exposure:.5}))[0].draws[0];
  assert.equal(f.value(present,'uTonemap'),2);assert.equal(f.value(present,'uExposure'),f32(1.532848*.5));assert.equal(f.renderer.stats.tonemap,'aces');
  present=fullscreen(f.frame({bloom:false,tonemap:'constructor',exposure:-1,brightness:.1}))[0].draws[0];
  assert.equal(f.value(present,'uTonemap'),0);assert.equal(f.value(present,'uExposure'),2);assert.equal(f.value(present,'uScreenEffects')[2],.5);
  present=fullscreen(f.frame({bloom:true}))[0].draws[0];
  assert.equal(f.value(present,'uExposure'),2);
  assert.equal(f.value(fullscreen(f.frame({bloom:true})).at(-1).draws[0],'uBloomStrength'),f32(.6/4));
  f.renderer.dispose();
});

test('scene programs write linear radiance; post.wgsl is the only display transform',()=>{
  const ctx=vm.createContext({});vm.runInContext(source('webgpu-shaders.js'),ctx);
  const programs=ctx.FRenderWebGPUShaders.programs;
  const curve=/0\.4545|vec3\(0\.76f?\)|vec3f\(\.76\)/;
  for(const name of ['world','worldPhoto','sky','fx','crowd','crowdPoint']){
    const p=programs[name];assert.equal(p.output,'linear',name);
    for(const stage of ['vertex','fragment','fragmentMasked'])if(p[stage])assert(!curve.test(p[stage]),name+' '+stage+' : courbe d’affichage');
  }
  for(const name of ['world','worldPhoto'])assert(!programs[name].uniforms.fields.some(f=>f.name==='uVignette'),name+' : vignettage déplacé dans post');
  // Le voile garde son assombrissement de 0,42 en valeurs affichées, soit 0,148 en radiance.
  assert(/0\.148f/.test(programs.world.fragment)&&/0\.148f/.test(programs.worldPhoto.fragment));
  const post=programs.post,wgsl=source('wgsl/post.wgsl');
  assert.equal(post.source,'native');assert.equal(post.output,'display');assert.equal(post.sourceSha256,createHash('sha256').update(wgsl).digest('hex'));
  assert.deepEqual(JSON.parse(JSON.stringify(post.uniforms.fields.map(f=>[f.name,f.type,f.offset]))),[['uPass','float',0],['uTexel','vec2',16],['uBloomTexel','vec2',32],
    ['uBloomKnee','vec2',48],['uBloomStrength','float',64],['uExposure','float',80],['uTonemap','float',96],['uReflections','float',112],
    ['uVignette','float',128],['uScreenEffects','vec4',144],['uResolution','vec2',160]]);
  assert.deepEqual(JSON.parse(JSON.stringify(post.textures.map(t=>[t.name,t.binding,t.samplerBinding,t.sampleType,t.samplerType]))),
    [['uScene',1,2,'float','filtering'],['uBloom',3,4,'float','filtering'],['uReflection',5,6,'float','filtering']]);
  assert(/fn tonemapAgx/.test(wgsl)&&/fn tonemapAces/.test(wgsl)&&/fn tonemapFerro/.test(wgsl));
  assert.equal((wgsl.match(/\btextureSample\(/g)||[]).length,0,'post.wgsl lit ses textures à niveau explicite');
});

test('la résolution photographique retrouve la nouvelle texture après un aller-retour MSAA', async () => {
  const f=await fixture({creation:{msaa:4}});
  const photo=msaa=>{
    const passes=f.frame({msaa,bloom:true,reflections:true,optique:{contact:{force:.85},entrelacee:true}});
    const rendu=passes.find(p=>p.label==='FERRO scene');
    const resolve=passes.find(p=>p.label==='FERRO résolution photographique');
    assert.equal(!!resolve,msaa);
    if(msaa){
      assert.equal(resolve.draws[0].group.entries[0].resource,rendu.attachment.view);
      assert.equal(resolve.draws[0].group.entries[1].resource,rendu.depth.view);
      assert.equal(resolve.draws[0].pipeline.depthStencil.depthCompare,'always');
      assert(!passes.some(p=>p.label==='FERRO SSR depth resolve'));
      const ssr=passes.find(p=>p.label==='FERRO screen space reflections');
      assert(ssr.draws[0].group.entries.some(e=>e.resource===resolve.depth.view));
    }
    return rendu.attachment.view;
  };
  const initiale=photo(true);
  assert.equal(photo(true),initiale);
  photo(false);
  assert.notEqual(photo(true),initiale);
  const sansOptique=f.frame({msaa:true,bloom:true,reflections:true});
  assert(sansOptique.some(p=>p.label==='FERRO SSR depth resolve'));
  f.renderer.dispose();
});

test('0.3.95 · le lissage extérieur ne provoque aucune alternance de la grille de contact',async()=>{
  const f=await fixture({creation:{naturalLighting:true,msaa:4}});
  for(const msaa of [false,true,false]){
    const passes=f.frame({msaa,bloom:true,optique:{contours:true,entrelacee:true,contact:{force:.94}}});
    const shadow=passes.find(p=>p.label==='FERRO ombre de contact');
    const film=passes.find(p=>p.label==='FERRO finition optique');
    assert.ok(shadow&&film);
    for(const pass of [shadow,film]){
      const pixel=pass.draws[0].uniforms.slice(16,20);
      assert.equal(pixel[2],0,'pas de phase alternée sur la demi-résolution');
      assert.equal(pixel[3],msaa?0:1,'contours extérieurs uniquement sans MSAA');
    }
  }
  f.renderer.dispose();
});
