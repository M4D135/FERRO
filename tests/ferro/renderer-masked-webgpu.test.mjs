// 0.3.38 — LOT 0.2 de FERRO 0.4. Chaque groupe d'instances qui peut rejeter un fragment (fondu d'opacité, prairie,
// mer trouée ; en profondeur, mer animée) est tracé à part, après les opaques de sa passe, sur le pipeline masqué. Tout
// le reste passe par le pipeline opaque : fragment du monde sans aucun discard, profondeur sans étage fragment.
// Frontière WebGPU inerte : vérifie les appels soumis, pas l'exécution des nuanceurs. Le banc
// tests/ferro/masked-webgpu.py compare les pixels à ceux de la 0.3.37 sur le vrai moteur de Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {groundCoverFixture} from './ground-cover-fixture.mjs';

// Clé de pipeline() dans webgpu-renderer.js : nom:échantillons:fond:cockpit:nappe:faces avant:cible:masqué.
const KEY=['name','samples','background','overlay','nappe','front','target','masked'];
const parse=label=>{const values=label.replace(/^FERRO /,'').split(':');return Object.fromEntries(KEY.map((k,i)=>[k,values[i]]));};
const f32=Math.fround;

async function fixture(options={}){
  const draws=[],pipelines=[],noop=()=>{};
  let instanceBinding=0;
  const handle=d=>({...d,destroy:noop});
  const texture=d=>({...handle(d),createView:()=>({})});
  const pass=descriptor=>{let bind='',pipeline=null,geometry=null,instances=null,indices=null;return {
    setPipeline(p){pipeline=p;},setViewport:noop,setScissorRect:noop,setIndexBuffer(b){indices=b;},draw:noop,end:noop,
    setVertexBuffer(slot,buffer,offset=0,size){if(slot===0)geometry=buffer;else {instances={buffer,offset,size};instanceBinding++;}},
    // Comme Chrome : un troisième argument explicite doit être une suite de décalages (0.3.90).
    setBindGroup(index,group,offsets){if(arguments.length>2&&!Array.isArray(offsets)&&!ArrayBuffer.isView(offsets))throw TypeError('The provided value cannot be converted to a sequence.');bind=group.label;},
    drawIndexed(count,n=1,firstIndex=0,baseVertex=0,firstInstance=0){
      // Matières lues au moment de l'appel dans le flux d'instances lié : 16 flottants par instance, matière en 3.
      const terrain=geometry?.label==='FERRO terrain vertices';
      const address=instances.offset+64*firstInstance;
      const rows=terrain?null:new Float32Array(instances.buffer.data,address,n*16);
      const materials=rows?[...new Set(Array.from({length:n},(_,i)=>rows[i*16+3]))]:[];
      const record={pass:descriptor.label,bind,pipeline:pipeline.label,...parse(pipeline.label),count,n,terrain,materials,instanceBinding,firstInstance,address};
      if(options.readIndices)record.indices=[...new Uint32Array(indices.data,firstIndex*4,count)];
      draws.push(record);options.drawHook?.(record);
    }};};
  const device={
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
  const adapter={features:new Set(),requestDevice:async()=>device};
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,
    getContext:()=>({configure:noop,unconfigure:noop,getCurrentTexture:()=>texture({})})};
  const context=vm.createContext({devicePixelRatio:1,setTimeout,clearTimeout,
    navigator:{gpu:{requestAdapter:async()=>adapter,getPreferredCanvasFormat:()=>'bgra8unorm'}},
    GPUBufferUsage:{COPY_DST:1,VERTEX:2,INDEX:4,UNIFORM:8},
    GPUTextureUsage:{RENDER_ATTACHMENT:1,TEXTURE_BINDING:2,COPY_SRC:4,COPY_DST:8},
    GPUShaderStage:{VERTEX:1,FRAGMENT:2}});
  for(const file of ['renderer.js','webgpu-shaders.js','webgpu-renderer.js'])
    vm.runInContext(readFileSync(new URL('../../src/ferro/'+file,import.meta.url),'utf8'),context);
  options.register?.(context.FRender);
  const renderer=await context.FRenderWebGPU.create(canvas,{msaa:0,reflections:false,...options.creation});
  renderer.resize('high');
  return {renderer,draws,pipelines,canvas,programs:context.FRenderWebGPUShaders.programs};
}

// Le packer groupe les instances par forme : une forme par cas, donc une seule règle par groupe.
// [forme, matière, options, rejet en couleur, rejet en profondeur]
const CASES=[
  ['box',1,{},false,false],                           // opaque sans teinte (marqueur 0)
  ['bevel',3,{color:[.5,.2,.1]},false,false],         // opaque teinté (marqueur 1)
  ['sphere',2,{opacity:.45},true,true],               // fondu sans teinte (marqueur -1-opacité)
  ['wedge',5,{opacity:.6,color:[.2,.4,.8]},true,true],// fondu teinté (marqueur 2+opacité)
  ['foliage',27,{groundCover:true},true,true],        // brins de prairie (drapeau 16)
  ['cylinder',12,{},true,false],                      // plan de mer troué autour de uSeaOrigin
  ['ring',12.05,{},true,false],                       // océan lointain, rejeté sous 4 km
  ['octa',12.2,{},false,true],                        // mer animée : exclue de la seule carte d'ombre
];
const camera={pos:[0,1,0],yaw:0,pitch:0,fov:60,far:100};
const sun={sunDirection:[.45,.8,.35]};
const box=(p,mat,extra)=>({shape:'box',p,s:[1,1,1],r:[0,0,0],mat,...extra});
// Dans une passe, chaque groupe masqué suit le dernier groupe opaque.
function assertMaskedLast(draws,where){
  const last=draws.findLastIndex(d=>d.masked==='false'),first=draws.findIndex(d=>d.masked==='true');
  assert(first<0||first>last,where+' : les groupes masqués suivent tous les opaques');
}


