// FERRO 0.3.10 : préchauffage d'un niveau (prewarm), rétention des cibles (retain), compteur stats.creations,
// index spatial vide, drapeau de lot « ombre: false », compilation groupée et flux d'instances de chaque image.
// Le contexte WebGL est un double instrumenté : il enregistre chaque appel (tampon lié, cible, ciseau, barrière),
// sans simuler les shaders ni l'image. Ce qui est vérifié : le contrat des ressources et des appels GL.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {groundCoverFixture} from './ground-cover-fixture.mjs';

const source=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');

function fixture(options={}){
  const state={serial:0,constant:256,unit:0,boundDraw:null,boundRead:null,boundFramebuffer:null,boundRenderbuffer:null,boundArray:null,program:null,
    scissorOn:false,scissorBox:[0,0,640,360],polls:0,finishes:0,flushes:0,syncs:[],trace:null};
  const live=new Map(),draws=[],uploads=[],listeners=new Map(),bindings=new Map(),constants=new Map(),order=[],uniforms=[];
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,getContext:()=>gl,
    addEventListener:(name,f)=>listeners.set(name,f),removeEventListener:name=>listeners.delete(name)};
  const make=kind=>{const h={kind,id:++state.serial};live.set(h.id,h);return h;};
  const remove=h=>{if(h)live.delete(h.id);};
  const scissor=()=>state.scissorOn?state.scissorBox.join(','):null;
  const raw={
    createFramebuffer:()=>make('Framebuffer'),deleteFramebuffer:remove,createTexture:()=>make('Texture'),deleteTexture:remove,
    createRenderbuffer:()=>make('Renderbuffer'),deleteRenderbuffer:remove,createBuffer:()=>make('Buffer'),deleteBuffer:remove,
    createShader:type=>{const h=make('Shader');h.type=type;return h;},deleteShader:remove,shaderSource:(h,code)=>{h.code=code;},
    compileShader:h=>{order.push('compile:'+h.id);},createProgram:()=>make('Program'),deleteProgram:remove,
    attachShader:(p,s)=>{(p.shaders||(p.shaders=[])).push(s);},linkProgram:p=>{order.push('link:'+p.id);},
    getShaderParameter:h=>{order.push('shader-status:'+h.id);return !options.failShader?.(h);},
    getProgramParameter:p=>{order.push('program-status:'+p.id);return !options.failLink?.(p);},
    getShaderInfoLog:()=>'erreur de compilation',getProgramInfoLog:()=>'erreur de lien',
    createVertexArray:()=>make('VertexArray'),deleteVertexArray:remove,
    activeTexture:u=>{state.unit=u;},bindTexture:(target,h)=>bindings.set(state.unit+':'+target,h),
    texImage2D(target,level,format,width,height){const h=bindings.get(state.unit+':'+target);if(h)h.storage={width,height,format,samples:1};},
    texStorage3D(target,levels,format,width,height){const h=bindings.get(state.unit+':'+target);if(h)h.storage={width,height,format,samples:1};},
    bindRenderbuffer:(target,h)=>{state.boundRenderbuffer=h;},
    renderbufferStorage(target,format,width,height){state.boundRenderbuffer.storage={width,height,format,samples:1};},
    renderbufferStorageMultisample(target,samples,format,width,height){state.boundRenderbuffer.storage={width,height,format,samples};},
    bindFramebuffer:(target,h)=>{if(target!==gl.DRAW_FRAMEBUFFER)state.boundRead=h;if(target!==gl.READ_FRAMEBUFFER)state.boundDraw=h;state.boundFramebuffer=h;},
    framebufferTexture2D(target,attachment,texTarget,h){if(state.boundFramebuffer)state.boundFramebuffer[attachment]=h;},
    framebufferRenderbuffer(target,attachment,rbTarget,h){if(state.boundFramebuffer)state.boundFramebuffer[attachment]=h;},
    checkFramebufferStatus:()=>gl.FRAMEBUFFER_COMPLETE,
    bindBuffer:(target,h)=>{if(target===gl.ARRAY_BUFFER)state.boundArray=h;},
    // bufferData(cible, données, usage, srcOffset, longueur) : seules les « longueur » valeurs depuis srcOffset partent (partial).
    bufferData:(target,data,usage,srcOffset=0,length)=>uploads.push({method:'bufferData',buffer:target===gl.ARRAY_BUFFER?state.boundArray:null,
      bytes:typeof data==='number'?data:length!==undefined?length*data.BYTES_PER_ELEMENT:data?.byteLength||0,sized:typeof data==='number',partial:length!==undefined}),
    bufferSubData:(target,offset,data,srcOffset=0,length)=>uploads.push({method:'bufferSubData',buffer:state.boundArray,bytes:(length===undefined?data.length-srcOffset:length)*data.BYTES_PER_ELEMENT}),
    useProgram:p=>{state.program=p;},
    uniform1f:(loc,v)=>uniforms.push({loc,v}),
    enable:cap=>{if(cap===gl.SCISSOR_TEST)state.scissorOn=true;},disable:cap=>{if(cap===gl.SCISSOR_TEST)state.scissorOn=false;},
    isEnabled:cap=>cap===gl.SCISSOR_TEST&&state.scissorOn,scissor:(x,y,w,h)=>{state.scissorBox=[x,y,w,h];},
    drawElementsInstanced:(mode,count,type,offset,instances)=>draws.push({kind:'instanced',program:state.program,buffer:state.boundArray,target:state.boundDraw,count,offset,instances,scissor:scissor()}),
    drawElements:(mode,count,type,offset)=>draws.push({kind:'elements',program:state.program,target:state.boundDraw,count,offset,scissor:scissor()}),
    drawArrays:()=>draws.push({kind:'fullscreen',program:state.program,target:state.boundDraw,scissor:scissor()}),
    blitFramebuffer:()=>draws.push({kind:'blit',read:state.boundRead,target:state.boundDraw,scissor:scissor()}),
    clear:mask=>draws.push({kind:'clear',target:state.boundDraw,mask,scissor:scissor()}),
    getParameter(p){if(p===gl.MAX_SAMPLES)return 4;if(p===gl.MAX_TEXTURE_SIZE||p===gl.MAX_RENDERBUFFER_SIZE)return 8192;if(p===gl.SCISSOR_BOX)return new Int32Array(state.scissorBox);return 0;},
    getExtension:()=>null,getUniformLocation:(program,name)=>({program,name}),
    fenceSync:()=>{if(state.lost)return null;const s={id:++state.serial,deleted:false};state.syncs.push(s);return s;},
    clientWaitSync:()=>{state.polls++;return (options.status||(()=>gl.ALREADY_SIGNALED))(state.polls);},
    deleteSync:s=>{s.deleted=true;},flush:()=>{state.flushes++;},finish:()=>{state.finishes++;},
    get drawingBufferWidth(){return canvas.width;},get drawingBufferHeight(){return canvas.height;}
  };
  // Trace complète des appels : poignées par sorte et numéro, tableaux par valeurs arrondies.
  const norm=v=>v===null||v===undefined?String(v):typeof v==='number'?+v.toFixed(5):typeof v!=='object'?v
    :ArrayBuffer.isView(v)?Array.from(v,x=>+(+x).toFixed(5)):Array.isArray(v)?Array.from(v,norm):v.kind?v.kind+'#'+v.id:v.program?'U'+v.program.id+':'+v.name:'objet';
  const gl=new Proxy(raw,{get(target,key){
    if(typeof key!=='string')return target[key];
    if(key in target){const value=target[key];if(typeof value!=='function')return value;return (...args)=>{
      // bufferSubData et bufferData n'envoient que [srcOffset, srcOffset + length) : la trace ne retient que ces valeurs.
      const sent=key==='bufferSubData'&&args[4]!==undefined?[args[0],args[1],args[2].subarray(args[3],args[3]+args[4])]
        :key==='bufferData'&&args[4]!==undefined?[args[0],args[1].subarray(args[3],args[3]+args[4]),args[2]]:args;
      state.trace?.push([key,...sent.map(norm)]);return value(...args);};}
    if(/^[A-Z][A-Z_0-9]+$/.test(key)){if(!constants.has(key))constants.set(key,++state.constant);return constants.get(key);}
    return (...args)=>{state.trace?.push([key,...args.map(norm)]);};
  }});
  state.unit=gl.TEXTURE0;
  const context=vm.createContext({window:{devicePixelRatio:1,...options.window}});
  if(options.spies)vm.runInContext(options.spies,context);
  vm.runInContext(source,context);
  options.register?.(context.FRender);
  let renderer=null,error=null;
  try{renderer=context.FRender.create(canvas,{msaa:4,reflections:true,shadowMapScale:2,...options.creation});}catch(e){if(!options.expectError)throw e;error=e;}
  const resources=kind=>Array.from(live.values()).filter(h=>h.kind===kind);
  const isShadow=target=>!!target&&!target[gl.COLOR_ATTACHMENT0]&&target[gl.DEPTH_ATTACHMENT]?.kind==='Texture';
  return {renderer,error,canvas,gl,state,live,draws,uploads,order,uniforms,listeners,resources,isShadow,context,S:context.FRender.shared,
    msaa:()=>resources('Renderbuffer').filter(h=>h.storage?.samples>1),
    ssr:()=>resources('Texture').filter(h=>h.storage?.format===gl.DEPTH_COMPONENT24&&h.storage.width===canvas.width&&h.storage.height===canvas.height),
    atlas:()=>resources('Texture').filter(h=>h.storage?.format===gl.DEPTH_COMPONENT24&&h.storage.width===h.storage.height&&h.storage.width>canvas.width),
    lose(){state.lost=true;listeners.get('webglcontextlost')({preventDefault(){}});}};
}

