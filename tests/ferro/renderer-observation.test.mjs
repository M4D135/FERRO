// FERRO 0.3.71 — Observation. Un élément d'un lot `observe` n'existe qu'en mémoire ; chaque observateur le mesure sur la
// carte graphique et il naît au niveau que méritent ses pixels visibles. Frontière WebGPU inerte : ces essais vérifient
// ce que l'hôte inscrit, mesure et trace ; les pixels se jugent sur le vrai moteur (captures de BITUME, banc figé).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

async function fixture({compute=true,creation={},formes}={}){
  const noop=()=>{},draws=[],dispatches=[],buffers=[],modules=[],submits=[];
  const handle=d=>({...d,destroy(){this.detruit=true;}}),texture=d=>({...handle(d),createView:()=>({de:d.label})});
  const pass=d=>{let pipeline=null,instances=null,indices=null;return {setPipeline(p){pipeline=p;},setViewport:noop,setScissorRect:noop,setIndexBuffer(b,type,offset=0){indices={b,offset};},setBindGroup:noop,draw:noop,end:noop,
    setVertexBuffer(slot,buffer,offset=0){if(slot===1)instances={buffer,offset};},
    drawIndexed(count,n=1){draws.push({pass:d.label,pipeline:pipeline.label,count,n,indirect:false});},
    drawIndirect(buffer,offset){draws.push({pass:d.label,pipeline:pipeline.label,carte:true,vertex:pipeline.vertex,fragment:pipeline.fragment,cull:pipeline.primitive.cullMode,appel:offset/20,region:instances.offset/64});},
    drawIndexedIndirect(buffer,offset){draws.push({pass:d.label,pipeline:pipeline.label,indirect:true,indices,appels:buffer.label,appel:offset/20,sortie:instances.buffer.label,region:instances.offset/64});}};};
  const device={limits:{maxTextureDimension2D:8192},lost:new Promise(()=>{}),addEventListener:noop,destroy:noop,pushErrorScope:noop,popErrorScope:async()=>null,
    createBuffer:d=>{const b={...handle(d),data:new ArrayBuffer(d.size)};buffers.push(b);return b;},createTexture:texture,createSampler:handle,createBindGroupLayout:handle,createPipelineLayout:handle,createBindGroup:handle,
    createRenderPipeline:d=>({...handle(d),getBindGroupLayout:()=>({})}),createShaderModule:d=>{modules.push(d);return {...handle(d),getCompilationInfo:async()=>({messages:[]})};},
    createCommandEncoder:d=>({beginRenderPass:pass,copyBufferToBuffer:noop,copyTextureToTexture:noop,finish:()=>({label:d?.label}),
      beginComputePass:c=>({setPipeline:noop,setBindGroup:noop,end:noop,dispatchWorkgroups(x,y=1){dispatches.push({label:c.label,x,y});}})}),
    queue:{submit(list){for(const c of list)submits.push(c.label);},writeTexture:noop,onSubmittedWorkDone:()=>Promise.resolve(),
      writeBuffer(b,offset,input){new Uint8Array(b.data).set(ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input),offset);}}};
  if(compute)device.createComputePipelineAsync=async d=>({...handle(d),getBindGroupLayout:()=>({})});
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,getContext:()=>({configure:noop,unconfigure:noop,getCurrentTexture:()=>texture({label:'canvas'})})};
  const context=vm.createContext({devicePixelRatio:1,setTimeout,clearTimeout,navigator:{gpu:{requestAdapter:async()=>({features:new Set(),requestDevice:async()=>device}),getPreferredCanvasFormat:()=>'bgra8unorm'}},
    GPUBufferUsage:{MAP_READ:1,COPY_SRC:4,COPY_DST:8,INDEX:16,VERTEX:32,UNIFORM:64,STORAGE:128,INDIRECT:256},GPUTextureUsage:{COPY_SRC:1,COPY_DST:2,TEXTURE_BINDING:4,STORAGE_BINDING:8,RENDER_ATTACHMENT:16},GPUShaderStage:{VERTEX:1,FRAGMENT:2}});
  for(const f of ['renderer.js','webgpu-shaders.js','webgpu-renderer.js'])vm.runInContext(readFileSync(new URL('../../src/ferro/'+f,import.meta.url),'utf8'),context);
  formes?.(context.FRender);
  const renderer=await context.FRenderWebGPU.create(canvas,{msaa:0,reflections:false,...creation});
  renderer.resize('high');renderer.setWorld([],[],{sunDirection:[.3,.9,.3],sunColor:[1,1,1],ambient:[.3,.3,.3]});
  const dernier=label=>buffers.filter(b=>b.label===label&&!b.detruit).at(-1);
  const image=(camera={})=>{draws.length=dispatches.length=submits.length=0;renderer.draw({pos:[0,2,0],yaw:0,pitch:0,fov:60,far:900,sun:{center:[0,0,0],extent:40,depth:200},...camera},[],{shadows:true,sunOnly:true});return {draws:draws.slice(),dispatches:dispatches.slice(),submits:submits.slice()};};
  return {renderer,dernier,image,modules};
}
const bois=(x,z,shape='cylinder')=>({shape,p:[x,0,z],r:[0,.4,0],s:[1,8,1],mat:26.25,color:[.1,.07,.05]});
const houppier=(x,z,shape='sphere')=>({shape,p:[x,0,z],r:[0,.4,0],s:[6,9,6],mat:27.125,color:[.4,.2,.05]});
const lot=extra=>({objets:[],loin:[],centre:[0,4,-30],rayon:20,portee:900,bascule:60,...extra});

