// 0.3.40 — LOT 0.4 de FERRO 0.4 : cuisson d'amorçage boot_bake.wgsl (motifs-mères, LUT de BRDF, couches PBR de
// FMaterials). Frontière WebGPU inerte : vérifie le manifeste, les textures, les vues, les répartitions et le repli,
// pas l'exécution du compute. Le banc tests/ferro/boot-bake-webgpu.py lit les textures cuites sur le vrai moteur de Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const source=file=>readFileSync(new URL('../../src/ferro/'+file,import.meta.url),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
// 0.3.61 : ground_base cuit les six sols puis le catalogue de matières, joint au programme dans l'ordre des noms de
// fichier. Le nombre de couches suit MATIERES_COUNT : un ajout au catalogue ne réécrit pas ces tests.
const CATALOGUE=readdirSync(new URL('../../src/ferro/wgsl/matieres/',import.meta.url)).filter(f=>f.endsWith('.wgsl')).sort().map(f=>'src/ferro/wgsl/matieres/'+f);
const MATIERES=Number(/const MATIERES_COUNT = (\d+)u;/.exec(source('wgsl/matieres/catalogue.wgsl'))[1]),GROUND_LAYERS=6+MATIERES;
const groundBytes=layers=>2*4*layers*Array.from({length:10},(_,mip)=>(512>>mip)**2).reduce((a,b)=>a+b);
// 0.3.91 : ground_group (groupes de résolution) suit ground_base dans le manifeste ; la cuisson d'amorçage ne le crée pas.
const ENTRIES=['motif_base','material_base','mip_average','mip_srgb','brdf_lut','ground_base','ground_group'],BOOT=ENTRIES.filter(e=>e!=='ground_group');
// Groupes de travail : tuiles partagées de 16 × 16 pour les deux cuissons à pentes, quatre fils par texel pour la LUT.
// 0.3.53 : ground_base (bibliothèque de sols 512 × 512, six couches) partage la tuile 16 × 16 × 1, répartition (32,32,6).
const WORKGROUPS={motif_base:[16,16,1],material_base:[16,16,1],mip_average:[8,8,1],mip_srgb:[8,8,1],brdf_lut:[8,8,4],ground_base:[16,16,1],ground_group:[16,16,1]};

// Canvas 2D minimal pour FMaterials.load() : seules les images d'origine passent par là.
function fakeDocument(log){
  return {createElement(kind){log.canvases++;assert.equal(kind,'canvas');const canvas={width:0,height:0,getContext:()=>({
    createImageData:(w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),putImageData(){log.puts++;}})};return canvas;}};
}

async function fixture({compute=true,creation={},features=['timestamp-query'],timestamps=[1000n,251000n],fails=false}={}){
  const log={canvases:0,puts:0,uploads:0,writes:0},textures=[],computePasses=[],renderPasses=[],pipelines=[],modules=[],copies=[],queue={submits:0},noop=()=>{};
  // Chaque destruction note le nombre de soumissions déjà faites : une texture détruite après la soumission qui l'emploie.
  const handle=d=>({...d,destroy(){this.destroyed=true;this.destroyedAfterSubmits??=queue.submits;}});
  const texture=d=>{const t={...handle(d),createView:(v={})=>({texture:t,...v})};textures.push(t);return t;};
  const uniforms=group=>{const buffer=group?.entries?.find(e=>e.binding===0)?.resource?.buffer;return buffer?new Float32Array(buffer.data.slice(0)):null;};
  const renderPass=descriptor=>{const record={label:descriptor.label,descriptor,draws:[]};renderPasses.push(record);let pipeline=null,group=null;return {
    setPipeline(p){pipeline=p;},setBindGroup(index,g){group=g;},setViewport:noop,setScissorRect:noop,setIndexBuffer:noop,setVertexBuffer:noop,end:noop,
    draw(count){record.draws.push({count,pipeline,group,uniforms:uniforms(group)});},drawIndexed(count,n=1){record.draws.push({count,n,pipeline,group,uniforms:uniforms(group),indexed:true});}};};
  const computePass=descriptor=>{const record={label:descriptor.label,timestampWrites:descriptor.timestampWrites,dispatches:[]};computePasses.push(record);let pipeline=null,group=null;return {
    setPipeline(p){pipeline=p;},setBindGroup(index,g){assert.equal(index,0);group=g;},end:noop,
    dispatchWorkgroups(x,y=1,z=1){record.dispatches.push({entry:pipeline.compute.entryPoint,group,size:[x,y,z]});}};};
  const device={
    features:new Set(features),limits:{maxTextureDimension2D:8192},
    lost:new Promise(()=>{}),addEventListener:noop,destroy:noop,pushErrorScope:noop,popErrorScope:async()=>null,
    createBuffer:d=>({...handle(d),data:new ArrayBuffer(d.size),mapAsync:async()=>{},getMappedRange:()=>new BigUint64Array(timestamps).buffer,unmap:noop}),
    createTexture:texture,createSampler:handle,createBindGroupLayout:handle,createPipelineLayout:handle,createBindGroup:handle,createQuerySet:handle,
    createRenderPipeline:d=>({...handle(d),getBindGroupLayout:()=>({})}),
    createShaderModule:d=>{const m={...handle(d),getCompilationInfo:async()=>({messages:[]})};modules.push(m);return m;},
    createCommandEncoder:()=>({beginRenderPass:renderPass,...(compute?{beginComputePass:computePass}:{}),resolveQuerySet:noop,copyBufferToBuffer:noop,finish:()=>({}),
      copyTextureToTexture(source,destination,size){copies.push({source,destination,size,submitsBefore:queue.submits,afterPasses:computePasses.length});}}),
    queue:{submit(){queue.submits++;},onSubmittedWorkDone:()=>Promise.resolve(),writeTexture(){log.writes++;},copyExternalImageToTexture(){log.uploads++;},
      writeBuffer(buffer,offset,input){const data=ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input);new Uint8Array(buffer.data).set(data,offset);}}
  };
  if(compute)device.createComputePipelineAsync=async d=>{const p={...handle(d),getBindGroupLayout:i=>({pipeline:d.label,index:i})};if(!/^FERRO (observation|regard)/.test(d.label))pipelines.push(p);return p;};   // l'observation a son propre test
  const adapter={features:new Set(features),requestDevice:async()=>device};
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,getContext:()=>({configure:noop,unconfigure:noop,getCurrentTexture:()=>texture({label:'canvas'})})};
  const context=vm.createContext({devicePixelRatio:1,setTimeout,clearTimeout,document:fakeDocument(log),
    navigator:{gpu:{requestAdapter:async()=>adapter,getPreferredCanvasFormat:()=>'bgra8unorm'}},
    GPUBufferUsage:{MAP_READ:1,COPY_SRC:4,COPY_DST:8,INDEX:16,VERTEX:32,UNIFORM:64,QUERY_RESOLVE:512},
    GPUTextureUsage:{COPY_SRC:1,COPY_DST:2,TEXTURE_BINDING:4,STORAGE_BINDING:8,RENDER_ATTACHMENT:16},
    GPUShaderStage:{VERTEX:1,FRAGMENT:2,COMPUTE:4},GPUMapMode:{READ:1}});
  for(const file of ['materials.js','renderer.js','webgpu-shaders.js','webgpu-renderer.js'])vm.runInContext(source(file),context);
  const options=typeof creation==='function'?creation(context):creation;
  let renderer=null;
  try{renderer=await context.FRenderWebGPU.create(canvas,{msaa:0,...options});}
  catch(error){if(!fails)throw error;return {error,textures,modules,computePasses};}
  await new Promise(resolve=>setTimeout(resolve,0));
  renderer.resize('high');
  return {renderer,context,options,log,textures,computePasses,renderPasses,pipelines,modules,copies,programs:context.FRenderWebGPUShaders.programs,
    frame(){renderPasses.length=0;renderer.draw({pos:[0,1.6,0],yaw:0,pitch:0,fov:60,far:200},[{shape:'box',p:[0,1,-5],s:[1,1,1],r:[0,0,0],mat:1}],{time:1,adaptive:false,shadows:false,torch:false});return renderPasses;}};
}
const byLabel=(f,label)=>f.textures.find(t=>t.label===label);
// Répartitions attendues d'une chaîne de mips : niveau 1 à levels-1, ⌈taille/8⌉ groupes par côté.
const chain=(entry,size,levels,layers)=>Array.from({length:levels-1},(_,i)=>{const n=Math.ceil(Math.max(1,size>>(i+1))/8);return [entry,n,n,layers];});
function worldDraw(f){
  const scene=f.frame().find(p=>p.label==='FERRO scene');assert(scene,'scene pass');
  const world=f.programs.world,albedo=world.textures.find(t=>t.name==='uPbrAlbedo').binding,ready=world.uniforms.fields.find(x=>x.name==='uPbrReady').offset/4;
  const draw=scene.draws.find(d=>d.group?.entries?.some(e=>e.binding===albedo)&&d.uniforms);assert(draw,'world draw');
  return {albedo:draw.group.entries.find(e=>e.binding===albedo).resource,ready:draw.uniforms[ready]};
}