// Nappe : 13 flottants par sommet (position, normale, [0, 0, 0, matière], couleur).
function nappe(z){
  const v=[[-4,0,z-4],[4,0,z-4],[4,0,z+4],[-4,0,z+4]],sommets=new Float32Array(52);
  v.forEach((p,i)=>sommets.set([...p,0,1,0,0,0,0,4,.3,.3,.3],i*13));
  return {sommets,indices:new Uint32Array([0,1,2,0,2,3]),centre:[0,0,z],rayon:6};
}
const box=(p,s=[1,1,1])=>({shape:'box',p,s,mat:3});
const camera={pos:[0,1.6,0],yaw:0,pitch:0,fov:60,far:200};

test('prewarm traces every lot buffer near and far in the sun and colour passes, each grass subset and every nappe, under a one-pixel scissor',async()=>{
  let shapes;const f=fixture({register:r=>{shapes=groundCoverFixture(r);},window:{setTimeout,clearTimeout}});
  f.renderer.resize(1);f.renderer.setWorld([],[],{});
  // Tout est derrière la caméra (elle regarde vers -z) : un rendu ordinaire n'en trace rien.
  const near=Array.from({length:8},()=>({...shapes.mesh(0),p:[0,.18,500]})),far=near.map(o=>({...o,shape:'qa-cover-far'}));
  const section={centre:[0,0,500],rayon:6,bascule:60,objets:[box([0,0,500]),{...box([2,0,500]),shape:'cylinder'}],loin:[box([0,0,500])]};
  const ground={centre:[4,0,500],rayon:6,bascule:60,ombre:false,objets:[box([4,0,500],[3,.01,3])],loin:[box([4,0,500],[3,.01,3])]};
  const grass={centre:[0,.18,500],rayon:2,bascule:60,lodReferenceFov:60,lodReferenceHeight:1080,groundCover:true,objets:near,loin:far};
  f.renderer.setNappes([nappe(-20),nappe(300)]);f.renderer.setLots([section,ground,grass]);
  const fx={time:1,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:false,msaa:false,reflections:false,groundCover:{density:[10,30,.125],distance:[65,110]}};
  const lotBuffers=[section.tampon,section.tamponLoin,ground.tampon,ground.tamponLoin,grass.tampon,grass.tamponLoin];
  assert(lotBuffers.every(b=>b?.kind==='Buffer'),'chaque lot a ses deux tampons');
  f.draws.length=0;f.renderer.draw(camera,[],fx);
  assert.equal(f.draws.filter(d=>d.kind==='instanced'&&lotBuffers.includes(d.buffer)).length,0,'un rendu ordinaire élimine les lots hors champ');
  assert.equal(f.draws.filter(d=>d.kind==='elements').length,1,'un rendu ordinaire ne trace que la nappe visible');

  f.draws.length=0;const pending=f.renderer.prewarm(camera,[],fx,{variants:[]});
  const warm=f.draws.slice(),shadow=warm.filter(d=>d.kind==='instanced'&&f.isShadow(d.target)),colour=warm.filter(d=>d.kind==='instanced'&&d.target===null);
  assert(warm.length>0&&warm.every(d=>d.scissor==='0,0,1,1'),'chaque tracé et chaque effacement du préchauffage passent sous le ciseau d\'un pixel');
  for(const b of lotBuffers)assert(colour.some(d=>d.buffer===b),'passe couleur : tampon '+b.id);
  for(const b of [section.tampon,section.tamponLoin,grass.tampon,grass.tamponLoin])assert(shadow.some(d=>d.buffer===b),'passe d\'ombre : tampon '+b.id);
  for(const b of [ground.tampon,ground.tamponLoin])assert(!shadow.some(d=>d.buffer===b),'un lot « ombre: false » reste hors de la passe d\'ombre');
  // Sous-ensembles d'indices de la prairie : les huit rangs, dans chaque passe, depuis le tampon proche.
  const geometry=f.S.geometry(),index=f.S.groundCoverGeometry(geometry,f.S.indexPrimitiveVertices(geometry).indices);
  const record=index.records.get('qa-cover-near'),fullRange=geometry.ranges['qa-cover-near'];
  const expected=[...record.ranges].filter(r=>r.count&&!(r.count===fullRange.count&&r.offset===fullRange.offset)).map(r=>r.count+'@'+r.offset).sort();
  assert(expected.length>=7,'au moins les rangs 1 à 7');
  for(const pass of [shadow,colour]){
    const seen=pass.filter(d=>d.buffer===grass.tampon&&d.instances===1).map(d=>d.count+'@'+d.offset).sort();
    assert.deepEqual(seen,expected);
    assert(pass.some(d=>d.buffer===grass.tampon&&d.count===fullRange.count&&d.offset===fullRange.offset&&d.instances===8),'prairie proche complète');
  }
  assert.equal(warm.filter(d=>d.kind==='elements').length,2,'chaque nappe, visible ou non');
  assert.equal(f.state.scissorOn,false,'ciseau rendu dans son état d\'origine (coupé)');
  const report=await pending;
  assert.equal(report.fallback,false);assert.equal(report.variants,1);assert.equal(report.draws,1);
  assert.equal(report.lots,6+4);assert.equal(report.subsets,expected.length*2);assert.equal(report.nappes,2);
  assert.equal(report.drawCalls,warm.filter(d=>d.kind!=='clear'&&d.kind!=='blit').length);
  f.renderer.dispose();
});