test('les feuilles réutilisent les positions du recto pour la couverture et le soleil tant que les sommets restent fixes',async()=>{
  const a=[0,0,0],b=[1,0,0],c=[0,1,0],n=[0,0,1],m=[0,0,-1];
  const triangles=[[a,b,c,n,n,n],[a,c,b,m,m,m]];
  const {renderer,image,dernier}=await fixture({creation:{prepassMasked:true,ombresPhoto:{tuile:512},indexRegisteredShapes:true},
    formes:r=>r.forme('double',triangles)});
  renderer.setLots([lot({objets:[houppier(0,-30,'double')],observe:{seuils:[60]}})]);
  const partage=dernier('FERRO positions des feuilles'),origine=dernier('FERRO indices');
  const scene=()=>image().draws.filter(d=>d.pass==='FERRO scene').map(d=>d.indices);
  const soleil=()=>image().draws.find(d=>d.pass==='FERRO shadow atlas').indices;
  const [avant,apres]=scene();
  assert.equal(soleil().b,partage);
  assert.ok(partage);assert.equal(avant.b,partage);assert.equal(apres.b,origine);
  const lire=i=>[...new Uint32Array(i.b.data,i.offset,6)];
  const [x,y,z]=lire(apres);
  assert.deepEqual(lire(avant),[x,y,z,x,z,y]);
  assert.equal(new Set(lire(apres)).size,6);
  renderer.setPrimitiveIndexing(false);assert.deepEqual(scene().map(lire),[lire(apres),lire(apres)]);
  assert.equal(soleil().b,origine);
  renderer.setPrimitiveIndexing(true);assert.equal(scene()[0].b,partage);assert.equal(soleil().b,partage);
  const miseAJour=new Float32Array(triangles.flat(2));miseAJour[18]=.5;
  renderer.updateShape('double',miseAJour);assert.equal(scene()[0].b,origine);
  assert.equal(soleil().b,origine);
  renderer.setLots([]);assert.equal(partage.detruit,true);
});

test('un arbre incliné a une boîte par maillage et garde la sphère commune après une déformation',async()=>{
  const a=[-3,1,3],b=[1,7,7],c=[-2,1,-1],n=[0,1,0];
  const {renderer,image,dernier}=await fixture({formes:r=>{
    r.forme('feuilles',[[a,b,c,n,n,n]]);
    r.forme('fourche',[[a,[1,5,7],c,n,n,n]]);
  }});
  const proche=houppier(0,-30,'feuilles'),loin=houppier(0,-30,'fourche');
  proche.r=loin.r=[.11,2,-.08];
  renderer.setLots([lot({objets:[proche],observe:{seuils:[60],niveaux:[[loin]]}})]);
  const boites=new Float32Array(dernier('FERRO familles').data,64,16);
  assert.deepEqual([...boites],[-1,4,3,0,2,3,4,0,-1,3,3,0,2,2,4,0]);
  function marge(){image();return new Float32Array(dernier('FERRO observateur couleur').data)[46];}
  assert.ok(marge()>2);
  renderer.updateShape('fourche',new Float32Array([a,b,c,n,n,n].flat()));
  assert.equal(marge(),0);
});