test('opaque sun cards keep winding and fall back after shape edits',async()=>{
 const a=[0,0,0],b=[1,0,0],c=[0,1,0],n=[0,0,1],m=[0,0,-1];
 const pair=[[a,b,c,n,n,n],[a,c,b,m,m,m]],triangles=Array(8).fill(pair).flat();
 const f=await fixture({readIndices:true,creation:{indexRegisteredShapes:true,cullRigidSunCasters:true},register:r=>r.forme('opaque-card',triangles)});
 f.renderer.setWorld([],[],sun);
 f.renderer.setLots([{objets:[{...box([0,1,-6],27),shape:'opaque-card'}],centre:[0,1,-6],rayon:4,portee:100}]);
 const draw=()=>{
  f.draws.length=0;f.renderer.draw(camera,[],{shadows:true,sunOnly:true,adaptive:false,bloom:false});
  const shadow=f.draws.find(d=>d.bind==='depth:sun'),colour=f.draws.find(d=>d.bind==='world:main');
  assert.equal(shadow.count,triangles.length*3);
  assert.equal(shadow.count,colour.count);
  return [shadow.indices,colour.indices];
 };
 const [compact,colour]=draw();
 assert.equal(f.renderer.stats.shadowCardTriangles,triangles.length);
 const [x,y,z]=colour;
 assert.deepEqual(compact,Array(8).fill([x,y,z,x,z,y]).flat());
 assert.ok(new Set(colour).size>=6);
 f.renderer.setPrimitiveIndexing(false);
 const [full,basic]=draw();assert.deepEqual(full,basic);
 f.renderer.setPrimitiveIndexing(true);assert.deepEqual(draw()[0],compact);
 const changed=new Float32Array(triangles.flat(2));changed[18]=.45;
 f.renderer.updateShape('opaque-card',changed);
 assert.deepEqual(draw()[0],full);assert.equal(f.renderer.stats.shadowCardTriangles,0);
 f.renderer.dispose();
});

test('outdoor 27 cards share a single face only for exact reverse normals and uniform batches',async()=>{
 const a=[0,0,0],b=[1,0,0],c=[0,1,0],n=[0,0,1],m=[0,0,-1];
 const pair=[[a,b,c,n,n,n],[a,c,b,m,m,m]],triangles=Array(8).fill(pair).flat();
 const f=await fixture({readIndices:true,creation:{ombresPhoto:{tuile:512},msaa:4,indexRegisteredShapes:true,cullRigidSunCasters:true,doubleTrees:true},
  register:r=>{r.forme('paired',triangles);r.forme('bent',[...triangles.slice(0,-1),[a,c,b,m,m,[0,.6,-.8]]]);}});
 f.renderer.setWorld([],[],sun);
 const plant=(shape,mat=27,extra)=>({...box([0,1,-6],mat,extra),shape});
 const draw=(objets,lod=false)=>{
  const centre=[0,1,-6];
  f.renderer.setLots([{objets,loin:lod?objets:[],centre,rayon:1,portee:100,bascule:6,detailLointain:lod,lodBlend:lod}]);
  f.draws.length=0;f.renderer.draw(camera,[],{shadows:true,sunOnly:true,adaptive:false,msaa:true,bloom:false});
  return f.draws;
 };
 const normal=draw([plant('paired'),plant('bent')]);
 for(const bind of ['world:main','depth:sun']){
  const [paired,bent]=normal.filter(d=>d.bind===bind);
  assert.equal(paired.count,triangles.length*3/2);
  assert.equal(bent.count,triangles.length*3);
  const p=f.pipelines.find(p=>p.label===paired.pipeline);
  assert.equal(p.primitive.cullMode,'none');
  if(bind==='world:main')assert.equal(p.fragment.entryPoint,'card');
  assert.equal(f.pipelines.find(p=>p.label===bent.pipeline).primitive.cullMode,'back');
 }
 assert.equal(f.renderer.stats.doubleTreeTriangles,triangles.length);
 for(const rows of [[plant('paired'),plant('paired',26.375)],[plant('paired',27,{windResponsive:true})],[plant('paired',27,{groundCover:true})]]){
  assert.ok(draw(rows).every(d=>d.count===triangles.length*3));
 }
 const blend=draw([plant('paired')],true).filter(d=>d.bind.startsWith('world:lod'));
 assert.equal(blend.length,2);
 assert.ok(blend.every(d=>d.count===triangles.length*3/2&&d.masked==='true'));
 f.renderer.setPrimitiveIndexing(false);assert.ok(draw([plant('paired')]).every(d=>d.count===triangles.length*3));
 f.renderer.setPrimitiveIndexing(true);f.renderer.updateShape('paired',new Float32Array(triangles.flat(2)));
 assert.ok(draw([plant('paired')]).every(d=>d.count===triangles.length*3));
 f.renderer.dispose();
});