test('prewarm creates the targets of every reachable variant, retains them, and the race then creates nothing',async()=>{
  const f=fixture({window:{setTimeout,clearTimeout}});f.renderer.resize('high');f.renderer.setWorld([],[],{});
  f.renderer.setLots([{centre:[0,0,-20],rayon:4,objets:[box([0,0,-20])],loin:[box([0,0,-20])]}]);
  const fx={time:1,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:true,msaa:true,reflections:true};
  assert.equal(f.msaa().length,0);assert.equal(f.ssr().length,0);assert.equal(f.atlas().length,0);
  const report=await f.renderer.prewarm(camera,[],fx);
  // MSAA {0,1} × halo {0,1} × ombres {0,1} × reflets (avec halo seulement) : 4 + 8 combinaisons distinctes.
  assert.equal(report.variants,12);assert.equal(new Set(report.keys).size,12);assert.equal(report.keys.at(-1),'halo:1 msaa:1 ombres:2 reflets:1');
  assert(report.creations>0);assert.equal(f.renderer.stats.creations,0);assert.equal(f.renderer.retain(),true);
  assert.equal(f.msaa().length,2);assert.equal(f.ssr().length,1);assert.equal(f.atlas().length,1);assert.equal(f.atlas()[0].storage.width,4096);
  // Mémoire nominale : scène 8 o/px, halo 2 × quart, MSAA 4 × 8 o/px, reflets 8 o/px + moitié, atlas 4096² × 4 o.
  const w=640,h=360,quarter=160*90,half=320*180;
  assert.equal(report.bytes,w*h*8+2*quarter*4+w*h*8+half*4+w*h*32+4096*4096*4);
  const off={...fx,shadows:false,msaa:false,reflections:false};
  for(let i=0;i<130;i++)f.renderer.draw(camera,[],off);
  assert.equal(f.msaa().length,2);assert.equal(f.ssr().length,1);assert.equal(f.atlas().length,1);
  f.renderer.draw(camera,[],fx);assert.equal(f.renderer.stats.creations,0,'aucune création pendant la course');
  // retain(false) : la libération d'origine revient, 120 rendus sans usage après la bascule.
  assert.equal(f.renderer.retain(false),false);
  for(let i=0;i<119;i++)f.renderer.draw(camera,[],off);
  assert.equal(f.msaa().length,2);f.renderer.draw(camera,[],off);
  assert.equal(f.msaa().length,0);assert.equal(f.ssr().length,0);assert.equal(f.atlas().length,0);
  f.renderer.draw(camera,[],fx);
  assert.equal(f.renderer.stats.creations,3+5+2,'MSAA (3), reflets (5), atlas (2) recréés et comptés');
  f.renderer.resetStats();assert.equal(f.renderer.stats.creations,0);
  f.renderer.dispose();
});

function traceScene(f){
  const lights=[{p:[0,3,-12],power:8,range:20},{p:[11,3,-2],power:8,range:20}];
  f.renderer.resize('high');
  f.renderer.setWorld([box([0,0,-6]),box([3,0,-8]),box([11,0,-6]),box([12,0,-9]),box([-4,0,-5])],lights,null);
  f.renderer.setLots([{centre:[0,0,-15],rayon:4,objets:[box([0,0,-15])],loin:[box([0,0,-15])]}]);
}
const near1={pos:[0,3,-2],yaw:0,pitch:0,fov:60,far:200},near2={pos:[12,3,-2],yaw:0,pitch:0,fov:60,far:200};
const traceFx={time:1,adaptive:false,shadows:true,torch:true,bloom:true,msaa:true,reflections:true};
const cars=[box([0,.5,-4]),{...box([1,.5,-4]),shape:'sphere'}];
function traced(f,camera){f.state.trace=[];f.renderer.draw(camera,cars,traceFx);const t=f.state.trace;f.state.trace=null;return t;}

test('prewarm leaves the next draw identical to a draw without it (full GL trace) and restores the scissor',async()=>{
  const opts={window:{setTimeout,clearTimeout}},a=fixture(opts),b=fixture(opts),c=fixture(opts);
  for(const f of [a,b,c]){traceScene(f);f.renderer.draw(near1,cars,traceFx);f.gl.enable(f.gl.SCISSOR_TEST);f.gl.scissor(3,4,50,60);}
  const before=a.renderer.stats.drawCalls;
  // Préchauffage depuis une autre position : autre lampe d'ombre, autres sélections et caches.
  const report=await a.renderer.prewarm(near2,cars,traceFx);
  assert.equal(report.fallback,false);assert(report.draws>1);
  assert.equal(a.gl.isEnabled(a.gl.SCISSOR_TEST),true);assert.deepEqual(Array.from(a.gl.getParameter(a.gl.SCISSOR_BOX)),[3,4,50,60]);
  assert.equal(a.renderer.stats.drawCalls,before,'statistiques de la dernière image du jeu rendues');
  const withPrewarm=traced(a,near1),without=traced(b,near1);
  assert(without.length>100);assert.deepEqual(withPrewarm,without);
  // Témoin : un vrai rendu depuis la seconde position change bien l'image suivante (lampe retenue, caches).
  c.renderer.draw(near2,cars,traceFx);assert.notDeepEqual(traced(c,near1),without);
  for(const f of [a,b,c])f.renderer.dispose();
});

test('the GPU fence is polled on later frames without blocking; timeout, failure, absence and loss fall back honestly',async()=>{
  const setup=(status,window)=>{const f=fixture({status,window});f.renderer.resize(1);f.renderer.setWorld([],[],{});return f;};
  const fx={time:1,adaptive:false,shadows:false,bloom:false,msaa:false,reflections:false};
  const frames=[],timers=[];
  const manual={requestAnimationFrame:step=>{frames.push(step);return frames.length;},setTimeout:(step,ms)=>{timers.push({step,ms,live:true});return timers.length;},clearTimeout:id=>{if(timers[id-1])timers[id-1].live=false;}};
  // Barrière franchie au troisième relevé.
  let f=setup(n=>n<3?f.gl.TIMEOUT_EXPIRED:f.gl.ALREADY_SIGNALED,manual);let result=null;
  f.renderer.prewarm(camera,[],fx,{variants:[]}).then(r=>{result=r;});
  assert.equal(f.state.polls,0,'aucun relevé pendant la tâche qui pose la barrière');assert(f.state.flushes>0);assert.equal(f.state.syncs.length,1);
  assert.equal(timers.length,1);assert.equal(timers[0].ms,4000,'délai de repli par défaut');
  for(let i=0;i<3;i++){frames.shift()();await null;}
  assert.equal(f.state.polls,3);assert.equal(result?.fallback,false);assert.equal(f.state.finishes,0,'pas de gl.finish sur le chemin de la barrière');
  assert.equal(f.state.syncs[0].deleted,true);assert.equal(timers[0].live,false,'minuterie de repli annulée');f.renderer.dispose();
  // Délai dépassé : gl.finish, une seule fois.
  frames.length=timers.length=0;result=null;f=setup(()=>f.gl.TIMEOUT_EXPIRED,manual);
  f.renderer.prewarm(camera,[],fx,{variants:[],timeoutMs:60000}).then(r=>{result=r;});
  frames.shift()();await null;assert.equal(result,null);assert.equal(timers[0].ms,60000);
  timers[0].step();await null;assert.equal(result.fallback,'timeout');assert.equal(f.state.finishes,1);assert.equal(f.state.syncs[0].deleted,true);
  frames.shift()?.();await null;assert.equal(f.state.finishes,1,'un relevé tardif ne refait rien');f.renderer.dispose();
  // WAIT_FAILED.
  frames.length=timers.length=0;f=setup(()=>f.gl.WAIT_FAILED,manual);
  const failed=f.renderer.prewarm(camera,[],fx,{variants:[]});frames.shift()();
  assert.equal((await failed).fallback,'failed');assert.equal(f.state.finishes,1);f.renderer.dispose();
  // Ni requestAnimationFrame ni minuterie : gl.finish tout de suite.
  f=setup(undefined,{});const alone=await f.renderer.prewarm(camera,[],fx,{variants:[]});
  assert.equal(alone.fallback,'unsupported');assert.equal(f.state.finishes,1);assert.equal(f.state.polls,0);f.renderer.dispose();
  // Page cachée : relevés par minuterie de 16 ms, pas par image.
  frames.length=timers.length=0;f=setup(undefined,{...manual,document:{hidden:true}});
  const hidden=f.renderer.prewarm(camera,[],fx,{variants:[]});
  assert.equal(frames.length,0);assert.deepEqual(timers.map(t=>t.ms),[4000,16]);timers[1].step();
  assert.equal((await hidden).fallback,false);f.renderer.dispose();
  // Contexte perdu pendant l'attente : rien à finir.
  frames.length=timers.length=0;f=setup(()=>f.gl.TIMEOUT_EXPIRED,manual);
  const lost=f.renderer.prewarm(camera,[],fx,{variants:[]});f.lose();frames.shift()();
  assert.equal((await lost).fallback,'lost');assert.equal(f.state.finishes,0);
  assert.equal((await f.renderer.prewarm(camera,[],fx)).fallback,'lost','un contexte perdu répond sans rendre');
});