test('un élément à trois niveaux tient dans une fiche de 112 octets et ne coûte aucun triangle tant que personne ne regarde',async()=>{
  const {renderer,dernier,image}=await fixture();
  const a=[bois(0,-30),houppier(0,-30)],b=[bois(0,-30,'box'),houppier(0,-30,'box')],c=[bois(0,-30,'box'),houppier(0,-30,'box')];
  renderer.setLots([lot({objets:a,loin:b,observe:{seuils:[60,150],niveaux:[b,c]}})]);
  assert.deepEqual({...renderer.stats.observation},{elements:2,corps:2,familles:2,listes:9,nes:0,triangles:0,ombre:0},'six listes de bois (trois pleines, trois fondues) et trois de feuilles');
  const e=new Float32Array(dernier('FERRO éléments').data);
  assert.deepEqual([...e.slice(0,4)],[0,0,-30,26.25]);assert.deepEqual([...e.slice(20,23)],[60,150,900]);
  const avant=renderer.stats.triangles,{draws,dispatches,submits}=image();
  assert.ok(draws.every(d=>d.indirect),'aucun arbre n’est tracé par le processeur');
  assert.deepEqual(dispatches.map(d=>d.label),['FERRO observation ombre','FERRO observation couleur','FERRO regard']);
  assert.deepEqual(submits,['FERRO observation','FERRO observation','FERRO frame'],'chaque mesure précède l’image qui la montre');
  assert.equal(renderer.stats.triangles,avant);
});

test('les feuilles passent au pipeline masqué, le bois plein à l’opaque, et le soleil ne demande jamais le niveau proche',async()=>{
  const {renderer,image}=await fixture();
  const a=[bois(0,-30),houppier(0,-30)],b=[bois(0,-30,'box'),houppier(0,-30,'box')];
  renderer.setLots([lot({objets:a,loin:b,observe:{seuils:[60],niveaux:[b]}})]);
  const {draws}=image(),scene=draws.filter(d=>d.pass==='FERRO scene'),ombre=draws.filter(d=>d.pass==='FERRO shadow atlas');
  assert.equal(scene.filter(d=>d.pipeline.endsWith(':true')).length,4,'deux niveaux de feuilles et deux bois en fondu');
  assert.equal(scene.length,6);assert.equal(ombre.length,2,'un bois et un houppier, au niveau lointain');
  assert.ok(ombre.every(d=>d.appels==='FERRO appels ombre'));
  assert.equal(new Set(scene.map(d=>d.region)).size,6,'chaque liste écrit dans sa région');
});

test('sans niveaux parallèles, les pièces d’un même pied forment un seul corps, mesuré d’un seul tenant',async()=>{
  const {renderer,dernier}=await fixture();
  renderer.setLots([lot({objets:[bois(3,-20),houppier(3,-20),houppier(3,-20,'box'),bois(9,-20)],loin:[houppier(3,-20,'box'),bois(9,-20,'box')],observe:{seuils:[60]}})]);
  assert.equal(renderer.stats.observation.corps,2);assert.equal(renderer.stats.observation.elements,6);
  const f=new Float32Array(dernier('FERRO éléments').data),u=new Uint32Array(f.buffer),corps=new Map();
  for(let i=0;i<6;i++){const at=i*28,cle=u[at+26]>>1,c=[...f.slice(at+16,at+20),f[at+23],f[at+27]].join();if(corps.has(cle))assert.equal(corps.get(cle),c,'même sphère, donc même niveau');else corps.set(cle,c);}
  assert.equal(corps.size,2);
});

test('un lot que l’observation ne sait pas décrire, ou un moteur sans calcul, garde le chemin ordinaire',async()=>{
  for(const [compute,creation,extra] of [[true,{},{objets:[{...houppier(0,-30),opacity:.5}]}],[false,{},{}],[true,{observation:false},{}]]){
    const {renderer,image}=await fixture({compute,creation});
    renderer.setLots([lot({objets:[houppier(0,-30)],loin:[houppier(0,-30,'box')],observe:{seuils:[60]},...extra})]);
    assert.equal(renderer.stats.observation.elements,0);
    const {draws}=image();assert.ok(draws.length>0&&draws.every(d=>!d.indirect));
  }
});