test('every group goes to the discard-free pipeline unless it can reject fragments in that view',async()=>{
  const f=await fixture();
  f.renderer.setWorld([box([0,-1,-12],8,{s:[6,.5,6]}),box([0,-1.25,-300],12.05,{s:[400,.1,400],backgroundWater:true})],
    [{p:[0,4,-5],color:[1,1,1],power:8,range:20}],sun);
  const dynamic=CASES.map(([shape,mat,extra],i)=>({shape,p:[-3.5+i,0,-6],s:[.6,.6,.6],r:[0,0,0],mat,...extra}));
  f.draws.length=0;
  f.renderer.draw(camera,dynamic,{time:1,adaptive:false,shadows:true,sunOnly:false,torch:true,bloom:false,
    groundCover:{density:[25,90,.125],distance:[250,420]}});
  // Couleur, deux lampes (fixe et torche) et soleil : chaque vue a son pipeline masqué et sa propre file.
  for(const [bind,program] of [['world:main','world'],['depth:lamp0','depth'],['depth:sun','depth'],['depth:lamp2','depth']]){
    const drawn=f.draws.filter(d=>d.bind===bind&&d.background==='false');
    for(const [shape,mat,,colour,depth] of CASES){
      const hits=drawn.filter(d=>d.materials.includes(f32(mat)));
      assert.equal(hits.length,1,bind+' : '+shape+' tracé une seule fois');
      assert.equal(hits[0].name,program,bind+' : '+shape);
      assert.equal(hits[0].masked,String(program==='world'?colour:depth),bind+' : '+shape);
    }
    assertMaskedLast(drawn,bind);
  }
  // L'océan de fond rejette ses fragments proches : il reste entier sur le pipeline masqué du fond.
  const background=f.draws.filter(d=>d.background==='true');
  assert.deepEqual(background.map(d=>[d.bind,d.masked,d.materials]),[['world:main','true',[f32(12.05)]]]);
  assert.equal(f.renderer.stats.maskedDrawCalls,f.draws.filter(d=>d.masked==='true'&&d.background==='false').length);
  // Image suivante sans changement : même routage, classement repris de l'emplacement.
  const first=f.draws.map(d=>d.pipeline+'|'+d.materials);f.draws.length=0;
  f.renderer.draw(camera,dynamic,{time:1.1,adaptive:false,shadows:true,sunOnly:false,torch:true,bloom:false,
    groundCover:{density:[25,90,.125],distance:[250,420]}});
  assert.deepEqual(f.draws.map(d=>d.pipeline+'|'+d.materials),first);
  f.renderer.dispose();
});

test('prépass photo des découpes : mêmes sommets et mêmes échantillons, couleur uniquement à profondeur égale',async()=>{
  for(const msaa of [0,4]){
    const f=await fixture({creation:{msaa,ombresPhoto:{tuile:512},prepassMasked:true}});
    f.renderer.setWorld([],[],sun);
    const objets=[box([0,1,-6],27.125),{...box([1,1,-7],2,{opacity:.45}),shape:'sphere'},
      {...box([0,0,-8],8),shape:'wedge'},box([0,.9,-.6],1,{overlay:true,opacity:.5,s:[.06,.06,.06]})];
    f.draws.length=0;
    f.renderer.draw(camera,objets,{time:1,adaptive:false,msaa:msaa===4,shadows:false,bloom:false,torch:false});
    const scene=f.draws.filter(d=>d.bind==='world:main');
    const decoupes=scene.filter(d=>d.masked==='true');
    assert.equal(decoupes.length,4);
    assert.equal(scene.length,5);
    // 0.3.89 : la profondeur des découpes passe avant le monde opaque, leur couleur après, à profondeur égale.
    assert.deepEqual(scene.map(d=>d.masked),['true','true','false','true','true']);
    assert.equal(f.draws.filter(d=>d.bind==='world:overlay').length,1);
    for(let i=0;i<2;++i){
      const a=decoupes[i],b=decoupes[i+2];
      assert.deepEqual(a.materials,b.materials);assert.equal(a.n,b.n);assert.equal(a.count,b.count);
      const [avant,apres]=[a,b].map(d=>f.pipelines.find(p=>p.label===d.pipeline));
      assert.equal(avant.vertex.module,apres.vertex.module);assert.equal(avant.layout,apres.layout);
      assert.equal(avant.vertex.entryPoint,'coverage');assert.equal(apres.vertex.entryPoint,'main');
      const sortie=avant.vertex.module.code.match(/struct CoverageOutput\s*\{([^}]+)\}/)[1];
      assert.deepEqual([...sortie.matchAll(/@location\((\d+)\).*?\b(v\w+):/g)].map(m=>m[1]+m[2]),
        ['0vWorld','3vLocal','5vDimensions','7vAnchor','8vMaterial','14vOpacity','15vGroundCoverage']);
      assert.match(sortie,/@invariant @builtin\(position\)/);
      assert.match(avant.vertex.module.code,/@invariant @builtin\(position\)/);
      assert.equal(avant.multisample.count,msaa||1);assert.deepEqual(avant.multisample,apres.multisample);
      assert.equal(avant.fragment.targets[0].writeMask,0);assert(avant.depthStencil.depthWriteEnabled);
      assert.equal(avant.fragment.module.code,f.programs.worldPhoto.fragmentCoverage);
      assert.match(avant.fragment.module.code,/ferroMaskPrologue\(\);/);
      assert.equal(apres.fragment.module.code,f.programs.worldPhoto.fragmentMasked);
      assert.equal(avant.fragment.constants?.ferro_leaf_only,undefined);
      assert.equal(apres.fragment.constants?.ferro_leaf_only,b.materials.includes(27.125)?1:undefined);
      assert.match(apres.fragment.module.code,/override ferro_leaf_only: bool = false/);
      assert.equal(apres.depthStencil.depthCompare,'equal');assert.equal(apres.depthStencil.depthWriteEnabled,false);
    }
    f.renderer.dispose();
  }
});