test('the bootBake manifest entry is the Naga-validated native compute source',()=>{
  const context=vm.createContext({});vm.runInContext(source('webgpu-shaders.js'),context);
  const program=context.FRenderWebGPUShaders.programs.bootBake,code=[source('wgsl/boot_bake.wgsl'),...CATALOGUE.map(f=>source(f.slice('src/ferro/'.length)))].join('');
  assert.deepEqual(clone(program.catalogue),CATALOGUE);
  assert.equal(program.kind,'compute');assert.equal(program.source,'native');assert.equal(program.output,'bake');
  assert.equal(program.sourcePath,'src/ferro/wgsl/boot_bake.wgsl');assert.equal(program.compute,code);
  assert.equal(program.sourceSha256,createHash('sha256').update(code).digest('hex'));
  assert.deepEqual(clone(program.entryPoints),ENTRIES.map(name=>({name,workgroupSize:WORKGROUPS[name]})));
  for(const key of ['vertex','fragment','uniforms','textures'])assert.equal(program[key],undefined,key);
  assert.doesNotMatch(code,/@(vertex|fragment)\b|textureSample\(|\benable\b/);
  // Les tuiles de 18 × 18 et les parts de la LUT tiennent dans les groupes déclarés (256 fils au plus, limite par défaut).
  assert.match(code,/var<workgroup> motifTile : array<vec2f, 324>;/);assert.match(code,/var<workgroup> legacyTile : array<f32, 324>;/);
  assert.match(code,/var<workgroup> lutPartial : array<vec3f, 256>;/);
  for(const size of Object.values(WORKGROUPS))assert(size[0]*size[1]*size[2]<=256);
  // Convention des motifs figée dans l'en-tête et dans la constante de pente exportée.
  assert.match(code,/G = 0,5 \+ 0,5·clamp\(4·sx, -1, 1\)/);assert.match(code,/const SLOPE_GAIN = 4\.;/);
  vm.runInContext(source('renderer.js'),context);vm.runInContext(source('webgpu-renderer.js'),context);
  assert.deepEqual(clone(context.FRenderWebGPU.bake),{motifs:16,motifSize:128,motifLevels:8,lutSize:64,pbrSize:256,pbrLayers:2,pbrLevels:9,groundSize:512,groundLayers:GROUND_LAYERS,groundLevels:10});
  assert.equal(context.FRenderWebGPU.pbrRecipe,'ferro-pbr-1');
});

test('a FMaterials bank is baked on the GPU in one compute pass, without any canvas',async()=>{
  const f=await fixture({creation:c=>({materials:c.FMaterials.create()})});
  assert.equal(f.options.materials.procedural,'ferro-pbr-1');assert.equal(f.options.materials.layers.length,0,'load() is never called');
  assert.deepEqual(f.log,{canvases:0,puts:0,uploads:0,writes:1},'no canvas, no image upload; one texel for the white texture');
  assert.equal(f.modules.filter(m=>m.label==='FERRO boot_bake').length,1);
  // La cuisson part avant les programmes de rendu : sa compilation chevauche la leur, elle n'est attendue qu'à la fin.
  assert(f.modules.findIndex(m=>m.label==='FERRO boot_bake')<f.modules.findIndex(m=>/^FERRO world/.test(m.label)),'bake module first');
  assert.deepEqual(f.pipelines.map(p=>p.compute.entryPoint).sort(),[...BOOT].sort());
  assert(f.pipelines.every(p=>p.layout==='auto'&&p.compute.module.code===f.programs.bootBake.compute));
  assert.equal(f.computePasses.length,1);const [pass]=f.computePasses;
  assert.equal(pass.label,'FERRO boot_bake');assert.deepEqual(clone({...pass.timestampWrites,querySet:undefined}),{beginningOfPassWriteIndex:0,endOfPassWriteIndex:1});
  const expected=[['material_base',16,16,2],['motif_base',8,8,16],['brdf_lut',8,8,1],...chain('mip_srgb',256,9,2),...chain('mip_average',256,9,2),...chain('mip_average',256,9,2),...chain('mip_average',128,8,16),['ground_base',32,32,GROUND_LAYERS],...chain('mip_srgb',512,10,GROUND_LAYERS),...chain('mip_average',512,10,GROUND_LAYERS)];
  assert.deepEqual(pass.dispatches.map(d=>[d.entry,...d.size]),expected);
  // Liaisons : mip 0 écrit par les cuissons, puis chaque niveau lit le seul niveau précédent et écrit le sien.
  const motifs=byLabel(f,'FERRO motifs-mères'),lut=byLabel(f,'FERRO LUT BRDF'),diff=byLabel(f,'FERRO PBR diff (cuisson)'),normal=byLabel(f,'FERRO PBR nor_gl'),rough=byLabel(f,'FERRO PBR rough');
  const albedoTexture=byLabel(f,'FERRO PBR diff');
  const views=d=>Object.fromEntries(d.group.entries.map(e=>[e.binding,e.resource]));
  const material=views(pass.dispatches[0]);assert.deepEqual([1,2,3].map(b=>material[b].texture),[diff,normal,rough]);
  for(const v of Object.values(material))assert.deepEqual([v.dimension,v.baseMipLevel,v.mipLevelCount,v.format],['2d-array',0,1,undefined]);
  assert.equal(views(pass.dispatches[1])[0].texture,motifs);assert.equal(views(pass.dispatches[2])[6].texture,lut);assert.equal(views(pass.dispatches[2])[6].dimension,'2d');
  // Liaisons : les 31 mips historiques (diff, normal, rough, motifs), puis les 18 mips de sols (0.3.53 :
  // neuf niveaux srgb pour la couleur cuite, neuf niveaux average pour le détail — la vérification des mips
  // reste limitée aux anciennes cibles, plus une pour les sols).
  const mips=pass.dispatches.slice(3,34),targets=[...Array(8).fill(diff),...Array(8).fill(normal),...Array(8).fill(rough),...Array(7).fill(motifs)];
  mips.forEach((d,i)=>{const v=views(d),level=i<24?i%8+1:i-23;assert.equal(v[4].texture,targets[i]);assert.equal(v[5].texture,targets[i]);
    assert.deepEqual([v[4].baseMipLevel,v[4].mipLevelCount,v[5].baseMipLevel,v[5].mipLevelCount,v[5].dimension],[level-1,1,level,1,'2d-array']);});
  const solsBake=byLabel(f,'FERRO sols (cuisson)'),solsDetail=byLabel(f,'FERRO sols détail');
  assert.ok(solsBake&&solsDetail,'les deux cuissons de sols existent');
  assert.equal(pass.dispatches[34].entry,'ground_base','ground_base précède ses chaînes de mips');
  const solsMips=pass.dispatches.slice(35);assert.equal(solsMips.length,18,'neuf mips srgb + neuf mips average pour les sols');
  solsMips.forEach((d,i)=>{const v=views(d),level=i%9+1;assert.equal(v[4].texture,i<9?solsBake:solsDetail);assert.equal(v[5].texture,i<9?solsBake:solsDetail);
    assert.deepEqual([v[4].baseMipLevel,v[4].mipLevelCount,v[5].baseMipLevel,v[5].mipLevelCount,v[5].dimension],[level-1,1,level,1,'2d-array']);});
  // Textures : stockage + échantillonnage ; diff est cuit en rgba8unorm, puis copié niveau par niveau dans une texture
  // rgba8unorm-srgb sans usage de stockage (Chrome refuse une vue sRGB d'une texture de stockage), après la passe et
  // dans la même soumission. La texture de cuisson est détruite juste après cette soumission.
  const shape=t=>[t.size.width,t.size.height,t.size.depthOrArrayLayers,t.format,t.mipLevelCount,t.usage,t.viewFormats];
  const usage=f.context.GPUTextureUsage,storage=usage.TEXTURE_BINDING|usage.STORAGE_BINDING|usage.COPY_SRC;
  assert.deepEqual(shape(motifs),[128,128,16,'rgba8unorm',8,storage,undefined]);assert.deepEqual(shape(lut),[64,64,1,'rgba16float',1,storage,undefined]);
  for(const t of [diff,normal,rough])assert.deepEqual(shape(t),[256,256,2,'rgba8unorm',9,storage,undefined]);
  assert.deepEqual(shape(albedoTexture),[256,256,2,'rgba8unorm-srgb',9,usage.TEXTURE_BINDING|usage.COPY_DST|usage.COPY_SRC,undefined]);
  assert(!f.textures.some(t=>/procedural PBR/.test(t.label)),'no image-path PBR texture');
  assert.deepEqual(f.copies.map(c=>[c.source.texture,c.source.mipLevel,c.destination.texture,c.destination.mipLevel,...c.size]),
    Array.from({length:9},(_,mip)=>[diff,mip,albedoTexture,mip,256>>mip,256>>mip,2]).concat(
    Array.from({length:10},(_,mip)=>[solsBake,mip,byLabel(f,'FERRO sols couleur'),mip,512>>mip,512>>mip,GROUND_LAYERS])));
  assert(f.copies.every(c=>c.afterPasses===1),'the copies follow the bake pass');
  assert.equal(diff.destroyedAfterSubmits,f.copies[0].submitsBefore+1,'the bake texture is destroyed right after the submit that copies it');
  const stats=f.renderer.stats.bootBake;
  // 0.3.91 : residence décrit le catalogue résident (un seul groupe de 46 couches à la source, aucune bascule encore).
  assert.deepEqual(clone(stats),{pbr:'gpu',ground:'gpu',groundSize:512,groundLevels:10,motifs:16,motifSize:128,motifLevels:8,slopeGain:4,lutSize:64,dispatches:53,bytes:{motifs:1398080,lut:32768,pbr:2097144,ground:groundBytes(GROUND_LAYERS)},gpuMs:.25,error:null,
    residence:{transitions:0,peak:null,planned:null,ms:null,error:null,source:512,grouped:false,bytes:groundBytes(GROUND_LAYERS),groups:[{size:512,layers:Array.from({length:GROUND_LAYERS},(_,i)=>i),bytes:groundBytes(GROUND_LAYERS)}]}});
  assert.equal(f.renderer.stats.pbrLayers,2);
  const gpu=f.renderer.gpu;assert.equal(gpu.motifs.texture,motifs);assert.equal(gpu.motifs.view.dimension,'2d-array');assert.equal(gpu.motifs.slopeGain,4);
  assert.equal(gpu.brdfLut.texture,lut);assert.equal(gpu.brdfLut.format,'rgba16float');
  const world=worldDraw(f);assert.equal(world.albedo.texture,albedoTexture);assert.equal(world.albedo.format,undefined,'the view keeps the sRGB texture format');
  assert.equal(world.albedo.dimension,'2d-array');assert.equal(world.ready,1);
  f.renderer.dispose();for(const t of [motifs,lut,albedoTexture,normal,rough,solsBake,solsDetail,byLabel(f,'FERRO sols couleur')])assert.equal(t.destroyed,true,t.label);
});

test('la bibliothèque change de résolution à chaud et le filtrage seul ne relance pas le calcul',async()=>{
  const f=await fixture({creation:()=>({groundSize:256})}),r=f.renderer;
  assert.equal(r.stats.bootBake.groundLevels,9);
  const ancienne=byLabel(f,'FERRO sols couleur');
  assert.equal(ancienne.size.width,256);
  assert.equal(await r.setMaterialSampling({size:256,anisotropy:4}),true);
  assert.equal(f.computePasses.length,1);
  const layers=[];layers[15]={tile:2,size:128,near:.5,far:2};
  const a=r.setMaterialSampling({size:512}),b=r.setMaterialSampling({size:1024,layers,near:3,far:70,anisotropy:16});
  assert.equal(await a,false);assert.equal(await b,true);
  assert.equal(ancienne.destroyed,true);
  // 0.3.91 : la nouvelle source est cuite couche par couche (ground_group, une passe et une soumission chacune) à 1024 ;
  // la couche 15, limitée à 128, réside dans un groupe 128 qui reçoit les niveaux 3… de sa cuisson.
  const passes=f.computePasses.slice(1);
  assert.equal(passes.length,GROUND_LAYERS);
  for(const pass of passes)assert.deepEqual(pass.dispatches.map(d=>[d.entry,...d.size]),[['ground_group',64,64,1],...chain('mip_srgb',1024,11,1),...chain('mip_average',1024,11,1)]);
  assert.deepEqual(clone(r.stats.bootBake.residence.groups.map(g=>[g.size,g.layers.length])),[[1024,GROUND_LAYERS-1],[128,1]]);
  assert.equal(r.stats.bootBake.groundLevels,11);
  const world=f.programs.world,pass=f.frame().find(p=>p.label==='FERRO scene');
  const draw=pass.draws.find(d=>d.group?.label==='world:main');
  const off=name=>world.uniforms.fields.find(x=>x.name===name).offset/4;
  const at=off('uMaterialSampling')+15*4,range=off('uMaterialRange');
  assert.deepEqual(Array.from(draw.uniforms.slice(at,at+4)),[.5,1/128,.5,2]);
  assert.deepEqual(Array.from(draw.uniforms.slice(range,range+4)),[3,70,1,10]);
  const albedo=world.textures.find(t=>t.name==='uGroundAlbedo');
  assert.equal(draw.group.entries.find(t=>t.binding===albedo.samplerBinding).resource.maxAnisotropy,16);
  await assert.rejects(r.setMaterialSampling({size:333}),/invalides/);
  assert.equal(r.stats.bootBake.groundSize,1024);
  r.dispose();
});

test('a creation that fails after the bake started releases every baked texture',async()=>{
  const f=await fixture({fails:true,creation:c=>{delete c.FRenderWebGPUShaders.programs.sky;return {materials:c.FMaterials.create()};}});
  assert.match(String(f.error),/sky/);assert.equal(f.computePasses.length,1,'the bake ran');
  const baked=f.textures.filter(t=>/^FERRO (motifs-mères|LUT BRDF|PBR |sols )/.test(t.label));
  assert.deepEqual(baked.map(t=>t.label).sort(),['FERRO LUT BRDF','FERRO PBR diff','FERRO PBR diff (cuisson)','FERRO PBR nor_gl','FERRO PBR rough','FERRO motifs-mères','FERRO sols (cuisson)','FERRO sols couleur','FERRO sols détail']);
  assert(baked.every(t=>t.destroyed),'all baked textures destroyed');
});

test('without a bank the bake keeps the mother motifs and the BRDF LUT only',async()=>{
  const f=await fixture({features:[]});
  // 0.3.53 : la bibliothèque de sols est TOUJOURS cuite (indépendante de la banque FMaterials) :
  // ground_base et ses chaînes de mips entrent donc aussi sans banque.
  assert.deepEqual(f.pipelines.map(p=>p.compute.entryPoint).sort(),['brdf_lut','ground_base','mip_average','mip_srgb','motif_base']);
  const [pass]=f.computePasses;assert.equal(pass.timestampWrites,undefined,'no timestamp-query, no timing');
  assert.deepEqual(pass.dispatches.map(d=>[d.entry,...d.size]),[['motif_base',8,8,16],['brdf_lut',8,8,1],...chain('mip_average',128,8,16),['ground_base',32,32,GROUND_LAYERS],...chain('mip_srgb',512,10,GROUND_LAYERS),...chain('mip_average',512,10,GROUND_LAYERS)]);
  const stats=f.renderer.stats.bootBake;assert.equal(stats.pbr,'none');assert.equal(stats.dispatches,28);assert.equal(stats.gpuMs,null);assert.equal(stats.bytes.pbr,0);
  assert.equal(stats.ground,'gpu');assert.equal(stats.bytes.ground,groundBytes(GROUND_LAYERS));
  assert.equal(f.renderer.stats.pbrLayers,0);assert.equal(worldDraw(f).ready,0);
  assert(f.textures.some(t=>t.label==='FERRO procedural PBR diff'&&t.size.width===1),'1×1 placeholder layers as in 0.3.39');
});

test('a host bank keeps the image upload path and still gets the mother motifs',async()=>{
  const image={width:4,height:4},layers=[{diff:image,nor_gl:image,rough:image},{diff:image,nor_gl:image,rough:image}];
  const f=await fixture({creation:{materials:{layers}}});
  assert.equal(f.log.uploads,6);assert.equal(f.log.canvases,0);
  assert.deepEqual(f.pipelines.map(p=>p.compute.entryPoint).sort(),['brdf_lut','ground_base','mip_average','mip_srgb','motif_base']);
  assert.equal(f.renderer.stats.bootBake.pbr,'images');assert.equal(f.renderer.stats.pbrLayers,2);assert.equal(worldDraw(f).ready,1);
  assert.equal(byLabel(f,'FERRO procedural PBR diff').format,'rgba8unorm-srgb');
  assert.equal(f.renderer.stats.bootBake.ground,'gpu','la bibliothèque de sols est cuite même avec une banque d\'hôte');
});

test('without compute (pinned EMPRISE fakes) a FMaterials bank falls back to its canvases',async()=>{
  const f=await fixture({compute:false,creation:c=>({materials:c.FMaterials.create()})});
  assert.match(f.renderer.stats.bootBake.error,/compute/);assert.equal(f.renderer.stats.bootBake.pbr,'images');
  assert.equal(f.options.materials.layers.length,2);assert.deepEqual([f.log.canvases,f.log.puts,f.log.uploads],[6,6,6]);
  assert.equal(f.modules.filter(m=>m.label==='FERRO boot_bake').length,0,'the device is not touched before the compute check');
  assert(!f.textures.some(t=>t.usage&f.context.GPUTextureUsage.STORAGE_BINDING),'no storage texture');
  assert.equal(f.renderer.gpu.motifs,undefined);assert.equal(worldDraw(f).ready,1);
});

test('engine.createRenderer leaves a FMaterials bank unloaded; FRenderBackends loads it for WebGL2 only',async()=>{
  const context=vm.createContext({setTimeout,clearTimeout,document:fakeDocument({canvases:0,puts:0}),navigator:{gpu:{}}});
  for(const file of ['materials.js','backends.js','engine.js'])vm.runInContext(source(file),context);
  const backends=context.FRenderBackends,create=backends.create;let seen=null;
  backends.create=async(canvas,options)=>{seen=options;return {renderer:null};};
  await context.FERRO.createRenderer({},{msaa:4});
  assert.equal(seen.materials.procedural,'ferro-pbr-1');assert.equal(seen.materials.layers.length,0);assert.equal(seen.msaa,4);
  let loads=0;const custom={layers:[],async load(){loads++;this.layers=[{}];}};
  await context.FERRO.createRenderer({},{materials:custom});assert.equal(loads,1,'a host bank without a recipe is still loaded first');
  backends.create=create;
  const bank=context.FMaterials.create(),canvas={replaceWith(){},cloneNode(){return {};}};
  const webgpu=async()=>({stats:{backend:'webgpu'},dispose(){}}),webgl2=(c,options)=>({gl:{},stats:{backend:'webgl2'},layersAtCreate:options.materials.layers.length});
  const gpu=await create(canvas,{materials:bank},{webgpu,webgl2,supported:true});
  assert.equal(gpu.backend,'webgpu');assert.equal(bank.layers.length,0,'WebGPU bakes the bank');
  const gl=await create(canvas,{materials:bank,backend:'webgl2'},{webgpu,webgl2,supported:true});
  assert.equal(gl.backend,'webgl2');assert.equal(gl.renderer.layersAtCreate,2,'WebGL2 receives the canvases at creation');
});

// 0.3.91 (15/12/2026) — groupes de résolution du catalogue de matières. Une couche réduite libère sa mémoire : elle
// réside dans un tableau à sa définition, rempli des niveaux k… de sa cuisson à la source. Faux GPU : octets, choix des
// groupes, pic de bascule, repli quand une allocation échoue.
const levelsOf=size=>Math.log2(size)+1;
const arrayBytes=(size,layers)=>2*4*layers*Array.from({length:levelsOf(size)},(_,mip)=>(size>>mip)**2).reduce((a,b)=>a+b);
const tempBytes=size=>arrayBytes(size,1);
const TISSU=[19,20,21,34,35,36,37],ALL=Array.from({length:GROUND_LAYERS},(_,i)=>i);
const tissu=size=>{const layers=[];for(const i of TISSU)layers[i]={size};return layers;};
function residencePlan(){const context=vm.createContext({});for(const file of ['renderer.js','webgpu-shaders.js','webgpu-renderer.js'])vm.runInContext(source(file),context);return context.FRenderWebGPU.materialResidence;}
const worldMain=f=>{const pass=f.frame().find(p=>p.label==='FERRO scene'),draw=pass.draws.find(d=>d.group?.label==='world:main');assert(draw,'world:main');return draw;};
const bound=(f,draw,name)=>{const t=f.programs.world.textures.find(x=>x.name===name);return draw.group.entries.find(e=>e.binding===t.binding).resource;};
const uniform=(f,draw,name,count)=>{const at=f.programs.world.uniforms.fields.find(x=>x.name===name).offset/4;return Array.from(draw.uniforms.slice(at,at+count));};

test('0.3.91 : materialResidence garde un seul groupe par défaut et choisit au plus trois définitions au moindre coût',()=>{
  const plan=residencePlan();
  // Défaut : le groupe unique de la cuisson d'amorçage. Fine 512 = 123 Mio, Maximale 1024 = 491 Mio.
  const fine=plan({size:512});
  assert.deepEqual(clone(fine.groups),[{size:512,levels:10,layers:ALL,bytes:arrayBytes(512,GROUND_LAYERS)}]);
  assert.equal(fine.grouped,false);assert.deepEqual(Array.from(fine.place),[...ALL,4]);
  assert.equal(Math.round(fine.bytes/2**20),123);assert.equal(Math.round(plan({size:1024}).bytes/2**20),491);
  // Une famille réduite : deux groupes, la mémoire baisse de la différence exacte.
  const two=plan({size:512,layers:tissu(256)});
  assert.deepEqual(clone(two.groups.map(g=>[g.size,g.layers])),[[512,ALL.filter(i=>!TISSU.includes(i))],[256,TISSU]]);
  assert.equal(two.bytes,arrayBytes(512,GROUND_LAYERS-7)+arrayBytes(256,7));assert.equal(two.grouped,true);
  assert.deepEqual([two.place[0],two.place[19],two.place[37],two.place[GROUND_LAYERS]],[0,64,64+6,two.place[4]]);
  // Limites hors puissance de deux, sous 16 ou au-delà de la source.
  const odd=plan({size:512,layers:Object.assign([],{2:{size:300},3:{size:10},5:{size:4096}})});
  assert.deepEqual([odd.resident[2],odd.resident[3],odd.resident[5]],[512,16,512]);
  // Le granulat (entrée 46) relit la couche 4 : elle réside à la plus grande des deux définitions.
  const chips=plan({size:1024,layers:Object.assign([],{4:{size:128},[GROUND_LAYERS]:{size:1024}})});
  assert.equal(chips.resident[4],1024);assert.equal(chips.place[GROUND_LAYERS],chips.place[4]);
  // Cinq définitions : la source reste, les deux autres groupes sont ceux d'une recherche exhaustive.
  // L'entrée 46 est limitée elle aussi : sans cela, elle garderait la couche 4 à la source.
  const layers=ALL.map(()=>({size:512}));layers[GROUND_LAYERS]={size:512};layers[0]={size:1024};layers[6]=layers[7]={size:64};layers[15]={size:128};for(const i of TISSU)layers[i]={size:256};
  const many=plan({size:1024,layers}),wanted=ALL.map(i=>layers[i].size);
  let best=Infinity;const sizes=[512,256,128,64];
  for(const a of sizes)for(const b of sizes){const chosen=[1024,a,b];best=Math.min(best,wanted.reduce((sum,n)=>sum+arrayBytes(Math.min(...chosen.filter(c=>c>=n)),1),0));}
  assert.equal(many.groups.length,3);assert.equal(many.bytes,best);
  assert.deepEqual(clone(many.groups.map(g=>[g.size,g.layers.length])),[[1024,1],[512,GROUND_LAYERS-11],[256,10]]);
  assert(ALL.every(i=>many.resident[i]>=wanted[i]),'aucune couche sous sa limite');
  assert.deepEqual(clone(many.groups.map(g=>g.layers.length)).reduce((a,b)=>a+b),GROUND_LAYERS);
  assert.throws(()=>plan({size:333}),/invalides/);assert.throws(()=>plan({size:16384},8192),/invalides/);
});

test('0.3.91 : réduire une famille libère sa mémoire, le pic alloué est celui du plan et l\'image change entre deux images',async()=>{
  const f=await fixture(),r=f.renderer,old=[byLabel(f,'FERRO sols couleur'),byLabel(f,'FERRO sols détail')];
  const before=worldMain(f);
  assert.equal(before.pipeline.fragment.constants,undefined,'pipeline ordinaire : aucune constante');
  assert.doesNotMatch(before.pipeline.label,/:g$/);
  const plan=r.materialPlan({size:512,layers:tissu(256)}),fresh=arrayBytes(512,GROUND_LAYERS-7)+arrayBytes(256,7);
  assert.deepEqual(clone(plan.transition),{current:arrayBytes(512,GROUND_LAYERS),next:fresh,fresh,temp:tempBytes(512),peak:arrayBytes(512,GROUND_LAYERS)+fresh+tempBytes(512),kept:0,copies:GROUND_LAYERS-7,bakes:7,pipelines:true});
  const textures=f.textures.length,passes=f.computePasses.length,copies=f.copies.length,device=r.gpu.device,createPipeline=device.createRenderPipeline,compiled=[];
  device.createRenderPipeline=d=>{compiled.push(d.label);return createPipeline(d);};
  assert.equal(await r.setMaterialSampling({size:512,layers:tissu(256)}),true);
  // Les variantes du monde déjà employées sont compilées dans le mode groupé avant l'échange, aucune pendant l'image.
  assert(compiled.length>0&&compiled.every(label=>/^FERRO world:.*:g$/.test(label)),compiled.join());
  const prepared=compiled.length;
  const residence=r.stats.bootBake.residence;
  assert.equal(residence.peak,plan.transition.peak,'pic alloué = pic prévu');assert.equal(residence.planned,plan.transition.peak);
  assert.deepEqual([residence.bytes,residence.grouped,residence.transitions,residence.error,r.stats.bootBake.bytes.ground],[fresh,true,1,null,fresh]);
  assert.deepEqual(f.textures.slice(textures).map(t=>[t.label,t.size.width,t.size.depthOrArrayLayers,t.format,t.mipLevelCount,!!t.destroyed]),[
    ['FERRO matières couleur 512',512,GROUND_LAYERS-7,'rgba8unorm-srgb',10,false],['FERRO matières détail 512',512,GROUND_LAYERS-7,'rgba8unorm',10,false],
    ['FERRO matières couleur 256',256,7,'rgba8unorm-srgb',9,false],['FERRO matières détail 256',256,7,'rgba8unorm',9,false],
    ['FERRO matières cuisson 512',512,1,'rgba8unorm',10,true],['FERRO matières cuisson détail 512',512,1,'rgba8unorm',10,true]]);
  assert(old.every(t=>t.destroyed),'l\'ancien catalogue est rendu après l\'échange');
  // Une passe par couche cuite, à la source ; les autres couches sont recopiées des anciens tableaux, tous niveaux.
  const baked=f.computePasses.slice(passes);
  assert.deepEqual(baked.map(p=>p.label),TISSU.map(i=>'FERRO matières couche '+i));
  for(const pass of baked)assert.deepEqual(pass.dispatches.map(d=>[d.entry,...d.size]),[['ground_group',32,32,1],...chain('mip_srgb',512,10,1),...chain('mip_average',512,10,1)]);
  const moved=f.copies.slice(copies),[albedo512,detail512,albedo256]=f.textures.slice(textures);
  assert.equal(moved.length,(GROUND_LAYERS-7)*10*2+7*9*2);
  const layer22=moved.filter(c=>c.source.texture===old[0]&&c.source.origin[2]===22);
  assert.deepEqual(layer22.map(c=>[c.source.mipLevel,c.destination.texture===albedo512,c.destination.mipLevel,c.destination.origin[2],...c.size]),Array.from({length:10},(_,m)=>[m,true,m,19,512>>m,512>>m,1]));
  const layer19=moved.filter(c=>c.destination.texture===albedo256&&c.destination.origin[2]===0);
  assert.deepEqual(layer19.map(c=>[c.source.texture.label,c.source.mipLevel,c.destination.mipLevel,...c.size]),Array.from({length:9},(_,m)=>['FERRO matières cuisson 512',m+1,m,256>>m,256>>m,1]));
  assert(moved.filter(c=>c.destination.texture===detail512).length===(GROUND_LAYERS-7)*10);
  // Image suivante : trois liaisons de matières, places des couches, pipeline groupé (constante posée, clé « :g »).
  const after=worldMain(f);
  assert.equal(bound(f,after,'uGroundAlbedo').texture,albedo512);assert.equal(bound(f,after,'uGroundAlbedo1').texture,albedo256);
  assert.equal(bound(f,after,'uGroundAlbedo2').dimension,'2d-array');assert(!/matières/.test(bound(f,after,'uGroundAlbedo2').texture.label||''));
  assert.deepEqual(uniform(f,after,'uMaterialPlace',48).slice(17,23),[17,18,64,65,66,19]);
  assert.deepEqual(clone(after.pipeline.fragment.constants),{ferro_ground_grouped:1});assert.match(after.pipeline.label,/:g$/);
  assert.equal(compiled.length,prepared,'aucune compilation pendant l\'image');device.createRenderPipeline=createPipeline;
  // Les limites restent celles de 0.3.90, rapportées à la source : les niveaux lus sont les mêmes.
  assert.deepEqual(uniform(f,after,'uMaterialSampling',(GROUND_LAYERS+1)*4).slice(19*4,19*4+4),[1,1/256,1,1]);
  r.dispose();
});

test('0.3.91 : le retour au défaut rend le pipeline ordinaire et les mêmes uniformes de matières',async()=>{
  const f=await fixture(),r=f.renderer,names=[['uMaterialSampling',(GROUND_LAYERS+1)*4],['uMaterialRange',4],['uMaterialPlace',48],['uGroundReady',1]];
  const snapshot=draw=>names.map(([n,c])=>uniform(f,draw,n,c));
  // Réglage par défaut, comme un hôte au démarrage : aucune bascule, l'image de référence.
  assert.equal(await r.setMaterialSampling({size:512}),true);assert.equal(r.stats.bootBake.residence.transitions,0);
  const before=worldMain(f);
  assert.equal(await r.setMaterialSampling({size:512,layers:tissu(256)}),true);
  const back=r.materialPlan({size:512});
  assert.deepEqual([back.transition.copies,back.transition.bakes,back.transition.peak],[GROUND_LAYERS-7,7,arrayBytes(512,GROUND_LAYERS-7)+arrayBytes(256,7)+arrayBytes(512,GROUND_LAYERS)+tempBytes(512)]);
  assert.equal(await r.setMaterialSampling({size:512}),true);
  const after=worldMain(f);
  assert.equal(after.pipeline,before.pipeline,'même pipeline ordinaire, repris du cache');
  assert.deepEqual(snapshot(after),snapshot(before));
  assert.deepEqual(clone(r.stats.bootBake.residence.groups),[{size:512,layers:ALL,bytes:arrayBytes(512,GROUND_LAYERS)}]);
  // Les couches cuites de nouveau à la source reçoivent tous leurs niveaux (k = 0).
  const last=f.copies.filter(c=>c.source.texture.label==='FERRO matières cuisson 512'&&c.destination.origin[2]===19);
  assert.deepEqual(last.slice(-10).map(c=>[c.source.mipLevel,c.destination.mipLevel]),Array.from({length:10},(_,m)=>[m,m]));
  r.dispose();
});

test('0.3.91 : d\'une grande source à une petite, le pic compte l\'ancien catalogue, le neuf et deux couches temporaires',async()=>{
  const f=await fixture(),r=f.renderer;
  const up=r.materialPlan({size:1024});
  assert.deepEqual([up.transition.peak,up.transition.bakes,up.transition.copies],[arrayBytes(512,GROUND_LAYERS)+arrayBytes(1024,GROUND_LAYERS)+tempBytes(1024),GROUND_LAYERS,0]);
  assert.equal(await r.setMaterialSampling({size:1024}),true);assert.equal(r.stats.bootBake.residence.peak,up.transition.peak);
  const down=r.materialPlan({size:512});
  assert.deepEqual([down.transition.current,down.transition.next,down.transition.peak],[arrayBytes(1024,GROUND_LAYERS),arrayBytes(512,GROUND_LAYERS),arrayBytes(1024,GROUND_LAYERS)+arrayBytes(512,GROUND_LAYERS)+tempBytes(512)]);
  assert.equal(await r.setMaterialSampling({size:512}),true);
  assert.equal(r.stats.bootBake.residence.peak,down.transition.peak);
  assert.deepEqual([Math.round(up.transition.peak/2**20),Math.round(down.transition.peak/2**20)],[624,616]);
  assert.equal(r.stats.bootBake.bytes.ground,arrayBytes(512,GROUND_LAYERS));
  r.dispose();
});

test('0.3.91 : une allocation refusée laisse l\'ancien catalogue en place et une demande suivante repart normalement',async()=>{
  const f=await fixture(),r=f.renderer,device=r.gpu.device,old=byLabel(f,'FERRO sols couleur'),create=device.createTexture,textures=f.textures.length;
  device.createTexture=d=>{if(d.label==='FERRO matières détail 256')throw Error('createTexture refusé');return create(d);};
  await assert.rejects(r.setMaterialSampling({size:512,layers:tissu(256)}),/createTexture refusé/);
  device.createTexture=create;
  const made=f.textures.slice(textures);
  assert.deepEqual(made.map(t=>[t.label,!!t.destroyed]),[['FERRO matières couleur 512',true],['FERRO matières détail 512',true],['FERRO matières couleur 256',true]]);
  assert.equal(old.destroyed,undefined,'ancien catalogue intact');assert.equal(bound(f,worldMain(f),'uGroundAlbedo').texture,old);
  const residence=r.stats.bootBake.residence;
  assert.deepEqual([residence.error,residence.transitions,residence.grouped,r.stats.bootBake.bytes.ground],['createTexture refusé',0,false,arrayBytes(512,GROUND_LAYERS)]);
  // Erreur rapportée par la portée out-of-memory : même retour, tout ce qui a été créé est rendu.
  let pops=0;const pop=device.popErrorScope;device.popErrorScope=async()=>++pops===2?{message:'mémoire vidéo épuisée'}:null;
  const before=f.textures.length;
  await assert.rejects(r.setMaterialSampling({size:1024}),/mémoire vidéo épuisée/);
  device.popErrorScope=pop;
  assert(f.textures.slice(before).every(t=>t.destroyed),'textures neuves et temporaires rendues');
  assert.equal(old.destroyed,undefined);assert.equal(r.stats.bootBake.residence.error,'mémoire vidéo épuisée');
  assert.equal(await r.setMaterialSampling({size:512,layers:tissu(256)}),true);
  assert.deepEqual([r.stats.bootBake.residence.error,r.stats.bootBake.residence.transitions,old.destroyed],[null,1,true]);
  r.dispose();
});

test('0.3.91 : une demande plus récente arrête la cuisson en cours entre deux couches et rend ses textures',async()=>{
  const f=await fixture(),r=f.renderer,device=r.gpu.device,old=byLabel(f,'FERRO sols couleur'),done=device.queue.onSubmittedWorkDone,textures=f.textures.length,passes=f.computePasses.length;
  let waits=0,newer=null;
  device.queue.onSubmittedWorkDone=()=>{if(++waits===3)newer=r.setMaterialSampling({size:512,anisotropy:2});return done();};
  const first=r.setMaterialSampling({size:1024});
  assert.equal(await first,false);assert.equal(await newer,true);
  device.queue.onSubmittedWorkDone=done;
  assert.equal(f.computePasses.length-passes,3,'trois couches cuites, puis arrêt');
  assert(f.textures.slice(textures).every(t=>t.destroyed),'tout ce que la cuisson arrêtée a créé est rendu');
  assert.equal(old.destroyed,undefined);assert.equal(r.stats.bootBake.residence.transitions,0);assert.equal(r.stats.bootBake.anisotropy,2);
  r.dispose();
});

test('0.3.91 : seuls les étages du monde qui lisent le catalogue déclarent la constante de pipeline',()=>{
  const context=vm.createContext({});vm.runInContext(source('webgpu-shaders.js'),context);
  const programs=context.FRenderWebGPUShaders.programs,declaration='override ferro_ground_grouped: bool = false;';
  assert.deepEqual(clone(programs.world.groundGrouped),['fragment','fragmentMasked']);
  assert.deepEqual(clone(programs.worldPhoto.groundGrouped),['fragment','fragmentMasked','fragmentCoverage']);
  for(const [name,program] of Object.entries(programs))for(const stage of ['vertex','fragment','fragmentMasked','fragmentCoverage','compute']){
    const code=program[stage];if(typeof code!=='string')continue;
    assert.equal(code.includes(declaration),!!program.groundGrouped?.includes(stage),name+' '+stage);
  }
  // Trois tableaux de matières au plus : le programme photo reste sous 16 textures et 16 échantillonneurs par étage.
  assert.equal(programs.worldPhoto.textures.length,14);assert.equal(programs.worldPhoto.textures.filter(t=>t.samplerBinding!==undefined).length,14);
});

test('0.3.95 · les trois sols tropicaux et la commande du granulat sont indépendants',async()=>{
  const f=await fixture(),r=f.renderer,layers=[];
  for(const [i,tile] of [[4,1],[43,2],[44,4],[45,8],[46,.5]])layers[i]={size:i===43?128:512,tile};
  assert.equal(await r.setMaterialSampling({size:512,layers}),true);
  const draw=worldMain(f);
  const places=uniform(f,draw,'uMaterialPlace',48),sampling=uniform(f,draw,'uMaterialSampling',47*4);
  assert.equal(places[46],places[4]);
  assert.equal(places[43],64);
  assert.equal(new Set([43,44,45,46].map(i=>places[i])).size,4);
  assert.deepEqual([4,43,44,45,46].map(i=>sampling[4*i]),[1,.5,.25,.125,2]);
  assert.equal(sampling[43*4+1],1/128);
  assert.equal(sampling[46*4+1],0);
  r.dispose();
});