test('changer de décor rend tous les tampons de l’ancien',async()=>{
  const {renderer,dernier}=await fixture();
  renderer.setLots([lot({objets:[bois(0,-30)],loin:[bois(0,-30,'box')],observe:{seuils:[60]}})]);
  const noms=['éléments','familles','nés couleur','nés ombre','appels couleur','appels ombre','mémoire des éléments','lots masqués'].map(n=>'FERRO '+n);
  for(const n of noms)assert.ok(dernier(n),n);
  renderer.setLots([]);for(const n of noms)assert.equal(dernier(n),undefined,n);
  assert.equal(renderer.stats.observation.elements,0);
});

test('le nuanceur garde les deux silhouettes d’un fondu complémentaires',async()=>{
  const {modules}=await fixture(),code=modules.find(m=>m.label==='FERRO observation').code;
  assert.match(code,/naitre\(e,k,4\.\+b\);naitre\(e,k\+1u,6\.\+b\)/);
  const commun=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');
  assert.match(commun,/float blend=vOpacity>3\.5\?4\.-vOpacity:vOpacity>1\.\?vOpacity-2\.:uLotBlend;/);
  // Marqueur 4+b : opacité 2+b, donc fondu +b. Marqueur 6+b : opacité 4+b, donc fondu −b.
  const fondu=marque=>{const o=marque-2;return o>3.5?4-o:o-2;};
  for(const b of [.02,.5,.98]){assert.ok(Math.abs(fondu(4+b)-b)<1e-9);assert.ok(Math.abs(fondu(6+b)+b)<1e-9);}
});

test('les feuilles recto verso ne fusionnent que les paires complètes de la matière 27,125 à drapeaux 2',async()=>{
  const a=[0,0,0],b=[1,0,0],c=[0,1,0],n=[0,0,1],m=[0,0,-1],t=[1,0,0],u=[0,1,0];
  const triangles=[[a,b,c,n,n,n],[a,c,b,m,t,u]];
  const {renderer,image,dernier}=await fixture({creation:{prepassMasked:true,ombresPhoto:{tuile:512},indexRegisteredShapes:true,doubleLeaves:true},
    formes:r=>{r.forme('double',triangles);r.forme('mixte',[...triangles,[a,c,b,m,t,u]]);}});
  const feuilles=(shape,extra={})=>lot({objets:[{...houppier(0,-30,shape),...extra}],observe:{seuils:[60]}});
  renderer.setLots([feuilles('double'),feuilles('mixte')]);
  const sommets=dernier('FERRO feuilles recto verso'),indirect=new Uint32Array(dernier('FERRO appels vides').data);
  // Ordre a,b,c au recto pour les deux jeux de normales.
  assert.deepEqual([...new Float32Array(sommets.data)].slice(0,27),[a,n,m,b,n,u,c,n,t].flat());
  const cartes=()=>image().draws.filter(d=>d.carte);
  const [avant,apres,...reste]=cartes();
  assert.equal(avant.cull,'none');assert.equal(apres.cull,'none');
  assert.equal(avant.vertex.entryPoint,'coverage');assert.equal(apres.vertex.entryPoint,'card');
  assert.equal(apres.fragment.entryPoint,'card');
  assert.equal(avant.appel,apres.appel);assert.equal(avant.region,apres.region);
  assert.equal(indirect[avant.appel*5],3);assert.equal(reste.length,0);
  assert.equal(avant.pass,'FERRO scene');assert.equal(apres.pass,'FERRO scene');
  renderer.setPrimitiveIndexing(false);assert.equal(cartes().length,0);
  renderer.setPrimitiveIndexing(true);assert.equal(cartes().length,2);
  renderer.updateShape('double',new Float32Array(triangles.flat(2)));assert.equal(cartes().length,0);
  renderer.setLots([feuilles('double',{windResponsive:true})]);
  assert.equal(cartes().length,0);assert.equal(sommets.detruit,true);
  renderer.dispose();
});
