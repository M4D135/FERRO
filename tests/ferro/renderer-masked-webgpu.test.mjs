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
  const pass=descriptor=>{let bind='',pipeline=null,geometry=null,instances=null;return {
    setPipeline(p){pipeline=p;},setViewport:noop,setScissorRect:noop,setIndexBuffer:noop,draw:noop,end:noop,
    setVertexBuffer(slot,buffer,offset=0,size){if(slot===0)geometry=buffer;else {instances={buffer,offset,size};instanceBinding++;}},
    setBindGroup(index,group){bind=group.label;},
    drawIndexed(count,n=1,firstIndex=0,baseVertex=0,firstInstance=0){
      // Matières lues au moment de l'appel dans le flux d'instances lié : 16 flottants par instance, matière en 3.
      const terrain=geometry?.label==='FERRO terrain vertices';
      const address=instances.offset+64*firstInstance;
      const rows=terrain?null:new Float32Array(instances.buffer.data,address,n*16);
      const materials=rows?[...new Set(Array.from({length:n},(_,i)=>rows[i*16+3]))]:[];
      const record={pass:descriptor.label,bind,pipeline:pipeline.label,...parse(pipeline.label),count,n,terrain,materials,instanceBinding,firstInstance,address};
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

test('the opaque world fragment holds no discard and opaque depth has no fragment stage',async()=>{
  for(const creation of [{},{ombresPhoto:{tuile:512}}]){
    const f=await fixture({creation}),world=f.programs[creation.ombresPhoto?'worldPhoto':'world'],depth=f.programs.depth;
    const find=(name,masked,extra={})=>{
      const wanted={name,masked:String(masked),background:'false',overlay:'false',nappe:'false',front:'false',...extra};
      const found=f.pipelines.filter(p=>Object.entries(wanted).every(([k,v])=>parse(p.label)[k]===v));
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