test('a mixed instance group keeps the general lighting even when its first material is a leaf',async()=>{
 const f=await fixture({creation:{msaa:4,ombresPhoto:{tuile:512},prepassMasked:true}});
 f.renderer.setWorld([],[],sun);
 f.draws.length=0;
 f.renderer.draw(camera,[box([0,1,-6],27.125),box([1,1,-7],2),{...box([1,1,-8],27.15),shape:'sphere'}],{time:1,adaptive:false,msaa:true,shadows:false,bloom:false,torch:false});
 const scene=f.draws.filter(d=>d.bind==='world:main');
 assert.equal(scene.length,4);
 assert.equal(scene.filter(d=>d.materials[0]===27.125).length,2);
 for(const d of scene){
  assert.deepEqual(d.materials,d.materials[0]===27.125?[27.125,2]:[f32(27.15)]);
  assert.doesNotMatch(d.pipeline,/:leaf:/);
 }
 f.renderer.dispose();
});

test('the opaque world fragment holds no discard and opaque depth has no fragment stage',async()=>{
  for(const creation of [{},{ombresPhoto:{tuile:512}}]){
    const f=await fixture({creation}),world=f.programs[creation.ombresPhoto?'worldPhoto':'world'],depth=f.programs.depth;
    const find=(name,masked,extra={})=>{
      const wanted={name,masked:String(masked),background:'false',overlay:'false',nappe:'false',front:'false',...extra};
      const found=f.pipelines.filter(p=>!p.vertex.constants?.ferro_tree&&Object.entries(wanted).every(([k,v])=>parse(p.label)[k]===v));
      assert.equal(found.length,1,JSON.stringify(wanted));return found[0];
    };
    const worldOpaque=find('world',false),worldMasked=find('world',true),depthOpaque=find('depth',false),depthMasked=find('depth',true);
    assert.equal(worldOpaque.fragment.module.code,world.fragment);assert.doesNotMatch(world.fragment,/\bdiscard\b/);
    assert.equal(worldMasked.fragment.module.code,world.fragmentMasked);assert.match(world.fragmentMasked,/\bdiscard\b/);
    assert.equal(depthOpaque.fragment,undefined,'profondeur opaque : aucun étage fragment');
    assert.equal(depth.fragment,null);assert.equal(depthMasked.fragment.module.code,depth.fragmentMasked);
    assert.equal(depthMasked.fragment.targets.length,0);
    // Même étage de sommets, même disposition, même profondeur : seul l'étage fragment change.
    for(const [a,b] of [[worldOpaque,worldMasked],[depthOpaque,depthMasked]]){
      assert.equal(a.vertex.module,b.vertex.module);assert.equal(a.layout,b.layout);
      assert.deepEqual(a.depthStencil,b.depthStencil);assert.deepEqual(a.primitive,b.primitive);
    }
    // Variantes masquées créées au démarrage : fond, cockpit, sections de terrain. Le fond n'a plus de variante opaque.
    for(const extra of [{background:'true'},{overlay:'true'},{nappe:'true'}])
      assert.equal(find('world',true,extra).fragment.module.code,world.fragmentMasked,JSON.stringify(extra));
    assert.equal(f.pipelines.filter(p=>{const k=parse(p.label);return k.background==='true'&&k.masked==='false';}).length,0);
    f.renderer.dispose();
  }
});