test('retain(true) keeps the optional targets past 120 unused renders; retain(false) restores the release',()=>{
  const f=fixture();f.renderer.resize('high');f.renderer.setWorld([],[],{});
  const on={time:1,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:true,msaa:true,reflections:true},off={...on,shadows:false,msaa:false,reflections:false};
  assert.equal(f.renderer.retain(),false,'comportement d\'origine par défaut');
  f.renderer.draw(camera,[],on);assert.equal(f.msaa().length,2);
  for(let i=0;i<120;i++)f.renderer.draw(camera,[],off);
  assert.equal(f.msaa().length,0,'sans retain : libération après 120 rendus');assert.equal(f.ssr().length,0);assert.equal(f.atlas().length,0);
  f.renderer.draw(camera,[],on);assert.equal(f.renderer.retain(true),true);
  for(let i=0;i<200;i++)f.renderer.draw(camera,[],off);
  assert.equal(f.msaa().length,2);assert.equal(f.ssr().length,1);assert.equal(f.atlas().length,1);
  f.renderer.retain(false);for(let i=0;i<119;i++)f.renderer.draw(camera,[],off);
  assert.equal(f.msaa().length,2,'compteurs repartis de zéro');f.renderer.draw(camera,[],off);assert.equal(f.msaa().length,0);
  f.renderer.dispose();
});

const SPIES=`(()=>{globalThis.__keys=0;globalThis.__frozenFilters=0;
  const get=Map.prototype.get;Map.prototype.get=function(k){if(typeof k==='string'&&/^-?\\d+,-?\\d+$/.test(k))globalThis.__keys++;return get.call(this,k);};
  const filter=Array.prototype.filter;Array.prototype.filter=function(...a){if(this.length===0&&Object.isFrozen(this))globalThis.__frozenFilters++;return filter.apply(this,a);};})();`;

test('an empty spatial index builds no cell key and no caster array in the query, the view selection or the shadow passes',()=>{
  const fx={time:1,adaptive:false,shadows:true,sunOnly:false,torch:true,bloom:false,msaa:false,reflections:false};
  const lamp=[{p:[0,3,-5],power:8,range:20}],path=[[0,1.6,0],[0,1.6,-.2],[30,1.6,-40],[30,1.6,-40.1]];
  const run=world=>{const f=fixture({spies:SPIES});f.renderer.resize(1);f.renderer.setWorld(world,lamp,{});
    f.context.__keys=f.context.__frozenFilters=0;
    for(const pos of path)f.renderer.draw({...camera,pos},[],fx);
    const result={keys:f.context.__keys,filters:f.context.__frozenFilters,rebuilds:f.renderer.stats.cache.viewRebuilds,frames:f.renderer.stats.cache.viewFrames};f.renderer.dispose();return result;};
  const empty=run([]),full=run([box([0,0,-6]),box([30,0,-46])]);
  assert.equal(empty.keys,0,'aucune clé de cellule construite');assert.equal(empty.filters,0,'aucun filtrage d\'une sélection vide');
  assert(full.keys>0,'témoin : un index peuplé construit ses clés');
  // Même garde de vue (réutilisée à l'arrêt, reconstruite au-delà de la marge) avec ou sans objets.
  assert.equal(empty.frames,4);assert.equal(empty.rebuilds,full.rebuilds);assert.equal(empty.rebuilds,2);
  const S=fixture().S,index=S.spatialIndex([]),first=index.query([0,0,0],[100,50,20]),out=[1,2];
  assert(Object.isFrozen(first));assert.equal(index.query([5,0,5],[10,10,10]),first,'même résultat partagé, aucun tableau');
  assert.equal(index.query([0,0,0],[100,50,20],out),out);assert.equal(out.length,0);
});

test('a lot flagged ombre:false is skipped in the sun pass only',()=>{
  const f=fixture();f.renderer.resize(1);f.renderer.setWorld([],[],{});
  const cast={centre:[0,0,-10],rayon:2,objets:[box([0,0,-10])],loin:[box([0,0,-10])]},flat={centre:[2,0,-10],rayon:2,ombre:false,objets:[box([2,0,-10],[2,.01,2])]};
  f.renderer.setLots([cast,flat]);f.draws.length=0;
  f.renderer.draw(camera,[],{time:1,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:false,msaa:false,reflections:false});
  const shadow=f.draws.filter(d=>d.kind==='instanced'&&f.isShadow(d.target)),colour=f.draws.filter(d=>d.kind==='instanced'&&d.target===null);
  assert(shadow.some(d=>d.buffer===cast.tampon));assert(colour.some(d=>d.buffer===cast.tampon));
  assert(!shadow.some(d=>d.buffer===flat.tampon),'aucune ombre du soleil');assert(colour.some(d=>d.buffer===flat.tampon),'toujours tracé en couleur');
  assert.equal(f.renderer.stats.lotsVisibles,2);f.renderer.dispose();
});

test('stats.creations counts every GL object made inside draw, nothing else; prewarm and resetStats reset it',async()=>{
  const f=fixture({window:{setTimeout,clearTimeout}});f.renderer.resize('high');f.renderer.setWorld([],[],{});
  assert.equal(f.renderer.stats.creations,0,'la création du moteur ne compte pas');
  const fx={time:1,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:true,msaa:true,reflections:true};
  const objects=()=>f.live.size;let count=objects();
  f.renderer.draw(camera,[],fx);
  // Cibles de scène et de halo, MSAA, reflets, atlas : chaque objet GL créé pendant draw est compté.
  // resize('high') a déjà créé scène et halo hors de draw : restent MSAA (3), reflets (5) et atlas (2).
  assert.equal(f.renderer.stats.creations,objects()-count);assert.equal(f.renderer.stats.creations,3+5+2);
  const first=f.renderer.stats.creations;f.renderer.draw(camera,[],fx);assert.equal(f.renderer.stats.creations,first,'cumul, sans doublon');
  f.renderer.setLots([{centre:[0,0,-20],rayon:4,objets:[box([0,0,-20])]}]);assert.equal(f.renderer.stats.creations,first,'setLots hors de draw');
  await f.renderer.prewarm(camera,[],fx);assert.equal(f.renderer.stats.creations,0,'remis à zéro par le préchauffage');
  f.renderer.draw(camera,[box([0,.5,-4])],fx);assert.equal(f.renderer.stats.creations,0);
  f.renderer.setNappes([nappe(-10)]);count=objects();f.renderer.draw(camera,[box([0,.5,-4])],{...fx,instances:{values:new Float32Array(16),groups:[{name:'box',offset:0,count:1}]}});
  assert.equal(f.renderer.stats.creations,objects()-count,'tampon de foule créé au premier usage : compté');assert.equal(f.renderer.stats.creations,1);
  f.renderer.resetStats();assert.equal(f.renderer.stats.creations,0);f.renderer.dispose();
});