test('only rigid smooth terrain can specialise the opaque photo fragment, including adjacent flat sections',async()=>{
 for(const [msaa,photo,enabled] of [[0,true,true],[4,true,true],[4,false,true],[4,true,false]]){
  const f=await fixture({creation:{msaa,ombresPhoto:photo?{tuile:512}:undefined,rigidSmooth:enabled}});
  f.renderer.setWorld([],[],sun);
  const section=(count,smooth,shift=0,mat=21.125)=>{
   const sommets=[],indices=[];
   for(let i=0;i<count;i++)for(const [x,z] of [[0,0],[1,0],[0,-1]]){
    indices.push(sommets.length/13);sommets.push(x,0,-6+z,0,1,0,shift,0,0,i===0?mat:25.125,.3,.2,.4);
   }
   return {sommets:new Float32Array(sommets),indices:new Uint32Array(indices),vertexTint:smooth?'smooth':'flat'};
  };
  f.renderer.setNappes([section(1,true),section(2,false),section(3,true),section(4,true,.2),section(5,true,0,12)]);
  f.draws.length=0;f.renderer.draw(camera,[],{time:1,adaptive:false,msaa:!!msaa,shadows:false,torch:false,bloom:false});
  const main=f.draws.filter(d=>d.terrain&&d.bind==='world:main');
  assert.deepEqual(main.map(d=>d.count).sort((a,b)=>a-b),[3,6,9,12,15]);
  for(const d of main){
   const p=f.pipelines.find(p=>p.label===d.pipeline);
   const specialised=photo&&enabled&&(d.count===3||d.count===9);
   assert.equal(p.fragment.constants?.ferro_rigid_smooth,specialised?1:undefined);
   if(specialised){
    assert.equal(d.nappe,'rigid');
    assert.equal(d.masked,'false');
    assert.match(p.fragment.module.code,/override ferro_rigid_smooth: bool = false/);
    assert.match(p.fragment.module.code,/vMaterial_1 = vMaterial;/);
   }
  }
  f.renderer.dispose();
 }
});

test('cockpit and terrain sections take the same split, the holed sea section last',async()=>{
  const f=await fixture();
  f.renderer.setWorld([],[],sun);
  // 13 flottants par sommet : position, normale, déplacement, matière, couleur. Un déplacement non nul garde la
  // section sur le chemin ordinaire ; la matière 12 la rend trouée ; la troisième est rigide.
  const section=(triangles,mat,shift=0)=>{
    const sommets=[],indices=[];
    for(let t=0;t<triangles;t++)for(const [dx,dz] of [[0,0],[1,0],[0,-1]]){
      indices.push(sommets.length/13);sommets.push(-2+t*1.2+dx,0,-6+dz,0,1,0,shift,0,0,mat,.4,.5,.3);
    }
    return {sommets:new Float32Array(sommets),indices:new Uint32Array(indices)};
  };
  f.renderer.setNappes([section(1,12),section(2,8,.25),section(3,8)]);
  const cockpit=[box([0,.9,-.5],1,{s:[.05,.05,.05],overlay:true}),{shape:'sphere',p:[.08,.9,-.6],s:[.05,.05,.05],r:[0,0,0],mat:2,opacity:.5,overlay:true}];
  f.draws.length=0;f.renderer.draw(camera,cockpit,{time:1,adaptive:false,shadows:false,torch:false,bloom:false});
  const main=f.draws.filter(d=>d.bind==='world:main');
  assert.deepEqual(main.filter(d=>d.terrain).map(d=>[d.count,d.nappe,d.masked]).sort((a,b)=>a[0]-b[0]),
    [[3,'true','true'],[6,'true','false'],[9,'rigid','false']]);
  assertMaskedLast(main,'world:main');
  const overlay=f.draws.filter(d=>d.bind==='world:overlay');
  assert.deepEqual(overlay.map(d=>[d.materials,d.overlay,d.masked]),[[[1],'true','false'],[[2],'true','true']]);
  assert.equal(f.renderer.stats.maskedDrawCalls,2);
  f.renderer.dispose();
});

test('host batches retain one instance binding per byte remainder and pass, including non-aligned records',async()=>{
  const f=await fixture();
  f.renderer.setWorld([],[],sun);
  // Two ordinary packed groups, then two groups in a stream with a one-float header.
  const offsets=[0,64,132,196],values=new Float32Array(65);
  const groups=offsets.map((offset,i)=>{
    values[offset/4+3]=i+1;
    return {name:['box','bevel','sphere','octa'][i],offset,count:1};
  });
  f.renderer.draw(camera,[],{time:1,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:false,instances:{values,groups}});
  for(const bind of ['world:main','depth:sun']){
    const draws=f.draws.filter(d=>d.bind===bind);
    assert.deepEqual(draws.map(d=>d.address),offsets);
    assert.deepEqual(draws.map(d=>d.materials),[[1],[2],[3],[4]]);
    assert.deepEqual(draws.map(d=>d.firstInstance),[0,1,2,3]);
    assert.equal(draws[0].instanceBinding,draws[1].instanceBinding);
    assert.notEqual(draws[1].instanceBinding,draws[2].instanceBinding);
    assert.equal(draws[2].instanceBinding,draws[3].instanceBinding);
  }
  f.renderer.dispose();
});

test('consecutive grass subsets use their own positions in the same bound stream in both passes',async()=>{
  let shapes;
  const f=await fixture({register:r=>{shapes=groundCoverFixture(r);}});
  f.canvas.clientWidth=1920;f.canvas.clientHeight=1080;f.renderer.resize(1);f.renderer.setWorld([],[],{});
  // Four consecutive rows at each distance form separate runs in the near buffer.
  const near=[5,26,44].flatMap(distance=>Array.from({length:4},()=>shapes.mesh(distance)));
  const far=near.map(o=>({...o,shape:'qa-cover-far'}));
  f.renderer.setLots([{centre:[0,.18,-25],rayon:24,bascule:90,lodReferenceFov:60,lodReferenceHeight:1080,groundCover:true,objets:near,loin:far}]);
  const view={pos:[0,.18,0],yaw:0,pitch:0,fov:60,far:200,sun:{center:[0,0,-25],extent:70,depth:150}};
  f.renderer.draw(view,[],{time:2,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:false,groundCover:{density:[10,35,.125],distance:[65,110]}});
  for(const bind of ['world:main','depth:sun']){
    const runs=f.draws.filter(d=>d.bind===bind);
    assert.deepEqual(runs.map(d=>[d.firstInstance,d.n]),[[0,4],[4,4],[8,4]]);
    assert.deepEqual(runs.map(d=>d.address),[0,256,512]);
    assert.equal(new Set(runs.map(d=>d.instanceBinding)).size,1);
    assert(runs[0].count>runs[1].count&&runs[1].count>runs[2].count,'trois densités réellement dessinées');
  }
  f.renderer.dispose();
});

test('ground-cover lots and their prewarmed index subsets are drawn on masked pipelines only',async()=>{
  let shapes;const f=await fixture({register:r=>{shapes=groundCoverFixture(r);}});
  f.canvas.clientWidth=1920;f.canvas.clientHeight=1080;f.renderer.resize(1);f.renderer.setWorld([],[],{});
  const near=Array.from({length:8},()=>shapes.mesh(40)),far=near.map(o=>({...o,shape:'qa-cover-far'}));
  f.renderer.setLots([
    {centre:[0,.18,-40],rayon:2,bascule:60,lodReferenceFov:60,lodReferenceHeight:1080,groundCover:true,objets:near,loin:far},
    {centre:[3,.5,-20],rayon:2,objets:[box([3,.5,-20],1)]}]);
  const view={pos:[0,.18,0],yaw:0,pitch:0,fov:60,far:200,sun:{center:[0,0,-40],extent:60,depth:140}};
  const fx={time:2,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:false,groundCover:{density:[10,30,.125],distance:[65,110]}};
  f.draws.length=0;f.renderer.draw(view,[],fx);
  assert.deepEqual(f.draws.map(d=>[d.bind,d.materials,d.masked]),
    [['depth:sun',[1],'false'],['depth:sun',[27],'true'],['world:main',[1],'false'],['world:main',[27],'true']]);
  f.draws.length=0;const report=await f.renderer.prewarm(view,[],fx,{variants:[]});
  assert.equal(report.fallback,false);assert(report.subsets>0);
  const cover=f.draws.filter(d=>d.materials.includes(27));
  assert(cover.length>report.subsets,'proche, lointain et sous-ensembles d\'indices');
  assert(cover.every(d=>d.masked==='true'),'toute la prairie préchauffée passe au pipeline masqué');
  assert.equal(f.draws.filter(d=>d.n===1&&d.materials[0]===27).length,report.subsets);
  assert(f.draws.filter(d=>d.materials.includes(1)).every(d=>d.masked==='false'));
  for(const bind of ['depth:sun','world:main'])assertMaskedLast(f.draws.filter(d=>d.bind===bind),bind+' (préchauffage)');
  f.renderer.dispose();
});

test('a frame interrupted inside an opaque phase does not hold back the next one',async()=>{
  let fail=false;
  const f=await fixture({drawHook:d=>{if(fail&&d.name==='world'&&d.background==='false'){fail=false;throw Error('interruption simulée');}}});
  f.renderer.setWorld([box([0,-1,-12],8,{s:[6,.5,6]}),box([0,-1.25,-300],12.05,{s:[400,.1,400],backgroundWater:true})],[],sun);
  const fx={time:1,adaptive:false,shadows:false,torch:false,bloom:false};
  fail=true;assert.throws(()=>f.renderer.draw(camera,[],fx),/interruption simulée/);
  // Sans ombres, le fond est tracé avant la phase opaque : il ne doit pas rester dans une file abandonnée.
  f.draws.length=0;f.renderer.draw(camera,[],fx);
  assert.deepEqual(f.draws.filter(d=>d.background==='true').map(d=>d.materials),[[f32(12.05)]]);
  assert.deepEqual(f.draws.filter(d=>d.background==='false').map(d=>[d.materials,d.masked]),[[[8],'false']]);
  f.renderer.dispose();
});