test('initialize submits every compile and link before the first status read and compiles each shared shader once',()=>{
  const f=fixture();
  const compiles=f.order.filter(x=>x.startsWith('compile:')).length,links=f.order.filter(x=>x.startsWith('link:')).length;
  // 0.3.37 : FX_VERT (anneaux, grain borné, brouillard par instance) n'est plus VERT et se compile à part.
  assert.equal(links,6);assert.equal(compiles,9,'VERT (monde, profondeur), FX_VERT et POST_VERT (reflets, halo, ciel) compilés une fois');
  const lastLink=f.order.findLastIndex(x=>x.startsWith('link:')),firstStatus=f.order.findIndex(x=>x.includes('status'));
  assert(firstStatus>lastLink,'aucun statut lu avant le dernier lien');
  assert.equal(f.resources('Shader').length,0,'shaders détachés et libérés');assert.equal(f.resources('Program').length,6);f.renderer.dispose();
  // Échecs : même message et même ordre que link (compilation du sommet, puis du fragment, puis lien) ; rien ne fuit.
  const link=fixture({failLink:()=>true,expectError:true});
  assert.equal(link.error?.message,'Initialisation 3D : erreur de lien');
  const compile=fixture({failLink:()=>true,failShader:h=>h.code?.includes('gl_Position'),expectError:true});
  assert.equal(compile.error?.message,'Compilation 3D : erreur de compilation');
  for(const failed of [link,compile]){assert.equal(failed.resources('Program').length,0);assert.equal(failed.resources('Shader').length,0);}
});

test('per-frame instance streams send their useful bytes with the store, never clear a capacity, and count only growth past the largest size',async()=>{
  const f=fixture({window:{setTimeout,clearTimeout}});f.renderer.resize(1);f.renderer.setWorld([],[],{});
  const fx={time:1,adaptive:false,shadows:false,bloom:false,msaa:false,reflections:false};
  const many=n=>Array.from({length:n},(_,i)=>box([i*.01,.5,-6]));
  f.renderer.draw(camera,many(10),fx);f.renderer.resetStats();
  const dynamicUploads=()=>f.uploads.filter(u=>u.method==='bufferData'&&u.partial);
  f.uploads.length=0;
  for(const n of [10,200,10,256])f.renderer.draw(camera,many(n),fx);
  assert.equal(f.renderer.stats.creations,0,'256 instances tiennent dans les 16 Kio déjà envoyés');
  // Orphelinage à la taille utile, données comprises : ni stockage vide à effacer, ni second envoi.
  assert.deepEqual(dynamicUploads().map(u=>u.bytes),[640,12800,640,16384],'seuls les octets utiles partent');
  assert(!f.uploads.some(u=>u.method==='bufferData'&&u.sized),'aucun stockage vide re-spécifié à la capacité');
  assert.equal(f.uploads.filter(u=>u.method==='bufferSubData').length,0,'aucun second envoi');
  f.uploads.length=0;f.renderer.draw(camera,many(300),fx);f.renderer.draw(camera,many(300),fx);
  assert.equal(f.renderer.stats.creations,1,'un seul agrandissement au-delà de la plus grande taille');assert.deepEqual(dynamicUploads().map(u=>u.bytes),[19200,19200]);
  // Habitacle et effets : leurs propres flux.
  const cockpit=many(3).map(m=>({...m,overlay:true})),sparks=many(4).map(m=>({...m,shape:'sphere',fx:true,alpha:.5}));
  f.renderer.resetStats();f.renderer.draw(camera,[...cockpit,...sparks],fx);assert.equal(f.renderer.stats.creations,2);
  f.renderer.draw(camera,[...cockpit,...sparks],fx);assert.equal(f.renderer.stats.creations,2,'aucun agrandissement d\'une image à l\'autre');
  // Réserve déclarée au préchauffage : la course qui monte à 1 000 objets ne crée rien.
  f.uploads.length=0;await f.renderer.prewarm(camera,[],fx,{variants:[],reserve:{dynamic:1000,overlay:10,effects:10}});
  assert(!f.uploads.some(u=>u.method==='bufferData'&&u.sized),'la réserve relève la taille retenue sans appel GL');
  f.uploads.length=0;f.renderer.draw(camera,many(1000),fx);assert.equal(f.renderer.stats.creations,0);
  assert.deepEqual(dynamicUploads().map(u=>u.bytes),[64000]);f.renderer.dispose();
});

test('the full sweep runs once per target (pass, format, samples); later variants of a target trace one lot, one subset and one nappe',async()=>{
  let shapes;const f=fixture({register:r=>{shapes=groundCoverFixture(r);},window:{setTimeout,clearTimeout}});
  f.renderer.resize('high');f.renderer.setWorld([],[],{});
  const near=Array.from({length:8},()=>({...shapes.mesh(0),p:[0,.18,500]})),far=near.map(o=>({...o,shape:'qa-cover-far'}));
  const lots=[0,1,2].map(i=>({centre:[i*8,0,500],rayon:4,bascule:60,objets:[box([i*8,0,500])],loin:[box([i*8,0,500])]}));
  const grass={centre:[0,.18,500],rayon:2,bascule:60,lodReferenceFov:60,lodReferenceHeight:1080,groundCover:true,objets:near,loin:far};
  f.renderer.setNappes([nappe(-20),nappe(300),nappe(600)]);f.renderer.setLots([...lots,grass]);
  const fx={time:1,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:true,msaa:true,reflections:true,groundCover:{density:[10,30,.125],distance:[65,110]}};
  f.draws.length=0;const report=await f.renderer.prewarm(camera,[],fx);
  assert.equal(report.variants,12);
  // Quatre cibles : atlas du soleil (6 variantes avec ombres), écran (2), scène du halo (4), MSAA 4× (6).
  // Chacune est balayée en entier une fois ; les 14 autres passes tracent le premier lot, un rang et une nappe.
  const instanced=f.draws.filter(d=>d.kind==='instanced'),on=b=>instanced.filter(d=>d.buffer===b).length;
  for(const l of [lots[1],lots[2]])for(const b of [l.tampon,l.tamponLoin])assert.equal(on(b),4,'tampon '+b.id+' : un tracé par cible');
  assert.equal(on(lots[0].tamponLoin),4);assert.equal(on(lots[0].tampon),12+6,'le premier lot, dans chaque passe');
  assert.equal(on(grass.tamponLoin),4);
  const geometry=f.S.geometry(),index=f.S.groundCoverGeometry(geometry,f.S.indexPrimitiveVertices(geometry).indices);
  const record=index.records.get('qa-cover-near'),full=geometry.ranges['qa-cover-near'];
  const ranks=[...record.ranges].filter(r=>r.count&&!(r.count===full.count&&r.offset===full.offset)).length;
  assert.equal(report.subsets,ranks*4+14);assert.equal(report.lots,4*8+14);
  assert.equal(report.nappes,3*3+9,'trois nappes par cible de couleur balayée, une ensuite');
  assert.equal(f.draws.filter(d=>d.kind==='elements').length,report.nappes);
  assert.equal(f.atlas().length,1);assert.equal(f.msaa().length,2);f.renderer.dispose();
});