test('photo shadow views (static sun precompute, vehicle detail tile) defer their masked groups too',async()=>{
  const f=await fixture({creation:{ombresPhoto:{tuile:512}}});
  f.renderer.setWorld([box([0,0,-6],1),{shape:'sphere',p:[2,0,-6],s:[1,1,1],r:[0,0,0],mat:2,opacity:.5},
    {shape:'octa',p:[-2,0,-6],s:[1,1,1],r:[0,0,0],mat:12.2},{shape:'cylinder',p:[4,0,-6],s:[1,1,1],r:[0,0,0],mat:12}],[],sun);
  f.draws.length=0;assert(f.renderer.precalculerOmbre({centre:[0,0,-6],etendue:20}));
  const casters=f.draws.filter(d=>d.bind==='depth:static-photo');
  assert.deepEqual(casters.map(d=>[d.materials[0],d.masked]).sort((a,b)=>a[0]-b[0]),
    [[1,'false'],[2,'true'],[12,'false'],[f32(12.2),'true']]);
  assertMaskedLast(casters,'précalcul du soleil');
  assert.equal(f.renderer.stats.maskedDrawCalls,0,'le précalcul ne compte pas dans les appels de l\'image');
  const dynamic=[box([0,0,-6],1,{s:[.5,.5,.5]}),{shape:'sphere',p:[.5,0,-6],s:[.5,.5,.5],r:[0,0,0],mat:2,opacity:.5}];
  f.draws.length=0;
  f.renderer.draw(camera,dynamic,{time:1,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:false,ombreProche:{centre:[0,0,-6],etendue:3.5,debut:0,fin:2}});
  const tile=f.draws.filter(d=>d.bind==='depth:tile-photo');
  assert.deepEqual(tile.map(d=>[d.materials,d.front,d.masked]),[[[1],'true','false'],[[2],'true','true']]);
  f.renderer.dispose();
});

test('les lots éligibles partagent neuf couvertures intermédiaires, deux silhouettes au plus',async()=>{
  const f=await fixture(), centre=[0,1,-32], near=box(centre,26),far=box(centre,27);
  const lot={centre,rayon:2,bascule:30,portee:100,detailLointain:true};
  const vue={...camera,pos:[0,1,0]},fx={adaptive:false,shadows:false,bloom:false};
  for(const avecProche of [true,false]){
    f.renderer.setLots([{...lot,lodBlend:true,objets:avecProche?[near]:[],loin:[far]}],{progressif:true});
    for(const n of [0,1,2,3,4,5,6,7,8,9,10,9,8,7,6,5,4,3,2,1,0]){
      vue.pos[2]=(5-n)*2.1;f.draws.length=0;f.renderer.draw(vue,[],fx);
      const models=f.draws.filter(d=>d.pass==='FERRO scene'&&d.materials.some(m=>m===26||m===27));
      assert.equal(models.length,(avecProche&&n>0?1:0)+(n<10?1:0));
      for(const draw of models) {
        const near=draw.materials[0]===26;
        if(n>0&&n<10){assert.equal(draw.masked,'true');assert.equal(draw.bind,'world:lod'+(9+(near?n:-n)));}
        else assert.equal(draw.masked,'false');
      }
    }
  }
  f.renderer.setLots([{...lot,objets:[near],loin:[far]}]);
  f.draws.length=0;vue.pos[2]=0;f.renderer.draw(vue,[],fx);
  assert.equal(f.draws.filter(d=>d.pass==='FERRO scene'&&d.materials.includes(27)).length,1);
  assert.equal(f.renderer.stats.lodBlendLots,0);f.renderer.dispose();
});

test('photo tree constants apply to whole groups only, leaving mixed and wind-responsive batches intact',async()=>{
 for(const enabled of [false,true]){
  const f=await fixture({creation:{msaa:4,ombresPhoto:{tuile:512},treeMaterial:enabled}});
  f.renderer.setWorld([],[],sun);
  const plant=(shape,mat,extra)=>box([0,1,-9],mat,{shape,surface:'architecture',color:[.4,.7,.2],...extra});
  f.draws.length=0;
  f.renderer.draw(camera,[plant('box',27),plant('octa',26.375),plant('bevel',27),plant('bevel',26.375),
   plant('ring',27,{windResponsive:true}),plant('sphere',27.125)],{msaa:true,adaptive:false,shadows:false,bloom:false});
  const main=f.draws.filter(d=>d.bind==='world:main'&&d.masked==='false');
  assert.equal(main.length,4);
  const materials=[];
  for(const d of main){
   const p=f.pipelines.find(p=>p.label===d.pipeline);
   assert.equal(p.fragment.constants?.ferro_tree,p.vertex.constants?.ferro_tree);
   if(p.vertex.constants?.ferro_tree){
    assert.deepEqual(d.materials,[p.vertex.constants.ferro_tree]);
    materials.push(p.vertex.constants.ferro_tree);
   }
  }
  assert.deepEqual(materials.sort(),enabled?[26.375,27]:[]);
  assert.ok(f.draws.some(d=>d.materials.includes(27.125)&&d.masked==='true'&&!d.pipeline.includes(':tree')));
  f.renderer.dispose();
 }
});