test('default variants switch features off, never on: a light profile creates and retains neither atlas, MSAA nor reflections',async()=>{
  const f=fixture({window:{setTimeout,clearTimeout}});f.renderer.resize('low');f.renderer.setWorld([],[],{});
  f.renderer.setLots([{centre:[0,0,-20],rayon:4,objets:[box([0,0,-20])],loin:[box([0,0,-20])]}]);
  const light={time:1,adaptive:false,shadows:false,sunOnly:true,torch:false,bloom:false,msaa:false,reflections:false};
  const report=await f.renderer.prewarm(camera,[],light);
  assert.equal(report.variants,1,'seule la variante du jeu');assert.deepEqual([...report.keys],['halo:0 msaa:0 ombres:0 reflets:0']);
  assert.equal(f.msaa().length,0);assert.equal(f.ssr().length,0);assert.equal(f.atlas().length,0);
  // Un jeu qui allume les ombres en cours de partie le déclare : l'atlas naît alors au préchauffage.
  const declared=await f.renderer.prewarm(camera,[],light,{variants:[{shadows:true}]});
  assert.equal(declared.variants,2);assert.equal(f.atlas().length,1);assert.equal(f.msaa().length,0);
  // Qualité haute, halo et ombres du jeu, sans MSAA ni reflets : chaque fonction varie entre la sienne et « coupé ».
  f.renderer.resize('high');
  const report2=await f.renderer.prewarm(camera,[],{...light,shadows:true,bloom:true});
  assert.deepEqual([...report2.keys],['halo:0 msaa:0 ombres:0 reflets:0','halo:0 msaa:0 ombres:2 reflets:0','halo:1 msaa:0 ombres:0 reflets:0','halo:1 msaa:0 ombres:2 reflets:0']);
  assert.equal(f.msaa().length,0,'aucun MSAA pour un jeu qui le coupe');assert.equal(f.ssr().length,0);f.renderer.dispose();
});

test('prewarm advances none of the game clocks: governor, local wind, motion tracking, view cache and GPU profiler',async()=>{
  const spies=`globalThis.__prof={start:0,begin:0,end:0};window.FGPUProfile={create:()=>({stats:{},configure(){},dispose(){},
    start(){__prof.start++;},begin(){__prof.begin++;return true;},end(){__prof.end++;}})};`;
  const opts={spies,window:{setTimeout,clearTimeout}},a=fixture(opts),b=fixture(opts);
  const wind=t=>[{id:'v1',p:[Math.sin(t)*4,0,-8],velocity:[12,0,-3]},{id:'v2',p:[2,0,-14],velocity:[-6,0,9]}];
  const fx=(i,frameMs)=>({...traceFx,adaptive:true,frameMs,time:1+i/60,windSources:wind(i/60)});
  for(const f of [a,b]){traceScene(f);f.renderer.resize('auto');assert(f.renderer.profile(true));}
  const step=(f,i)=>{f.renderer.draw({...near1,pos:[i*.05,3,-2-i*.1],yaw:i*.01},cars,fx(i,40));
    const s=f.renderer.stats,c=s.cache;return [s.renderScale,c.viewFrames,c.viewRebuilds,c.marginDistance,c.marginAngle,s.windUpdates,s.windSources];};
  const seqA=[],seqB=[];
  for(let i=0;i<40;i++){seqA.push(step(a,i));seqB.push(step(b,i));}
  // Préchauffage ailleurs, plus tard, avec un autre vent et une image rapide : rien de tout cela ne doit compter.
  const before={...a.context.__prof};
  await a.renderer.prewarm({...near2,pos:[60,3,-40],yaw:2},cars,{...fx(500,5),windSources:wind(9)});
  assert.deepEqual({...a.context.__prof},before,'chronomètre GPU muet pendant le préchauffage');
  for(let i=40;i<80;i++){seqA.push(step(a,i));seqB.push(step(b,i));}
  assert.deepEqual(seqA,seqB);assert.deepEqual({...a.context.__prof},{...b.context.__prof});
  assert(seqB.at(-1)[0]<1,'témoin : le gouverneur a baissé la résolution');assert(seqB.at(-1)[2]>0,'témoin : la vue a été reconstruite');
  // Le gouverneur a recréé des cibles après le préchauffage (dont la barrière a pris un numéro) : les poignées sont
  // comparées dans leur ordre d'apparition.
  const trace=f=>{f.state.trace=[];f.renderer.draw({...near1,pos:[4,3,-10]},cars,fx(80,40));const t=f.state.trace;f.state.trace=null;
    const ids=new Map();return JSON.stringify(t).replace(/([A-Za-z]+)#(\d+)/g,m=>{if(!ids.has(m))ids.set(m,ids.size);return 'H'+ids.get(m);});};
  assert.equal(trace(a),trace(b));
  for(const f of [a,b])f.renderer.dispose();
});

test('a frame without shadows right after prewarm sends the same shadow matrices as without it',async()=>{
  const opts={window:{setTimeout,clearTimeout}},a=fixture(opts),b=fixture(opts);
  for(const f of [a,b]){traceScene(f);f.renderer.draw(near1,cars,traceFx);}
  await a.renderer.prewarm(near2,cars,traceFx);
  const off={...traceFx,shadows:false},trace=f=>{f.state.trace=[];f.renderer.draw(near1,cars,off);const t=f.state.trace;f.state.trace=null;return t;};
  assert.deepEqual(trace(a),trace(b));
  for(const f of [a,b])f.renderer.dispose();
});

test('prewarm hands back the light plan of actorFilter and the lamp caster selections: the next draw reuses them as without it',async()=>{
  // Coût observé, pas l'image (une sélection recalculée est la même) : clés de cellules de l'index et tris de lampes.
  const spies=SPIES+`(()=>{globalThis.__sorts=0;const sort=Array.prototype.sort;Array.prototype.sort=function(...a){globalThis.__sorts++;return sort.apply(this,a);};})();`;
  const opts={spies,window:{setTimeout,clearTimeout}},a=fixture(opts),b=fixture(opts);
  for(const f of [a,b]){traceScene(f);f.renderer.draw(near1,cars,traceFx);f.renderer.actorFilter(near1,traceFx);}
  await a.renderer.prewarm(near2,cars,traceFx);
  // Les lampes viennent du test : leurs tableaux dérivés (map, puis sort) sont de ce domaine-ci, pas de celui du moteur.
  const cost=f=>{f.context.__keys=f.context.__sorts=0;let sorts=0;const sort=Array.prototype.sort;
    Array.prototype.sort=function(...x){sorts++;return sort.apply(this,x);};
    try{f.renderer.draw(near1,cars,traceFx);}finally{Array.prototype.sort=sort;}return [f.context.__keys,f.context.__sorts+sorts];};
  const withPrewarm=cost(a),without=cost(b);assert.deepEqual(withPrewarm,without);
  // Témoin : sans plan ni projecteurs retenus, le même rendu trie les lampes et interroge l'index.
  const c=fixture(opts);traceScene(c);c.renderer.draw(near2,cars,traceFx);const cold=cost(c);
  assert(cold[0]>without[0]&&cold[1]>without[1],'témoin : '+cold+' contre '+without);
  for(const f of [a,b,c])f.renderer.dispose();
});

test('prewarm fallbacks: a context lost while rendering reports lost, a throwing option rejects and restores retention, early exits reset creations',async()=>{
  const opts={window:{setTimeout,clearTimeout}},fx={time:1,adaptive:false,shadows:false,bloom:false,msaa:false,reflections:false};
  // Contexte perdu entre deux rendus du préchauffage : fenceSync rendrait null, le repli doit dire 'lost'.
  let f=fixture(opts);f.renderer.resize(1);f.renderer.setWorld([],[],{});
  const report=await f.renderer.prewarm(camera,[],fx,{variants:[{get torch(){f.lose();return false;}}]});
  assert.equal(report.fallback,'lost');assert.equal(f.state.finishes,0);f.renderer.dispose();
  // Repli sans rendu : stats.creations repart de zéro.
  f=fixture(opts);f.renderer.resize('high');f.renderer.setWorld([],[],{});
  f.renderer.draw(camera,[],{...fx,shadows:true,sunOnly:true,bloom:true,msaa:true,reflections:true});assert(f.renderer.stats.creations>0);
  f.lose();const lost=await f.renderer.prewarm(camera,[],fx);assert.equal(lost.fallback,'lost');assert.equal(f.renderer.stats.creations,0);f.renderer.dispose();
  // Option qui lève : la promesse est rejetée (pas d'exception synchrone), rétention et ciseau rendus.
  f=fixture(opts);f.renderer.resize(1);f.renderer.setWorld([],[],{});
  const pending=f.renderer.prewarm(camera,[],fx,{get allShapes(){throw new Error('option invalide');}});
  await assert.rejects(pending,/option invalide/);
  assert.equal(f.renderer.retain(),false,'rétention d\'avant l\'appel');assert.equal(f.state.scissorOn,false);
  assert.equal((await f.renderer.prewarm(camera,[],fx,{variants:[]})).fallback,false,'le moteur reste utilisable');f.renderer.dispose();
});

test('the software renderer exposes the same signatures with immediate answers',async()=>{
  const context=vm.createContext({window:{devicePixelRatio:1}});vm.runInContext(source,context);
  const canvas={width:64,height:36,clientWidth:64,clientHeight:36,getContext:type=>type==='2d'?new Proxy({},{get:()=>()=>({addColorStop(){}})}):null,addEventListener(){},removeEventListener(){}};
  const renderer=context.FRender.create(canvas,{});
  assert.equal(renderer.stats.backend,'canvas2d');assert.equal(renderer.stats.creations,0);
  const report=await renderer.prewarm(camera,[],{});assert.equal(report.fallback,'unsupported');assert.equal(report.draws,0);
  assert.equal(renderer.retain(true),true);assert.equal(renderer.retain(),true);assert.equal(renderer.resetStats().creations,0);
});

// ---- WebGPU : mêmes signatures, sur une frontière inerte (aucun shader exécuté). ----
async function gpuFixture(options={}){
  const draws=[],noop=()=>{};let scissors=0;
  const handle=descriptor=>({...descriptor,destroy:noop});
  const texture=descriptor=>({...handle(descriptor),createView:()=>({})});
  const pass=descriptor=>{let label='',instances=null;return {
    setPipeline:noop,setViewport:noop,setScissorRect:()=>{scissors++;},setIndexBuffer:noop,draw:noop,end:noop,
    setVertexBuffer(slot,buffer,offset,size){if(slot===1)instances={buffer,offset,size};},
    drawIndexed(count,n,offset){draws.push({pass:descriptor.label,label,count,n,offset,buffer:instances?.buffer});},
    setBindGroup(index,group){label=group.label;}};};
  let created=0;
  const device={lost:new Promise(()=>{}),addEventListener:noop,destroy:noop,pushErrorScope:noop,popErrorScope:async()=>null,
    createBuffer:d=>{created++;return {...handle(d),data:new ArrayBuffer(d.size)};},createTexture:d=>{created++;return texture(d);},
    createSampler:handle,createBindGroupLayout:handle,createPipelineLayout:handle,createBindGroup:handle,
    createRenderPipeline:d=>{created++;return {...handle(d),getBindGroupLayout:()=>({})};},
    createShaderModule:d=>({...handle(d),getCompilationInfo:async()=>({messages:[]})}),
    createCommandEncoder:()=>({beginRenderPass:pass,finish:()=>({}),copyTextureToTexture:noop}),
    queue:{submit:noop,writeTexture:noop,writeBuffer:noop,...(options.noWait?{}:{onSubmittedWorkDone:()=>Promise.resolve()})}};
  const adapter={features:new Set(),requestDevice:async()=>device};
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,getContext:()=>({configure:noop,unconfigure:noop,getCurrentTexture:()=>texture({})})};
  const context=vm.createContext({devicePixelRatio:1,setTimeout,clearTimeout,navigator:{gpu:{requestAdapter:async()=>adapter,getPreferredCanvasFormat:()=>'bgra8unorm'}},
    GPUBufferUsage:{COPY_DST:1,VERTEX:2,INDEX:4,UNIFORM:8},GPUTextureUsage:{RENDER_ATTACHMENT:1,TEXTURE_BINDING:2,COPY_SRC:4,COPY_DST:8},GPUShaderStage:{VERTEX:1,FRAGMENT:2}});
  for(const file of ['renderer.js','webgpu-shaders.js','webgpu-renderer.js'])vm.runInContext(readFileSync(new URL('../../src/ferro/'+file,import.meta.url),'utf8'),context);
  const renderer=await context.FRenderWebGPU.create(canvas,{msaa:0,reflections:false});renderer.resize('high');
  return {renderer,draws,get scissors(){return scissors;},get created(){return created;}};
}

test('WebGPU prewarm traces every lot near and far, skips ombre:false lots in the sun pass and waits for the queue',async()=>{
  const f=await gpuFixture();f.renderer.setWorld([],[],{});
  const cast={centre:[0,0,500],rayon:4,objets:[box([0,0,500])],loin:[box([0,0,500])]},flat={centre:[4,0,500],rayon:4,ombre:false,objets:[box([4,0,500])],loin:[box([4,0,500])]};
  f.renderer.setLots([cast,flat]);
  const fx={time:1,adaptive:false,shadows:true,sunOnly:true,torch:false,bloom:false};
  f.draws.length=0;f.renderer.draw(camera,[],fx);assert.equal(f.draws.filter(d=>d.label==='world:main').length,0,'lots hors champ éliminés en jeu');
  f.draws.length=0;const scissors=f.scissors,report=await f.renderer.prewarm(camera,[],fx,{variants:[]});
  assert.equal(report.fallback,false);assert.equal(report.lots,4+2);assert(f.scissors>scissors,'ciseau d\'un pixel posé sur chaque passe');
  const sizes=label=>f.draws.filter(d=>d.label===label).length;
  // Passe du soleil : proche et lointain du seul lot qui projette une ombre, plus la pièce témoin opaque.
  assert.equal(sizes('depth:sun'),2+1,'le lot « ombre: false » reste hors de la passe du soleil');
  assert.equal(sizes('world:main'),4+1,'proche et lointain de chaque lot en couleur, plus la pièce témoin');
  assert.equal(f.renderer.stats.creations,0);assert.equal(f.renderer.retain(),true);
  const before=f.created;f.renderer.draw(camera,[],fx);assert.equal(f.renderer.stats.creations,f.created-before);assert.equal(f.renderer.stats.creations,0,'rien de neuf en course');
  // Rendu ordinaire, lots devant la caméra et dans le volume du soleil : le lot « ombre: false » n'y projette rien.
  f.renderer.setLots([{...cast,centre:[0,0,-10],objets:[box([0,0,-10])],loin:null},{...flat,centre:[2,0,-10],objets:[box([2,0,-10])],loin:null}]);
  f.draws.length=0;f.renderer.draw(camera,[],fx);assert.equal(sizes('depth:sun'),1);assert.equal(sizes('world:main'),2);
  f.renderer.resetStats();f.renderer.dispose();
  const g=await gpuFixture({noWait:true});g.renderer.setWorld([],[],{});
  assert.equal((await g.renderer.prewarm(camera,[],fx,{variants:[]})).fallback,'unsupported');g.renderer.dispose();
});

test('WebGPU default variants switch features off, never on',async()=>{
  const f=await gpuFixture();f.renderer.setWorld([],[],{});
  const light={time:1,adaptive:false,shadows:false,sunOnly:true,torch:false,bloom:false,msaa:false,reflections:false};
  const report=await f.renderer.prewarm(camera,[],light);
  assert.equal(report.variants,1);assert.deepEqual([...report.keys],['halo:0 msaa:0 ombres:0 reflets:0']);
  assert.equal((await f.renderer.prewarm(camera,[],{...light,bloom:true,shadows:true})).variants,4,'halo × ombres du jeu, chacun coupé ou non');
  f.renderer.dispose();
});

test('WebGL2 : précharger une fenêtre laisse le décor courant intact, puis active les mêmes tampons et la même géométrie',()=>{
  const f=fixture(),r=f.renderer,env={outdoorZones:[{x:0,z:-26,w:30,d:20}]};
  const ancien={centre:[0,0,-12],rayon:4,objets:[box([0,0,-12])]};
  r.setWorld([],[],env);r.setLots([ancien]);r.setNappes([nappe(-12)]);
  const actif=ancien.tampon, avant=f.live.size;
  const lots=[null,{centre:[0,0,-26],rayon:6,objets:[box([0,0,-26])],loin:[box([1,0,-26])]}];
  const terrain=[nappe(-20),null,nappe(-25),nappe(-35)];
  terrain[2].sommets[6]=.4; // section longue entre deux nappes compactes
  const h=r.preparerLotsEnAttente(lots,env),n=r.preparerNappesEnAttente(terrain);
  for(const i of [-1,.5,20,null]){assert.equal(h.preparer(i),false);assert.equal(n.preparer(i),false);}
  assert.equal(n.preparer(1),false);assert.equal(h.preparer(0),false);
  assert(h.preparer(1));assert(!h.preparer(1)); assert(n.preparer(3));assert(n.preparer(0));assert(!n.preparer(3));
  assert.equal(lots[1].tampon,undefined);assert.equal(terrain[0].debut,undefined);
  assert.equal(ancien.tampon,actif);assert(f.live.has(actif.id));
  f.draws.length=0;r.draw(camera,[],{shadows:false});assert(f.draws.some(d=>d.buffer===actif));
  const uploads=f.uploads.length;
  r.setNappes(terrain,{staticBounds:true,preparation:n});r.setLots(lots,{staticBounds:true,progressif:true,preparation:h});
  assert.equal(f.uploads.length-uploads,2,'seule la nappe longue manquante envoie encore sommets et indices');
  assert.equal(f.live.has(actif.id),false);assert.equal(r.preparerLot(1),false);
  assert.equal(r.stats.nappeTriangles,6);assert.deepEqual(terrain.filter(Boolean).map(x=>[x.debut,x.compte]),[[0,6],[24,6],[48,6]]);
  const maintenant=lots[1].tampon;
  h.liberer();n.liberer();assert(!h.preparer(1));assert(!n.preparer(0));assert(f.live.has(maintenant.id));
  f.draws.length=0;r.draw(camera,[],{shadows:false});assert(f.draws.some(d=>d.buffer===maintenant));
  const actifs=f.live.size;
  const abandon=r.preparerLotsEnAttente(lots,env),sol=r.preparerNappesEnAttente(terrain);
  abandon.preparer(1);sol.preparer(2);assert(f.live.size>actifs);
  abandon.liberer();sol.liberer();abandon.liberer();sol.liberer();assert.equal(f.live.size,actifs);
  assert(avant>0);r.dispose();
});

test('WebGL2 : les poignées en attente appartiennent à leur moteur, à la liste et à la génération du contexte',()=>{
  const a=fixture(),b=fixture(),liste=[{centre:[0,0,-16],rayon:5,objets:[box([0,0,-16])]}],nappes=[nappe(-16)];
  const h=a.renderer.preparerLotsEnAttente(liste),n=a.renderer.preparerNappesEnAttente(nappes);
  h.preparer(0);n.preparer(0);
  b.renderer.setLots(liste,{progressif:true,preparation:h});assert(b.renderer.preparerLot(0),'le moteur B charge ses propres instances');
  const nAvant=b.uploads.length;b.renderer.setNappes(nappes,{preparation:n});assert.equal(b.uploads.length-nAvant,2);
  a.lose();assert(!h.preparer(0));assert(!n.preparer(0));n.liberer();h.liberer();
  a.listeners.get('webglcontextrestored')();assert(!h.preparer(0));assert(!n.preparer(0));
  const vide=a.renderer.preparerNappesEnAttente([]);vide.liberer();assert(!vide.preparer(0));
  b.renderer.dispose();a.renderer.dispose();
});

test('WebGPU reuses a sun-only atlas with its original projection and invalidates it on cuts and scene changes',async()=>{
  const {renderer:r,draws}=await gpuFixture();
  const scene={sunDirection:[0,1,0]},sun={center:[0,0,-12],extent:80,depth:160};
  const cam={...camera,sun};
  const fx={time:1,adaptive:false,sunOnly:true,shadows:true,bloom:false,sunShadowInterval:.048};
  const lots=[{centre:[0,0,-12],rayon:4,objets:[box([0,0,-12])]}];
  function frame(t,reused){
    fx.time=t;draws.length=0;r.draw(cam,[],fx);
    assert.equal(r.stats.sunShadowReused,reused);
    assert.equal(draws.some(d=>d.label==='depth:sun'),!reused&&fx.shadows);
    assert(draws.some(d=>d.label==='world:main'));
  }
  r.setWorld([],[],scene);r.setLots(lots);
  frame(1,false);frame(1.016,true);frame(1.049,false);
  sun.center[0]=4;frame(1.065,false);
  r.setLots(lots);frame(1.081,false);frame(1.097,true);
  r.setEnvironment({sunDirection:[.1,.99,0]});frame(1.113,false);
  fx.shadows=false;frame(1.129,false);fx.shadows=true;frame(1.145,false);
  frame(.9,false);fx.sunShadowInterval=0;frame(.916,false);
  r.dispose();
});

const cameraLotBlend = { pos: [0, 1.6, 0], yaw: 0, pitch: 0, fov: 60, far: 900 };
const optionsLotBlend = { time: 1, adaptive: false, shadows: false, torch: false, bloom: false, msaa: false, reflections: false };
function objet(z) { return { shape: 'box', p: [0, .5, -z], r: [0, 0, 0], s: [1, 1, 1] }; }
function relever(z) {
  const f = fixture({ window: { setTimeout, clearTimeout } });
  f.renderer.setWorld([], [], {});
  f.renderer.setLots([{ centre: [0, .5, -z], rayon: 6, objets: [objet(z)], loin: [objet(z)], lodBlend: true }]);
  f.uniforms.length = 0; f.draws.length = 0;
  f.renderer.draw(cameraLotBlend, [], optionsLotBlend);
  const vals = f.uniforms;
  const negLoc = vals.filter(u => u.v < 0).map(u => u.loc);
  const loc = negLoc[0];
  const pos = loc === undefined ? [] : vals.filter(u => u.loc === loc && u.v > 0).map(u => u.v);
  const neg = vals.filter(u => u.v < 0).map(u => u.v);
  return { vals: vals.map(u => u.v), locs: vals.map(u => u.loc), loc, pos, neg };
}
test('dans la bande : les deux tampons dessinés, uLotBlend +step/10 puis -step/10, retour à 0', () => {
  let vuPaire = false;
  for (const z of [30, 60, 90, 120, 160, 220, 300]) {
    const r = relever(z);
    if (r.pos.length && r.neg.length) {
      vuPaire = true;
      const iNeg = r.vals.lastIndexOf(r.neg[r.neg.length - 1]);
      assert.ok(r.vals.slice(iNeg + 1).includes(0), 'retour à 0 après le tampon lointain');
      break;
    }
  }
  assert.ok(vuPaire, 'au moins une distance dans la bande dessine les deux tampons');
});
test('hors bande : un seul modèle, aucun uniforme positif ni négatif', () => {
  const r = relever(700);
  assert.equal(r.pos.length, 0, 'pas de variante proche marquée hors bande');
  assert.equal(r.neg.length, 0, 'pas de variante lointaine marquée hors bande');
});