test('a range can fully extinguish a grass group inside a mixed lot, never a flower or a surviving tuft',async()=>{
 const f=await fixture({creation:{ombresPhoto:{tuile:512}}});
 f.renderer.setWorld([],[],sun);
 const plant=(shape,z,groundCover,mat)=>box([0,1,z],mat,{shape,groundCover,surface:'architecture'});
 const plants=[plant('foliage',-8,true,27),plant('bevel',-10,true,26),plant('bevel',-7,false,25),
  plant('sphere',-1,true,23),plant('sphere',-14,true,23)];
 for(const distance of [[0,5],[0,30],null]){
  f.draws.length=0;
  f.renderer.draw(camera,plants,{time:1,adaptive:false,shadows:false,bloom:false,groundCover:{distance}});
  const m=f.draws.filter(d=>d.bind==='world:main').flatMap(d=>d.materials);
  assert.equal(m.includes(27),distance?.[1]!==5);
  assert.ok(m.includes(26)&&m.includes(25)&&m.includes(23),JSON.stringify({m,distance}));
 }
 f.renderer.dispose();
});
test('each camera, the sun and the vehicle tile keep their own dynamic actors',async()=>{
 const f=await fixture({creation:{cullRigidSunCasters:true,cullRigidActors:true,ombresPhoto:{tuile:512},prepassMasked:true}});
 f.renderer.setWorld([],[],{sunDirection:[0,1,0]});
 const a=(p,mat,extra)=>({...box(p,mat,extra),shape:'sphere'});
 const fx={time:1,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:false,
   ombreProche:{centre:[0,1,-3],etendue:3.5,debut:3,fin:4}};
 const view={...camera,sun:{center:[0,1,0],extent:12,depth:60}};
 const rows=[a([0,1,6],1),a([0,1,-6],2),a([0,1,-45],3),a([0,1,-3],4)];
 const scene=name=>f.draws.filter(d=>d.bind===name).map(d=>d.materials);
 const paint=(cam,meshes=rows,settings=fx)=>{f.draws.length=0;f.renderer.draw(cam,meshes,settings);};
 paint(view);
 assert.deepEqual(scene('world:main'),[[2,3,4]]);
 assert.deepEqual(scene('depth:sun'),[[1,2]]);
 assert.deepEqual(scene('depth:tile-photo'),[[4]]);
 const each=f.draws.find(d=>d.bind==='depth:sun').count/3;
 assert.equal(f.renderer.stats.actorTrianglesSkipped,each*2);
 paint({...view,yaw:Math.PI});
 assert.deepEqual(scene('world:main'),[[1]]);
 assert.deepEqual(scene('depth:sun'),[[1,2]]);
 assert.deepEqual(scene('depth:tile-photo'),[[4]]);
 rows[0].s=[30,.1,.1];rows[0].r=[0,Math.PI/2,0];
 paint(view);
 assert.deepEqual(scene('world:main'),[[1,2,3,4]]);
 paint(view,[a([0,1,15],1,{windResponsive:true}),a([0,1,16],27.125),a([0,1,25],12.2),a([0,1,35],3,{groundCover:true})],{...fx,ombreProche:null});
 assert.deepEqual(scene('world:main'),[[1,27.125,f32(12.2),3],[1,27.125,f32(12.2),3]]);
 f.renderer.dispose();
});

test('dynamic camera clipping follows the shifted projection and preserves both masked passes',async()=>{
 const rows=[-50,-14,0,14,50].map((x,i)=>({...box([x,1,-10],1+i,{opacity:.75}),shape:'sphere'}));
 for(const enabled of [true,false]){
  const f=await fixture({creation:{cullRigidActors:enabled,ombresPhoto:{tuile:512},prepassMasked:true}});
  f.renderer.setWorld([],[],sun);
  for(const [shift,keep] of [[-.8,[3,4]],[.8,[2,3]],[0,[3]]]){
   f.draws.length=0;
   f.renderer.draw({...camera,decentrement:[shift,0]},rows,{time:1,shadows:false,adaptive:false,bloom:false});
   const scene=f.draws.filter(d=>d.bind==='world:main');
   const expected=enabled?keep:[1,2,3,4,5];
   assert.deepEqual(scene.map(d=>d.materials),[expected,expected]);
   assert.equal(scene[0].address,scene[1].address);
   assert.equal(f.renderer.stats.actorTrianglesSkipped,2*(5-expected.length)*scene[0].count/3);
  }
  f.renderer.dispose();
 }
});

test('photo WGSL preserves the normals of both leaf faces and skips only unresolved grain',async()=>{
  const f=await fixture({creation:{ombresPhoto:{tuile:512}}});
  try {
    const photo=f.programs.worldPhoto;
    for(const src of [photo.fragment,photo.fragmentMasked]){
      assert.match(src,/@builtin\(front_facing\) front: bool/);
      assert.match(src,/select\(select\(vSurfaceNormal, -vNormal, ferro_tree == 27f\), vNormal, front\)/);
      assert.match(src,/select\(select\(vSurface, -vFaceNormal, ferro_tree == 27f\), vFaceNormal, front\)/);
      const body=name=>src.match(new RegExp('fn '+name+'\\([\\s\\S]+?\\n}'))[0];
      const grain=body('surfaceNoise');
      assert.match(grain,/<= 0f\)\s*\{\s*return 0\.5f;/);
      assert.ok(grain.indexOf('noise(')>grain.indexOf('return 0.5f'));
      assert.doesNotMatch(body('photoSoleil'),/foveaEccentricity\(/);
    }
  } finally {f.renderer.dispose();}
});
