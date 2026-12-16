/* FERRO native WebGPU backend. Shared procedural geometry, independent GPU resources.
 * The WebGL2 renderer remains the fallback; this file never obtains a GL context. */
(function(G){'use strict';
const ALIGN=256,align=n=>Math.ceil(n/ALIGN)*ALIGN;
// Sélection vide partagée (index spatial vide) : figée, aucun appelant ne la remplit.
const NONE=Object.freeze([]);
const GEOMETRY=[{arrayStride:24,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'}]},{arrayStride:64,stepMode:'instance',attributes:[{shaderLocation:2,offset:0,format:'float32x4'},{shaderLocation:3,offset:16,format:'float32x4'},{shaderLocation:4,offset:32,format:'float32x4'},{shaderLocation:5,offset:48,format:'float32x4'}]}];
// Un seul sommet par coin de feuille avec les deux normales artistiques.
const CARTE={arrayStride:36,attributes:[...GEOMETRY[0].attributes,{shaderLocation:6,offset:24,format:'float32x3'}]};
const RIGID_TERRAIN=[{arrayStride:40,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'},{shaderLocation:2,offset:24,format:'float32x4'}]},
 {arrayStride:48,stepMode:'instance',attributes:[{shaderLocation:3,offset:0,format:'float32x4'},{shaderLocation:4,offset:16,format:'float32x4'},{shaderLocation:5,offset:32,format:'float32x4'}]}];
const FULLSCREEN=`struct V { @builtin(position) p:vec4f, @location(0) uv:vec2f }; @vertex fn vs(@builtin(vertex_index) i:u32)->V { let p=vec2f(f32((i<<1u)&2u),f32(i&2u)); var o:V;o.p=vec4f(p*2.-1.,0.,1.);o.uv=vec2f(p.x,1.-p.y);return o; }`;
const COPY=FULLSCREEN+`@group(0) @binding(0) var t:texture_2d<f32>;@group(0) @binding(1) var s:sampler;@fragment fn fs(v:V)->@location(0) vec4f{return textureSample(t,s,v.uv);}`;
// FERRO 0.3.76 : finition optique (effects.optique), jumelle de OPTIQUE_* en WebGL 2. Elle travaille sur la radiance linéaire HDR,
// entre la scène et l'habitacle : ombre de contact à deux portées, mise au point en disque, contraste de pellicule et grain.
const OPTIQUE_WGSL=`const compactContact=false;
override alterner:bool=false;
override profondeurDeChamp:bool=true;
struct Reglages {projection:vec4f,contact:vec4f,net:vec4f,film:vec4f,pixel:vec4f,regard:vec4f};
@group(0) @binding(0) var<uniform> r:Reglages;
@group(0) @binding(1) var profondeur:texture_depth_2d;
@group(0) @binding(2) var image:texture_2d<f32>;
@group(0) @binding(3) var lisse:sampler;
@group(0) @binding(4) var occlusion:texture_2d<f32>;
struct S {@builtin(position) position:vec4f,@location(0) uv:vec2f};
@vertex fn vs(@builtin(vertex_index) i:u32)->S {
  let p=vec2f(f32((i<<1u)&2u),f32(i&2u));var s:S;s.position=vec4f(p*2.-1.,0.,1.);s.uv=vec2f(p.x,1.-p.y);return s;
}
fn metres(uv:vec2f)->f32 {
  let taille=vec2f(textureDimensions(profondeur));
  let d=textureLoad(profondeur,vec2i(clamp(uv*taille,vec2f(0.),taille-1.)),0);
  return r.projection.w/(d*2.-1.+r.projection.z);
}
fn point(uv:vec2f,z:f32)->vec3f {return vec3f((uv.x*2.-1.)*r.projection.x*z,(1.-uv.y*2.)*r.projection.y*z,-z);}
fn bruit(p:vec2f)->f32 {return fract(52.9829189*fract(dot(p,vec2f(.06711056,.00583715))));}
@fragment fn contact(s:S)->@location(0) vec4f {
  // At half resolution, UVs straddle four depth pixels. Sample the same
  // full-resolution pixel and its four neighbours, even on odd-sized canvases.
  let uv=select(s.uv,(floor(s.uv/r.pixel.xy)+.5)*r.pixel.xy,compactContact);
  let z=metres(uv);
  if(z>r.contact.w){return vec4f(1.);}
  let p=point(uv,z);let dx=vec2f(r.pixel.x,0.);let dy=vec2f(0.,r.pixel.y);
  let g=point(uv-dx,metres(uv-dx));let d=point(uv+dx,metres(uv+dx));
  let b=point(uv+dy,metres(uv+dy));let h=point(uv-dy,metres(uv-dy));
  let ex=select(p-g,d-p,abs(d.z-p.z)<abs(p.z-g.z));let ey=select(p-b,h-p,abs(h.z-p.z)<abs(p.z-b.z));
  let n=normalize(cross(ex,ey));
  let angle=6.2831853*bruit(floor(s.position.xy));
  var court=0.;var ample=0.;
  // Aux fortes densités, deux pixels adjacents parcourent les 32 positions
  // complémentaires. Chaque pixel garde les deux portées et sa profondeur native.
  // z alternates native contact samples. w only filters outdoor silhouettes.
  // Never alternate the already half-resolution outdoor contact buffer.
  let pair=alterner;
  let phase=select(0,2*((i32(s.position.x)^i32(s.position.y))&1),pair);
  let count=select(32,16,pair);
  // Même spirale dorée, mêmes rayons par pixel. La phase détermine
  // le premier angle. Les incréments 1,3,1,3 suivent 0,1,4,5… ou 2,3,6,7…
  let a0=angle+f32(phase)*2.3999632;
  var dir=vec2f(cos(a0),sin(a0));
  let un=vec2f(cos(2.3999632),sin(2.3999632));
  let trois=vec2f(cos(7.1998896),sin(7.1998896));
  let echelle=.5/(z*r.projection.xy);
  let invPortee=vec2f(1.)/max(vec2f(.00000001),1.6*r.contact.zy*r.contact.zy);
  for(var j=0;j<count;j++){
    let i=select(j,2*(j&~1)+(j&1)+phase,pair);
    let k=(f32(i)+.5)/32.;let portee=select(r.contact.z,r.contact.y,i%2==0);
    let q=uv+dir*(portee*sqrt(k))*echelle;
    // Avancer aussi pour les points hors écran, avant le continue.
    let rot=select(un,trois,pair&&(j&1)==1);
    dir=dir*rot.x+vec2f(-dir.y,dir.x)*rot.y;
    if(any(q<vec2f(0.))||any(q>vec2f(1.))){continue;}
    let tap=select(q,(floor(q/r.pixel.xy)+.5)*r.pixel.xy,compactContact);
    let v=point(tap,metres(tap))-p;let d2=dot(v,v);
    let creux=max(0.,dot(v,n)-z*.0016)/(sqrt(d2)+.0015)*max(0.,1.-d2*select(invPortee.y,invPortee.x,i%2==0));
    if(i%2==0){court+=creux;}else{ample+=creux;}
  }
  let loin=1.-smoothstep(r.contact.w*.55,r.contact.w,z);
  let unit=2.*loin/f32(count);
  return vec4f(1.-clamp(court*2.1*unit,0.,1.),1.-clamp(ample*2.*unit,0.,1.),0.,1.);
}
fn cercle(z:f32)->f32 {
  if(z>r.net.y){return r.net.z*(1.-r.net.y/z);}
  if(z<r.net.x){return -r.net.w*(r.net.x/max(z,.05)-1.);}
  return 0.;
}
// 0.3.79 : le flou du lointain s'efface là où l'œil se pose (effects.optique.regard) ; le premier plan n'est pas concerné.
fn garde(uv:vec2f,z:f32)->f32 {
  if(r.regard.z<=0.||z<=r.net.y){return 1.;}
  let e=(uv-r.regard.xy)/r.regard.zw;return 1.-exp(-dot(e,e));
}
@fragment fn finir(s:S)->@location(0) vec4f {
  let source=textureSampleLevel(image,lisse,s.uv,0.);
  let z=metres(s.uv);var x=source.rgb;
  // Edge-only spatial AA for non-MSAA exteriors. Depth, never colour,
  // selects silhouettes. Continuous skin, fibres and aggregate stay untouched.
  if(compactContact && r.pixel.w>0.){
    let du=vec2f(r.pixel.x,0.);let dv=vec2f(0.,r.pixel.y);
    let z4=vec4f(metres(s.uv-du),metres(s.uv+du),metres(s.uv-dv),metres(s.uv+dv));
    let edge=smoothstep(vec4f(.035),vec4f(.18),abs(z4-z)/max(z4,vec4f(z)));
    let slope=vec2f(edge.y-edge.x,edge.w-edge.z);
    let diagonal=abs(slope.x*slope.y);
    if(diagonal>.01){
      let tap=textureSampleLevel(image,lisse,s.uv+slope*r.pixel.xy*.35,0.).rgb;
      x=mix(x,tap,.58*diagonal);
    }
  }
  if(r.contact.x>0.&&z<r.contact.w){
    var somme=vec2f(0.);var poids=0.;
    // Cross-bilateral reconstruction of the half-size contact term only.
    // Test full-resolution depth at each of the four neighbouring texel centres.
    if(compactContact){
      let dim=vec2f(textureDimensions(occlusion));
      let uv0=floor(s.uv*dim-.5)+.5;
      for(var j=0;j<2;j++){for(var i=0;i<2;i++){
        let q=(uv0+vec2f(f32(i),f32(j)))/dim;
        let delta=abs(q-s.uv)*dim;
        let tap=(floor(q/r.pixel.xy)+.5)*r.pixel.xy;
        let w=(1.08-delta.x)*(1.08-delta.y)/(.004+abs(metres(tap)-z)/z);
        somme+=textureSampleLevel(occlusion,lisse,q,0.).rg*w;poids+=w;
      }}
    }else if(alterner){
      // La croix prend la phase opposée sur les quatre voisins. On pondère
      // chaque texel par sa profondeur pour éviter les halos au bord du cockpit.
      let t=vec2i(s.position.xy);let fin=vec2i(textureDimensions(occlusion))-1;
      somme=textureLoad(occlusion,t,0).rg*2.;poids=2.;
      for(var i=0;i<4;i++){
        let e=select(-1,1,(i&1)==1);
        let q=clamp(t+select(vec2i(e,0),vec2i(0,e),i>=2),vec2i(0),fin);
        let zq=r.projection.w/(textureLoad(profondeur,q,0)*2.-1.+r.projection.z);
        let w=z/(z+125.*abs(zq-z));
        somme+=textureLoad(occlusion,q,0).rg*w;poids+=w;
      }
    }else{
    for(var j=-1;j<=2;j++){for(var i=-1;i<=2;i++){
      let q=s.uv+(vec2f(f32(i),f32(j))-.5)*r.pixel.xy*1.5;let w=1./(.004+abs(metres(q)-z)/z);
      somme+=textureSampleLevel(occlusion,lisse,q,0.).rg*w;poids+=w;
    }}
    }
    let ouvert=somme/poids;var part=pow(ouvert.x,1.35)*pow(ouvert.y,1.25);
    let clair=dot(x,vec3f(.30,.55,.15));part=mix(part,1.,smoothstep(1.2,3.5,clair)*.75);
    x*=mix(vec3f(1.),pow(vec3f(part),vec3f(.94,1.02,1.08)),r.contact.x);
  }
  if(profondeurDeChamp){
  let c0=cercle(z)*garde(s.uv,z);let haut=1./r.pixel.y;
  let forme=vec2f(r.pixel.x/r.pixel.y,1.);
  var proche=0.;
  if(r.net.w>0.){for(var i=0;i<12;i++){let a=f32(i)*2.3999632;proche=max(proche,-cercle(metres(s.uv+vec2f(cos(a),sin(a))*forme*r.net.w*sqrt((f32(i)+.5)/12.))));}}
  let rayon=max(abs(c0),proche);
  if(rayon*haut>.7){
    let tour=6.2831853*bruit(s.position.xy);var cumul=x;var total=1.;
    // Un cercle inférieur à deux pixels ne contient pas 72 points distincts.
    let samples=select(72,i32(clamp(3.14*rayon*rayon*haut*haut,12.,72.)),r.pixel.z>.5);
    for(var i=0;i<samples;i++){
      let k=sqrt((f32(i)+.5)/f32(samples));let a=tour+f32(i)*2.3999632;let q=s.uv+vec2f(cos(a),sin(a))*forme*rayon*k;
      let zq=metres(q);let cq=abs(cercle(zq))*garde(q,zq);let d=rayon*k;
      let portee=select(cq,min(cq,abs(c0)),zq>z*.985);
      var w=smoothstep(d*.82-.0004,d+.0004,portee);
      if(w<=0.){continue;}
      w*=.75+.5*k;cumul+=min(textureSampleLevel(image,lisse,q,0.).rgb,vec3f(14.))*w;total+=w;
    }
    x=cumul/total;
  }
  }
  x=max(vec3f(0.),mix(vec3f(dot(x,vec3f(.30,.55,.15))),x,r.film.x));
  if(r.film.y>0.){x=.18*pow(max(x,vec3f(0.))/.18,vec3f(1.+r.film.y));}
  if(r.film.z>0.){
    let g=fract(sin(dot(s.position.xy+r.film.w,vec2f(12.9898,78.233)))*43758.5453)+fract(sin(dot(s.position.xy+r.film.w,vec2f(39.346,11.135)))*24634.6345)-1.;
    x*=1.+g*r.film.z*3.2;
  }
  return vec4f(max(x,vec3f(0.)),source.a);
}`;
// LOT 0.3 (0.3.39) : tonemaps de post.wgsl et exposition qui rend au gris moyen (0,18) sa valeur affichée de 0.3.38
// (0,4718). Le halo additionne quatre niveaux Dual-Kawase ; sa force est divisée par leur nombre.
const TONEMAPS=Object.freeze({ferro:0,agx:1,aces:2}),TONE_EXPOSURE=Object.freeze({ferro:1,agx:.870119,aces:1.532848}),BLOOM_LEVELS=4;
// Fond de la scène (intérieurs, vide) : la couleur affichée de 0.3.38 (0,035 ; 0,06 ; 0,073) ramenée en radiance par l'inverse de
// la courbe historique ; le tonemap ferro la redonne au centre de l'image, AgX et ACES l'assombrissent comme tout noir profond.
const CLEAR_LINEAR=Object.freeze([...[.035,.06,.073].map(d=>{const x=Math.pow(d,2.2);return .76*x/(1-x);}),1]);
// LOT 0.4 (0.3.40) : cuisson d'amorçage de boot_bake.wgsl, en un seul passage compute, sans image ni canvas :
// - les 16 motifs-mères 128×128 et leurs 8 niveaux ;
// - la LUT de BRDF 64×64 ;
// - pour une banque de FMaterials (recette ferro-pbr-1), ses deux couches PBR 256×256 et leurs 9 niveaux.
// Les octets de ces couches égalent ceux des canvas de materials.js à un pas près.
const PBR_RECIPE='ferro-pbr-1',SLOPE_GAIN=4;
const BAKE=Object.freeze({motifs:16,motifSize:128,motifLevels:8,lutSize:64,pbrSize:256,pbrLayers:2,pbrLevels:9,groundSize:512,groundLayers:46,groundLevels:10});
const bakeBytes=(size,levels,layers,texel)=>{let n=0;for(let m=0;m<levels;m++)n+=Math.max(1,size>>m)**2;return n*layers*texel;};
function materialDimension(device,n){
 const limit=device.limits?.maxTextureDimension2D||8192;
 if(!Number.isInteger(n)||n<16||n>limit||(n&(n-1)))throw RangeError('Dimensions de la bibliothèque de matières invalides : '+n);
 return n;
}
// FERRO 0.3.91 (15/12/2026) : groupes de résolution du catalogue de matières. Chaque couche réside à sa propre
// définition R : la puissance de deux qui contient sa limite de lecture, 16 au moins, la source S au plus. Le granulat
// de la chaussée (entrée 46) relit la couche 4, qui réside à la plus grande des deux. Trois tableaux au plus : le
// programme photo lie déjà 10 textures et un étage en admet 16. Au-delà de trois définitions, la plus grande est gardée
// et les deux autres sont choisies par recherche exhaustive au moindre total d'octets ; chaque couche monte au plus
// petit groupe retenu qui la contient. Groupes par taille décroissante, couches par indice croissant ; uMaterialPlace
// donne groupe × 64 + rang. Un seul groupe : la cuisson d'amorçage et le pipeline ordinaire, sans rien de plus.
const GROUND_GROUPS=3,GROUND_ENTRIES=BAKE.groundLayers+1;
const groundBytes=(size,layers)=>2*bakeBytes(size,1+Math.log2(size),layers,4);
function materialResidence(config={},maxDimension=8192){
 const size=config.size??BAKE.groundSize;
 if(!Number.isInteger(size)||size<16||size>maxDimension||(size&(size-1)))throw RangeError('Dimensions de la bibliothèque de matières invalides : '+size);
 const finite=(v,d,min,max)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):d,fit=v=>Math.min(size,Math.max(16,2**Math.ceil(Math.log2(v))));
 const limits=Array.from({length:GROUND_ENTRIES},(_,i)=>finite(config.layers?.[i]?.size,size,1,size));
 const wanted=Array.from({length:BAKE.groundLayers},(_,i)=>fit(limits[i]));wanted[4]=Math.max(wanted[4],fit(limits[BAKE.groundLayers]));
 const sizes=[...new Set(wanted)].sort((a,b)=>b-a),count=new Map(sizes.map(n=>[n,wanted.filter(w=>w===n).length]));
 const cost=chosen=>sizes.reduce((sum,n)=>sum+groundBytes(Math.min(...chosen.filter(c=>c>=n)),count.get(n)),0);
 let chosen=sizes.slice(0,GROUND_GROUPS),best=cost(chosen);
 if(sizes.length>GROUND_GROUPS)for(let a=1;a<sizes.length;a++)for(let b=a+1;b<sizes.length;b++){const c=[sizes[0],sizes[a],sizes[b]],bytes=cost(c);if(bytes<best){best=bytes;chosen=c;}}
 const resident=wanted.map(n=>Math.min(...chosen.filter(c=>c>=n))),place=new Float32Array(GROUND_ENTRIES);
 const groups=chosen.map((n,g)=>{const layers=[];resident.forEach((r,i)=>{if(r===n){place[i]=g*64+layers.length;layers.push(i);}});return {size:n,levels:1+Math.log2(n),layers,bytes:groundBytes(n,layers.length)};});
 place[BAKE.groundLayers]=place[4];
 return {size,limits,resident,groups,place,bytes:groups.reduce((sum,g)=>sum+g.bytes,0),grouped:groups.length>1};
}
// Bascule vers un plan, sans rien allouer : groupes gardés tels quels, couches recopiées d'un groupe résident, couches
// cuites, octets neufs, temporaires et pic (résident + neuf + temporaires : l'ancien catalogue reste lisible jusqu'au
// bout). Une couche résidente n'est réutilisable que si la source n'a pas changé : ses texels viennent d'une cuisson à S.
function groundTransition(plan,current=[],source=0){
 const keep=new Map(),used=new Set(),same=plan.size===source;
 if(same)for(const g of plan.groups){const c=current.find(c=>!used.has(c)&&c.size===g.size&&c.layers.length===g.layers.length&&c.layers.every((l,k)=>l===g.layers[k]));if(c){keep.set(g,c);used.add(c);}}
 const origin=(size,layer)=>{if(!same)return null;for(const c of current){const rank=c.size===size?c.layers.indexOf(layer):-1;if(rank>=0)return {group:c,rank};}return null;};
 let fresh=0,bakes=0,copies=0;
 for(const g of plan.groups){if(keep.has(g))continue;fresh+=g.bytes;for(const l of g.layers)origin(g.size,l)?copies++:bakes++;}
 const temp=bakes?2*bakeBytes(plan.size,1+Math.log2(plan.size),1,4):0,resident=current.reduce((sum,c)=>sum+c.bytes,0);
 return {keep,origin,current:resident,next:plan.bytes,fresh,temp,peak:resident+fresh+temp,kept:keep.size,copies,bakes};
}
// Cuisson des groupes neufs, hors de l'image. Chaque couche est cuite par ground_group à la définition de la source S,
// dans deux textures temporaires d'UNE couche avec toute leur chaîne de mips (couleur en rgba8unorm moyennée en
// linéaire, puis recopiée dans le tableau sRGB, comme la cuisson d'amorçage ; détail). Ses niveaux k… (k = log2(S/R))
// sont ensuite recopiés octet pour octet dans le tableau de son groupe : ce sont exactement les texels que 0.3.90
// lisait au même niveau du tableau commun, à source et limite égales. Une soumission par couche cuite, chacune attendue :
// l'image continue entre deux couches, l'ancien catalogue reste en place. Les allocations sont faites d'abord, sous la
// portée d'erreur de l'appelant ; un échec ne laisse rien derrière lui.
function allocateGroundGroups(device,{plan,move,label='FERRO matières',track}){
 const made=[],temps=[],usage=GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC;
 const make=(name,size,layers,format,levels,use,list)=>{const t=device.createTexture({label:label+' '+name,size:{width:size,height:size,depthOrArrayLayers:layers},format,mipLevelCount:levels,usage:use});list.push(t);track?.(bakeBytes(size,levels,layers,4));return t;};
 try{
  const groups=[],work=[];
  for(const g of plan.groups){
   if(move.keep.has(g)){groups.push(move.keep.get(g));continue;}
   const group={size:g.size,levels:g.levels,layers:g.layers.slice(),bytes:g.bytes,source:plan.size,
    albedo:make('couleur '+g.size,g.size,g.layers.length,'rgba8unorm-srgb',g.levels,usage,made),detail:make('détail '+g.size,g.size,g.layers.length,'rgba8unorm',g.levels,usage,made)};
   groups.push(group);g.layers.forEach((layer,rank)=>work.push({group,rank,layer,from:move.origin(g.size,layer)}));
  }
  let bake=null,buffer=null;
  if(work.some(w=>!w.from)){
   const levels=1+Math.log2(plan.size),use=GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_SRC;
   bake=[make('cuisson '+plan.size,plan.size,1,'rgba8unorm',levels,use,temps),make('cuisson détail '+plan.size,plan.size,1,'rgba8unorm',levels,use,temps)];
   buffer=device.createBuffer({label:label+' couche',size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  }
  const release=()=>{for(const t of temps)t.destroy();temps.length=0;buffer?.destroy();buffer=null;};
  return {groups,made,work,bake,get buffer(){return buffer;},source:plan.size,release,destroy(){release();for(const t of made)t.destroy();made.length=0;}};
 }catch(error){for(const t of made.concat(temps))t.destroy();throw error;}
}
function encodeGroundWork(device,job,items,pipelines,label='FERRO matières'){
 // Une seule couche cuite par soumission : son indice passe par writeBuffer, exécuté avant la soumission qui suit.
 if(items.filter(w=>!w.from).length>1)throw Error('Une couche cuite par soumission');
 const encoder=device.createCommandEncoder({label:label+' groupes'}),S=job.source,levelsS=1+Math.log2(S);
 const level=(t,mip)=>t.createView({dimension:'2d-array',baseMipLevel:mip,mipLevelCount:1});
 const copy=(from,fromLayer,fromMip,to,toLayer,size,levels)=>{for(let mip=0;mip<levels;mip++){const n=Math.max(1,size>>mip);encoder.copyTextureToTexture({texture:from,mipLevel:fromMip+mip,origin:[0,0,fromLayer]},{texture:to,mipLevel:mip,origin:[0,0,toLayer]},[n,n,1]);}};
 for(const w of items){
  const {size,levels}=w.group;
  if(w.from){copy(w.from.group.albedo,w.from.rank,0,w.group.albedo,w.rank,size,levels);copy(w.from.group.detail,w.from.rank,0,w.group.detail,w.rank,size,levels);continue;}
  const [x,y]=pipelines.workgroups.ground_group,pass=encoder.beginComputePass({label:label+' couche '+w.layer});
  device.queue.writeBuffer(job.buffer,0,new Uint32Array([w.layer,0,0,0]));
  pass.setPipeline(pipelines.ground_group);
  pass.setBindGroup(0,device.createBindGroup({label:label+' ground_group',layout:pipelines.ground_group.getBindGroupLayout(0),entries:[{binding:7,resource:level(job.bake[0],0)},{binding:8,resource:level(job.bake[1],0)},{binding:9,resource:{buffer:job.buffer,offset:0,size:16}}]}));
  pass.dispatchWorkgroups(Math.ceil(S/x),Math.ceil(S/y),1);
  // Chaque niveau lit le précédent : la couleur se moyenne en linéaire, comme la cuisson d'amorçage.
  for(const [entry,texture] of [['mip_srgb',job.bake[0]],['mip_average',job.bake[1]]])for(let mip=1;mip<levelsS;mip++){
   const [mx,my]=pipelines.workgroups[entry],n=Math.max(1,S>>mip);
   pass.setPipeline(pipelines[entry]);
   pass.setBindGroup(0,device.createBindGroup({label:label+' '+entry,layout:pipelines[entry].getBindGroupLayout(0),entries:[{binding:4,resource:level(texture,mip-1)},{binding:5,resource:level(texture,mip)}]}));
   pass.dispatchWorkgroups(Math.ceil(n/mx),Math.ceil(n/my),1);
  }
  pass.end();
  const k=Math.log2(S/size);
  copy(job.bake[0],0,k,w.group.albedo,w.rank,size,levels);copy(job.bake[1],0,k,w.group.detail,w.rank,size,levels);
 }
 device.queue.submit([encoder.finish()]);
}
// Pipelines de cuisson des groupes, créés une fois par périphérique avec le module boot_bake du manifeste.
const groundBakers=new WeakMap();
function groundBaker(device,label='FERRO matières'){
 let job=groundBakers.get(device);
 if(!job){
  const program=G.FRenderWebGPUShaders?.programs?.bootBake;
  if(!program?.compute||!program.entryPoints.some(e=>e.name==='ground_group'))return Promise.reject(Error('ground_group absent du manifeste WebGPU'));
  if(typeof device.createComputePipelineAsync!=='function')return Promise.reject(Error('compute WebGPU indisponible'));
  const module=device.createShaderModule({label:label+' boot_bake',code:program.compute}),workgroups=Object.fromEntries(program.entryPoints.map(e=>[e.name,e.workgroupSize]));
  job=Promise.all(['ground_group','mip_srgb','mip_average'].map(async entryPoint=>[entryPoint,await device.createComputePipelineAsync({label:label+' '+entryPoint,layout:'auto',compute:{module,entryPoint}})]))
   .then(list=>({...Object.fromEntries(list),workgroups}));
  job.catch(()=>{if(groundBakers.get(device)===job)groundBakers.delete(device);});
  groundBakers.set(device,job);
 }
 return job;
}
async function bootBake(device,{pbr=false,timestamps=false,label='FERRO',groundSize=BAKE.groundSize}={}){
 materialDimension(device,groundSize);
 const groundLevels=1+Math.log2(groundSize);
 const program=G.FRenderWebGPUShaders?.programs?.bootBake;
 if(!program?.compute)throw Error('boot_bake.wgsl absent du manifeste WebGPU');
 if(typeof device.createComputePipelineAsync!=='function')throw Error('compute WebGPU indisponible');
 const module=device.createShaderModule({label:label+' boot_bake',code:program.compute});
 // FERRO 0.3.53 : la bibliothèque de sols (ground_base) est toujours cuite ; mip_srgb sert à sa couleur.
 const entries=['motif_base','brdf_lut','mip_average','ground_base','mip_srgb',...(pbr?['material_base']:[])];
 const pipelines=Object.fromEntries(await Promise.all(entries.map(async entryPoint=>[entryPoint,await device.createComputePipelineAsync({label:label+' '+entryPoint,layout:'auto',compute:{module,entryPoint}})])));
 const made=[],usage=GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_SRC;
 const make=(name,size,layers,format,levels,viewFormats)=>{const t=device.createTexture({label:label+' '+name,size:{width:size,height:size,depthOrArrayLayers:layers},format,mipLevelCount:levels,usage,...(viewFormats?{viewFormats}:{})});made.push(t);return t;};
 let query=null,resolve=null,read=null;const release=()=>{query?.destroy();resolve?.destroy();read?.destroy();};
 try{
  const motifs=make('motifs-mères',BAKE.motifSize,BAKE.motifs,'rgba8unorm',BAKE.motifLevels),lut=make('LUT BRDF',BAKE.lutSize,1,'rgba16float',1);
  // Le stockage n'accepte pas rgba8unorm-srgb, et une vue sRGB d'une texture de stockage demande une restriction d'usage
  // que tous les navigateurs n'ont pas : diff est cuit en rgba8unorm, mips compris, puis copié octet pour octet dans sa
  // texture sRGB finale, sans usage de stockage.
  const layers=pbr?[make('PBR diff (cuisson)',BAKE.pbrSize,BAKE.pbrLayers,'rgba8unorm',BAKE.pbrLevels),make('PBR nor_gl',BAKE.pbrSize,BAKE.pbrLayers,'rgba8unorm',BAKE.pbrLevels),make('PBR rough',BAKE.pbrSize,BAKE.pbrLayers,'rgba8unorm',BAKE.pbrLevels)]:null;
  const albedo=pbr?device.createTexture({label:label+' PBR diff',size:{width:BAKE.pbrSize,height:BAKE.pbrSize,depthOrArrayLayers:BAKE.pbrLayers},format:'rgba8unorm-srgb',mipLevelCount:BAKE.pbrLevels,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC}):null;if(albedo)made.push(albedo);
  // Sols : la couleur est cuite en rgba8unorm puis copiée octet pour octet dans sa texture sRGB, comme diff.
  const groundBake=make('sols (cuisson)',groundSize,BAKE.groundLayers,'rgba8unorm',groundLevels),groundDetail=make('sols détail',groundSize,BAKE.groundLayers,'rgba8unorm',groundLevels);
  const groundAlbedo=device.createTexture({label:label+' sols couleur',size:{width:groundSize,height:groundSize,depthOrArrayLayers:BAKE.groundLayers},format:'rgba8unorm-srgb',mipLevelCount:groundLevels,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC});made.push(groundAlbedo);
  const level=(t,mip)=>t.createView({dimension:'2d-array',baseMipLevel:mip,mipLevelCount:1}),steps=[];
  // Répartition déduite du groupe de travail de chaque point d'entrée, lu dans le manifeste : (⌈s/x⌉, ⌈s/y⌉, ⌈couches/z⌉).
  const workgroups=Object.fromEntries(program.entryPoints.map(e=>[e.name,e.workgroupSize]));
  const groups=(entry,size,count)=>{const [x,y,z]=workgroups[entry];return [Math.ceil(size/x),Math.ceil(size/y),Math.ceil(count/z)];};
  if(layers)steps.push(['material_base',layers.map((t,i)=>({binding:i+1,resource:level(t,0)})),groups('material_base',BAKE.pbrSize,BAKE.pbrLayers)]);
  steps.push(['motif_base',[{binding:0,resource:level(motifs,0)}],groups('motif_base',BAKE.motifSize,BAKE.motifs)],['brdf_lut',[{binding:6,resource:lut.createView({dimension:'2d'})}],groups('brdf_lut',BAKE.lutSize,1)]);
  // Chaque niveau lit le précédent : diff se moyenne en linéaire, comme le rendu sRGB des mips d'avant 0.3.40.
  const chain=(t,entry,size,levels,count)=>{for(let mip=1;mip<levels;mip++)steps.push([entry,[{binding:4,resource:level(t,mip-1)},{binding:5,resource:level(t,mip)}],groups(entry,Math.max(1,size>>mip),count)]);};
  if(layers){chain(layers[0],'mip_srgb',BAKE.pbrSize,BAKE.pbrLevels,BAKE.pbrLayers);for(const t of layers.slice(1))chain(t,'mip_average',BAKE.pbrSize,BAKE.pbrLevels,BAKE.pbrLayers);}
  chain(motifs,'mip_average',BAKE.motifSize,BAKE.motifLevels,BAKE.motifs);
  steps.push(['ground_base',[{binding:7,resource:level(groundBake,0)},{binding:8,resource:level(groundDetail,0)}],groups('ground_base',groundSize,BAKE.groundLayers)]);
  chain(groundBake,'mip_srgb',groundSize,groundLevels,BAKE.groundLayers);chain(groundDetail,'mip_average',groundSize,groundLevels,BAKE.groundLayers);
  if(timestamps){query=device.createQuerySet({label:label+' boot_bake timestamps',type:'timestamp',count:2});resolve=device.createBuffer({label:label+' boot_bake resolve',size:16,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});read=device.createBuffer({label:label+' boot_bake readback',size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});}
  const encoder=device.createCommandEncoder({label:label+' boot_bake'});
  const pass=encoder.beginComputePass({label:label+' boot_bake',...(query?{timestampWrites:{querySet:query,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1}}:{})});
  for(const [entry,bindings,[x,y,z]] of steps){pass.setPipeline(pipelines[entry]);pass.setBindGroup(0,device.createBindGroup({label:label+' '+entry,layout:pipelines[entry].getBindGroupLayout(0),entries:bindings}));pass.dispatchWorkgroups(x,y,z);}
  pass.end();
  if(albedo)for(let mip=0;mip<BAKE.pbrLevels;mip++){const s=Math.max(1,BAKE.pbrSize>>mip);encoder.copyTextureToTexture({texture:layers[0],mipLevel:mip},{texture:albedo,mipLevel:mip},[s,s,BAKE.pbrLayers]);}
  for(let mip=0;mip<groundLevels;mip++){const s=Math.max(1,groundSize>>mip);encoder.copyTextureToTexture({texture:groundBake,mipLevel:mip},{texture:groundAlbedo,mipLevel:mip},[s,s,BAKE.groundLayers]);}
  if(query){encoder.resolveQuerySet(query,0,2,resolve,0);encoder.copyBufferToBuffer(resolve,0,read,0,16);}
  device.queue.submit([encoder.finish()]);
  // La texture de cuisson de diff n'a servi qu'à cette soumission ; la détruire n'affecte pas le travail déjà soumis.
  if(albedo){layers[0].destroy();made.splice(made.indexOf(layers[0]),1);}
  groundBake.destroy();made.splice(made.indexOf(groundBake),1);
  const gpuMs=read?read.mapAsync(GPUMapMode.READ).then(()=>{const [begin,end]=new BigUint64Array(read.getMappedRange());read.unmap();release();return end>begin?Number(end-begin)/1e6:null;},()=>{release();return null;}):Promise.resolve(null);
  return {motifs,lut,groundSize,groundLevels,pbr:layers&&[albedo,layers[1],layers[2]],ground:[groundAlbedo,groundDetail],textures:made,dispatches:steps.length,entryPoints:entries,gpuMs,bytes:{motifs:bakeBytes(BAKE.motifSize,BAKE.motifLevels,BAKE.motifs,4),lut:bakeBytes(BAKE.lutSize,1,1,8),pbr:layers?3*bakeBytes(BAKE.pbrSize,BAKE.pbrLevels,BAKE.pbrLayers,4):0,ground:2*bakeBytes(groundSize,groundLevels,BAKE.groundLayers,4)}};
 }catch(error){for(const t of made)t.destroy();release();throw error;}
}
const RESOLVE_DEPTH=`@group(0) @binding(0) var t:texture_depth_multisampled_2d;@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{let p=vec2f(f32((i<<1u)&2u),f32(i&2u));return vec4f(p*2.-1.,0.,1.);}@fragment fn fs(@builtin(position) p:vec4f)->@builtin(frag_depth) f32{let q=vec2i(p.xy);return min(min(textureLoad(t,q,0),textureLoad(t,q,1)),min(textureLoad(t,q,2),textureLoad(t,q,3)));}`;
// 0.3.78 — Résolution photographique. La moyenne matérielle des quatre échantillons se fait avant la courbe du film : un
// seul échantillon brûlé suffit à blanchir le pixel et l'arête ressort en escalier. Ici chaque échantillon pèse l'inverse
// de son éclat, si bien que l'arête se fond comme sur une pellicule. Réservé à la finition optique ; WebGL 2 ne sait pas
// lire ses échantillons un par un et garde la moyenne matérielle.
// Quatre échantillons de radiance et de profondeur dans le même passage.
// Les reflets et l'optique gardent le minimum exact des quatre profondeurs.
const RESOLVE_PHOTO=`
@group(0) @binding(0) var t:texture_multisampled_2d<f32>;
@group(0) @binding(1) var depth:texture_depth_multisampled_2d;
struct Photo { @location(0) color:vec4f, @builtin(frag_depth) z:f32 }
@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
 let p=vec2f(f32((i<<1u)&2u),f32(i&2u));return vec4f(p*2.-1.,0.,1.);
}
@fragment fn fs(@builtin(position) p:vec4f)->Photo {
 let q=vec2i(p.xy);var s=vec4f(0.);var n=0.;
 for(var k=0;k<4;k++){
  let c=max(textureLoad(t,q,k),vec4f(0.));let w=1./(1.+2.*max(c.r,max(c.g,c.b)));s+=c*w;n+=w;
 }
 let z=min(min(textureLoad(depth,q,0),textureLoad(depth,q,1)),min(textureLoad(depth,q,2),textureLoad(depth,q,3)));
 return Photo(s/n,z);
}`;
// 0.3.71 — Observation. Un élément d'un lot `observe` n'existe qu'en mémoire : 112 octets, aucun triangle. À chaque
// image, chaque observateur (la vue, un rétroviseur, le soleil) mesure tous les éléments sur la carte graphique : hors
// du regard, l'élément ne naît pas ; vu, il naît une fois, au niveau que méritent ses pixels réellement visibles
// (distance, focale, définition et part cachée par le décor de l'image précédente). Rien n'est gardé d'une image à
// l'autre, sauf cette part visible, qui lisse la mesure. Naître = écrire sa fiche d'instance dans la liste de son niveau.
const OBSERVATION=`
struct Element{r0:vec4f,r1:vec4f,r2:vec4f,r3:vec4f,centre:vec4f,reglage:vec4f,ids:vec4u};
struct Boite{centre:vec3f,demi:vec3f};
struct Famille{region:vec4u,liste:vec4u,regionFondu:vec4u,listeFondu:vec4u,boites:array<Boite,3>};
struct Vue{plans:array<vec4f,6>,oeil:vec4f,precedente:mat4x4f,focale:vec4f,nombre:vec4u};
@group(0) @binding(0) var<uniform> vue:Vue;
@group(0) @binding(1) var<storage,read> elements:array<Element>;
@group(0) @binding(2) var<storage,read> familles:array<Famille>;
@group(0) @binding(3) var<storage,read_write> sortie:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> appels:array<atomic<u32>>;
@group(0) @binding(5) var<storage,read> masque:array<u32>;
@group(0) @binding(6) var<storage,read_write> memoire:array<f32>;
@group(0) @binding(7) var regard:texture_2d<f32>;
// La sphère commune reste la référence pour la distance, le fondu et
// l'historique. Juste avant d'écrire l'instance, tester la boîte de ce seul
// maillage dans son orientation réelle, même si son tronc est incliné.
fn horsChamp(e:Element,niveau:u32)->bool{
  if(vue.focale.z<=0.||e.r0.w<=25.5||e.r0.w>=27.5||(u32(e.r2.w)&24u)!=0u){return false;}
  let b=familles[e.ids.x].boites[niveau];
  if(b.demi.y<0.){return false;}
  let c=cos(e.r2.xyz);let s=sin(e.r2.xyz);
  let x=vec3f(c.z*c.y,s.z*c.y,-s.y);
  let y=vec3f(c.z*s.y*s.x-s.z*c.x,s.z*s.y*s.x+c.z*c.x,c.y*s.x);
  let z=cross(x,y);
  let rotation=mat3x3f(x,y,z);
  let centre=e.r0.xyz+rotation*(e.r1.xyz*b.centre);
  let demi=abs(e.r1.xyz)*b.demi;
  for(var k=0u;k<6u;k++){
    let p=vue.plans[k];
    let rayon=dot(abs(p.xyz*rotation),demi)+vue.focale.z;
    if(dot(p.xyz,centre)+p.w < -rayon){return true;}
  }
  return false;
}
fn naitre(e:Element,niveau:u32,marque:f32){
  let f=familles[e.ids.x];var liste=f.liste[niveau];var base=f.region[niveau];
  if(marque>0.){liste=f.listeFondu[niveau];base=f.regionFondu[niveau];}
  if(liste==0xffffffffu||horsChamp(e,niveau)){return;}
  let at=(base+atomicAdd(&appels[liste*5u+1u],1u))*4u;
  // Un deuxième compteur ne réserve aucune instance. Les deux commandes
  // lisent exactement la même plage et le même ordre de sortie.
  if(vue.nombre.y==1u && (f.liste.w & (1u<<niveau))!=0u && f.listeFondu.w!=0xffffffffu){
    atomicAdd(&appels[(liste+f.listeFondu.w)*5u+1u],1u);
  }
  sortie[at]=e.r0;sortie[at+1u]=e.r1;sortie[at+2u]=e.r2;sortie[at+3u]=vec4f(e.r3.xyz,select(e.r3.w,marque,marque>0.));
}
// Part de l'élément que rien ne cachait à l'image précédente : seize rayons tirés dans son cadre, différents chaque fois.
fn partVisible(e:Element,graine:u32)->f32{
  let c=vue.precedente*vec4f(e.centre.xyz,1.);let z=c.w;if(z<=e.centre.w*1.2){return 1.;}
  let demi=vec2f(e.reglage.w,bitcast<f32>(e.ids.w))*vue.focale.xy/z;
  let taille=textureDimensions(regard);var vus=0.;
  for(var i=0u;i<16u;i++){
    let t=fract(vec2f(.7548776662,.5698402910)*f32((i+graine)&65535u)+.5)*2.-1.;
    let uv=(c.xy/z+t*demi)*vec2f(.5,-.5)+.5;
    if(any(uv<vec2f(0.))||any(uv>=vec2f(1.))){vus+=1.;continue;}
    if(textureLoad(regard,vec2u(uv*vec2f(taille)),0).x>=z-e.centre.w){vus+=1.;}
  }
  return vus/16.;
}
@compute @workgroup_size(64) fn mesurer(@builtin(global_invocation_id) g:vec3u){
  let i=g.x;if(i>=vue.nombre.x){return;}
  let e=elements[i];let vuePrincipale=vue.nombre.y==1u;
  if((!vuePrincipale&&(e.ids.z&1u)==0u)||(vuePrincipale&&masque[e.ids.y]!=0u)){return;}
  let marge=max(0.,vue.focale.z-2.01);
  for(var k=0u;k<6u;k++){if(dot(vue.plans[k].xyz,e.centre.xyz)+vue.plans[k].w< -e.centre.w-marge){if(vuePrincipale){memoire[i]=1.;}return;}}
  let d=distance(vue.oeil.xyz,e.centre.xyz);if(d-e.centre.w>e.reglage.z){return;}
  var vu=1.;
  if(vuePrincipale){
    if(vue.nombre.w!=0u){let f=partVisible(e,((e.ids.z>>1u)*7u+vue.nombre.w*16u));let m=memoire[i];vu=mix(m,f,select(.08,.5,f>m));}
    memoire[i]=vu;if(vu<.02){return;}
  }
  let n=familles[e.ids.x].region.w;let D=d*vue.oeil.w/sqrt(max(vu,.05));
  if(vue.nombre.z>0u){naitre(e,min(n-1u,max(vue.nombre.z,u32(D>=e.reglage.x)+u32(D>=e.reglage.y))),0.);return;}
  for(var k=0u;k+1u<n;k++){
    let seuil=e.reglage[k];let demi=max(5.,seuil*.14);
    if(D<=seuil-demi){naitre(e,k,0.);return;}
    if(D<seuil+demi){
      let b=clamp((seuil+demi-D)/(2.*demi),.02,.98);
      naitre(e,k,4.+b);naitre(e,k+1u,6.+b);return;
    }
  }
  naitre(e,n-1u,0.);
}`;
// Le regard : la profondeur la plus lointaine de chaque carré de quatre pixels, en mètres. Lue par l'image suivante.
const REGARD=multi=>`
@group(0) @binding(0) var profondeur:texture_depth_${multi?'multisampled_':''}2d;
@group(0) @binding(1) var carte:texture_storage_2d<r32float,write>;
@group(0) @binding(2) var<uniform> champ:vec4f;
@compute @workgroup_size(8,8) fn regarder(@builtin(global_invocation_id) g:vec3u){
  let t=textureDimensions(carte);if(any(g.xy>=t)){return;}
  let bord=textureDimensions(profondeur)-1u;var m=0.;
  var pas=array<vec2u,4>(vec2u(0u,1u),vec2u(2u,0u),vec2u(1u,3u),vec2u(3u,2u));
  for(var j=0;j<4;j++){m=max(m,textureLoad(profondeur,min(g.xy*4u+pas[j],bord),${multi?'j':'0'}));}
  let n=champ.x;let f=champ.y;
  textureStore(carte,g.xy,vec4f(select(2.*f*n/(f+n-(2.*m-1.)*(f-n)),f,m>=1.),0.,0.,0.));
}`;
// The shader manifest specifies every std140 offset; arrays and integers never
// rely on JavaScript object order or WGSL's implicit padding.
function writeUniforms(target,fields,values){
 const floats=new Float32Array(target),ints=new Int32Array(target),uints=new Uint32Array(target);floats.fill(0);
 const list=Array.isArray(fields)?fields:Object.entries(fields||{}).map(([name,f])=>({name,...f}));
 for(const field of list){const value=values[field.name];if(value===undefined||value===null)continue;
  const type=field.type||'float',count=field.count||1,components=type==='mat4'?16:/[234]$/.test(type)?Number(type.slice(-1)):1,valuesArray=typeof value==='number'||typeof value==='boolean'?[Number(value)]:value;
  const arrayStride=(field.arrayStride||field.stride||components*4)/4,dst=(field.offset||0)/4,view=/^(i|int)/.test(type)?ints:/^(u|uint)/.test(type)?uints:floats;
  for(let item=0;item<count;item++)for(let k=0;k<components;k++)view[dst+item*arrayStride+k]=Number(valuesArray[item*components+k])||0;
 }
 return target;
}
// The manifest and the backing store are fixed for the lifetime of a program slot.
function uniformWriter(target, fields){
 const floats=new Float32Array(target),ints=new Int32Array(target),uints=new Uint32Array(target);
 const list=Array.isArray(fields)?fields:Object.entries(fields||{}).map(([name,f])=>({name,...f}));
 const layout=list.map(field=>{
  const type=field.type||'float',components=type==='mat4'?16:/[234]$/.test(type)?Number(type.slice(-1)):1;
  return {name:field.name,view:type.startsWith('i')?ints:type.startsWith('u')?uints:floats,
   offset:(field.offset||0)/4,stride:(field.arrayStride||field.stride||components*4)/4,count:field.count||1,components};
 });
 return values=>{
  floats.fill(0);
  for(const field of layout){
   const value=values[field.name];
   if(value==null)continue;
   if(typeof value==='number'||typeof value==='boolean'){
    field.view[field.offset]=Number(value)||0;
    continue;
   }
   for(let item=0;item<field.count;item++){
    const from=item*field.components,to=field.offset+item*field.stride;
    for(let k=0;k<field.components;k++)field.view[to+k]=Number(value[from+k])||0;
   }
  }
  return target;
 };
}
// Les scopes de validation sont empilés sur le GPUDevice, y compris entre deux moteurs.
const initializing=new WeakMap(), lossObservers=new WeakMap();
// Only hosts opting in promise that the list, material attributes and source
// arrays remain immutable. Visibility and projection still belong to each view.
const terrainDevices=new WeakMap();
function observeLoss(device,callback){
 let state=lossObservers.get(device);
 if(!state){
  state={observers:new Set(),info:null};lossObservers.set(device,state);
  device.lost.then(info=>{
   state.info=info;
   for(const observer of state.observers)observer(info);
   state.observers.clear();
  });
 }
 if(state.info){callback(state.info);return ()=>{};}
 state.observers.add(callback);
 return ()=>state.observers.delete(callback);
}
async function create(canvas,options={}){
 if(!G.navigator?.gpu)throw Error('WebGPU indisponible');
 const S=G.FRender?.shared,shaderSet=G.FRenderWebGPUShaders?.programs;if(!S||!shaderSet)throw Error('FERRO WebGPU modules incomplets');
 const shared=options.sharedGpu;
 if(shared&&(!shared.device||!shared.adapter))throw Error('FERRO WebGPU : périphérique partagé incomplet');
 const adapter=shared?shared.adapter:await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
 if(!adapter)throw Error('Aucun adaptateur WebGPU');
 const requested=['timestamp-query','float32-filterable','rg11b10ufloat-renderable'].filter(f=>adapter.features.has(f));
 const device=shared?shared.device:await adapter.requestDevice({requiredFeatures:requested});
 const features=requested.filter(f=>device.features.has(f));
 const previous=initializing.get(device);let unlock;
 const current=new Promise(resolve=>{unlock=resolve;});initializing.set(device,current);
 if(previous)await previous;
 let context,scope=false,removeObservers=()=>{},released=false,baking=null;
 function releaseDevice(){if(released)return;released=true;removeObservers();if(!shared)device.destroy();}
 let initializeCleanup=releaseDevice;
 try{
 if(lossObservers.get(device)?.info)throw Error('FERRO WebGPU : périphérique perdu');
 context=canvas.getContext('webgpu');if(!context)throw Error('Canvas WebGPU indisponible');
 device.pushErrorScope('validation');scope=true;
 // LOT 0.4 : la cuisson d'amorçage part dès l'ouverture de la portée d'erreurs et n'est attendue qu'en fin de création,
 // après la demande des pipelines de rendu : sa première compilation, avant le cache de Metal, chevauche la leur.
 const bank=options.materials||G.RADE?.materials,proceduralPbr=bank?.procedural===PBR_RECIPE;
 baking=bootBake(device,{pbr:proceduralPbr,groundSize:options.groundSize,timestamps:features.includes('timestamp-query')}).then(bake=>({bake}),error=>({error}));
 // LOT 0.3 : la scène est une radiance linéaire HDR ; seul post.wgsl écrit des valeurs affichées. Les reflets d'écran lisent
 // leur poids dans l'alpha de la scène : rgba16float avec reflets, sinon rg11b10ufloat (4 octets) quand le GPU sait y rendre.
 const canvasFormat=navigator.gpu.getPreferredCanvasFormat(),config=S.settings(options),format=!config.reflections&&features.includes('rg11b10ufloat-renderable')?'rg11b10ufloat':'rgba16float',depthFormat='depth32float',source=S.geometry(),governor=S.resolutionGovernor();
 const stats={backend:'webgpu',webglVersion:0,webgpu:true,contextLost:false,deviceLost:false,drawCalls:0,maskedDrawCalls:0,triangles:0,instances:0,uploadBytes:0,errorEvents:[],gpuTimingAvailable:features.includes('timestamp-query'),creations:0,sceneFormat:format,tonemap:config.tonemap,exposure:TONE_EXPOSURE[config.tonemap]*config.exposure,bloomLevels:0};
 let disposed=false,quality='auto',autoScale=1,runtimeMsaa=true,environment=null,world=[],lights=[],worldRevision=0,partitionState=null,worldIndex=S.spatialIndex([]),backgroundIndex=S.spatialIndex([]),chunks=new Map(),targets=null,shadowTarget=null,shadowLight=null,actorLightPlan=null;
 const buffers=new Set(),textures=new Set(),pipelines=new Map(),programs=new Map(),bindings=new Map(),samplers=new Map();
 initializeCleanup=()=>{disposed=true;try{context.unconfigure();}catch{}for(const b of buffers)b.destroy();for(const t of textures)t.destroy();buffers.clear();textures.clear();releaseDevice();};
 const view=new Float32Array(16),projection=new Float32Array(16),vp=new Float32Array(16),overlayProjection=new Float32Array(16),overlayVP=new Float32Array(16),relativeView=new Float32Array(16),shadowMatrices=new Float32Array(48),shadowViewMatrix=new Float32Array(16),shadowProjection=new Float32Array(16),shadowMatrix=new Float32Array(16);
 // TAA (0.3.60) : matrices sans gigue (reprojection, effets, cockpit) et état de l'historique.
 // La reprojection du TAA se calcule en double précision : inverser en 32 bits une perspective profonde (proche 4,5 cm)
 // placée à des kilomètres de l'origine décalait l'historique de 0,2 à 1 pixel à caméra fixe, et le flou s'accumulait.
 const projStable=new Float32Array(16),vpStable=new Float32Array(16),reproject=new Float32Array(16),taaStable=new Float64Array(16),taaProjection=new Float64Array(16),taaView=new Float64Array(16),taaPrevVp=new Float64Array(16),taaInverse=new Float64Array(16),taaReproject=new Float64Array(16),taaPrevEye=new Float32Array(3),taaPrevForward=new Float32Array(3),taaJitter=new Float32Array(2);
 // L'historique appartient aux seuls rendus avec fx.taa : un rendu secondaire sans TAA (rétroviseur, glace) passe
 // entre deux images sans le toucher. Un écart de plus de 0,25 s entre deux images TAA le remet à zéro.
 let runtimeTaa=false,taaSequence=0,taaHistoryValid=false,taaWidth=0,taaHeight=0,taaPrevTime=0;
 const lightPositions=new Float32Array(36),lightColors=new Float32Array(36),lightRanges=new Float32Array(12),lightDirections=new Float32Array(36),lightCones=new Float32Array(24);
 const foveaWorld=new Float32Array(4),foveaSsr=new Float32Array(4);
 const staticCaches=Array.from({length:5},()=>({entries:[],batch:S.pack([]),buffer:null,capacity:0})),dynamicSlot={},overlaySlot={},fxSlot={},overlayFxSlot={},crowdSlot={},pdrSlots=[];
 const overlayView=options.cullRigidOverlay?S.rigidOverlayView(source):null;
 const effectView=options.cullRigidEffects?S.rigidOverlayView(source):null;
 const packDynamic=S.instancePacker(),packOverlay=S.instancePacker(),packFx=S.effectsPacker(),packOverlayFx=S.effectsPacker();
 const localWind=S.localWindState(),windFrame=localWind.frame,lotView=S.lotViewState(),colourRadii={horizontal:0,vertical:0},terrainView=S.terrainViewState(),vegetation=S.vegetationFrame(),vegetationState=vegetation.frame;
 const ordinary=[],overlay=[],particles=[],overlayParticles=[];
 let nappes=[],lots=[],lampCasters=[];const chunkCategories=new WeakMap(),chunkState={index:null,epoch:0};
 const gpu={device,adapter,context,format,canvasFormat,depthFormat,samples:config.msaa?4:1,generation:1,shadowView:null,config,vignette:config.vignette,lineaire:true};
 const onError=event=>{const message=event.error?.message||String(event.error);stats.errorEvents.push(message);if(stats.errorEvents.length>32)stats.errorEvents.shift();options.onError?.(event.error);};
 device.addEventListener('uncapturederror',onError);
 const preparations=new Map();
 const stopLoss=observeLoss(device,info=>{stats.contextLost=stats.deviceLost=true;cancelPreparations();if(!disposed)options.onDeviceLost?.(info);});
 removeObservers=()=>{device.removeEventListener?.('uncapturederror',onError);stopLoss();};
 // stats.creations : tampons, textures et pipelines créés pendant draw (le préchauffage compte à part, warm.creations).
 let counting=false,retained=false,warm=null;
 function created(n){if(counting)stats.creations+=n;else if(warm)warm.creations+=n;}
 function buffer(data,usage,label){const size=Math.max(4,align(typeof data==='number'?data:data.byteLength)),b=device.createBuffer({label,size,usage:usage|GPUBufferUsage.COPY_DST});buffers.add(b);created(1);if(typeof data!=='number'&&data.byteLength){try{device.queue.writeBuffer(b,0,data);}catch(error){freeBuffer(b);throw error;}}return b;}
 function freeBuffer(b){if(b){buffers.delete(b);b.destroy();}}
 function texture(width,height,texFormat=format,sampleCount=1,layers=1,mipLevelCount=1,label='FERRO texture'){
  const t=device.createTexture({label,size:{width,height,depthOrArrayLayers:layers},format:texFormat,sampleCount,mipLevelCount,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING|(sampleCount===1?GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST:0)});textures.add(t);created(1);return {texture:t,view:t.createView({dimension:layers>1?'2d-array':'2d'}),width,height,format:texFormat,sampleCount,layers,mipLevelCount};
 }
 function freeTexture(t){if(t){textures.delete(t.texture);t.texture.destroy();}}
 function sampler(kind='linear'){if(!samplers.has(kind))samplers.set(kind,device.createSampler(kind==='comparison'?{compare:'less-equal',magFilter:'linear',minFilter:'linear'}:kind==='pbr'?{addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',maxAnisotropy:options.materialAnisotropy===16?16:8}:kind==='nearest'?{magFilter:'nearest',minFilter:'nearest',mipmapFilter:'nearest'}:{magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'}));return samplers.get(kind);}
 const registeredIndexing=options.indexRegisteredShapes===true;
 const primitiveIndexing=options.indexPrimitives===true||registeredIndexing?S.indexPrimitiveVertices(source,registeredIndexing):null;
 stats.primitiveIndexing=!!primitiveIndexing;stats.primitiveIndexStats=primitiveIndexing?.stats||null;
 const groundIndex=S.groundCoverGeometry(source,primitiveIndexing?.indices||source.indices);stats.groundCoverIndex=groundIndex.stats;
 // Les deux faces d'une feuille opaque ont des normales distinctes, mais
 // le soleil ne lit que les positions. Conserver l'ordre des deux triangles
 // et leur orientation, même pour les normales du houppier qui divergent.
 const shadowCards=new Map();
 function geometryIndices(base){
  if(!registeredIndexing||!options.cullRigidSunCasters)return buffer(base,GPUBufferUsage.INDEX,'FERRO indices');
  const indices=source.indices,v=new Uint32Array(source.vertices.buffer,source.vertices.byteOffset,source.vertices.length);
  const same=(a,b)=>{a*=6;b*=6;return v[a]===v[b]&&v[a+1]===v[b+1]&&v[a+2]===v[b+2];};
  let size=0;
  next:for(const name of Object.keys(source.ranges)){
   const shape=source.ranges[name],first=shape.offset/4;
   if(shape.count<48||shape.count%6!==0)continue;
   let opposite=options.doubleTrees===true;
   for(let j=first;j<first+shape.count;j+=6){
    if(!same(indices[j],indices[j+3])||!same(indices[j+1],indices[j+5])||!same(indices[j+2],indices[j+4]))continue next;
    // En couleur, le verso n'est déductible que si chaque normale
    // est exactement opposée à celle du même sommet du recto.
    if(opposite)for(let k=0;k<3;k++){
     const x=indices[j+k]*6,y=indices[j+(k?6-k:3)]*6,p=source.vertices;
     if(p[x+3]!==-p[y+3]||p[x+4]!==-p[y+4]||p[x+5]!==-p[y+5]){opposite=false;break;}
    }
   }
   const entry={first,count:shape.count,offset:base.byteLength+size*4};
   shadowCards.set(name,entry);size+=shape.count;
   if(opposite){entry.front={count:shape.count/2,offset:base.byteLength+size*4};size+=shape.count/2;}
  }
  if(!size)return buffer(base,GPUBufferUsage.INDEX,'FERRO indices');
  const cards=new Uint32Array(size);let at=0;
  for(const shape of shadowCards.values()){
   const start=at;
   for(let j=shape.first;j<shape.first+shape.count;j+=6){
    for(let k=0;k<3;k++){
     const x=indices[j+k];let shared=x;
     for(let q=at-1;q>=start&&q>=at-12;q--)if(same(x,cards[q])){shared=cards[q];break;}
     cards[at++]=shared;
    }
    cards[at]=cards[at-3];cards[at+1]=cards[at-1];cards[at+2]=cards[at-2];at+=3;
   }
   // Les normales de deux triangles recto voisins peuvent différer.
   // Le flux couleur garde les indices d'origine, jamais ceux de l'ombre.
   if(shape.front)for(let j=shape.first;j<shape.first+shape.count;j+=6){
    cards[at++]=indices[j];cards[at++]=indices[j+1];cards[at++]=indices[j+2];
   }
  }
  const b=buffer(base.byteLength+cards.byteLength,GPUBufferUsage.INDEX,'FERRO indices');
  device.queue.writeBuffer(b,0,base);device.queue.writeBuffer(b,base.byteLength,cards);
  return b;
 }
 const vbo=buffer(source.vertices,GPUBufferUsage.VERTEX,'FERRO geometry'),ibo=geometryIndices(groundIndex.indices);
 const white=texture(1,1,'rgba8unorm'),whiteDepth=texture(1,1,depthFormat);device.queue.writeTexture({texture:white.texture},new Uint8Array([255,255,255,255]),{},[1,1]);
 gpu.shadowView=whiteDepth.view;
 const clear=device.createCommandEncoder();clear.beginRenderPass({colorAttachments:[],depthStencilAttachment:{view:whiteDepth.view,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}}).end();device.queue.submit([clear.finish()]);
 const copyModule=device.createShaderModule({label:'FERRO texture copy/mipmap',code:COPY}),depthResolveModule=device.createShaderModule({label:'FERRO MSAA depth resolve',code:RESOLVE_DEPTH});let photoResolvePipeline=null;
 const copyLayout=device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:'float'}},{binding:1,visibility:GPUShaderStage.FRAGMENT,sampler:{type:'filtering'}}]}),copyPipelineLayout=device.createPipelineLayout({bindGroupLayouts:[copyLayout]});
 const copyPipelines=new Map(),copyBindings=new WeakMap();
 function copyPipeline(targetFormat){if(!copyPipelines.has(targetFormat)){copyPipelines.set(targetFormat,device.createRenderPipeline({label:'FERRO copy '+targetFormat,layout:copyPipelineLayout,vertex:{module:copyModule,entryPoint:'vs'},fragment:{module:copyModule,entryPoint:'fs',targets:[{format:targetFormat}]},primitive:{topology:'triangle-list'}}));created(1);}return copyPipelines.get(targetFormat);}
 // TAA : remplit la cible 4× du cockpit avec l'image résolue (chaque échantillon reçoit la couleur du pixel).
 function copyPipelineMsaa(targetFormat){const key=targetFormat+':4';if(!copyPipelines.has(key)){copyPipelines.set(key,device.createRenderPipeline({label:'FERRO copy '+key,layout:copyPipelineLayout,vertex:{module:copyModule,entryPoint:'vs'},fragment:{module:copyModule,entryPoint:'fs',targets:[{format:targetFormat}]},primitive:{topology:'triangle-list'},depthStencil:{format:depthFormat,depthWriteEnabled:false,depthCompare:'always'},multisample:{count:4}}));created(1);}return copyPipelines.get(key);}
 function copyBind(view){let group=copyBindings.get(view);if(!group){group=device.createBindGroup({layout:copyLayout,entries:[{binding:0,resource:view},{binding:1,resource:sampler()}]});copyBindings.set(view,group);}return group;}
 let optiqueOutils=null;
 function optiquePrete(alterner,profondeurDeChamp){
  if(!optiqueOutils){
   const module=device.createShaderModule({label:'FERRO finition optique',code:outdoor?OPTIQUE_WGSL.replace('compactContact=false','compactContact=true'):OPTIQUE_WGSL}),F=GPUShaderStage.FRAGMENT;
   const layout=device.createBindGroupLayout({label:'FERRO finition optique',entries:[{binding:0,visibility:F,buffer:{type:'uniform'}},{binding:1,visibility:F,texture:{sampleType:'depth'}},{binding:2,visibility:F,texture:{sampleType:'float'}},{binding:3,visibility:F,sampler:{type:'filtering'}},{binding:4,visibility:F,texture:{sampleType:'float'}}]});
   const faire=(entree,cible,constants)=>device.createRenderPipeline({label:'FERRO optique '+entree,layout:device.createPipelineLayout({bindGroupLayouts:[layout]}),vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:entree,constants,targets:[{format:cible}]},primitive:{topology:'triangle-list'}});
   const tampon=device.createBuffer({label:'FERRO optique',size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});buffers.add(tampon);
   optiqueOutils={layout,faire,tampon,valeurs:new Float32Array(24),contacts:[],finitions:[]};created(1);
  }
  // Deux canaux de visibilité à huit bits. Même grille et précision.
  // Une variante par mode réellement rencontré, y compris après redimensionnement.
  const o=optiqueOutils,a=Number(alterner),b=a+2*Number(profondeurDeChamp);
  if(!o.contacts[a]){o.contacts[a]=o.faire('contact','rg8unorm',{alterner});created(1);}
  if(!o.finitions[b]){o.finitions[b]=o.faire('finir',format,{alterner,profondeurDeChamp});created(1);}
  o.contact=o.contacts[a];o.finir=o.finitions[b];
  return o;
 }
 const depthResolvePipeline=device.createRenderPipeline({label:'FERRO MSAA depth resolve',layout:'auto',vertex:{module:depthResolveModule,entryPoint:'vs'},fragment:{module:depthResolveModule,entryPoint:'fs',targets:[]},primitive:{topology:'triangle-list'},depthStencil:{format:depthFormat,depthWriteEnabled:true,depthCompare:'always'}});
 // Programme naturel explicite, sans changement du profil historique.
 const outdoor=options.naturalLighting===true&&!options.ombresPhoto;
 stats.naturalLighting=outdoor;
 async function loadProgram(name){const d=shaderSet[name==='world'?(outdoor?'exterior':options.ombresPhoto?'worldPhoto':name):name==='sky'&&outdoor?'cloudscape':name];if(!d)throw Error('Shader WebGPU absent : '+name);const vertex=device.createShaderModule({label:'FERRO '+name+(d.fragment===d.vertex?'':' vertex'),code:d.vertex}),fragment=d.fragment===d.vertex?vertex:d.fragment?device.createShaderModule({label:'FERRO '+name+' fragment',code:d.fragment}):null,fragmentMasked=d.fragmentMasked?device.createShaderModule({label:'FERRO '+name+' masked fragment',code:d.fragmentMasked}):null;
  const fragmentCoverage=name==='world'&&options.prepassMasked&&d.fragmentCoverage?device.createShaderModule({label:'FERRO world coverage',code:d.fragmentCoverage}):null;
  const terrain=outdoor&&name==='world'?device.createShaderModule({label:'FERRO terrain naturel',code:shaderSet.landscape.fragment}):null;
  for(const module of new Set([vertex,fragment,fragmentMasked,fragmentCoverage,terrain].filter(Boolean))){const info=await module.getCompilationInfo();const errors=info.messages.filter(x=>x.type==='error');if(errors.length)throw Error(name+': '+errors.map(x=>x.lineNum+':'+x.message).join('\n'));}
  const entries=[{binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{type:'uniform',minBindingSize:d.uniforms.byteLength}}];
  for(const t of d.textures||[]){entries.push({binding:t.binding,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,texture:{sampleType:t.sampleType||'float',viewDimension:t.dimension||'2d',multisampled:false}});if(t.samplerBinding!==undefined)entries.push({binding:t.samplerBinding,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,sampler:{type:t.samplerType|| (t.sampleType==='depth'?'non-filtering':'filtering')}});}
  const layout=device.createBindGroupLayout({label:'FERRO '+name+' bindings',entries}),pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[layout]});const p={name,descriptor:d,vertex,fragment,fragmentMasked,fragmentCoverage,terrain,layout,pipelineLayout};programs.set(name,p);return p;
 }
 const loaded=await Promise.allSettled(['world','depth','sky','fx','post','ssr','taa'].map(loadProgram));
 for(const result of loaded)if(result.status==='rejected')throw result.reason;
 const fastLeaves=!!(options.leafOnly!==false&&programs.get('world').descriptor.leafOnly&&programs.get('world').fragmentCoverage);
 const fastTrees=!!(options.treeMaterial!==false&&programs.get('world').descriptor.treeMaterial);
 const fastCards=fastTrees&&options.doubleTrees===true&&programs.get('world').descriptor.doubleTreeEntryPoint;
 const fastTerrain=!!(options.rigidSmooth!==false&&programs.get('world').descriptor.rigidSmooth);
 // 0.3.91 (15/12/2026) : un pipeline du monde existe en deux modes du catalogue. Le mode groupé (plusieurs définitions)
 // reçoit la constante ferro_ground_grouped sur les étages qui la déclarent (manifeste : groundGrouped) et porte « :g »
 // en fin de clé ; le mode ordinaire garde la clé, le descripteur et le code d'avant. Un étage qui ne lit aucune matière
 // n'a qu'un mode.
 let groundGrouped=false;const pipelineSpecs=new Map();
 function pipelineSpec(name,{samples=gpu.samples,background=false,overlay=false,nappe=false,front=false,target=format,masked=false,phase=0,leaf=false,smooth=false,tree=0}={}){return {name,samples,background,overlay,nappe,front,target,masked,phase,leaf,smooth,tree};}
 const pipelineKey=(s,grouped)=>[s.name,s.samples,s.background,s.overlay,s.nappe,s.front,s.target,s.masked].join(':')+(s.tree?':tree'+s.tree:'')+(s.leaf?':leaf':'')+(s.smooth?':smooth':'')+(s.phase?':'+s.phase:'')+(grouped?':g':'');
 const fragmentStage=(p,s)=>s.phase===1?'fragmentCoverage':s.masked&&p.fragmentMasked?'fragmentMasked':s.nappe&&p.terrain?'terrain':'fragment';
 const usesGroundGroups=(p,stage)=>stage==='terrain'?shaderSet.landscape.groundGrouped?.includes('fragment'):p.descriptor.groundGrouped?.includes(stage);
 const groupable=s=>{const p=programs.get(s.name);return !!p&&!!p[fragmentStage(p,s)]&&!!usesGroundGroups(p,fragmentStage(p,s));};
 function pipeline(name,options){
  const spec=pipelineSpec(name,options),grouped=groundGrouped&&groupable(spec),key=pipelineKey(spec,grouped);if(pipelines.has(key))return pipelines.get(key);
  const result=device.createRenderPipeline(pipelineDescriptor(spec,grouped,key));created(1);pipelines.set(key,result);pipelineSpecs.set(key,{spec,grouped});return result;
 }
 // Variantes du monde déjà employées, compilées dans l'autre mode sans bloquer l'image ; le changement de mode attend
 // leur fin. Un échec rejette la promesse et laisse le mode courant en place.
 function prepareGroundPipelines(grouped){
  const jobs=[];
  for(const [key,{spec,grouped:mode}] of [...pipelineSpecs]){
   if(!groupable(spec)||mode===grouped)continue;
   const target=pipelineKey(spec,grouped);if(pipelines.has(target))continue;
   const descriptor=pipelineDescriptor(spec,grouped,target);
   jobs.push((typeof device.createRenderPipelineAsync==='function'?device.createRenderPipelineAsync(descriptor):Promise.resolve().then(()=>device.createRenderPipeline(descriptor))).then(result=>{if(disposed)return;pipelines.set(target,result);pipelineSpecs.set(target,{spec,grouped});created(1);}));
  }
  return Promise.all(jobs);
 }
 function pipelineDescriptor({name,samples,background,overlay,nappe,front,target,masked,phase,leaf,smooth,tree},grouped,key){
  const p=programs.get(name),mesh=name==='world'||name==='depth'||name==='fx',depth=name==='depth',blend=name==='fx'?{color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha',operation:'add'},alpha:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha',operation:'add'}}:undefined;
  const descriptor={label:'FERRO '+key,layout:p.pipelineLayout,vertex:{module:p.vertex,entryPoint:p.descriptor.vertexEntryPoint||'main',buffers:mesh?(nappe==='rigid'?RIGID_TERRAIN:nappe?[GEOMETRY[0],{...GEOMETRY[1],stepMode:'vertex'}]:GEOMETRY):[]},primitive:{topology:'triangle-list',frontFace:'ccw',cullMode:front?'front':(mesh&&!nappe)?'back':'none'},multisample:{count:samples}};
  // LOT 0.2 : le fragment opaque du monde n'a aucun discard ; la profondeur opaque n'a pas d'étage fragment.
  const stage=fragmentStage(p,{phase,masked,nappe}),fragment=p[stage];
  if(phase===1&&p.descriptor.coverageEntryPoint)descriptor.vertex.entryPoint=p.descriptor.coverageEntryPoint;
  if(fragment)descriptor.fragment={module:fragment,entryPoint:p.descriptor.fragmentEntryPoint||'main',targets:depth?[]:[{format:target,...(blend?{blend}:{})}]};
  if(fragment&&grouped&&usesGroundGroups(p,stage))descriptor.fragment.constants={ferro_ground_grouped:1};
  if(phase===4){
   descriptor.primitive.cullMode='none';
   if(!depth)descriptor.fragment.entryPoint=p.descriptor.doubleTreeEntryPoint;
  }
  if(tree===27.125){
   descriptor.primitive.cullMode='none';
   descriptor.vertex.buffers=[phase===1?{arrayStride:36,attributes:GEOMETRY[0].attributes}:CARTE,GEOMETRY[1]];
   descriptor.vertex.constants={ferro_tree:tree};
   if(phase===2){
    descriptor.vertex.entryPoint=descriptor.fragment.entryPoint=p.descriptor.doubleLeafEntryPoint;
    descriptor.fragment.constants={...descriptor.fragment.constants,ferro_tree:tree};
   }
  }else if(tree){
   descriptor.vertex.constants={ferro_tree:tree};
   descriptor.fragment.constants={...descriptor.fragment.constants,ferro_tree:tree};
  }
  if(leaf)descriptor.fragment.constants={...descriptor.fragment.constants,ferro_leaf_only:1};
  if(smooth)descriptor.fragment.constants={...descriptor.fragment.constants,ferro_rigid_smooth:1};
  if(mesh||name==='sky')descriptor.depthStencil={format:depthFormat,depthWriteEnabled:mesh&&name!=='fx'&&!background,depthCompare:background||name==='sky'&&!outdoor?'always':'less-equal',...(depth?{depthBias:2,depthBiasSlopeScale:1.1}:{})};
  if(phase===1)descriptor.fragment.targets[0].writeMask=0;
  if(phase===2){descriptor.depthStencil.depthCompare='equal';descriptor.depthStencil.depthWriteEnabled=false;}
  return descriptor;
 }
 // Élargissement du halo : le niveau inférieur s'ajoute au niveau courant ; l'alpha (tuiles de reflet) est conservé.
 let additivePost=null;
 function postAdditive(){
  if(!additivePost){const p=programs.get('post');additivePost=device.createRenderPipeline({label:'FERRO post additive '+format,layout:p.pipelineLayout,vertex:{module:p.vertex,entryPoint:p.descriptor.vertexEntryPoint||'main'},fragment:{module:p.fragment,entryPoint:p.descriptor.fragmentEntryPoint||'main',targets:[{format,blend:{color:{srcFactor:'one',dstFactor:'one',operation:'add'},alpha:{srcFactor:'zero',dstFactor:'one',operation:'add'}}}]},primitive:{topology:'triangle-list'}});created(1);}
  return additivePost;
 }
 // Seuils historiques du halo (valeurs affichées) ramenés en radiance exposée par l'inverse exact de la courbe de 0.3.38.
 const bloomKnee=config.bloom.map(d=>{const x=Math.pow(Math.min(d,.999),2.2);return .76*x/(1-x);});
 function toneSettings(fx){const name=Object.hasOwn(TONEMAPS,fx.tonemap)?fx.tonemap:config.tonemap,user=Number.isFinite(fx.exposure)&&fx.exposure>0?Math.min(16,fx.exposure):config.exposure;return {name,index:TONEMAPS[name],exposure:TONE_EXPOSURE[name]*user};}
 function bind(name,slot,values,textureValues={}){
  if(name==='world'||name==='depth'){values.uWindStrength=vegetationState.strength;if(values.uWindTime)values.uWindGale=weatherFrame?.gale;values.uGroundCoverEye=vegetationState.eye;values.uGroundCoverDensity=vegetationState.density;values.uGroundCoverRange=vegetationState.range;}
  const p=programs.get(name),d=p.descriptor,key=name+':'+slot;let b=bindings.get(key);
  if(!b){
   const data=new ArrayBuffer(d.uniforms.byteLength),uniform=buffer(data,GPUBufferUsage.UNIFORM,key);
   const entries=[{binding:0,resource:{buffer:uniform,size:d.uniforms.byteLength}}];
   const textures=(d.textures||NONE).map(t=>{
    const view={binding:t.binding,resource:null};entries.push(view);
    const sampling=t.samplerBinding===undefined?null:{binding:t.samplerBinding,resource:null};
    if(sampling)entries.push(sampling);
    const fallback=sampling&&sampler(t.samplerType==='comparison'?'comparison':t.samplerType==='non-filtering'||t.sampleType==='depth'?'nearest':t.name.startsWith('uPbr')||t.name.startsWith('uGround')?'pbr':'linear');
    return {name:t.name,view,sampling,fallback,texture:t.sampleType==='depth'?whiteDepth:white};
   });
   b={data,uniform,write:uniformWriter(data,d.uniforms.fields),entries,textures,group:null};bindings.set(key,b);
  }
  b.write(values);device.queue.writeBuffer(b.uniform,0,b.data);stats.uniformUploadBytes=(stats.uniformUploadBytes||0)+b.data.byteLength;
  let changed=!b.group;
  for(const t of b.textures){
   const value=textureValues[t.name]||t.texture,view=value.view||value;
   if(t.view.resource!==view){t.view.resource=view;changed=true;}
   if(t.sampling){const s=value.sampler||t.fallback;if(t.sampling.resource!==s){t.sampling.resource=s;changed=true;}}
  }
  if(changed)b.group=device.createBindGroup({label:key,layout:p.layout,entries:b.entries});
  return b.group;
 }
 // LOT 0.4 : cuisson d'amorçage (motifs-mères, LUT de BRDF). Une banque de FMaterials n'est plus dessinée dans des canvas :
 // boot_bake.wgsl écrit ses couches PBR et leurs mips ; une banque d'hôte garde le chemin des images. Sans compute (faux
 // périphériques des essais), la cuisson s'efface et la banque de FMaterials est chargée puis envoyée comme en 0.3.39.
 // Seul draw lit pbr et pbrReady : settleMaterials les remplit à la fin de create.
 const pbr=[];let pbrReady=0;
 // FERRO 0.3.53 : bibliothèque de sols. Sans cuisson, une vue 2d-array du blanc tient la liaison et uGroundReady reste nul.
 // 0.3.91 (15/12/2026) : ground porte le groupe 0 (couleur, détail), groundExtra les groupes 1 et 2, lus seulement par
 // les pipelines groupés ; sans eux, la même vue blanche tient leurs liaisons.
 const ground=[],groundExtra=[[],[]];let groundReady=0,groundGroups=[],groundResidence=null;const groundFallback={view:white.texture.createView({dimension:'2d-array'})};
 stats.bootBake={pbr:'none',motifs:0,motifSize:BAKE.motifSize,motifLevels:BAKE.motifLevels,slopeGain:SLOPE_GAIN,lutSize:BAKE.lutSize,dispatches:0,bytes:null,gpuMs:null,error:null};
 const materialRange=new Float32Array(4),materialSampling=new Float32Array(GROUND_ENTRIES*4),materialPlace=new Float32Array(Math.ceil(GROUND_ENTRIES/4)*4);
 const maxDimension=()=>device.limits?.maxTextureDimension2D||8192;
 const groundEntry=(texture,g)=>({texture,view:texture.createView({dimension:'2d-array'}),width:g.size,height:g.size,format:texture.format,sampleCount:1,layers:g.layers.length,mipLevelCount:g.levels});
 function installGroups(plan,groups){
  const entries=groups.map(g=>[groundEntry(g.albedo,g),groundEntry(g.detail,g)]),sampler=ground[0]?.sampler;
  for(const pair of entries)for(const e of pair)if(sampler)e.sampler=sampler;
  for(const g of groundGroups)if(!groups.includes(g)){textures.delete(g.albedo);textures.delete(g.detail);g.albedo.destroy();g.detail.destroy();}
  for(const g of groups){textures.add(g.albedo);textures.add(g.detail);}
  groundGroups=groups;groundResidence=plan;groundGrouped=plan.grouped;
  ground.splice(0,ground.length,...entries[0]);groundExtra[0]=entries[1]||[];groundExtra[1]=entries[2]||[];
  materialPlace.set(plan.place);groundReady=1;materialRange[3]=groups[0].levels-1;
  Object.assign(stats.bootBake,{ground:'gpu',groundSize:groups[0].size,groundLevels:groups[0].levels});
  stats.bootBake.bytes.ground=plan.bytes;
  const r=stats.bootBake.residence||(stats.bootBake.residence={transitions:0,peak:null,planned:null,ms:null,error:null});
  Object.assign(r,{source:plan.size,grouped:plan.grouped,bytes:plan.bytes,groups:groups.map(g=>({size:g.size,layers:g.layers.slice(),bytes:g.bytes}))});
 }
 function installGround(bake){
  const plan=materialResidence({size:bake.groundSize},maxDimension()),g=plan.groups[0];
  installGroups(plan,[{size:g.size,levels:g.levels,layers:g.layers,bytes:g.bytes,source:plan.size,albedo:bake.ground[0],detail:bake.ground[1]}]);
 }
 // Plan d'une configuration et coût de sa bascule depuis l'état résident, sans rien allouer ni cuire.
 function materialPlan(config={}){
  const plan=materialResidence({...config,size:config.size??groundResidence?.size??BAKE.groundSize},maxDimension());
  const move=groundReady?groundTransition(plan,groundGroups,groundResidence?.size):null;
  return {size:plan.size,grouped:plan.grouped,bytes:plan.bytes,resident:plan.resident.slice(),groups:plan.groups.map(g=>({size:g.size,layers:g.layers.slice(),bytes:g.bytes})),
   transition:move&&{current:move.current,next:move.next,fresh:move.fresh,temp:move.temp,peak:move.peak,kept:move.kept,copies:move.copies,bakes:move.bakes,pipelines:plan.grouped!==groundGrouped}};
 }
 const samePlan=(a,b)=>!!a&&!!b&&a.size===b.size&&a.groups.length===b.groups.length&&a.groups.every((g,i)=>g.size===b.groups[i].size&&g.layers.join()===b.groups[i].layers.join());
 // Une seule bascule en vol. L'ancien catalogue reste lisible jusqu'à ce que le nouveau soit cuit, ses pipelines prêts
 // et ses commandes terminées ; l'échange se fait alors entre deux images. Un échec, d'allocation ou de validation, rend
 // tout ce qui a été créé et laisse l'ancien en place. Un simple réglage de filtre ne recuit rien.
 let materialJob=Promise.resolve(),materialRevision=0;
 async function switchGround(plan,revision){
  const residence=stats.bootBake.residence,move=groundTransition(plan,groundGroups,groundResidence?.size),start=G.performance?.now?.()??Date.now();
  const stale=()=>disposed||revision!==materialRevision||stats.deviceLost;
  let job=null,allocated=0,installed=false;
  try{
   const pipelines=move.bakes?await groundBaker(device):null;
   if(stale())return false;
   const scoped=async run=>{
    device.pushErrorScope('out-of-memory');device.pushErrorScope('validation');let thrown=null,validation,allocation;
    try{run();}catch(e){thrown=e;}finally{validation=device.popErrorScope();allocation=device.popErrorScope();}
    const error=(await Promise.all([validation,allocation])).find(Boolean);
    if(thrown)throw thrown;if(error)throw Error(error.message||'Allocation des matières impossible');
   };
   await scoped(()=>{job=allocateGroundGroups(device,{plan,move,track:bytes=>{allocated+=bytes;}});});
   residence.peak=move.current+allocated;residence.planned=move.peak;
   const copies=job.work.filter(w=>w.from),bakes=job.work.filter(w=>!w.from);
   if(copies.length)await scoped(()=>encodeGroundWork(device,job,copies,pipelines));
   for(const w of bakes){
    if(stale())return false;
    await scoped(()=>encodeGroundWork(device,job,[w],pipelines));
    await device.queue.onSubmittedWorkDone();
   }
   // Les pipelines du monde de l'autre mode se compilent pendant que l'image continue avec l'ancien catalogue.
   if(plan.grouped!==groundGrouped)await prepareGroundPipelines(plan.grouped);
   await device.queue.onSubmittedWorkDone();
   if(stale())return false;
   job.release();installGroups(plan,job.groups);installed=true;
   residence.transitions++;residence.ms=(G.performance?.now?.()??Date.now())-start;residence.error=null;
   return true;
  }catch(error){
   residence.error=String(error?.message||error).slice(0,200);
   throw error;
  }finally{
   if(job&&!installed)job.destroy();
  }
 }
 function setMaterialSampling(config={}){
  const revision=++materialRevision;
  materialJob=materialJob.catch(()=>{}).then(async()=>{
   if(disposed||revision!==materialRevision)return false;
   const size=materialDimension(device,config.size??groundResidence?.size??BAKE.groundSize);
   const aniso=config.anisotropy??8;
   if(!Number.isInteger(aniso)||aniso<1||aniso>16)throw RangeError('Anisotropie invalide');
   if(!groundReady)throw Error('Catalogue WebGPU indisponible');
   const plan=materialResidence({...config,size},maxDimension());
   if(!samePlan(plan,groundResidence)&&!await switchGround(plan,revision))return false;
   // Limites de lecture rapportées à la source, comme en 0.3.90 : une couche résidente à R < S lit les mêmes niveaux,
   // décalés de log2(S/R), avec les mêmes gradients.
   const finite=(v,d,min,max)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):d;
   const start=finite(config.near,5,0,1e5),end=finite(config.far,100,start+.01,1e6);
   let active=false;
   for(let i=0;i<GROUND_ENTRIES;i++){
    const c=config.layers?.[i],tile=finite(c?.tile,1,.05,20),limit=finite(c?.size,size,1,size);
    const near=finite(c?.near,1,.125,8),far=finite(c?.far,1,.125,8);
    materialSampling.set([1/tile,limit<size?1/limit:0,near,far],4*i);
    if(limit<size||tile!==1||near!==1||far!==1)active=true;
   }
   materialRange.set([start,Math.max(end,start+.01),active?1:0]);
   const key='material-'+aniso;
   if(!samplers.has(key))samplers.set(key,device.createSampler({addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',maxAnisotropy:aniso}));
   for(const t of ground.concat(...groundExtra,pbr))t.sampler=samplers.get(key);
   stats.bootBake.anisotropy=aniso;
   return true;
  });
  return materialJob;
 }
 async function settleMaterials(){
 const {bake=null,error}=await baking;if(error)stats.bootBake.error=String(error?.message||error).slice(0,200);
 if(bake){
  for(const t of bake.textures)textures.add(t);created(bake.textures.length);
  Object.assign(stats.bootBake,{motifs:BAKE.motifs,dispatches:bake.dispatches,bytes:bake.bytes});bake.gpuMs.then(ms=>{stats.bootBake.gpuMs=ms;});
  gpu.motifs={texture:bake.motifs,view:bake.motifs.createView({dimension:'2d-array'}),layers:BAKE.motifs,size:BAKE.motifSize,levels:BAKE.motifLevels,format:'rgba8unorm',slopeGain:SLOPE_GAIN};
  gpu.brdfLut={texture:bake.lut,view:bake.lut.createView({dimension:'2d'}),size:BAKE.lutSize,format:'rgba16float'};
  if(bake.ground)installGround(bake);
 }
 if(bake?.pbr){
  for(const t of bake.pbr)pbr.push({texture:t,view:t.createView({dimension:'2d-array'}),width:BAKE.pbrSize,height:BAKE.pbrSize,format:t.format,sampleCount:1,layers:BAKE.pbrLayers,mipLevelCount:BAKE.pbrLevels});
  pbrReady=1;stats.pbrLayers=BAKE.pbrLayers;stats.bootBake.pbr='gpu';
 }else{
 if(proceduralPbr&&!bank.layers.length)await bank.load();
 // Same mathematically generated texture layers as WebGL, including all mip levels.
 const layers=options.materials?.layers||G.RADE?.materials?.layers||[],pbrSize=layers[0]?.diff.width||1;
 for(const [index,kind]of ['diff','nor_gl','rough'].entries()){
  const levels=Math.floor(Math.log2(pbrSize))+1,t=texture(pbrSize,pbrSize,index===0?'rgba8unorm-srgb':'rgba8unorm',1,Math.max(1,layers.length),levels,'FERRO procedural PBR '+kind);t.view=t.texture.createView({dimension:'2d-array'});pbr.push(t);
  if(layers.length){for(let layer=0;layer<layers.length;layer++)device.queue.copyExternalImageToTexture({source:layers[layer][kind]},{texture:t.texture,origin:[0,0,layer]},[pbrSize,pbrSize]);const enc=device.createCommandEncoder();for(let layer=0;layer<layers.length;layer++)for(let mip=1;mip<levels;mip++){const src=t.texture.createView({dimension:'2d',baseArrayLayer:layer,arrayLayerCount:1,baseMipLevel:mip-1,mipLevelCount:1}),dst=t.texture.createView({dimension:'2d',baseArrayLayer:layer,arrayLayerCount:1,baseMipLevel:mip,mipLevelCount:1});const pass=enc.beginRenderPass({colorAttachments:[{view:dst,loadOp:'clear',clearValue:[0,0,0,1],storeOp:'store'}]});pass.setPipeline(copyPipeline(t.format));pass.setBindGroup(0,copyBind(src));pass.draw(3);pass.end();}device.queue.submit([enc.finish()]);}
  else device.queue.writeTexture({texture:t.texture},new Uint8Array([128,128,255,255]),{},[1,1]);
 }
 pbrReady=layers.length?1:0;stats.pbrLayers=layers.length;stats.bootBake.pbr=layers.length?'images':'none';
 }
 }
 // Un flux qui grandit double sa capacité : pas de nouveau tampon à chaque image où le nombre d'instances monte.
 // LOT 0.2 de FERRO 0.4 : le pipeline opaque du monde n'a aucun discard (test de profondeur anticipé et élimination
 // des surfaces cachées). Un groupe d'instances passe au pipeline masqué si l'une d'elles peut rejeter des fragments,
 // selon les mêmes règles que les nuanceurs : prairie (drapeau 16), fondu d'opacité (marqueur hors de [0,1]), plan de
 // mer troué (matières 11,5 à 12,1) ; en profondeur, la mer animée (12,1 à 12,4) au lieu des plans troués. Le
 // feuilles découpées (27.125) rejettent dans les deux passes. Le
 // classement est fait à l'envoi des instances et rangé dans l'emplacement ; les groupes de l'hôte ne sont pas modifiés.
 // Seules des instances sans teinte du terrain ni encodage de nappe rigide
 // peuvent rendre la recette 7 constante pour tout un appel de dessin.
 const feuilleDecoupee=m=>m>27.06&&m<27.19;
 const feuilleSimple=(m,flags)=>m===27.125&&flags!==34&&flags!==66&&flags!==98;
 const FEUILLES=2,COUVERT=3;
 // Les touffes peuvent partager un lot avec des fleurs ou des arbustes. Seule
 // l’ancre de chaque touffe pilote vGroundCoverage. Un lot de 420 m peut donc
 // être visible alors que toutes ses touffes sont hors de portée.
 function couvertEteint(rows,at,count){
  const range=vegetationState.range,eye=vegetationState.eye;
  if(!(range[1]>range[0]))return false;
  const limit=(range[1]*1.00001+.01)**2;
  for(let i=0;i<count;i++,at+=16){
   const x=rows[at]-eye[0],y=rows[at+1]-eye[1],z=rows[at+2]-eye[2];
   if(!(x*x+y*y+z*z>limit))return false;
  }
  return true;
 }
 // Les lots panachés, les drapeaux de sol et les feuilles découpées
 // conservent le programme général. Ne figer ni la teinte ni le vent.
 function treeMaterial(m,flags){return fastTrees&&flags===2&&(m===27||m===26.375)?m:0;}
 function classifyMasks(slot,batch){
  const groups=batch.groups||NONE,values=batch.values,n=groups.length;
  if(!slot.maskColor||slot.maskColor.length<n){slot.maskColor=new Uint8Array(Math.max(8,n));slot.maskDepth=new Uint8Array(slot.maskColor.length);slot.tree=new Float32Array(slot.maskColor.length);}
  let any=0;
  for(let i=0;i<n;i++){
   const g=groups[i],first=g.offset>>2,end=first+g.count*16;let color=0,depth=0,leaves=fastLeaves,tree=treeMaterial(values[first+3],values[first+11]);
   for(let at=first;at<end;at+=16){
    const flags=values[at+11],marker=values[at+15],m=values[at+3];
    if(tree&&(m!==tree||flags!==2))tree=0;
    if(leaves&&feuilleSimple(m,flags)){color=depth=1;continue;}
    leaves=false;
    if(marker>1||marker<0||(flags&16)||feuilleDecoupee(m)){color=depth=1;break;}
    if(m>=11.5&&m<12.1)color=1;else if(m>12.1&&m<12.4)depth=1;
    if(color&&depth)break;
   }
   slot.tree[i]=color?0:tree;
   let cover=!!color&&!leaves;
   for(let at=first;cover&&at<end;at+=16)cover=(values[at+11]&16)!==0;
   slot.maskColor[i]=cover?COUVERT:color&&leaves?FEUILLES:color;slot.maskDepth[i]=depth;any|=color|depth;
  }
  slot.maskBatch=batch;slot.masked=any;
 }
 // Phase opaque : les groupes masqués sont différés dans une file réutilisée ; flushMasked les trace ensuite seuls sur
 // le pipeline masqué de la même passe. Hors phase, tout se trace sur le pipeline courant, comme avant 0.3.38.
 let maskPhase=false,maskDrawing=false,maskCount=0,maskDistance=0;const maskPool=[];
 // 0.3.70 : un groupe différé garde son champ de vision (sans lui, tous les arbres du lot étaient tracés) et sa distance.
 const nearestMask=(a,b)=>a.distance-b.distance||a.order-b.order;
 function deferMasked(kind,a,b,c,d,intersects=null){const r=maskPool[maskCount]||(maskPool[maskCount]={kind:0,a:null,b:null,c:null,d:null,intersects:null,distance:0,order:0});r.kind=kind;r.a=a;r.b=b;r.c=c;r.d=d;r.intersects=intersects;r.distance=maskDistance;r.order=maskCount;maskCount++;}
 function beginOpaque(){maskPhase=true;maskCount=0;maskDistance=0;}
 // À forte densité de végétation, fixer la profondeur des découpes avant d'éclairer.
 // Les deux passages emploient les mêmes sommets, le même uniforme et le même MSAA.
 // Refaire les découpes à égalité de profondeur respecte les cartes coplanaires
 // et l'ordre du peintre. Les ombres, superpositions et préchauffages restent simples.
 const masqueSimple=[0],masqueDouble=[1,2],masqueEgal=[2];
 function phasesMasque(){return !warm&&programs.get('world').fragmentCoverage?masqueDouble:masqueSimple;}
 // Du plus proche au plus lointain : la profondeur déjà écrite écarte les feuillages cachés avant leur éclairage.
 function sortMasked(name){if(name==='world'&&maskCount>1){const tail=maskPool.splice(maskCount);maskPool.sort(nearestMask);for(const r of tail)maskPool.push(r);}}
 // Ne changer que la passe d'éclairage. Conserver l'ordre des dessins, les masques et les lieurs.
 const leafPair={main:null,special:null,active:null};
 function leafPipelines(phase,main){
  if(phase!==2||!fastLeaves)return null;
  leafPair.active=leafPair.main=main;
  leafPair.special=pipeline('world',{masked:true,phase,leaf:true});
  return leafPair;
 }
 function useLeaves(pass,pair,leaf){
  const next=leaf?pair.special:pair.main;
  if(next!==pair.active){pass.setPipeline(next);pair.active=next;}
 }
 function drawMaskedPhase(pass,name,variant,phase){
  const main=pipeline(name,{...variant,masked:true,phase});pass.setPipeline(main);
  const instances=stats.instances,pair=leafPipelines(phase,main);
  for(let i=0;i<maskCount;i++){
   const r=maskPool[i];
   if(pair&&r.kind!==0)useLeaves(pass,pair,false);
   if(r.kind===0)renderBatch(pass,r.a,r.b,r.c,r.d,false,r.intersects,pair);
   else if(r.kind===1)renderGroundCover(pass,r.a,r.b,r.c,r.d);
   else if(r.kind===2){pass.setPipeline(pipeline(name,{...variant,nappe:r.a.rigid?'rigid':true,masked:true,phase}));drawNappe(pass,r.a);pass.setPipeline(main);}
   else warmCoverSubsets(pass,r.a,r.b);
   if(phase!==1)r.a=r.b=r.c=r.d=r.intersects=null;
  }
  if(pair)useLeaves(pass,pair,false);
  // Une seule instance visible, deux soumissions de triangles.
  if(phase===1)stats.instances=instances;
 }
 // 0.3.89 : sur un GPU à tuiles (Apple), un fragment qui peut être rejeté (discard) fait éclairer tout ce qui attend dans
 // la tuile, même ce que le feuillage cachera ensuite. La profondeur des découpes se fixe donc avant le monde opaque : le
 // test de profondeur écarte le terrain caché avant tout éclairage. La couleur suit à profondeur égale ; l'image ne change pas.
 function coverMasked(pass,name){
  if(!maskCount)return;
  sortMasked(name);
  const before=stats.drawCalls;maskDrawing=true;
  try{drawMaskedPhase(pass,name,undefined,1);}finally{maskDrawing=false;stats.maskedDrawCalls+=stats.drawCalls-before;}
 }
 function flushMasked(pass,name,variant,transitions,only){
  maskPhase=false;transitions?.();if(!maskCount)return;
  sortMasked(name);
  const before=stats.drawCalls,phases=only||(name==='world'&&!variant?phasesMasque():masqueSimple);
  maskDrawing=true;
  try{for(const phase of phases)drawMaskedPhase(pass,name,variant,phase);}
  finally{maskDrawing=false;maskCount=0;stats.maskedDrawCalls+=stats.drawCalls-before;}
 }
 // 0.3.89 : enregistreur de passe. Le parcours du monde s'y inscrit, puis se rejoue tel quel, dans le même ordre, après le
 // ciel et la profondeur des découpes. Une image interrompue ne laisse rien : begin() vide la liste.
 // 0.3.90 : chaque appel garde son nombre d'arguments. Chrome refuse un setBindGroup(i,g,undefined) explicite.
 const TRACE_METHODS=['setPipeline','setBindGroup','setVertexBuffer','setIndexBuffer','draw','drawIndexed','drawIndirect','drawIndexedIndirect'];
 const sceneTrace={list:[],
  begin(){this.list.length=0;return this;},
  replay(pass){
   const l=this.list;
   for(let i=0;i<l.length;i+=7){
    const f=pass[TRACE_METHODS[l[i]]],a=l[i+2],b=l[i+3],c=l[i+4],d=l[i+5],e=l[i+6];
    switch(l[i+1]){case 0:f.call(pass);break;case 1:f.call(pass,a);break;case 2:f.call(pass,a,b);break;case 3:f.call(pass,a,b,c);break;case 4:f.call(pass,a,b,c,d);break;default:f.call(pass,a,b,c,d,e);}
   }
   l.length=0;
  }};
 TRACE_METHODS.forEach((method,code)=>{sceneTrace[method]=function(a,b,c,d,e){this.list.push(code,arguments.length,a,b,ArrayBuffer.isView(c)?c.slice():c,d,e);};});
 function ensureSlot(slot,batch,update=true){const required=Math.max(4,batch.values.byteLength);if(!slot.buffer||slot.capacity<required){const size=slot.buffer?Math.max(required,slot.capacity*2):required;freeBuffer(slot.buffer);slot.buffer=buffer(size,GPUBufferUsage.VERTEX,'FERRO instances');slot.capacity=align(size);update=true;}if(update&&batch.values.byteLength){device.queue.writeBuffer(slot.buffer,0,batch.values);stats.uploadBytes+=batch.values.byteLength;}if(update||slot.maskBatch!==batch)classifyMasks(slot,batch);slot.batch=batch;return slot;}
 // L'hôte envoie l'union des acteurs du soleil, de la caméra et des glaces.
 // Chaque paire de passes garde ses propres volumes. Les quatre plans latéraux
 // viennent du VP effectif (objectif décentré, gigue comprise). On laisse les
 // plans de profondeur au rasteriseur, y compris au contact de l'habitacle.
 const clipActors=options.cullRigidActors===true;
 const actorPlanes=new Float64Array(16);
 function prepareActorView(){
  if(!clipActors||warm)return null;
  for(let i=0;i<4;i++){
   const k=i>>1,s=i&1?-1:1,at=i*4;
   const x=vp[3]+s*vp[k],y=vp[7]+s*vp[k+4],z=vp[11]+s*vp[k+8],r=1/Math.sqrt(x*x+y*y+z*z);
   actorPlanes[at]=x*r;actorPlanes[at+1]=y*r;actorPlanes[at+2]=z*r;actorPlanes[at+3]=(vp[15]+s*vp[k+12])*r;
  }
  return actorVisible;
 }
 function actorVisible(e){
  const x=e.p[0],y=e.p[1],z=e.p[2],a=actorPlanes;
  for(let k=0;k<16;k+=4)if(a[k]*x+a[k+1]*y+a[k+2]*z+a[k+3]< -e.radius)return false;
  return true;
 }
 // Cull the ends of expensive static instance runs in the current camera or sun
 // volume. A large interior gap can split the run once. Survivors keep their order.
 let lotShapeBounds=effectView||overlayView;
 const lotInterior={p:null,radius:0};
 const instanceBound={p:[0,0,0],radius:0};
 let shapeRevision=0;
 function lotRadii(model,batch,group,shape){
  const actor=model===dynamicSlot;
  if(shape.count<240||group.offset%64!==0)return null;
  const gale=weatherFrame?.gale[2]>0;
  if(!actor&&(model.radiusRevision!==shapeRevision||model.radiusBatch!==batch||model.radiusGale!==gale)){
   model.radiusGale=gale;model.radiusRevision=shapeRevision;model.radiusBatch=batch;model.radii=new Map();
  }
  if(!actor&&model.radii.has(group))return model.radii.get(group);
  lotShapeBounds||=S.rigidOverlayView(source);
  const half=lotShapeBounds.halfExtents(group.name),v=batch.values;
  if(!half)return null;
  // Les listes dynamiques réutilisent leurs groupes avec des échelles et
  // des positions différentes. Recalcul sur un seul tampon de travail.
  if(actor&&!(model.scratch?.length>=group.count))model.scratch=new Float32Array(Math.max(32,group.count*2));
  const r=actor?model.scratch:new Float32Array(group.count);
  for(let j=0,at=group.offset/4;j<group.count;j++,at+=16){
   const flags=v[at+11],m=v[at+3];
   if((flags&24)||flags>=32||(m>10.5&&m<12.5)||(actor&&m>25.5&&m<27.5)){r[j]=Infinity;continue;}
   // FERRO's tree vertex path clamps wind amplitude to four. The sum of
   // trunk sway, branch motion and leaf flutter stays inside a 2 m sphere,
   // and inside GALE_REACH (9 m) when a gale throws the limbs.
   const wind=m>25.5&&m<27.5?(gale?9:2):0;
   const pad=.06+.000003*(Math.abs(v[at])+Math.abs(v[at+1])+Math.abs(v[at+2]));
   const x=v[at+4]*half[0],y=v[at+5]*half[1],z=v[at+6]*half[2];
   r[j]=Math.sqrt(x*x+y*y+z*z)*1.00001+wind+pad;
  }
  if(!actor)model.radii.set(group,r);return r;
 }
 function instanceInView(values,offset,i,radii,intersects){
  const radius=radii[i];if(!Number.isFinite(radius))return true;
  const at=offset/4+i*16,p=instanceBound.p;
  p[0]=values[at];p[1]=values[at+1];p[2]=values[at+2];instanceBound.radius=radius;
  return intersects(instanceBound);
 }
 function renderBatch(pass,batch,storage,shadow=false,excludeNear=false,geometryBound=false,intersects=null,pair=null,lod=false){
  if(!batch?.groups?.length)return;
  if(storage.maskBatch!==batch)classifyMasks(storage,batch);
  const masks=shadow?storage.maskDepth:storage.maskColor;let deferred=false,boundOffset=-1,activeTree=0;
  const specialise=fastTrees&&(pass===sceneTrace||lod);
  if(!geometryBound){pass.setVertexBuffer(0,vbo);pass.setIndexBuffer(ibo,'uint32');}
  for(let i=0;i<batch.groups.length;i++){
   const group=batch.groups[i];let count=group.count-(excludeNear?(group.near||0):0);if(!count)continue;
   if(maskDrawing){if(!masks[i])continue;}else if(maskPhase&&masks[i]){deferred=true;continue;}
   if(maskDrawing&&!shadow&&masks[i]===COUVERT&&couvertEteint(batch.values,group.offset>>2,count)){
    stats.lotTrianglesSkipped+=source.ranges[group.name].count/3*count;continue;
   }
   const card=shadow&&geometryBound&&stats.primitiveIndexing&&shadowCards.get(group.name);
   let shape=card||source.ranges[group.name];if(!shape)throw Error('Forme WebGPU inconnue : '+group.name);
   if(!shape.count)continue;
   // Instance records occupy 64 bytes. Retain the binding across shapes; an external
   // packed stream may start between records, so keep its byte remainder in the binding.
   let first=0,gapStart=0,gapLength=0;
   if(intersects){
    const radii=lotRadii(storage,batch,group,shape);
    if(radii){
     const rows=batch.values;let end=count;
     while(first<end&&!instanceInView(rows,group.offset,first,radii,intersects))first++;
     while(end>first+1&&!instanceInView(rows,group.offset,end-1,radii,intersects))end--;
     if(storage===dynamicSlot)stats.actorTrianglesSkipped+=(count-end+first)*shape.count/3;
     else stats.lotTrianglesSkipped+=(count-end+first)*shape.count/3;
     count=end-first;
     if(!count)continue;
     // Split at most once, and only if a fully clipped interior run saves
     // at least 3,000 triangles, enough to repay a second indexed draw.
     if(count>3&&shape.count*count>=18000){
      let run=0;
      for(let j=first+1;j<end-1;j++){
       if(instanceInView(rows,group.offset,j,radii,intersects)){run=0;continue;}
       run++;
       if(run>gapLength){gapLength=run;gapStart=j-run+1;}
      }
      if(gapLength*shape.count<9000)gapLength=0;
     }
    }
   }
   if(card)stats.shadowCardTriangles+=shape.count/3*(count-gapLength);
   if(pair)useLeaves(pass,pair,masks[i]===FEUILLES);
   const tree=specialise?storage.tree[i]:0;
   const twoSided=fastCards&&stats.primitiveIndexing&&storage.tree[i]===27&&(specialise||card)&&shadowCards.get(group.name)?.front;
   const mode=twoSided?-27:tree;
   if(twoSided){
    shape=twoSided;
    stats.doubleTreeTriangles+=shape.count/3*(count-gapLength);
   }
   if(mode!==activeTree){
    activeTree=mode;
    pass.setPipeline(shadow?pipeline('depth',{samples:1,phase:twoSided?4:0}):pipeline('world',{masked:lod,tree,phase:twoSided?4:0}));
   }
   const offset=group.offset%64;
   if(offset!==boundOffset){pass.setVertexBuffer(1,storage.buffer,offset);boundOffset=offset;}
   const base=(group.offset-offset)/64;
   if(gapLength){
    const left=gapStart-first;
    pass.drawIndexed(shape.count,left,shape.offset/4,0,base+first);
    stats.drawCalls++;stats.triangles+=shape.count/3*left;if(!shadow)stats.instances+=left;
    if(storage===dynamicSlot)stats.actorTrianglesSkipped+=shape.count/3*gapLength;
    else stats.lotTrianglesSkipped+=shape.count/3*gapLength;
    first=gapStart+gapLength;count-=left+gapLength;
   }
   pass.drawIndexed(shape.count,count,shape.offset/4,0,base+first);
   stats.drawCalls++;stats.triangles+=shape.count/3*count;if(!shadow)stats.instances+=count;
  }
  if(activeTree)pass.setPipeline(shadow?pipeline('depth',{samples:1}):pipeline('world',{masked:lod}));
  if(deferred)deferMasked(0,batch,storage,shadow,excludeNear,intersects);
 }
 // Les prairies rejettent leurs brins éteints : elles passent toujours au pipeline masqué.
 function renderGroundCover(pass,plan,near,far,shadow,geometryBound=false){
  if(maskPhase&&!maskDrawing){deferMasked(1,plan,near,far,shadow);return;}
  if(!geometryBound){pass.setVertexBuffer(0,vbo);pass.setIndexBuffer(ibo,'uint32');}
  let boundBuffer=null;
  for(let i=0;i<plan.count;i++){
   const at=i*4,group=plan.groups[plan.runs[at]],mode=plan.runs[at+1],first=plan.runs[at+2],count=plan.runs[at+3];
   const shape=mode?group.nearIndex.ranges[mode-1]:source.ranges[group.far.name];
   if(!shape.count)continue;
   const buffer=mode?near.buffer:far.buffer;
   if(buffer!==boundBuffer){pass.setVertexBuffer(1,buffer);boundBuffer=buffer;}
   pass.drawIndexed(shape.count,count,shape.offset/4,0,first);
   stats.drawCalls++;stats.triangles+=shape.count/3*count;if(!shadow)stats.instances+=count;
  }
 }
 function renderStatic(pass,entries,slot,shadow=false){const cache=staticCaches[slot],same=cache.entries.length===entries.length&&entries.every((e,i)=>e===cache.entries[i]);if(!same){cache.entries=entries;cache.batch=S.packIndexed(entries);}ensureSlot(cache,cache.batch,!same);renderBatch(pass,cache.batch,cache,shadow);}
 function rebuildChunks(){const next=S.planChunks(worldIndex,chunks,chunkCategories,chunkState);
  let uploads=0;for(const [key,g]of next){if(!g.nextEntries&&g.nextCount===g.entries.length)continue;const c={range:g.range,entries:g.nextEntries||g.entries.slice(0,g.nextCount),min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};for(const e of c.entries)for(let k=0;k<3;k++){c.min[k]=Math.min(c.min[k],e.p[k]-e.radius);c.max[k]=Math.max(c.max[k],e.p[k]+e.radius);}c.p=c.min.map((v,k)=>(v+c.max[k])/2);c.radius=Math.hypot(...c.max.map((v,k)=>(v-c.min[k])/2));c.batch=S.packIndexed(c.entries);ensureSlot(c,c.batch);uploads+=c.batch.values.byteLength;next.set(key,c);}for(const [key,c]of chunks)if(next.get(key)!==c)freeBuffer(c.buffer);chunks=next;stats.chunks=chunks.size;stats.chunkBuildBytes=uploads;stats.chunkUpdateIncremental=chunkState.incremental;stats.chunkEntriesVisited=chunkState.entriesVisited;
 }
 function drawChunks(pass,accept,shadow=false){let objects=0,count=0;for(const c of chunks.values())if(accept(c)){renderBatch(pass,c.batch,c,shadow);objects+=c.entries.length;count++;}if(shadow){stats.shadowChunks=count;stats.shadowStatic=objects;}else{stats.visibleChunks=count;stats.staticVisible=objects;stats.staticCulled=world.length-objects;}return count;}
 function setWorld(meshes,points,atmosphere,setOptions){localWind.reset();const partition=partitionState=S.partitionWorld(meshes);environment=S.environmentInfo(atmosphere);world=partition.world;worldIndex=S.spatialIndex(world,environment,undefined,setOptions);backgroundIndex=S.spatialIndex(partition.background,environment,undefined,setOptions);lights=points||[];shadowLight=null;actorLightPlan=null;worldRevision=0;stats.worldRevision=0;stats.staticTotal=world.length+backgroundIndex.entries.length;stats.biome=environment?.biome||null;rebuildChunks();lampCasters=[];for(const cache of staticCaches){cache.entries=[];cache.batch=S.pack([]);}ordinary.length=overlay.length=particles.length=overlayParticles.length=0;packFx([],null,[0,0,0]);packOverlayFx([],null,[0,0,0]);for(const slot of pdrSlots)if(slot){slot.lot=null;slot.batch=null;slot.version=NaN;}governor.reset();autoScale=1;}
 function updateWorld(meshes,revision,points,updateOptions){if(disposed||revision===worldRevision)return false;if(Array.isArray(points)&&(points.length!==lights.length||points.some((l,i)=>l!==lights[i]))){lights=points;if(!lights.includes(shadowLight))shadowLight=null;}const partition=partitionState=S.partitionWorld(meshes,partitionState,updateOptions),indexOptions=partition.meshDelta?{...updateOptions,meshDelta:partition.meshDelta}:updateOptions;world=partition.world;worldIndex=S.spatialIndex(world,environment,worldIndex,indexOptions);if(!partition.meshDelta)backgroundIndex=S.spatialIndex(partition.background,environment,backgroundIndex,updateOptions);stats.meshDeltaApplied=!!worldIndex.delta.fast;rebuildChunks();lampCasters=[];actorLightPlan=null;for(const cache of staticCaches.slice(0,4)){cache.entries=[];cache.batch=S.pack([]);}worldRevision=revision===undefined?worldRevision+1:revision;stats.worldRevision=worldRevision;stats.staticTotal=world.length+backgroundIndex.entries.length;return true;}
 function uploadShapeIndices(offset,indices){device.queue.writeBuffer(ibo,offset,indices);}
 function updateShape(name,vertices){
  const range=source.ranges[name];
  if(!range||vertices.length!==range.count*6)throw Error('Shape vertex count changed: '+name);
  shadowCards.delete(name);
  const restored=primitiveIndexing?.restore(name);
  const positions=observes?.positions?.formes.get(name);
  if(positions)positions.active=false;
  if(enveloppes.delete(name)&&observes)observes.boitesValides=false;
  groundIndex.invalidate(name,restored,stats.primitiveIndexing&&!stats.contextLost?uploadShapeIndices:null);
  const start=source.indices[range.offset/4]*6;source.vertices.set(vertices,start);overlayView?.invalidate(name);effectView?.invalidate(name);shapeRevision++;if(lotShapeBounds!==overlayView&&lotShapeBounds!==effectView)lotShapeBounds?.invalidate(name);
  if(!stats.contextLost)device.queue.writeBuffer(vbo,start*4,vertices);
 }
 // Diagnostic A/B on the same poses, uniforms and GPU resources. A primitive
 // changed by updateShape stays expanded even when indexing is re-enabled.
 function setPrimitiveIndexing(enabled){enabled=enabled===true;if(disposed||stats.contextLost||enabled===stats.primitiveIndexing)return stats.primitiveIndexing;const base=enabled?primitiveIndexing.indices:source.indices;device.queue.writeBuffer(ibo,0,registeredIndexing?groundIndex.select(base):base);stats.primitiveIndexing=enabled;return enabled;}
 const terrainConstants=[];
 function terrainConstant(tint,constants,allocate){
  if(!constants[tint])constants[tint]=allocate(new Float32Array([1,1,1,0,0,0,0,tint?98:66,0,0,0,1]),GPUBufferUsage.VERTEX,'FERRO terrain constants');
  return constants[tint];
 }
 // L'option ne change que la représentation privée du tampon d'indices.
 // Les nappes PhysX et le cache CPU restent dans leur format d'origine.
 const compactTerrainIndices=options.compactTerrainIndices===true;
 // Staged buffers never participate in active visibility, shadow or draw lists.
 // A handle is owned by this renderer. Immutable terrain can be shared across views of the same GPUDevice.
 function openPreparation(kind,list,prepare,release,data){
  const handle={
   preparer(i){return preparations.has(handle)&&Number.isInteger(i)&&i>=0&&i<list.length&&prepare(i);},
   liberer(){if(preparations.delete(handle))release();}
  };
  if(!disposed&&!stats.contextLost)preparations.set(handle,{kind,list,data});
  return handle;
 }
 function pending(handle,kind,list){const p=preparations.get(handle);return p?.kind===kind&&p.list===list?p.data:null;}
 function cancelPreparations(){for(const handle of preparations.keys())handle.liberer();}
 let terrainLease=null;
 function acquireTerrain(list){
  let cache=terrainDevices.get(device);if(!cache){cache=new WeakMap();terrainDevices.set(device,cache);}
  let t=cache.get(list);
  if(!t){t={cache,list,views:0,owned:[],constants:[],entries:[],nappes:null,bytes:0,triangles:0};cache.set(list,t);}
  t.views++;return t;
 }
 function dropTerrain(t){
  if(--t.views)return;
  t.cache.delete(t.list);
  for(const b of t.owned)b.destroy();
 }
 function releaseTerrain(){
  if(terrainLease){dropTerrain(terrainLease);terrainLease=null;}
  else for(const n of nappes){freeBuffer(n.vertex);freeBuffer(n.instance);freeBuffer(n.index);}
  nappes=[];
 }
 function terrainMesh(n,listIndex,constants,allocate){
   const data=n.sommets,count=data.length/13,rigid=S.rigidTerrainVertices(data),smooth=n.vertexTint==='smooth';
   const vertices=new Float32Array(count*(rigid?10:6));
   let instance=null,constant=null;
   if(rigid){
    S.writeRigidTerrain(vertices,0,data);constant=terrainConstant(smooth?1:0,constants,allocate);
   }else{
    const instances=new Float32Array(count*16);
    for(let i=0;i<count;i++){
     const src=i*13,vertex=i*6,row=i*16;
     for(let k=0;k<6;k++)vertices[vertex+k]=data[src+k];
     for(let k=0;k<4;k++)instances[row+k]=data[src+6+k];
     instances[row+4]=instances[row+5]=instances[row+6]=1;
     instances[row+11]=smooth?34:2;
     instances[row+12]=data[src+10];instances[row+13]=data[src+11];instances[row+14]=data[src+12];instances[row+15]=1;
    }
    instance=allocate(instances,GPUBufferUsage.VERTEX,'FERRO terrain materials');
   }
   const indices=n.indices instanceof Uint32Array || n.indices instanceof Uint16Array ? n.indices : new Uint32Array(n.indices);
   const short=compactTerrainIndices && count<=65535 && indices.every(id=>id<count);
   let index=indices;
   if(short){
    // GPUQueue.writeBuffer exige quatre octets d'alignement ; le dessin garde le nombre d'indices utile.
    if(!(indices instanceof Uint16Array) || indices.length%2){
     index=new Uint16Array(indices.length+(indices.length%2));index.set(indices);
    }
   }else if(!(index instanceof Uint32Array))index=new Uint32Array(index);
   let masked=false;if(!rigid)for(let i=9;i<data.length;i+=13)if(data[i]>=11.5&&data[i]<12.1){masked=true;break;}
   return {...n,indexFormat:short?'uint16':'uint32',sourceIndex:listIndex,rigid,masked,vertex:allocate(vertices,GPUBufferUsage.VERTEX,'FERRO terrain vertices'),constant,instance,index:allocate(index,GPUBufferUsage.INDEX,'FERRO terrain indices')};

 }
 function prepareTerrainAt(t,i){
  const n=t.list[i];
  if(t.nappes||t.entries[i]||!n?.sommets||!n.indices?.length)return false;
  const allocate=(data,usage,label)=>{
   const b=buffer(data,usage,label);buffers.delete(b);t.owned.push(b);t.bytes+=align(data.byteLength);return b;
  };
  const start=t.owned.length,bytes=t.bytes,flat=t.constants[0],smooth=t.constants[1];
  try{t.entries[i]=terrainMesh(n,i,t.constants,allocate);}
  catch(error){
   for(let j=start;j<t.owned.length;j++)t.owned[j].destroy();
   t.owned.length=start;t.bytes=bytes;t.constants[0]=flat;t.constants[1]=smooth;throw error;
  }
  t.triangles+=n.indices.length/3;
  return true;
 }
 function preparerNappesEnAttente(list){
  list=list||[];
  let lease=null;
  return openPreparation('terrain',list,i=>prepareTerrainAt(lease||(lease=acquireTerrain(list)),i),
   ()=>{if(lease)dropTerrain(lease);},true);
 }
 function setNappes(list,options){
  if(disposed||stats.contextLost)return;
  const share=options?.immutable===true&&Array.isArray(list);
  const t=share?acquireTerrain(list):null; // acquire first when replacing a list with itself
  releaseTerrain();stats.nappeSharedBytes=0;
  try{
   if(t){
    terrainLease=t;
    if(t.nappes)stats.nappeSharedBytes=t.bytes;
    else{
     for(let i=0;i<list.length;i++)prepareTerrainAt(t,i);
     t.nappes=t.entries.filter(Boolean);t.entries=null;
    }
    nappes=t.nappes;stats.nappeTriangles=t.triangles;
   }else{
    let triangles=0,i=0;
    for(const n of list||[]){
     if(n?.sommets&&n.indices?.length){nappes.push(terrainMesh(n,i,terrainConstants,buffer));triangles+=n.indices.length/3;}
     i++;
    }
    stats.nappeTriangles=triangles;
   }
   terrainView.reset(nappes,options?.staticBounds===true);
  }catch(e){releaseTerrain();terrainView.reset();throw e;}
  finally{if(pending(options?.preparation,'terrain',list))options.preparation.liberer();}
 }
 // The spatial index uses the source bounds. Buffers, plans and their lifetime belong to this device.
 let fixedVisibility=false;
 let lotSlots=[],lotInputSlots=[],progressiveLots=false,lotCursor=0,lotEnvironment=null;
 function releaseLot(slot){
  freeBuffer(slot.near?.buffer);
  freeBuffer(slot.far?.buffer);
  slot.near=slot.far=slot.groundPlan=null;
  slot.ready=false;
 }
 function releaseLots(){
  libererObserves();
  sunHistory.target=sunHistory.world=sunHistory.lots=null;
  for(const slot of lotSlots)releaseLot(slot);
  lots=[];lotSlots=[];lotInputSlots=[];lotCursor=0;lotEnvironment=null;
  lotView.reset();
 }
 function uploadLot(slot,farOnly=false,progressive=progressiveLots,env=lotEnvironment){
  if(slot.ready||slot.observed||disposed||stats.contextLost)return false;
  const source=slot.source;
  if(farOnly&&!source.groundCover&&(source.loin?.length||source.detailLointain)){
   if(slot.far)return false;
   const objects=source.preparerLoin?.()||source.loin;
   if(objects.length){
    const far=S.pack(objects,env);
    slot.far=ensureSlot({},far);
    return true;
   }
  }
  const detail=source.preparerDetail?.(),lot=detail?.objets?detail:source;
  let near=lot.paquet;
  if(lot.objets)near=!progressive||lot.objets.length?S.pack(lot.objets,env):null;
  const far=slot.far?.batch||(lot.loin?.length?S.pack(lot.loin,env):lot.paquetLoin);
  try{
   if(near&&(!progressive||near.values.byteLength)){slot.near={};ensureSlot(slot.near,near);}
   if(!slot.far&&far&&(!progressive||far.values.byteLength)){slot.far={};ensureSlot(slot.far,far);}
   slot.groundPlan=S.groundCoverPlan(source,near,far,groundIndex);
  }catch(error){
   releaseLot(slot);
   throw error;
  }
  slot.ready=true;slot.used=lotView.frame;
  return !!(slot.near||slot.far);
 }
 function preparerLot(index,farOnly=false){
  if(!Number.isInteger(index)||index<0||disposed||stats.contextLost)return false;
  const slot=lotInputSlots[index];
  if(!slot)return false;
  slot.used=lotView.frame;
  return uploadLot(slot,farOnly);
 }
 function lotSlot(source,inputIndex){
  return {source,inputIndex,ready:false,near:null,far:null,groundPlan:null,used:0,observed:observable(source)};
 }
 function supportedLot(l){return !!(l?.objets||l?.paquet?.values||typeof l?.preparerDetail==='function');}
 function preparerLotsEnAttente(list,atmosphere){
  list=list||[];
  const ready=new Map(),env=atmosphere===undefined?environment:S.environmentInfo(atmosphere);
  return openPreparation('lots',list,i=>{
   const source=list[i];if(ready.has(i)||!supportedLot(source))return false;
   const slot=lotSlot(source,i);
   const uploaded=uploadLot(slot,false,true,env);
   // A lazy source may populate its arrays while preparing. Validate their final identities at adoption.
   ready.set(i,{slot,objects:source.objets,far:source.loin,packed:source.paquet,packedFar:source.paquetLoin});
   return uploaded;
  },()=>{for(const p of ready.values())releaseLot(p.slot);ready.clear();},ready);
 }
 function setLots(list,options){
  if(disposed||stats.contextLost)return;
  if(photo?.far&&(!list||list.length!==photo.far.lots.length||list.some((l,i)=>l!==photo.far.lots[i])))precalculerOmbre(null);
  releaseLots();
  progressiveLots=options?.progressif===true;fixedVisibility=options?.staticBounds===true&&options.staticVisibility===true;
  lotEnvironment=environment;
  const input=list||[],ready=pending(options?.preparation,'lots',list);
  try{
   for(let i=0;i<input.length;i++){
    const l=input[i];if(!supportedLot(l))continue;
    const p=ready?.get(i);
    let slot;
    if(p&&p.slot.source===l&&p.objects===l.objets&&p.far===l.loin&&p.packed===l.paquet&&p.packedFar===l.paquetLoin){
     slot=p.slot;slot.used=0;ready.delete(i);
    }else slot=lotSlot(l,i);
    lots.push(progressiveLots?l:{...l});lotSlots.push(slot);lotInputSlots[i]=slot;
    if(!progressiveLots)uploadLot(slot);
   }
   lotView.reset(lots,options?.staticBounds===true,options?.staticVisibility===true);stats.lots=lots.length;reunirObserves(input.length);
  }finally{if(ready)options.preparation.liberer();}
 }
 function evictIdleLots(){
  if(!progressiveLots||warm)return;
  const count=Math.min(12,lotSlots.length),now=lotView.frame;
  for(let i=0;i<count;i++){
   const slot=lotSlots[lotCursor++];
   if(lotCursor===lotSlots.length)lotCursor=0;
   if((slot.near||slot.far)&&now-slot.used>300)releaseLot(slot);
  }
 }
 // One existing mesh per representation. Only models in the transition band
 // use the masked pipeline. Each fraction shares one frame uniform across all lots.
 const lodBuckets=Array.from({length:19},()=>[]);
 function flushLod(pass,values,textures,mainUniforms){
  let active=false;
  for(let i=0;i<lodBuckets.length;i++){
   const bucket=lodBuckets[i];
   if(!bucket.length)continue;
   if(!active){pass.setPipeline(pipeline('world',{masked:true}));active=true;}
   values.uLotBlend=(i-9)/10;
   pass.setBindGroup(0,bind('world','lod'+i,values,textures));
   for(const model of bucket){renderBatch(pass,model.batch,model,false,false,false,model.lodClip,null,true);model.lodClip=null;}
   bucket.length=0;
  }
  if(active){values.uLotBlend=0;pass.setBindGroup(0,mainUniforms);}
 }
 // --- Observation (0.3.71) : voir OBSERVATION en tête de fichier. Les lots refusés ici suivent le chemin ordinaire.
 const REPERE_OBSERVATION={bascule:100,lodReferenceFov:60,lodReferenceHeight:1080};
 let observeur=null,observes=null;const regard={pipelines:{},carte:null,champ:null,largeur:0,hauteur:0,vu:0,image:0,vp:new Float32Array(16),focale:[0,0],oeil:null,groupes:new WeakMap()};
 stats.observation={elements:0,corps:0,familles:0,listes:0,nes:0,triangles:0,ombre:0};
 async function ouvrirObservation(){
  if(options.observation===false||typeof device.createComputePipelineAsync!=='function')return;
  const faire=(label,code,entryPoint)=>device.createComputePipelineAsync({label,layout:'auto',compute:{module:device.createShaderModule({label,code}),entryPoint}});
  const [mesure,simple,multiple]=await Promise.all([faire('FERRO observation',OBSERVATION,'mesurer'),faire('FERRO regard',REGARD(false),'regarder'),faire('FERRO regard MSAA',REGARD(true),'regarder')]);
  created(3);observeur=mesure;regard.pipelines={simple,multiple};
 }
 // Deux écritures. `niveaux` : listes parallèles à lot.objets, même élément au même rang (une fiche pour tous les niveaux).
 // Sans `niveaux` : lot.objets de près et lot.loin de loin, en nombre libre ; les pièces d'un même pied (x, z) forment un
 // seul corps, mesuré une fois pour toutes ses pièces.
 function observable(l){
  const o=l.observe;if(!observeur||!o||!Array.isArray(l.objets)||!l.objets.length||l.paquet||l.groundCover||l.detailProcheSeul||typeof l.preparerDetail==='function')return false;
  const N=o.niveaux,admis=m=>m.color&&m.p&&!Number.isFinite(m.opacity)&&!(m.mat>=11.5&&m.mat<12.4)&&m.groundCover!==true&&!!source.ranges[m.shape];
  if(!Array.isArray(o.seuils)||!(o.seuils[0]>0))return false;
  if(!N)return l.objets.every(admis)&&(l.loin||[]).every(admis);
  if(!Array.isArray(N)||!N.length||N.length>2||o.seuils.length<N.length||N.some(n=>n.length!==l.objets.length))return false;
  return l.objets.every((m,i)=>admis(m)&&N.every(n=>source.ranges[n[i].shape]&&n[i].mat===m.mat));
 }
 const enveloppes=new Map();
 function enveloppe(name){
  let e=enveloppes.get(name);if(e)return e;
  const r=source.ranges[name],v=source.vertices,bas=[Infinity,Infinity,Infinity],haut=[-Infinity,-Infinity,-Infinity];let large=0;
  for(let i=r.offset/4;i<r.offset/4+r.count;i++){
   const at=source.indices[i]*6;
   for(let j=0;j<3;j++){bas[j]=Math.min(bas[j],v[at+j]);haut[j]=Math.max(haut[j],v[at+j]);}
   large=Math.max(large,Math.hypot(v[at],v[at+2]));
  }
  e=[bas[1],haut[1],large];e.boite=[...bas.map((x,j)=>(haut[j]+x)/2),0,...bas.map((x,j)=>(haut[j]-x)/2),0];
  enveloppes.set(name,e);return e;
 }
 function libererObserves(){
  if(!observes)return;
  for(const b of [observes.elements,observes.familles,observes.modele,observes.masque,observes.memoire,observes.positions?.indices,observes.positions?.cartes])freeBuffer(b);
  for(const e of [observes.couleur,observes.ombre])for(const b of [e.vue,e.sortie,e.appels,e.lecture])freeBuffer(b);
  observes=null;regard.vu=0;Object.assign(stats.observation,{elements:0,corps:0,familles:0,listes:0,nes:0,triangles:0,ombre:0});
 }
 // Les feuilles doubles ont deux normales pour la lumière. Pour les profondeurs
 // de la couverture et du soleil, le verso reprend les trois positions du recto dans l'ordre inverse.
 // Conserver les deux triangles laisse le choix de la face au rasteriseur.
 function positionsFeuilles(listes){
  if(!fastLeaves||!registeredIndexing||!programs.get('world').descriptor.coverageEntryPoint)return null;
  const formes=new Map(),blocs=[],v=source.vertices,cartes=[];
  const rectoVerso=options.doubleLeaves===true&&fastTrees&&programs.get('world').descriptor.doubleLeafEntryPoint;
  let taille=0;
  function meme(a,b){a*=6;b*=6;return v[a]===v[b]&&v[a+1]===v[b+1]&&v[a+2]===v[b+2];}
  for(const l of listes){
   if(!l.simple)continue;
   if(!formes.has(l.nom)){
    const a=source.indices.subarray(l.premier,l.premier+l.compte);let b=null;
    for(let i=0;i+5<a.length;i+=6){
     if(!meme(a[i],a[i+3])||!meme(a[i+1],a[i+5])||!meme(a[i+2],a[i+4]))continue;
     if(!b)b=new Uint32Array(a);
     b[i+3]=a[i];b[i+4]=a[i+2];b[i+5]=a[i+1];
    }
    const position=b?{offset:taille*4,active:true}:null;
    // Le verso peut avoir une normale qui ne s'oppose pas au recto. Vérifier
    // toute la forme et copier la vraie normale de chacun des trois coins.
    if(rectoVerso&&b&&b.length%6===0){
     const debut=cartes.length;
     for(let i=0;i<b.length;i+=6){
      if(!meme(a[i],a[i+3])||!meme(a[i+1],a[i+5])||!meme(a[i+2],a[i+4])){cartes.length=debut;break;}
      for(let j=0;j<3;j++){
       const p=a[i+j]*6,n=a[i+(j===0?3:6-j)]*6;
       cartes.push(v[p],v[p+1],v[p+2],v[p+3],v[p+4],v[p+5],v[n+3],v[n+4],v[n+5]);
      }
     }
     if(cartes.length>debut)position.carte=debut*4;
    }
    formes.set(l.nom,position);
    if(b){blocs.push(b);taille+=b.length;}
   }
   l.position=formes.get(l.nom);
  }
  if(!taille)return null;
  const indices=new Uint32Array(taille);let debut=0;
  for(const b of blocs){indices.set(b,debut);debut+=b.length;}
  return {formes,indices:buffer(indices,GPUBufferUsage.INDEX,'FERRO positions des feuilles'),
   cartes:cartes.length?buffer(new Float32Array(cartes),GPUBufferUsage.VERTEX,'FERRO feuilles recto verso'):null};
 }
 function reunirObserves(nombreLots){
  libererObserves();const slots=lotSlots.filter(s=>s.observed);if(!slots.length)return;
  let total=0;for(const s of slots)total+=s.source.objets.length+(s.source.observe.niveaux?0:(s.source.loin||[]).length);
  const octets=new ArrayBuffer(total*112),f=new Float32Array(octets),u=new Uint32Array(octets),familles=new Map();let at=0,corps=0;
  // Sphère d'une pièce : son enveloppe droite si elle est seulement orientée, sinon celle de toutes ses rotations.
  const sphere=(m,noms)=>{
   let bas=Infinity,haut=-Infinity,large=0;for(const n of noms){const b=enveloppe(n);bas=Math.min(bas,b[0]);haut=Math.max(haut,b[1]);large=Math.max(large,b[2]);}
   const e=m.s||[1,1,1],r=m.r||[0,0,0];large*=Math.max(Math.abs(e[0]),Math.abs(e[2]));bas*=Math.abs(e[1]);haut*=Math.abs(e[1]);
   if(r[0]||r[2]){large=Math.hypot(large,Math.max(Math.abs(bas),Math.abs(haut)));bas=-large;haut=large;}
   return {x:m.p[0],z:m.p[2],large,bas:m.p[1]+bas,haut:m.p[1]+haut};
  };
  function inscrire(m,noms,boite,lot,indice,q,portee,ombre,niveaux){
   const feuille=feuilleDecoupee(m.mat),cle=noms.join('|')+(feuille?'|f':'')+'|'+niveaux;let g=familles.get(cle);
   if(!g)familles.set(cle,g={index:familles.size,noms,feuille,simple:feuille,carte:feuille,niveaux,nombre:0});
   g.nombre++;
   const p=m.p,e=m.s||[1,1,1],r=m.r||[0,0,0],c=m.color,demi=(boite.haut-boite.bas)*.5;
   f[at]=p[0];f[at+1]=p[1];f[at+2]=p[2];f[at+3]=m.mat||0;f[at+4]=e[0];f[at+5]=e[1];f[at+6]=e[2];f[at+7]=m.emissive||0;
   f[at+8]=r[0];f[at+9]=r[1];f[at+10]=r[2];f[at+11]=S.surfaceFlags(m,lotEnvironment);f[at+12]=c[0];f[at+13]=c[1];f[at+14]=c[2];f[at+15]=1;
   if(!feuille){
    const tree=treeMaterial(f[at+3],f[at+11]);
    if(g.nombre===1||tree!==g.tree)g.tree=g.nombre===1?tree:0;
   }
   if(f[at+11]!==2)g.carte=false;
   if(g.simple&&!feuilleSimple(f[at+3],f[at+11]))g.simple=false;
   // Deux mètres de vent au-delà de la forme.
   f[at+16]=boite.x;f[at+17]=boite.bas+demi;f[at+18]=boite.z;f[at+19]=Math.hypot(boite.large,demi)+2;
   f[at+20]=q[0];f[at+21]=q[1]??1e9;f[at+22]=portee;f[at+23]=boite.large;
   u[at+24]=g.index;u[at+25]=indice;u[at+26]=lot*2+ombre;f[at+27]=demi;at+=28;
  }
  for(const s of slots){
   const l=s.source,N=l.observe.niveaux,q=l.observe.seuils,ombre=l.ombre===false?0:1,portee=l.portee||1e9,indice=s.inputIndex;
   if(N){l.objets.forEach((m,i)=>{const noms=[m.shape,...N.map(n=>n[i].shape)];inscrire(m,noms,sphere(m,noms),corps++,indice,q,portee,ombre,noms.length);});continue;}
   const loin=l.loin||[],pieds=new Map(),niveaux=loin.length?2:1;
   for(const m of l.objets.concat(loin)){
    const cle=m.p[0]+','+m.p[2],b=sphere(m,[m.shape]),c=pieds.get(cle);
    if(!c)pieds.set(cle,{...b,id:corps++});else{c.large=Math.max(c.large,b.large);c.bas=Math.min(c.bas,b.bas);c.haut=Math.max(c.haut,b.haut);}
   }
   [l.objets,loin].forEach((liste,niveau)=>{for(const m of liste){const c=pieds.get(m.p[0]+','+m.p[2]);inscrire(m,niveau?[null,m.shape]:[m.shape],c,c.id,indice,q,portee,ombre,niveaux);}});
  }
  // 4 vec4u de listes et 3 boîtes de 2 vec3f alignés par famille, jamais par arbre.
  const pas=40,table=new Uint32Array(familles.size*pas).fill(0xffffffff),boites=new Float32Array(table.buffer),listes=[];let region=0;
  for(const g of familles.values()){table[g.index*pas+3]=g.niveaux;g.noms.forEach((nom,niveau)=>[false,true].forEach(fondu=>{
   const k=g.index*pas+niveau;if(!nom||fondu&&g.niveaux<2)return;
   if(!fondu)boites.set(enveloppe(nom).boite,g.index*pas+16+niveau*8);
   // Les feuilles sont toujours tracées au pipeline masqué : leurs fondus partagent la liste ordinaire.
   if(fondu&&g.feuille){table[k+8]=table[k];table[k+12]=table[k+4];return;}
   const forme=source.ranges[nom],liste={nom,index:listes.length,niveau,fondu,simple:g.simple,famille:g.index,carte:g.carte,tree:g.tree,masque:fondu||g.feuille,ombre:!fondu&&(niveau>0||g.niveaux<2),region,compte:forme.count,premier:forme.offset/4};
   listes.push(liste);table[k+(fondu?8:0)]=region;table[k+(fondu?12:4)]=liste.index;region+=g.nombre;
  }));}
  const positions=positionsFeuilles(listes);
  // Les trois passes partagent la commande indirecte. Décaler la liaison
  // uniquement sur les listes qui ont deux jeux d'indices.
  const modele=new Uint32Array(listes.length*(positions?.cartes?10:5));
  for(const l of listes){
   modele[l.index*5]=l.compte;modele[l.index*5+2]=l.position?0:l.premier;
   l.carte=l.carte&&l.simple&&l.position?.carte!==undefined;
   if(!l.carte)continue;
   const base=l.famille*pas;
   if(table[base+15]===0xffffffff)table[base+7]=0;
   table[base+7]|=1<<l.niveau;table[base+15]=listes.length;
   modele[(l.index+listes.length)*5]=l.compte/2;
  }
  const U=GPUBufferUsage,ensemble=nom=>({nom,vue:buffer(224,U.UNIFORM,'FERRO observateur '+nom),sortie:buffer(region*64,U.STORAGE|U.VERTEX,'FERRO nés '+nom),appels:buffer(modele.byteLength,U.STORAGE|U.INDIRECT|U.COPY_SRC,'FERRO appels '+nom),groupe:null,carte:null});
  observes={total,positions,boitesValides:true,listes:listes.slice().sort((a,b)=>a.niveau-b.niveau||a.index-b.index),modeleValeurs:modele,
   elements:buffer(octets,U.STORAGE,'FERRO éléments'),familles:buffer(table,U.STORAGE,'FERRO familles'),modele:buffer(modele,U.COPY_SRC,'FERRO appels vides'),
   masque:buffer(new Uint32Array(Math.max(1,nombreLots)),U.STORAGE,'FERRO lots masqués'),masqueValeurs:new Uint32Array(Math.max(1,nombreLots)),masqueActif:false,
   memoire:buffer(new Float32Array(total).fill(1),U.STORAGE,'FERRO mémoire des éléments'),couleur:ensemble('couleur'),ombre:ensemble('ombre')};
  Object.assign(stats.observation,{elements:total,corps,familles:familles.size,listes:listes.length});
 }
 const vueObservation=new ArrayBuffer(224),vueF=new Float32Array(vueObservation),vueU=new Uint32Array(vueObservation);
 // Mesure soumise dans son propre encodeur : elle s'exécute avant la passe qui en dessine le résultat.
 function mesurerObserves(ensemble,plans,eye,echelle,principale,niveauMin,masqueLots){
  const o=observes;plans.forEach((p,k)=>vueF.set(p,k*4));
  vueF[24]=eye[0];vueF[25]=eye[1];vueF[26]=eye[2];vueF[27]=echelle;
  const suivi=principale&&regard.vu>0;vueF.set(regard.vp,28);vueF[44]=regard.focale[0];vueF[45]=regard.focale[1];
  vueF[46]=o.boitesValides?(weatherFrame?.gale[2]>0?9.01:2.01):0;
  vueU[48]=o.total;vueU[49]=principale?1:0;vueU[50]=niveauMin;vueU[51]=suivi?regard.image:0;
  device.queue.writeBuffer(ensemble.vue,0,vueObservation);
  if(principale&&(masqueLots||o.masqueActif)){o.masqueValeurs.fill(0);if(masqueLots)for(let i=0;i<o.masqueValeurs.length;i++)o.masqueValeurs[i]=masqueLots[i]?1:0;device.queue.writeBuffer(o.masque,0,o.masqueValeurs);o.masqueActif=!!masqueLots;}
  const carte=suivi?regard.carte:white;
  if(!ensemble.groupe||ensemble.carte!==carte){
   ensemble.carte=carte;
   ensemble.groupe=device.createBindGroup({label:'FERRO observation '+ensemble.nom,layout:observeur.getBindGroupLayout(0),entries:[ensemble.vue,o.elements,o.familles,ensemble.sortie,ensemble.appels,o.masque,o.memoire].map((b,binding)=>({binding,resource:{buffer:b}})).concat([{binding:7,resource:carte.view}])});
  }
  const encoder=device.createCommandEncoder({label:'FERRO observation'});
  encoder.copyBufferToBuffer(o.modele,0,ensemble.appels,0,o.modeleValeurs.byteLength);
  const pass=encoder.beginComputePass({label:'FERRO observation '+ensemble.nom});pass.setPipeline(observeur);pass.setBindGroup(0,ensemble.groupe);pass.dispatchWorkgroups(Math.ceil(o.total/64));pass.end();
  const lire=profiling&&!ensemble.lu;
  if(lire){ensemble.lecture||=buffer(o.modeleValeurs.byteLength,GPUBufferUsage.MAP_READ,'FERRO lecture des appels');encoder.copyBufferToBuffer(ensemble.appels,0,ensemble.lecture,0,o.modeleValeurs.byteLength);}
  device.queue.submit([encoder.finish()]);
  if(lire){
   ensemble.lu=true;const b=ensemble.lecture;
   b.mapAsync(GPUMapMode.READ).then(()=>{const v=new Uint32Array(b.getMappedRange(),0,o.listes.length*5);let nes=0,triangles=0;for(let i=0;i<v.length;i+=5){nes+=v[i+1];triangles+=v[i]/3*v[i+1];}b.unmap();ensemble.lu=false;if(principale)Object.assign(stats.observation,{nes,triangles});else stats.observation.ombre=triangles;}).catch(()=>{ensemble.lu=false;});
  }
 }
 function plansPerspective(eye,axes,h,v,far){
  const {right:r,up:u,forward:w}=axes,plan=(n,d)=>[n[0],n[1],n[2],d-(n[0]*eye[0]+n[1]*eye[1]+n[2]*eye[2])],cote=(a,s,t)=>{const k=1/Math.hypot(1,t);return plan([0,1,2].map(i=>(t*w[i]+s*a[i])*k),0);};
  return [cote(r,1,h),cote(r,-1,h),cote(u,1,v),cote(u,-1,v),plan(w,0),plan(w.map(x=>-x),far)];
 }
 function tracerObserves(pass,ensemble,masque,pair=null,couverture=false){
  pass.setVertexBuffer(0,vbo);let lie=null,debut=0,activeTree=0,carte=false;
  const cartes=(couverture||pair)&&stats.primitiveIndexing&&observes.positions?.cartes;
  for(const l of observes.listes){
   if(l.masque!==masque||ensemble===observes.ombre&&!l.ombre)continue;
   if(cartes&&l.carte&&l.position.active){
    if(!carte){
     pass.setPipeline(pipeline('world',{masked:true,tree:27.125,phase:couverture?1:2,leaf:!couverture}));
     carte=true;
    }
    pass.setVertexBuffer(0,cartes,l.position.carte);
    pass.setVertexBuffer(1,ensemble.sortie,l.region*64);
    pass.drawIndirect(ensemble.appels,(l.index+observes.listes.length)*20);stats.drawCalls++;stats.doubleLeafDraws++;
    continue;
   }
   if(carte){
    pass.setVertexBuffer(0,vbo);pass.setPipeline(pair?pair.active:pipeline('world',{masked:true,phase:1}));carte=false;
   }
   const double=(couverture||ensemble===observes.ombre)&&stats.primitiveIndexing&&l.position?.active;
   const indices=double?observes.positions.indices:ibo,offset=double?l.position.offset:l.position?l.premier*4:0;
   if(lie!==indices||debut!==offset){pass.setIndexBuffer(indices,'uint32',offset);lie=indices;debut=offset;}
   if(pass===sceneTrace&&!masque&&l.tree!==activeTree){
    activeTree=l.tree;
    pass.setPipeline(pipeline('world',{tree:activeTree}));
   }
   if(pair)useLeaves(pass,pair,l.simple);
   pass.setVertexBuffer(1,ensemble.sortie,l.region*64);pass.drawIndexedIndirect(ensemble.appels,l.index*20);stats.drawCalls++;
  }
  if(activeTree)pass.setPipeline(pipeline('world'));
  if(carte){
   pass.setVertexBuffer(0,vbo);pass.setPipeline(pair?pair.active:pipeline('world',{masked:true,phase:1}));
  }
  if(lie!==ibo||debut)pass.setIndexBuffer(ibo,'uint32');
  if(pair)useLeaves(pass,pair,false);
 }
 // Après la scène : ce que l'observateur vient de voir devient la mesure de l'image suivante.
 function retenirRegard(encoder,near,far,eye){
  const w=Math.ceil(canvas.width/4),h=Math.ceil(canvas.height/4),profondeur=targets.depth,multi=gpu.samples>1&&!!targets.msaa;
  if(!regard.carte||regard.largeur!==w||regard.hauteur!==h){
   if(regard.carte)freeTexture(regard.carte);
   const t=device.createTexture({label:'FERRO regard',size:[w,h],format:'r32float',usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING});textures.add(t);created(1);
   Object.assign(regard,{carte:{texture:t,view:t.createView()},largeur:w,hauteur:h,groupes:new WeakMap()});regard.champ||=buffer(16,GPUBufferUsage.UNIFORM,'FERRO regard');
  }
  device.queue.writeBuffer(regard.champ,0,new Float32Array([near,far,0,0]));
  const pipe=multi?regard.pipelines.multiple:regard.pipelines.simple;let g=regard.groupes.get(profondeur);
  if(!g)regard.groupes.set(profondeur,g=device.createBindGroup({label:'FERRO regard',layout:pipe.getBindGroupLayout(0),entries:[{binding:0,resource:profondeur.view},{binding:1,resource:regard.carte.view},{binding:2,resource:{buffer:regard.champ}}]}));
  const pass=encoder.beginComputePass({label:'FERRO regard'});pass.setPipeline(pipe);pass.setBindGroup(0,g);pass.dispatchWorkgroups(Math.ceil(w/8),Math.ceil(h/8));pass.end();
  regard.vp.set(vp);regard.focale=[projection[0],projection[5]];regard.oeil=eye.slice();regard.vu=1;regard.image=regard.image%4000+1;
 }
 function renderLots(pass,eye,axes,h,v,far,accept,radii,masqueLots){
  // Every lot in this pass indexes the same geometry. The instance buffer
  // varies between lots. Terrain and external scene hooks stay outside this loop.
  pass.setVertexBuffer(0,vbo);pass.setIndexBuffer(ibo,'uint32');
  const intersects=fixedVisibility?(accept||((b)=>S.visible(b,eye,axes,h,v,far,radii))):null;
  let count=0;
  for(const entry of lotView.candidates(accept,axes,h,v,far,radii,!!accept)){
   const l=entry.lot,slot=lotSlots[entry.index];if(slot.observed)continue;
   if(!accept&&masqueLots&&masqueLots[slot.inputIndex]){stats.lotsOccultes++;continue;}
   if(entry.cover&&entry.distance>entry.range)continue;
   if(accept?l.ombre===false||!accept(entry.bounds):entry.distance>Math.min(far,entry.range)||!S.visible(entry.bounds,eye,axes,h,v,far,radii))continue;
   if(l.detailProcheSeul&&!entry.near)continue;
   const blending=!accept&&entry.lodStep>0&&entry.lodStep<10&&
    (l.detailLointain||l.loin?.length||l.paquetLoin);
   if(!slot.ready)uploadLot(slot,!entry.near&&!blending);
   if(blending){
    lotInterior.p=entry.bounds.p;lotInterior.radius=-entry.bounds.radius;
    const clip=intersects&&!intersects(lotInterior)?intersects:null;
    if(slot.near?.batch?.groups.length){slot.near.lodClip=clip;lodBuckets[9+entry.lodStep].push(slot.near);}
    if(slot.far?.batch?.groups.length){slot.far.lodClip=clip;lodBuckets[9-entry.lodStep].push(slot.far);}
    slot.used=lotView.frame;stats.lodBlendLots++;count++;continue;
   }
   const plan=entry.cover&&slot.groundPlan,fresh=plan&&plan.frame!==lotView.frame;
   if(plan&&S.prepareGroundCover(plan,entry,lotView.frame,vegetationState.eye,vegetationState)){
    if(fresh)stats.lotInstanceTests+=plan.tested;
    if(plan.count){renderGroundCover(pass,plan,slot.near,slot.far,!!accept,true);slot.used=lotView.frame;count++;}
    continue;
   }
   const model=!slot.far||entry.near?slot.near:slot.far;
   if(model){
    lotInterior.p=entry.bounds.p;lotInterior.radius=-entry.bounds.radius;
    const clipped=intersects&&!intersects(lotInterior);maskDistance=entry.distance;
    renderBatch(pass,model.batch,model,!!accept,false,true,clipped?intersects:null);
    slot.used=lotView.frame;count++;
   }
  }
  maskDistance=0;stats.lotDistanceTests=lotView.distanceTests;return count;
 }
 function freeTargets(){
  if(!targets)return;
  for(const t of Object.values(targets))if(t?.texture)freeTexture(t);
  targets=null;
  for(const entry of bindings.values()){
   entry.group=null;
   for(const t of entry.textures)t.view.resource=null;
  }
 }
 const nativeSurface=options.resolution==='native'&&G.FSurface
  ? G.FSurface.create(canvas,{limit:(device.limits?.maxTextureDimension2D||8192),maxPixels:options.maxPixels,scale:options.renderScale}):null;
 if(nativeSurface)stats.native=nativeSurface.stats;
 const surfaceBudget=nativeSurface?G.FSurface.budget({target:60,onBudget:options.onBudget}):null;
 let runtimeShadowScale=config.shadowMapScale,runtimeMaxPixels=options.maxPixels>0?options.maxPixels:0;
 const bloomEnabled=fx=>quality!=='low'&&fx.bloom!==false;
 const shadowsEnabled=fx=>fx.shadows!==false&&(quality!=='low'||fx.shadows===true);
 // TAA : opt-in de l'hôte, hors qualité basse ; il remplace le MSAA (aucune cible multiéchantillonnée).
 const taaEnabled=fx=>fx?.taa===true&&quality!=='low';
 const msaaEnabled=fx=>!taaEnabled(fx)&&config.msaa&&fx.msaa!==false&&(bloomEnabled(fx)||fx.msaa===true);
 let ratioMinimum=0;
 function resize(next,mesure){
  if(next!==undefined)ratioMinimum=Math.max(0,Math.min(2,Number(mesure?.minimum)||0));
  if(next!==undefined&&next!==quality){quality=next;governor.reset();autoScale=1;}
  const pixelRatio=G.devicePixelRatio||1,cssWidth=canvas.clientWidth||G.innerWidth||800,cssHeight=canvas.clientHeight||G.innerHeight||600;
  let ratio,width,height;
  if(nativeSurface){({width,height,ratio}=nativeSurface.size());nativeSurface.record(width,height);}
  else{
   ratio=typeof quality==='number'?quality:quality==='low'?.8:quality==='high'?Math.min(pixelRatio,2):Math.min(pixelRatio,1.5);
   ratio=Math.max(.5,ratioMinimum,Math.min(2,ratio));
   if(quality==='auto')ratio=Math.max(ratioMinimum,Math.min(ratio,Math.sqrt(1800000/(cssWidth*cssHeight)))*autoScale);
   if(runtimeMaxPixels>0)ratio=Math.min(ratio,Math.sqrt(runtimeMaxPixels/(cssWidth*cssHeight)));
   const limit=(device.limits?.maxTextureDimension2D||8192);
   ratio=Math.min(ratio,limit/cssWidth,limit/cssHeight);
   width=Math.max(1,Math.round(cssWidth*ratio));height=Math.max(1,Math.round(cssHeight*ratio));
  }
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  stats.renderScale=nativeSurface?nativeSurface.stats.scale:autoScale;stats.pixelRatio=ratio;stats.width=width;stats.height=height;
  const samples=config.msaa&&runtimeMsaa?4:1;
  if(!targets||targets.width!==width||targets.height!==height){
   freeTargets();
   context.configure({device,format:canvasFormat,alphaMode:'opaque',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
   targets={width,height};
  }else if(samples!==gpu.samples){
   // Only the scene attachments used for multisampling depend on the sample count.
   for(const key of ['depth','overlayDepth','msaa']){freeTexture(targets[key]);targets[key]=null;}
   freeTexture(targets.resolvedDepth);targets.resolvedDepth=null;
   // 0.3.87-sols.2 : les groupes en cache visaient la cible MSAA libérée (« Destroyed texture used in a submit »).
   targets.depthResolveBind=targets.photoResolveBind=null;
  }
  gpu.samples=samples;
  stats.msaa=samples>1?samples:0;return {width,height,ratio};
 }
 function prepareFrameTargets(overlay,bloom,reflections,shadows,optique=false){
  const {width,height}=targets,samples=gpu.samples;
  targets.scene??=texture(width,height);
  targets.depth??=texture(width,height,depthFormat,samples);
  // Les deux historiques restent alloués quand une image se passe du TAA (hôte qui alterne) ; resize et dispose les libèrent.
  if(runtimeTaa){targets.taaA??=texture(width,height);targets.taaB??=texture(width,height);targets.taaDepth??=texture(width,height,depthFormat);}
  // Sous TAA, le cockpit est dessiné après la résolution, sans gigue : il garde son propre MSAA 4×.
  if(runtimeTaa&&overlay&&config.msaa){targets.overlayColor4??=texture(width,height,format,4);targets.overlayDepth4??=texture(width,height,depthFormat,4);}
  if(samples>1)targets.msaa??=texture(width,height,format,samples);
  if(overlay&&!(runtimeTaa&&config.msaa))targets.overlayDepth??=texture(width,height,depthFormat,samples);
  if(overlay&&(reflections||optique))targets.pre??=texture(width,height);
  if(optique){targets.optique??=texture(width,height);targets.occlusion??=texture(outdoor?Math.ceil(width/2):width,outdoor?Math.ceil(height/2):height,'rg8unorm');}
  // Halo Dual-Kawase : 1/4 (préfiltre ; alpha = tuiles de reflet), 1/8, 1/16 et 1/32 de la résolution.
  if(bloom&&!targets.a){
   const level=d=>texture(Math.ceil(width/d),Math.ceil(height/d));
   targets.a=level(4);targets.halo8=level(8);targets.halo16=level(16);targets.halo32=level(32);
  }
  if(reflections||optique){
   if(reflections)targets.reflection??=texture(Math.ceil(width/2),Math.ceil(height/2));
   if(samples>1){
    targets.resolvedDepth??=texture(width,height,depthFormat);
    targets.depthResolveBind??=device.createBindGroup({layout:depthResolvePipeline.getBindGroupLayout(0),entries:[{binding:0,resource:targets.depth.view}]});
   }
  }
  const size=(quality==='high'?1024:512)*runtimeShadowScale;
  if(shadowTarget&&size!==shadowTarget.size){freeTexture(shadowTarget);shadowTarget=null;gpu.shadowView=whiteDepth.view;}
  if(shadows&&!shadowTarget){shadowTarget=texture(size*2,size*2,depthFormat);shadowTarget.size=size;gpu.shadowView=shadowTarget.view;}
 }
 function lightPlan(eye){const distanceTo=l=>(l.p[0]-eye[0])**2+(l.p[1]-eye[1])**2+(l.p[2]-eye[2])**2,sorted=lights.map(light=>({light,d:distanceTo(light)})).sort((a,b)=>a.d-b.d),candidate=sorted.find(e=>e.light.p[1]>=2.5&&(e.light.power||1)>=7)||sorted.find(e=>e.light.p[1]>=2.5);let chosen=shadowLight;if(candidate&&(!chosen||distanceTo(chosen)>candidate.d*1.35+5))chosen=candidate.light;if(!candidate)chosen=null;const second=sorted.find(e=>e.light!==chosen&&e.light.p[1]>=2.5);return {sorted,distanceTo,chosen,shadowLights:chosen?[chosen,...(second&&!environment?[second.light]:[])]:[]};}
 function actorFilter(camera,fx={}){stats.actorsConsidered=stats.actorsCulled=0;actorLightPlan=null;if(disposed||stats.contextLost){stats.actorFilterMode='inactive';return ()=>true;}const t=fx.time||0,shake=fx.shake||0,p=camera.pos||[0,1.6,0],axes=S.cameraAxes(camera),eye=[p[0]+Math.sin(t*57)*shake*.025,p[1]+Math.sin(t*71)*shake*.015,p[2]],cssWidth=canvas.clientWidth||G.innerWidth||800,cssHeight=canvas.clientHeight||G.innerHeight||600,aspect=Math.max(canvas.width/Math.max(1,canvas.height),cssWidth/cssHeight)+(1+cssWidth/cssHeight)/Math.max(1,cssHeight*.3),tangent=Math.tan(Math.max(10,Math.min(110,camera.fov||75))*Math.PI/360),views=[{eye,axes,h:aspect*tangent,v:tangent,far:camera.far||180}],shadows=shadowsEnabled(fx);let sunVolume=null;if(shadows){const plan=lightPlan(eye);actorLightPlan={eye:eye.slice(),previous:shadowLight,plan};if(!fx.sunOnly){for(const l of plan.shadowLights)views.push({eye:l.p,axes:{right:[1,0,0],up:[0,0,-1],forward:[0,-1,0]},h:Math.tan(138*Math.PI/360),v:Math.tan(138*Math.PI/360),far:32});const torch=eye.map((v,i)=>v+axes.right[i]*.16-axes.up[i]*.08),tan=Math.tan(108*Math.PI/360);views.push({eye:torch,axes,h:tan,v:tan,far:32});}if(environment){const sun=environment.sunDirection,fw=sun.map(x=>-x),length=Math.hypot(fw[0],fw[2]),right=length>.0001?[-fw[2]/length,0,fw[0]/length]:[1,0,0],up=[right[1]*fw[2]-right[2]*fw[1],right[2]*fw[0]-right[0]*fw[2],right[0]*fw[1]-right[1]*fw[0]],a=camera.sun;sunVolume=a?{center:a.center,right,up,forward:fw,extent:a.extent+1,lift:a.depth*.5,depth:a.depth}:{center:[eye[0]+axes.forward[0]*8,eye[1]+1.4,eye[2]+axes.forward[2]*8],right,up,forward:fw,extent:(quality==='high'?36:28)+.25,lift:55,depth:115};}}
  stats.actorFilterMode=shadows?'camera-and-shadow-frusta':'camera-frustum';stats.actorFilterVolumes=views.length+(sunVolume?1:0);return (x,y,z,radius)=>{stats.actorsConsidered++;if(![x,y,z,radius].every(Number.isFinite)||radius<0)return true;const e={p:[x,y,z],radius:radius+.002};for(const v of views)if(S.visible(e,v.eye,v.axes,v.h,v.v,v.far))return true;if(sunVolume){const q=sunVolume,dx=x-q.center[0],dy=y-q.center[1],dz=z-q.center[2],dot=a=>dx*a[0]+dy*a[1]+dz*a[2],depth=q.lift+dot(q.forward);if(Math.abs(dot(q.right))<=q.extent+e.radius&&Math.abs(dot(q.up))<=q.extent+e.radius&&depth+e.radius>=1&&depth-e.radius<=q.depth)return true;}stats.actorsCulled++;return false;};
 }
 // The distant sun shadow can outlive a colour frame. Keep the texture and its
 // exact light-space matrix paired. Contact shadows and the vehicle tile run every frame.
 const sunHistory={target:null,center:[0,0,0],direction:[0,0,0],time:0};
 function reuseSunAtlas(camera,fx,time){
  const area=camera.sun,dir=environment?.sunDirection;
  const interval=Math.min(.05,fx.sunShadowInterval||0);
  if(warm||!stats.shadows||!fx.sunOnly||!area?.center||!dir||!(interval>0)){
   sunHistory.target=null;return false;
  }
  const h=sunHistory,c=area.center;
  const age=time-h.time,reach=Math.min(4,area.extent*.035);
  if(h.target===shadowTarget&&h.world===worldIndex&&h.revision===worldRevision&&
     h.lots===lotSlots&&h.shape===shapeRevision&&h.extent===area.extent&&h.depth===area.depth&&
     h.direction[0]===dir[0]&&h.direction[1]===dir[1]&&h.direction[2]===dir[2]&&
     age>0&&age<interval&&Math.hypot(c[0]-h.center[0],c[1]-h.center[1],c[2]-h.center[2])<reach)return true;
  h.target=shadowTarget;h.world=worldIndex;h.revision=worldRevision;h.lots=lotSlots;h.shape=shapeRevision;
  h.time=time;h.extent=area.extent;h.depth=area.depth;
  for(let i=0;i<3;i++){h.center[i]=c[i];h.direction[i]=dir[i];}
  return false;
 }
 const crowdSunMatrix=new Float32Array(16);
 const crowdView={vp,vue:view,projection,ombre:{matrice:crowdSunMatrix,textureView:null,active:false,plein:false,texel:1},lumieres:{positions:lightPositions,couleurs:lightColors,portees:lightRanges,directions:lightDirections,cones:lightCones,nombre:0}};
 function countCrowd(result,shadow=false){if(!result)return;stats.drawCalls+=result.appels||0;stats.triangles+=result.triangles||0;if(!shadow)stats.instances+=result.instances||0;}
 function shadowPass(pass,light,dynamicBatch,slot,torchAxes,time){
  const p=light.p,axes=torchAxes||{right:[1,0,0],up:[0,0,-1],forward:[0,-1,0]},{right:r,up:u,forward:fw}=axes;
  shadowViewMatrix.set([r[0],u[0],-fw[0],0,r[1],u[1],-fw[1],0,r[2],u[2],-fw[2],0,-(r[0]*p[0]+r[1]*p[1]+r[2]*p[2]),-(u[0]*p[0]+u[1]*p[1]+u[2]*p[2]),fw[0]*p[0]+fw[1]*p[1]+fw[2]*p[2],1]);
  const f=1/Math.tan((torchAxes?108:138)*Math.PI/360),near=torchAxes?.08:.15,far=32;
  shadowProjection.fill(0);shadowProjection[0]=shadowProjection[5]=f;shadowProjection[10]=(far+near)/(near-far);shadowProjection[11]=-1;shadowProjection[14]=2*far*near/(near-far);
  S.multiply(shadowProjection,shadowViewMatrix,shadowMatrix);shadowMatrices.set(shadowMatrix,slot*16);
  const size=shadowTarget.size;pass.setViewport(slot%2*size,2*size-(Math.floor(slot/2)+1)*size,size,size,0,1);
  pass.setPipeline(pipeline('depth',{samples:1}));pass.setBindGroup(0,bind('depth','lamp'+slot,{uViewProjection:shadowMatrix,uWindTime:[weatherFrame.wind,time],uLocalWindCount:windFrame.count,uLocalWindPosition:windFrame.positions,uLocalWindMotion:windFrame.motions}));
  const previous=lampCasters[slot],stable=!torchAxes&&previous&&previous.light===light&&previous.p.every((v,k)=>v===p[k]);
  const casters=stable?previous.entries:!worldIndex.entries.length?NONE:worldIndex.query(p,[32,18,0]).filter(e=>S.visible(e,p,axes,1/f,1/f,32));
  if(!torchAxes&&!stable)lampCasters[slot]={light,p:p.slice(),entries:casters};
  beginOpaque();renderStatic(pass,casters,slot+1,true);renderBatch(pass,dynamicBatch,dynamicSlot,true);flushMasked(pass,'depth',{samples:1});
 }
 function sunShadowPass(pass,eye,axes,dynamicBatch,time,camera,fx,crowd,pdrLots){
  const sun=environment.sunDirection,fw=sun.map(v=>-v),length=Math.hypot(fw[0],fw[2]),r=length>.0001?[-fw[2]/length,0,fw[0]/length]:[1,0,0],u=[r[1]*fw[2]-r[2]*fw[1],r[2]*fw[0]-r[0]*fw[2],r[0]*fw[1]-r[1]*fw[0]];
  const area=camera.sun,full=!!fx.sunOnly,tile=full?shadowTarget.size*2:shadowTarget.size,extent=area?area.extent:quality==='high'?36:28,texel=extent*2/tile;
  const center=area?area.center.slice():[eye[0]+axes.forward[0]*8,eye[1]+1.4,eye[2]+axes.forward[2]*8],dot=a=>a[0]*center[0]+a[1]*center[1]+a[2]*center[2],dx=Math.round(dot(r)/texel)*texel-dot(r),dy=Math.round(dot(u)/texel)*texel-dot(u);
  for(let k=0;k<3;k++)center[k]+=r[k]*dx+u[k]*dy;
  const lift=area?area.depth*.5:55,p=center.map((v,k)=>v+sun[k]*lift),near=1,far=area?area.depth:115;
  shadowViewMatrix.set([r[0],u[0],-fw[0],0,r[1],u[1],-fw[1],0,r[2],u[2],-fw[2],0,-(r[0]*p[0]+r[1]*p[1]+r[2]*p[2]),-(u[0]*p[0]+u[1]*p[1]+u[2]*p[2]),fw[0]*p[0]+fw[1]*p[1]+fw[2]*p[2],1]);
  shadowProjection.fill(0);shadowProjection[0]=shadowProjection[5]=1/extent;shadowProjection[10]=-2/(far-near);shadowProjection[14]=-(far+near)/(far-near);shadowProjection[15]=1;
  S.multiply(shadowProjection,shadowViewMatrix,shadowMatrix);shadowMatrices.set(shadowMatrix,16);crowdSunMatrix.set(shadowMatrix);if(photo)photo.sunScale=(far-near)/texel;
  pass.setViewport(full?0:shadowTarget.size,full?0:shadowTarget.size,tile,tile,0,1);pass.setPipeline(pipeline('depth',{samples:1}));pass.setBindGroup(0,bind('depth','sun',{uViewProjection:shadowMatrix,uWindTime:[weatherFrame.wind,time],uLocalWindCount:windFrame.count,uLocalWindPosition:windFrame.positions,uLocalWindMotion:windFrame.motions}));
  const inside=e=>{const x=e.p[0]-p[0],y=e.p[1]-p[1],d=e.p[2]-p[2],z=x*fw[0]+y*fw[1]+d*fw[2];return Math.abs(x*r[0]+y*r[1]+d*r[2])<extent+e.radius&&Math.abs(x*u[0]+y*u[1]+d*u[2])<extent+e.radius&&z+e.radius>near&&z-e.radius<far;};
  const casters=camera.chunked||!worldIndex.entries.length?NONE:camera.allStatic?worldIndex.entries:worldIndex.query(center,[extent+24,26,0]).filter(inside);
  beginOpaque();renderStatic(pass,casters,2,true);if(camera.chunked)drawChunks(pass,inside,true);
  const viewTangent=Math.tan(Math.max(10,Math.min(110,camera.fov||75))*Math.PI/360);
  if(warm)renderLotsWarm(pass,true);else renderLots(pass,eye,axes,0,viewTangent,0,inside);
  if(observes&&!warm){
   // Le soleil observe aussi : ce qu'il voit porte une ombre, même hors de la vue. Modèles allégés, la pénombre les fond.
   const plan=(n,s,d)=>[n[0]*s,n[1]*s,n[2]*s,d-s*(n[0]*p[0]+n[1]*p[1]+n[2]*p[2])];
   mesurerObserves(observes.ombre,[plan(r,1,extent),plan(r,-1,extent),plan(u,1,extent),plan(u,-1,extent),plan(fw,1,-near),plan(fw,-1,far)],eye,100/S.lotDetailDistance(REPERE_OBSERVATION,viewTangent,canvas.height),false,1);
   tracerObserves(pass,observes.ombre,false);
  }
  renderBatch(pass,dynamicBatch,dynamicSlot,true,true,false,!warm&&options.cullRigidSunCasters?inside:null);if(crowd)renderBatch(pass,crowd,crowdSlot,true);
  for(const entry of pdrLots)renderBatch(pass,entry.batch,entry,true);
  flushMasked(pass,'depth',{samples:1});
  if(observes&&!warm){pass.setPipeline(pipeline('depth',{samples:1,masked:true}));tracerObserves(pass,observes.ombre,true);}
  if(typeof fx.foule?.gpuShadow==='function')countCrowd(fx.foule.gpuShadow(pass,{matrice:crowdSunMatrix,direction:sun,texel,plein:full,viewport:[full?0:shadowTarget.size,full?0:shadowTarget.size,tile,tile],centre:center,etendue:extent,profondeur:far}),true);
 }
 // The optional racing profile uses the canonical photo fragment. Resource owners are per device.
 const photo=options.ombresPhoto?{
  tile:texture(options.ombresPhoto.tuile===512?512:1024,options.ombresPhoto.tuile===512?512:1024,depthFormat),
  tileMatrix:new Float32Array(16),farMatrix:new Float32Array(16),sunScale:1,far:null,
  nearMeshes:[],splitPack:S.splitPacker(),tileMeshes:[],tilePack:S.instancePacker(),tileSlot:{},contactSphere:new Float32Array(4),
  state:{contacts:0,tuile:false,loin:false,penombre:'off',loinTaille:0}
 }:null;
 if(photo)stats.ombresPhoto=photo.state;
 function precalculerOmbre(request){
  if(!photo||disposed||stats.contextLost)return null;
  if(photo.far){freeTexture(photo.far);photo.far=null;photo.state.loin=false;photo.state.loinTaille=0;}
  if(!request||!environment)return null;
  let zone;
  if(request.centre==null)zone=S.sunBounds(environment.sunDirection,lots,Math.max(0,request.marge??20),Math.max(0,request.dessous??300));
  else{
   const c=request.centre,e=Number(request.etendue),h=Number(request.hauteur)||Math.max(400,e*3);
   if(!c||![c[0],c[1],c[2],e,h].every(Number.isFinite)||e<=0||h<=0)throw Error('precalculerOmbre : centre et etendue requis');
   zone={centre:c,etendue:e,lift:h*.5,profondeur:h};
  }
  if(!zone)return null;
  const start=clock(),size=Math.max(256,Math.min((device.limits?.maxTextureDimension2D||8192),Math.floor(request.taille)||2048));
  const map=texture(size,size,depthFormat,1,1,1,'FERRO static sun depth');photo.far=map;
  const texel=S.orthographicSun(environment.sunDirection,shadowProjection,shadowViewMatrix,photo.farMatrix,zone.centre,zone.etendue,size,zone.lift,0,zone.profondeur,null,false);
  Object.assign(map,{sun:environment.sunDirection.slice(),lots:lotSlots.map(s=>s.source),bias:Math.min(.02,.6/zone.profondeur),normal:Math.min(2,texel)});
  const encoder=device.createCommandEncoder(),pass=encoder.beginRenderPass({label:'FERRO static sun casters',colorAttachments:[],depthStencilAttachment:{view:map.view,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'}});
  pass.setPipeline(pipeline('depth',{samples:1}));pass.setBindGroup(0,bind('depth','static-photo',{uViewProjection:photo.farMatrix}));beginOpaque();
  const calls=stats.drawCalls,triangles=stats.triangles,masked=stats.maskedDrawCalls;let instances=0;const cold=[];
  for(const slot of lotSlots){
   const lot=slot.source;if(lot.ombre===false||lot.groundCover||lot.detailProcheSeul)continue;
   const resident=slot.far||slot.near;
   if(resident){renderBatch(pass,resident.batch,resident,true);instances+=resident.batch.values.length/16;}
   else{
    const objects=lot.objetsOmbreLointaine?.()||(lot.loin?.length?lot.loin:lot.objets);
    if(objects)for(const mesh of objects)cold.push(mesh);
   }
  }
  for(const entry of worldIndex.entries)cold.push(entry.mesh);
  let stream=null;
  if(cold.length){const batch=S.pack(cold,environment);stream=ensureSlot({},batch);renderBatch(pass,batch,stream,true);instances+=batch.values.length/16;}
  flushMasked(pass,'depth',{samples:1});pass.end();device.queue.submit([encoder.finish()]);if(stream)freeBuffer(stream.buffer);
  const report={taille:size,texel,etendue:zone.etendue,profondeur:zone.profondeur,centre:zone.centre,octets:size*size*4,appels:stats.drawCalls-calls,instances,ms:clock()-start};
  stats.drawCalls=calls;stats.triangles=triangles;stats.maskedDrawCalls=masked;photo.state.loinTaille=size;
  return report;
 }
 function preparePhoto(encoder,dynamic,fx,values,textures){
  const c=fx.contacts,b=c?.boites;
  const n=b&&Number.isFinite(c.nombre)?Math.max(0,Math.min(6,Math.floor(c.nombre),Math.floor(b.length/24))):0;
  const margin=Math.max(0,c?.marge??1.6),sphere=photo.contactSphere;sphere.fill(0);
  if(n){
   for(let k=0;k<3;k++)sphere[k]=b[k];
   for(let i=0;i<n;i++){const o=i*24;sphere[3]=Math.max(sphere[3],Math.hypot(b[o]-sphere[0],b[o+1]-sphere[1],b[o+2]-sphere[2])+b[o+7]+margin+.01);}
  }
  const tile=stats.shadows&&environment&&fx.ombreProche,tileOn=!!(tile&&tile.centre&&[tile.centre[0],tile.centre[1],tile.centre[2]].every(Number.isFinite));
  const e=tileOn&&tile.etendue>.5?tile.etendue:3.5,edge=photo.tile.width;
  if(tileOn){
   const axe=tile.axe?.every(Number.isFinite)?tile.axe:null;
   S.orthographicSun(environment.sunDirection,shadowProjection,shadowViewMatrix,photo.tileMatrix,tile.centre,e,edge,8,.5,16,axe,!axe);
   const models=photo.tileMeshes;models.length=0;
   for(let i=0;i<(dynamic?.length||0);i++){const mesh=dynamic[i];if(!mesh.fx&&(mesh.overlay||i>=tile.debut&&i<tile.fin))models.push(mesh);}
   const batch=photo.tilePack(models,environment,true,tile.centre),matrix=photo.tileRelative||(photo.tileRelative=new Float32Array(16));
   matrix.set(photo.tileMatrix);
   for(let row=0;row<4;row++)matrix[12+row]+=matrix[row]*tile.centre[0]+matrix[4+row]*tile.centre[1]+matrix[8+row]*tile.centre[2];
   const p=encoder.beginRenderPass({label:'FERRO vehicle shadow detail',colorAttachments:[],depthStencilAttachment:{view:photo.tile.view,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
   p.setPipeline(pipeline('depth',{samples:1,front:true}));p.setBindGroup(0,bind('depth','tile-photo',{uViewProjection:matrix}));
   if(batch.groups.length){ensureSlot(photo.tileSlot,batch);beginOpaque();renderBatch(p,batch,photo.tileSlot,true);flushMasked(p,'depth',{samples:1,front:true});}p.end();
  }
  const far=photo.far,farOn=!!(far&&stats.shadows&&fx.ombreLoin!==false&&environment&&far.sun.every((v,k)=>v===environment.sunDirection[k]));
  const pen=fx.penombre,mode=typeof pen==='string'?pen:pen?.mode,pcss=stats.shadows&&mode==='pcss'&&fx.sunOnly&&options.ombresPhoto.pcss!==false;
  Object.assign(values,{uContact:b,uContactCount:n,uContactReglages:[n?(c.ambiance??.85):0,n?(c.soleil??.6):0,Math.max(.5,c?.exposant??4),margin],uContactSphere:sphere,
   uOmbreTuileMatrice:photo.tileMatrix,uOmbreTuileReglages:[+tileOn,1/edge,.3/(2*e),2*e/edge],uPhotoTileSphere:[0,0,0,-1],
   uOmbreLoinMatrice:photo.farMatrix,uOmbreLoinReglages:farOn?[1,1/far.width,far.bias,far.normal]:[0,1,0,0],
   uPenombre:[pcss?2:stats.shadows&&(mode==='meteo'||mode==='pcss')?1:0,photo.sunScale*(pen?.k??.02),Math.max(1,Math.min(6,pen?.rayonMax??4)),0]});
  Object.assign(textures,{uOmbreTuile:tileOn?photo.tile:whiteDepth,uOmbreLoin:farOn?far:whiteDepth,uOmbreComparee:pcss?shadowTarget:whiteDepth});
  Object.assign(photo.state,{contacts:n,tuile:tileOn,loin:farOn,penombre:pcss?'pcss':values.uPenombre[0]?'meteo':'off'});
 }
 function renderEffects(pass,meshes,eye,time,clip=vp,overlay=false,origin){
  const batch=(overlay?packOverlayFx:packFx)(meshes,environment,eye,origin);stats.fxInstances+=batch.values.length/16;if(!batch.groups.length)return;
  const storage=overlay?overlayFxSlot:fxSlot;ensureSlot(storage,batch);
  pass.setPipeline(pipeline('fx'));pass.setBindGroup(0,bind('fx',overlay?'overlay':'world',{uViewProjection:clip,uDrawOrigin:origin,uWindTime:[0,time],uSkyTop:environment?.skyTop||[.2,.3,.4],uSkyBottom:environment?.skyBottom||[.5,.6,.6],uEye:eye,uAmbient:environment?.ambient||[.12,.15,.16],uFogColor:environment?.fog||[.009,.018,.024],uEnvironment:[environment?1:0,environment?.fogDensity??.018],uTime:time,uSunDirection:environment?.sunDirection||[.4,.8,.3],uSunColor:weatherFrame?.sunColor||environment?.sunColor||[1,.95,.85]}));renderBatch(pass,batch,storage);
 }
 function renderNappes(pass,eye,axes,horizontal,vertical,far,uniforms,radii,masqueNappes){
  const count=warm?nappes.length:terrainView.select(eye,axes,horizontal,vertical,far,radii);
  if(!count)return 0;
  if(warm)warm.nappes+=count;
  let mode=null,drawn=0;
  pass.setBindGroup(0,uniforms);
  for(let i=0;i<count;i++){
   const n=nappes[warm?i:terrainView.indices[i]];
   if(!warm&&masqueNappes&&masqueNappes[n.sourceIndex]){stats.nappesOccultees++;continue;}
   if(n.masked&&maskPhase){deferMasked(2,n,null,null,null);drawn++;continue;}
   // Le tampon de constantes de terrain distingue la teinte interpolée (98) de la teinte plate (66).
   const next=n.rigid?(fastTerrain&&n.vertexTint==='smooth'?2:1):0;
   if(mode!==next){mode=next;pass.setPipeline(pipeline('world',{nappe:mode?'rigid':true,smooth:mode===2}));}
   drawNappe(pass,n);drawn++;
  }
  pass.setPipeline(pipeline('world'));pass.setBindGroup(0,uniforms);return drawn;
 }
 function drawNappe(pass,n){pass.setVertexBuffer(0,n.vertex);pass.setVertexBuffer(1,n.constant||n.instance);pass.setIndexBuffer(n.index,n.indexFormat);pass.drawIndexed(n.indices.length);stats.drawCalls++;stats.triangles+=n.indices.length/3;}
 // Préchauffage : chaque lot, proche ET lointain, sans test de champ ni de portée, puis chaque sous-ensemble d'indices
 // des prairies une fois par passe. En passe d'ombre, les lots « ombre: false » restent exclus, comme en jeu.
 function renderLotsWarm(pass,shadow){
  let count=0;const seen=new Set();
  for(const l of lotSlots){
   // Prewarming exercises resident buffers and never materializes an unseen lot.
   if(!l.ready||shadow&&l.source.ombre===false)continue;
   if(l.near){renderBatch(pass,l.near.batch,l.near,shadow);count++;}
   if(l.far){renderBatch(pass,l.far.batch,l.far,shadow);count++;}
   const plan=l.groundPlan;if(!plan||!plan.valid||!l.near)continue;
   if(maskPhase)deferMasked(3,l,seen,null,null);else warmCoverSubsets(pass,l,seen);
  }
  warm.lots+=count;return count;
 }
 function warmCoverSubsets(pass,l,seen){
  for(const group of l.groundPlan.groups){const record=group.nearIndex,full=source.ranges[record.name];if(!record.active||seen.has(record))continue;seen.add(record);
   pass.setVertexBuffer(0,vbo);pass.setIndexBuffer(ibo,'uint32');pass.setVertexBuffer(1,l.near.buffer,group.near.offset,64);
   for(const range of record.ranges){if(!range.count||range.count===full.count&&range.offset===full.offset)continue;pass.drawIndexed(range.count,1,range.offset/4,0,0);stats.drawCalls++;stats.triangles+=range.count/3;warm.subsets++;}
  }
 }
 // A bounded ring records real GPU timestamps. Mapping is asynchronous; the game
 // never waits for submitted GPU work. Only explicit benchmark stop drains it.
 let profiling=false,timing=null,timingSamples=[],timingDropped=0;
 function makeTiming(){
  if(timing||!stats.gpuTimingAvailable)return;const query=device.createQuerySet({type:'timestamp',count:6}),resolve=buffer(768,GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC,'FERRO timestamp resolve');
  timing={query,resolve,slots:Array.from({length:3},(_,index)=>({index,pending:false,promise:null,buffer:buffer(16,GPUBufferUsage.MAP_READ,'FERRO timestamp readback')}))};
 }
 async function setProfiling(enabled){
  if(enabled){if(timing)await Promise.all(timing.slots.map(s=>s.promise).filter(Boolean));timingSamples=[];timingDropped=0;makeTiming();profiling=!!timing;}
  else{profiling=false;if(timing)await Promise.all(timing.slots.map(s=>s.promise).filter(Boolean));}
  return {available:stats.gpuTimingAvailable,enabled:profiling,samples:timingSamples.slice(),dropped:timingDropped};
 }
 function startTiming(){if(!profiling||!timing)return null;const slot=timing.slots.find(s=>!s.pending);if(!slot){timingDropped++;return null;}slot.pending=true;return slot;}
 function finishTiming(encoder,slot){if(!slot)return;encoder.resolveQuerySet(timing.query,slot.index*2,2,timing.resolve,slot.index*256);encoder.copyBufferToBuffer(timing.resolve,slot.index*256,slot.buffer,0,16);}
 function readTiming(slot){if(!slot)return;slot.promise=slot.buffer.mapAsync(GPUMapMode.READ,0,16).then(()=>{const data=new BigUint64Array(slot.buffer.getMappedRange(0,16)),ms=Number(data[1]-data[0])/1e6;slot.buffer.unmap();if(Number.isFinite(ms)&&ms>=0){stats.gpuTimeMs=ms;if(timingSamples.length<4096)timingSamples.push(ms);}}).catch(error=>{if(!disposed&&!stats.contextLost)stats.gpuTimingError=error.message;}).finally(()=>{slot.pending=false;slot.promise=null;});}
 let weatherFrame;
 // Corps de draw. En préchauffage (warm) : ni gouverneur, ni vent local, ni chronomètre GPU ; chaque passe sous un
 // ciseau d'un pixel (l'effacement d'une passe WebGPU ignore le ciseau : les cibles de l'image sont réécrites).
 // Un effet de surface peut encoder ses propres fragments dans la passe couleur et le tampon
 // de profondeur des opaques. La matrice FERRO est en clip −w..w ; convertir z en WGSL.
 function renderSurface(pass,surface,clip,origin,eye,weather,overlay,sceneCouleur=null){
  const count=surface.dessiner(pass,{vp:clip,origine:origin||null,oeil:eye,soleil:environment?.sunDirection||[.4,.8,.3],
   couleurSoleil:weather.sunColor,ciel:weather.skyTop,horizon:weather.skyBottom,ambiance:weather.ambient,
   brouillard:weather.fog,densite:weather.fogDensity,format,lineaire:true,depthFormat,samples:gpu.samples,largeur:canvas.width,hauteur:canvas.height,sceneCouleur},overlay);
  if(count){stats.drawCalls+=count.drawCalls||0;stats.triangles+=count.triangles||0;stats.instances+=count.instances||0;stats.fxInstances+=count.instances||0;}
 }
 function halton(index,base){let f=1,r=0;while(index>0){f/=base;r+=f*(index%base);index=Math.floor(index/base);}return r;}
 // Inverse d'une matrice 4×4 en colonne majeure (cofacteurs) ; une matrice singulière donne la matrice nulle.
 function invert4(out,m){
  const a00=m[0],a01=m[1],a02=m[2],a03=m[3],a10=m[4],a11=m[5],a12=m[6],a13=m[7],a20=m[8],a21=m[9],a22=m[10],a23=m[11],a30=m[12],a31=m[13],a32=m[14],a33=m[15];
  const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12,b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
  let det=b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;if(!det)return out.fill(0);det=1/det;
  out[0]=(a11*b11-a12*b10+a13*b09)*det;out[1]=(a02*b10-a01*b11-a03*b09)*det;out[2]=(a31*b05-a32*b04+a33*b03)*det;out[3]=(a22*b04-a21*b05-a23*b03)*det;
  out[4]=(a12*b08-a10*b11-a13*b07)*det;out[5]=(a00*b11-a02*b08+a03*b07)*det;out[6]=(a32*b02-a30*b05-a33*b01)*det;out[7]=(a20*b05-a22*b02+a23*b01)*det;
  out[8]=(a10*b10-a11*b08+a13*b06)*det;out[9]=(a01*b08-a00*b10-a03*b06)*det;out[10]=(a30*b04-a31*b02+a33*b00)*det;out[11]=(a21*b02-a20*b04-a23*b00)*det;
  out[12]=(a11*b07-a10*b09-a12*b06)*det;out[13]=(a00*b09-a01*b07+a02*b06)*det;out[14]=(a31*b01-a30*b03-a32*b00)*det;out[15]=(a20*b03-a21*b01+a22*b00)*det;
  return out;
 }
 function render(camera,dynamic,fx,presentationTexture){
  if(disposed||stats.contextLost)return;fx=fx||{};if(!warm)autoScale=governor.update(fx,quality);{runtimeTaa=taaEnabled(fx);stats.taa=runtimeTaa;}runtimeMsaa=msaaEnabled(fx);runtimeShadowScale=fx.shadowMapScale===1?1:config.shadowMapScale;if(!warm)surfaceBudget?.update(fx.frameMs);resize();
  const t=fx.time||0,weather=weatherFrame=S.bitumeWeather(environment,fx.weather,t,weatherFrame),shake=fx.shake||0,p=camera.pos||[0,1.6,0],axes=S.cameraAxes(camera),{right,up,forward}=axes,eye=[p[0]+Math.sin(t*57)*shake*.025,p[1]+Math.sin(t*71)*shake*.015,p[2]];
  if(!warm)localWind.update(fx.windSources,t);localWind.select(eye);stats.windSources=windFrame.count;stats.windCandidates=windFrame.candidates;stats.windUpdates=windFrame.updates;
  view.set([right[0],up[0],-forward[0],0,right[1],up[1],-forward[1],0,right[2],up[2],-forward[2],0,-(right[0]*eye[0]+right[1]*eye[1]+right[2]*eye[2]),-(up[0]*eye[0]+up[1]*eye[1]+up[2]*eye[2]),forward[0]*eye[0]+forward[1]*eye[1]+forward[2]*eye[2],1]);
  const fov=Math.max(10,Math.min(110,camera.fov||75))*Math.PI/180,f=1/Math.tan(fov*.5),near=camera.near||.045,far=camera.far||180;
  // 0.3.78 : camera.decentrement = [x, y], en demi-largeurs et demi-hauteurs d'image : l'objectif glisse sans tourner.
  const lensX=+camera.decentrement?.[0]||0,lensY=+camera.decentrement?.[1]||0,horizontal=canvas.width/canvas.height/f*(1+Math.abs(lensX)),vertical=1/f*(1+Math.abs(lensY));
  S.setFrustumRadii(colourRadii,horizontal,vertical);
  vegetation.update(fx,eye,1/f,canvas.height);stats.windStrength=vegetationState.strength;stats.groundCover=vegetationState.enabled;lotView.prepare(lots,eye,1/f,canvas.height,vegetationState);stats.lotDistanceTests=lotView.distanceTests;stats.lotInstanceTests=0;
  projection.fill(0);projection[0]=f/(canvas.width/canvas.height);projection[5]=f;projection[10]=(far+near)/(near-far);projection[11]=-1;projection[14]=2*far*near/(near-far);projection[8]=-lensX;projection[9]=-lensY;
  // TAA : gigue Halton(2,3) sur 8 images, x_ndc = P0·x/(−z) + jx. vpStable garde la vue sans gigue ; l'historique
  // repart de zéro au changement de taille, sur fx.taaReset et sur une coupe de caméra (> 8 m ou > 25°).
  projStable.set(projection);S.multiply(projStable,view,vpStable);taaJitter[0]=taaJitter[1]=0;
  if(runtimeTaa){
   if(taaWidth!==canvas.width||taaHeight!==canvas.height||fx.taaReset===true||Math.abs(t-taaPrevTime)>.25||Math.hypot(eye[0]-taaPrevEye[0],eye[1]-taaPrevEye[1],eye[2]-taaPrevEye[2])>8||forward[0]*taaPrevForward[0]+forward[1]*taaPrevForward[1]+forward[2]*taaPrevForward[2]<.9)taaHistoryValid=false;
   const k=taaSequence%8+1;taaJitter[0]=(halton(k,2)-.5)*2/canvas.width;taaJitter[1]=(halton(k,3)-.5)*2/canvas.height;
   projection[8]=-lensX-taaJitter[0];projection[9]=-lensY-taaJitter[1];
   taaProjection.set(projStable);taaView.set(view);S.multiply(taaProjection,taaView,taaStable);
   if(taaHistoryValid){S.multiply(taaPrevVp,invert4(taaInverse,taaStable),taaReproject);reproject.set(taaReproject);}else reproject.fill(0);
  }
  S.multiply(projection,view,vp);
  const ranges=S.detailRanges(quality);ranges[0]=S.extendedDistance(ranges[0],environment,eye);stats.viewDistance=ranges[0];
  const shown=camera.chunked||!worldIndex.entries.length?NONE:camera.allStatic?worldIndex.entries:worldIndex.query(eye,ranges).filter(e=>S.visible(e,eye,axes,horizontal,vertical,ranges[0],colourRadii));stats.staticVisible=shown.length;stats.staticCulled=world.length-shown.length;
  const planned=actorLightPlan&&actorLightPlan.previous===shadowLight&&eye.every((v,k)=>v===actorLightPlan.eye[k])?actorLightPlan.plan:lightPlan(eye);actorLightPlan=null;
  const {sorted,distanceTo,chosen}=planned,shadowLights=fx.headlight?[fx.headlight]:planned.shadowLights;shadowLight=chosen;
  const transient=S.transientLights(fx.lights,eye,quality==='low'?4:8);stats.dynamicLights=transient.length;
  const selected=shadowLights.map(light=>({light,d:distanceTo(light)})).concat(transient.map(light=>({light,d:distanceTo(light)})),sorted.filter(e=>!shadowLights.includes(e.light)).slice(0,Math.max(0,(quality==='low'?6:12)-shadowLights.length-transient.length))).slice(0,12);
  const blackout=S.horrorLights(fx.horror,lights);stats.blackoutLights=blackout?.size||0;lightPositions.fill(0);lightColors.fill(0);lightRanges.fill(0);lightDirections.fill(0);lightCones.fill(0);
  selected.forEach(({light},i)=>{if(light.dir){lightDirections.set(light.dir,i*3);lightCones.set(light.cone||[.75,.94],i*2);}lightPositions.set(light.p,i*3);lightRanges[i]=light.range||0;const color=light.color||[1,1,1],power=(light.power===undefined?1:light.power)*(blackout?.get(light)??1);lightColors.set(color.map(c=>c*power),i*3);});
  const tileCandidate=photo&&fx.ombreProche&&environment&&shadowsEnabled(fx)?fx.ombreProche:null;
  const detail=tileCandidate?.centre&&[tileCandidate.centre[0],tileCandidate.centre[1],tileCandidate.centre[2]].every(Number.isFinite)?tileCandidate:null;
  if(photo)photo.nearMeshes.length=0;
  ordinary.length=overlay.length=particles.length=overlayParticles.length=0;
  const surface=typeof fx.surfaceGPU?.dessiner==='function'&&typeof fx.surfaceGPU.collecter==='function'?fx.surfaceGPU:null;
  let worldSurface=false,overlaySurface=false;
  for(let i=0;i<(dynamic?.length||0);i++){
   const mesh=dynamic[i];
   if(mesh.fx&&surface&&surface.collecter(mesh)){
    if(mesh.overlay)overlaySurface=true;else worldSurface=true;
    continue;
   }
   (mesh.overlay?(mesh.fx?overlayParticles:overlay):mesh.fx?particles:detail&&i>=detail.debut&&i<detail.fin?photo.nearMeshes:ordinary).push(mesh);
  }
  if(warm)for(const mesh of warm.extra)(mesh.overlay?(mesh.fx?overlayParticles:overlay):mesh.fx?particles:ordinary).push(mesh);
  const colourOverlay=overlayView?overlayView.select(overlay,eye,axes,horizontal,vertical,colourRadii,warm):overlay;
  stats.overlayCulled=overlay.length-colourOverlay.length;
  const dynamicBatch=detail?photo.splitPack(ordinary,photo.nearMeshes,environment):packDynamic(ordinary,environment,true),torchPosition=eye.map((v,i)=>v+right[i]*.16-up[i]*.08),sunOnly=!!fx.sunOnly,hasOverlay=colourOverlay.length>0||overlayParticles.length>0||overlaySurface;
  for(const bucket of lodBuckets)bucket.length=0;
 stats.lodBlendLots=0;
 stats.drawCalls=stats.maskedDrawCalls=stats.doubleLeafDraws=stats.actorTrianglesSkipped=stats.lotTrianglesSkipped=stats.triangles=stats.instances=stats.uploadBytes=stats.uniformUploadBytes=stats.fxInstances=stats.lotsOccultes=stats.nappesOccultees=0;maskPhase=false;maskCount=0;stats.bloom=bloomEnabled(fx);stats.shadows=shadowsEnabled(fx);
  stats.reflections=config.reflections&&stats.bloom&&fx.reflections!==false&&fx.reflections!=='off';stats.reflectionSteps=stats.reflections?18:0;
  const optique=fx.optique&&quality!=='low'?fx.optique:null;stats.optique=!!optique;
  prepareFrameTargets(hasOverlay,stats.bloom,stats.reflections,stats.shadows,!!optique);
  const shadowTexel=stats.shadows?1/(2*shadowTarget.size):1;
  stats.shadowTileSize=stats.shadows?shadowTarget.size:0;stats.shadowMapSize=2*stats.shadowTileSize;stats.shadowMode=environment?'sun-atlas':'atlas';stats.shadowMaps=stats.shadows?(sunOnly?0:shadowLights.length+(fx.torch!==false?1:0))+(environment?1:0):0;
  ensureSlot(dynamicSlot,dynamicBatch);const crowd=fx.instances?.groups?.length?fx.instances:null;stats.crowdInstances=crowd?crowd.values.length/16:0;if(crowd)ensureSlot(crowdSlot,crowd);
  const pdrLots=[];stats.pdrLotInstances=0;if(Array.isArray(fx.lots))for(let i=0;i<fx.lots.length;i++){const lot=fx.lots[i];if(!lot?.values||!lot?.groups?.length)continue;const slot=pdrSlots[i]||(pdrSlots[i]={lot:null,version:NaN});ensureSlot(slot,lot,slot.lot!==lot||slot.version!==lot.version);slot.lot=lot;slot.version=lot.version;pdrLots.push(slot);stats.pdrLotInstances+=lot.values.length/16;}
  // Slot count follows the active stream rather than growing with every world.
  const activeLots=Array.isArray(fx.lots)?fx.lots.length:0;for(let i=activeLots;i<pdrSlots.length;i++)freeBuffer(pdrSlots[i]?.buffer);pdrSlots.length=activeLots;
  const encoder=device.createCommandEncoder({label:'FERRO frame'}),timed=warm?null:startTiming();let firstPass=true;
  const begin=(descriptor,last=false)=>{if(timed&&(firstPass||last))descriptor.timestampWrites={querySet:timing.query,...(firstPass?{beginningOfPassWriteIndex:timed.index*2}:{}),...(last?{endOfPassWriteIndex:timed.index*2+1}:{})};firstPass=false;const pass=encoder.beginRenderPass(descriptor);if(warm)pass.setScissorRect(0,0,1,1);return pass;};
  stats.doubleTreeTriangles=stats.shadowCardTriangles=0;
  stats.sunShadowReused=reuseSunAtlas(camera,fx,t);
  if(stats.shadows&&!stats.sunShadowReused){const pass=begin({label:'FERRO shadow atlas',colorAttachments:[],depthStencilAttachment:{view:shadowTarget.view,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'}});if(!sunOnly)shadowLights.forEach((light,i)=>{const fw=light.dir,lightAxes=fw?{forward:fw,right:[-fw[2],0,fw[0]],up:[0,1,0]}:null;shadowPass(pass,light,dynamicBatch,i,lightAxes,t);});if(environment)sunShadowPass(pass,eye,axes,dynamicBatch,t,camera,fx,crowd,pdrLots);if(!sunOnly&&fx.torch!==false)shadowPass(pass,{p:torchPosition},dynamicBatch,2,axes,t);pass.end();}
  const voile=fx.voile&&fx.voile.force>0&&(fx.voile.textureView||fx.voile.texture?.createView)?fx.voile:null;
  if(voile&&!voile.textureView)voile.textureView=voile.texture.createView();
  if(fx.fovea&&fx.fovea[3]>fx.fovea[2]){foveaWorld[0]=fx.fovea[0];foveaWorld[1]=1-fx.fovea[1];foveaWorld[2]=fx.fovea[2];foveaWorld[3]=fx.fovea[3];foveaSsr[0]=fx.fovea[0];foveaSsr[1]=fx.fovea[1];foveaSsr[2]=fx.fovea[2];foveaSsr[3]=fx.fovea[3];}
  else{foveaWorld.fill(0);foveaSsr.fill(0);}
  const worldTextures={uPbrAlbedo:pbr[0],uPbrNormal:pbr[1],uPbrRough:pbr[2],uGroundAlbedo:ground[0]||groundFallback,uGroundDetail:ground[1]||groundFallback,uGroundAlbedo1:groundExtra[0][0]||groundFallback,uGroundDetail1:groundExtra[0][1]||groundFallback,uGroundAlbedo2:groundExtra[1][0]||groundFallback,uGroundDetail2:groundExtra[1][1]||groundFallback,uShadowMap:stats.shadows?shadowTarget:whiteDepth,uVoile:voile?{view:voile.textureView}:white};
  const diffuseSky=options.skyIrradiance?S.skyIrradiance(weather):null;
  const worldValues={uGroundReady:groundReady,uMaterialDetail:options.materialDetail===true?1:0,uMaterialSampling:materialSampling,uMaterialRange:materialRange,uMaterialPlace:materialPlace,uSkySH0:diffuseSky?.c0,uSkySH1:diffuseSky?.c1,uSkySH2:diffuseSky?.c2,uOverlayMode:options.overlayLighting==='world'?1:0,uSeaMode:options.sea===false?0:1,uPhoto:fx.photo||0,uFovea:foveaWorld,uSeaOrigin:fx.sea?.origin||[0,0,0,0],uSeaMotion:fx.sea?.motion||[0,0,-1.25,0],uViewProjection:vp,uEye:eye,uForward:forward,uCloudOffset:fx.cloudOffset||weather.cloudOffset,uWindTime:[weather.wind,t],uLocalWindCount:windFrame.count,uLocalWindPosition:windFrame.positions,uLocalWindMotion:windFrame.motions,uSunDirection:environment?.sunDirection||[.4,.8,.3],uSunColor:weather.sunColor,uAmbient:weather.ambient,uFogColor:weather.fog,uEnvironment:[environment?1:0,weather.fogDensity],uNightHour:[environment?.night||0,environment?.hour??14],uSkyTop:weather.skyTop,uSkyBottom:weather.skyBottom,uWeather:weather.values,uBolt:weather.bolt,uLightDirection:lightDirections,uLightCone:lightCones,uLightPosition:lightPositions,uLightColor:lightColors,uLightRange:lightRanges,uLightCount:selected.length,uResolution:[canvas.width,canvas.height],uEffects:[t,fx.flash||0,fx.damage||0,Math.max(0,Math.min(1,fx.pulse||0))],uShadowMatrix:shadowMatrices,uShadowSettings:[stats.shadows&&!sunOnly?shadowLights.length:0,shadowTexel,stats.shadows&&!sunOnly&&fx.torch!==false?1:0,stats.shadows&&environment?(sunOnly?2:1):0],uTorchPosition:fx.torch===false?[0,-1e5,0]:torchPosition,uVoileZone:voile?[voile.origine[0],voile.origine[1],1/Math.max(.001,voile.taille[0]),1/Math.max(.001,voile.taille[1])]:[0,0,0,0],uVoileForce:voile?Math.min(1,voile.force):0,uPbrReady:pbrReady,uVignette:config.vignette,uFrameNoise:runtimeTaa?(taaSequence*.61803398875)%1:0};
  if(photo)preparePhoto(encoder,dynamic,fx,worldValues,worldTextures);
  const mainUniforms=bind('world','main',worldValues,worldTextures);
  // Only SSR needs the world colour before the cockpit. Otherwise both passes share one attachment.
  const keepWorld=hasOverlay&&(stats.reflections||!!optique),sceneBeforeOverlay=keepWorld?targets.pre:targets.scene;
  const mainColor=targets.msaa?targets.msaa.view:sceneBeforeOverlay.view,resoudre=!!optique&&!!targets.msaa&&(!hasOverlay||keepWorld);
  const regarder=!!observes&&!warm;
  if(regarder){
   if(regard.vu&&(regard.oeil.some((x,k)=>Math.abs(x-eye[k])>25)||regard.largeur!==Math.ceil(canvas.width/4)||regard.hauteur!==Math.ceil(canvas.height/4)))regard.vu=0;
   mesurerObserves(observes.couleur,plansPerspective(eye,axes,horizontal,vertical,far),eye,100/S.lotDetailDistance(REPERE_OBSERVATION,1/f,canvas.height),true,0,fx.masqueLots);
  }
  // L'atlas du soleil est prêt. Le producteur peut préparer les instances
  // dans le même encodeur, avant d'ouvrir la passe de dessin qui les lit.
  if(typeof fx.foule?.gpuColor==='function'){
   const env=environment||S.indoor;Object.assign(crowdView,{oeil:eye,avant:forward,droite:right,haut:up,fov,tangente:1/f,focale:canvas.height*f*.5,largeur:canvas.width,hauteur:canvas.height,near,far,temps:t,qualite:quality,msaa:gpu.samples>1?gpu.samples:0,soleil:env.sunDirection,couleurSoleil:env.sunColor,ambiance:env.ambient,brouillard:env.fog,densiteBrouillard:env.fogDensity,cielHaut:env.skyTop,cielBas:env.skyBottom});
   Object.assign(crowdView.ombre,{textureView:stats.shadows?shadowTarget.view:whiteDepth.view,active:!!(stats.shadows&&environment),plein:sunOnly,texel:shadowTexel});crowdView.lumieres.nombre=selected.length;
   fx.foule.gpuPrepare?.(encoder,crowdView);
  }
  const pass=begin({label:'FERRO scene',colorAttachments:[{view:mainColor,...(targets.msaa&&!resoudre&&(!hasOverlay||keepWorld)?{resolveTarget:sceneBeforeOverlay.view}:{}),loadOp:'clear',clearValue:CLEAR_LINEAR,storeOp:targets.msaa&&!hasOverlay&&!resoudre?'discard':'store'}],depthStencilAttachment:{view:targets.depth.view,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:stats.reflections||runtimeTaa||regarder||optique?'store':'discard'}});
  // 0.3.89 : le parcours du monde s'enregistre d'abord et se rejoue après le ciel. Avec les découpes en deux temps, leur
  // profondeur passe en tête : le monde opaque qu'elles cachent n'est plus éclairé (voir coverMasked).
  const trace=sceneTrace.begin(),couvrir=phasesMasque()===masqueDouble;
  trace.setPipeline(pipeline('world'));trace.setBindGroup(0,mainUniforms);beginOpaque();renderStatic(trace,shown,0);if(camera.chunked)drawChunks(trace,c=>S.visible(c,eye,axes,horizontal,vertical,Math.min(far,c.range),colourRadii));
  renderNappes(trace,eye,axes,horizontal,vertical,far,mainUniforms,colourRadii,fx.masqueNappes);stats.lotsVisibles=warm?renderLotsWarm(trace,false):renderLots(trace,eye,axes,horizontal,vertical,far,null,colourRadii,fx.masqueLots);if(regarder)tracerObserves(trace,observes.couleur,false);
  renderBatch(trace,dynamicBatch,dynamicSlot,false,false,false,prepareActorView());if(crowd)renderBatch(trace,crowd,crowdSlot);for(const entry of pdrLots)renderBatch(trace,entry.batch,entry);
  maskPhase=false;stats.maskCoverFirst=couvrir&&(maskCount>0||regarder)?1:0;
  if(couvrir){
   pass.setBindGroup(0,mainUniforms);
   if(regarder){pass.setPipeline(pipeline('world',{masked:true,phase:1}));tracerObserves(pass,observes.couleur,true,null,true);}
   coverMasked(pass,'world');
  }
  // Render the far plane through the visible sky gaps, before translucent water and particles.
  const lateSky=outdoor&&!backgroundIndex.entries.length;
  function paintSky(){if(environment){pass.setPipeline(pipeline('sky'));pass.setBindGroup(0,bind('sky','main',{uSkyRight:right,uSkyUp:up,uSkyForward:lensX||lensY?forward.map((v,k)=>v-right[k]*lensX*canvas.width/canvas.height/f-up[k]*lensY/f):forward,uSkyTop:weather.skyTop,uSkyBottom:weather.skyBottom,uSkyFog:weather.fog,uSunDirection:environment.sunDirection,uSunColor:weather.sunColor,uSkyFov:[canvas.width/canvas.height/f,1/f],uWeather:weather.values,uBolt:weather.bolt,uSkyMotion:[t,weather.wind],uCloudOffset:fx.cloudOffset||weather.cloudOffset,uSkyNight:environment.night}));pass.draw(3);stats.drawCalls++;}}
  if(!lateSky)paintSky();
  stats.backgroundWater=backgroundIndex.entries.length;stats.backgroundDrawCalls=0;
  if(backgroundIndex.entries.length){const before=stats.drawCalls;pass.setPipeline(pipeline('world',{background:true,masked:true}));pass.setBindGroup(0,mainUniforms);renderStatic(pass,backgroundIndex.entries,4);stats.backgroundDrawCalls=stats.drawCalls-before;}
  sceneTrace.replay(pass);
  flushMasked(pass,'world',undefined,()=>{
   flushLod(pass,worldValues,worldTextures,mainUniforms);
   if(regarder)for(const phase of couvrir?masqueEgal:phasesMasque()){
    const main=pipeline('world',{masked:true,phase});pass.setPipeline(main);pass.setBindGroup(0,mainUniforms);
    tracerObserves(pass,observes.couleur,true,leafPipelines(phase,main));
   }
  },couvrir?masqueEgal:undefined);
  if(lateSky)paintSky();
  if(typeof fx.foule?.gpuColor==='function')countCrowd(fx.foule.gpuColor(pass,crowdView));
  // Eliminate fully clipped rigid spray, smoke and tyre marks before sorting by
  // distance. The surviving effects keep their original back-to-front order.
  const visibleFx=particles.length&&effectView&&!warm?effectView.select(particles,eye,axes,horizontal,vertical,colourRadii,false,far):particles;
  if(!runtimeTaa){
   if(visibleFx.length)renderEffects(pass,visibleFx,eye,t);
   if(worldSurface)renderSurface(pass,surface,vp,null,eye,weather,false);
  }
  pass.end();
  if(resoudre){
   if(!photoResolvePipeline){const module=device.createShaderModule({label:'FERRO résolution photographique',code:RESOLVE_PHOTO});photoResolvePipeline=device.createRenderPipeline({label:'FERRO résolution photographique',layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format}]},primitive:{topology:'triangle-list'},depthStencil:{format:depthFormat,depthWriteEnabled:true,depthCompare:'always'}});}
   targets.photoResolveBind??=device.createBindGroup({layout:photoResolvePipeline.getBindGroupLayout(0),entries:[{binding:0,resource:targets.msaa.view},{binding:1,resource:targets.depth.view}]});
   const photoPass=begin({label:'FERRO résolution photographique',colorAttachments:[{view:sceneBeforeOverlay.view,loadOp:'clear',clearValue:[0,0,0,1],storeOp:'store'}],depthStencilAttachment:{view:targets.resolvedDepth.view,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'}});photoPass.setPipeline(photoResolvePipeline);photoPass.setBindGroup(0,targets.photoResolveBind);photoPass.draw(3);photoPass.end();stats.drawCalls++;
  }
  if(regarder&&observes)retenirRegard(encoder,near,far,eye);
  if(runtimeTaa){
   // TAA : la scène opaque (avec gigue) se mélange à l'historique dans taaB, qui remplace l'image de la scène et
   // devient l'historique suivant. Particules et surfaces transparentes viennent ensuite, sans gigue : la pluie et
   // la fumée ne laissent pas de traînée et n'entrent jamais dans l'historique.
   const historyPrev=targets.taaA,historyNext=targets.taaB,parity=taaSequence&1?'b':'a';stats.taaHistory=taaHistoryValid;
   const taaPass=begin({label:'FERRO taa',colorAttachments:[{view:historyNext.view,loadOp:'clear',clearValue:[0,0,0,1],storeOp:'store'}]});
   taaPass.setPipeline(pipeline('taa',{samples:1,target:format}));
   taaPass.setBindGroup(0,bind('taa',parity,{uTexel:[1/canvas.width,1/canvas.height],uJitter:taaJitter,uReset:[taaHistoryValid?0:1,warm?1:0,projStable[10],projStable[14]],uReproject:reproject,uResolution:[canvas.width,canvas.height]},{uCurrent:sceneBeforeOverlay,uHistory:historyPrev,uDepth:targets.depth,uPrevDepth:targets.taaDepth}));
   taaPass.draw(3);taaPass.end();stats.drawCalls++;
   // Profondeur opaque de cette image, lue par la suivante pour valider son historique.
   encoder.copyTextureToTexture({texture:targets.depth.texture},{texture:targets.taaDepth.texture},[canvas.width,canvas.height]);
   encoder.copyTextureToTexture({texture:historyNext.texture},{texture:sceneBeforeOverlay.texture},[canvas.width,canvas.height]);
   targets.taaA=historyNext;targets.taaB=historyPrev;
   if(visibleFx.length||worldSurface){
    const effectsPass=begin({label:'FERRO scene effects',colorAttachments:[{view:sceneBeforeOverlay.view,loadOp:'load',storeOp:'store'}],depthStencilAttachment:{view:targets.depth.view,depthLoadOp:'load',depthStoreOp:'store'}});
    if(visibleFx.length)renderEffects(effectsPass,visibleFx,eye,t,vpStable);
    if(worldSurface)renderSurface(effectsPass,surface,vpStable,null,eye,weather,false);
    effectsPass.end();
   }
  }
  if(!resoudre&&(stats.reflections||optique)&&targets.msaa){const depthPass=begin({label:'FERRO SSR depth resolve',colorAttachments:[],depthStencilAttachment:{view:targets.resolvedDepth.view,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'}});depthPass.setPipeline(depthResolvePipeline);depthPass.setBindGroup(0,targets.depthResolveBind);depthPass.draw(3);depthPass.end();stats.drawCalls++;}
  if(optique){
   const num=(v,d)=>Number.isFinite(v)?v:d,c=optique.contact||{},net=optique.net||[],borne=(x,a,b)=>Math.max(a,Math.min(b,x));
   const alterner=!!(!outdoor&&optique.entrelacee&&canvas.height>=1080);
   const o=optiquePrete(alterner,num(optique.lointain,0)>0||num(optique.avant,0)>0),v=o.valeurs;
   v.set([1/projection[0],1/projection[5],projection[10],projection[14],borne(num(c.force,.85),0,1),num(c.court,.07),num(c.ample,.42),num(c.limite,45),
    num(net[0],0),num(net[1],1e6),borne(num(optique.lointain,0),0,.03),borne(num(optique.avant,0),0,.03),num(optique.saturation,1),num(optique.courbe,0),num(optique.grain,0),optique.grainFixe===false?(t*61)%97:0,1/canvas.width,1/canvas.height,alterner?1:0,outdoor&&!targets.msaa&&optique.contours?1:0,
    ...(Array.isArray(optique.regard)&&optique.regard[2]>0&&optique.regard[3]>0?[num(optique.regard[0],.5),num(optique.regard[1],.5),optique.regard[2],optique.regard[3]]:[0,0,0,0])]);
   device.queue.writeBuffer(o.tampon,0,v);
   const profondeur=targets.msaa?targets.resolvedDepth:targets.depth,cible=sceneBeforeOverlay;
   const lier=(image,ombre)=>device.createBindGroup({layout:o.layout,entries:[{binding:0,resource:{buffer:o.tampon}},{binding:1,resource:profondeur.view},{binding:2,resource:image.view},{binding:3,resource:sampler()},{binding:4,resource:ombre.view}]});
   const passe=(tube,vue,groupe,label)=>{const p=begin({label,colorAttachments:[{view:vue,loadOp:'clear',clearValue:[1,1,1,1],storeOp:'store'}]});p.setPipeline(tube);p.setBindGroup(0,groupe);p.draw(3);p.end();stats.drawCalls++;};
   if(v[4]>0)passe(o.contact,targets.occlusion.view,lier(white,white),'FERRO ombre de contact');
   passe(o.finir,targets.optique.view,lier(cible,targets.occlusion),'FERRO finition optique');
  }
  // Les réfractions et les reflets lisent le monde fini avant la superposition.
  // Garder directement cette vue évite une copie HDR plein écran.
  const mondeFini=optique?targets.optique:sceneBeforeOverlay;
  if(hasOverlay){
   const overlayMsaa=runtimeTaa&&!!targets.overlayColor4,mainSamples=gpu.samples;
   let overlayPass;
   if(overlayMsaa){
    // La scène résolue (effets compris) entre dans une cible 4× ; la résolution du cockpit la rend à targets.scene.
    // Sans reflets, la source est targets.scene elle-même : elle passe d'abord par l'historique libéré (taaB).
    let source=mondeFini;
    if(source===targets.scene){encoder.copyTextureToTexture({texture:targets.scene.texture},{texture:targets.taaB.texture},[canvas.width,canvas.height]);source=targets.taaB;}
    overlayPass=begin({label:'FERRO close weapon',colorAttachments:[{view:targets.overlayColor4.view,resolveTarget:targets.scene.view,loadOp:'clear',clearValue:[0,0,0,1],storeOp:'discard'}],depthStencilAttachment:{view:targets.overlayDepth4.view,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'discard'}});
    overlayPass.setPipeline(copyPipelineMsaa(format));overlayPass.setBindGroup(0,copyBind(source.view));overlayPass.draw(3);stats.drawCalls++;
    gpu.samples=4;
   }else{
    if(keepWorld&&!targets.msaa)encoder.copyTextureToTexture({texture:mondeFini.texture},{texture:targets.scene.texture},[canvas.width,canvas.height]);
    overlayPass=begin({label:'FERRO close weapon',colorAttachments:[{view:targets.msaa?targets.msaa.view:targets.scene.view,...(targets.msaa?{resolveTarget:targets.scene.view}:{}),loadOp:optique&&targets.msaa?'clear':'load',clearValue:CLEAR_LINEAR,storeOp:targets.msaa?'discard':'store'}],depthStencilAttachment:{view:targets.overlayDepth.view,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'discard'}});
    // Le monde fini par l'optique remplace celui de la cible multi-échantillons avant l'habitacle.
    if(optique&&targets.msaa){overlayPass.setPipeline(copyPipelineMsaa(format));overlayPass.setBindGroup(0,copyBind(mondeFini.view));overlayPass.draw(3);stats.drawCalls++;}
   }
   const origin=options.cameraRelativeOverlay===true?eye:undefined;
   const overlayNear=Math.min(near,Math.max(.005,Number(camera.overlayNear)||near));let clip=vpStable;
   if(overlayNear!==near||origin){
    overlayProjection.set(projStable);overlayProjection[8]=overlayProjection[9]=0;overlayProjection[10]=(far+overlayNear)/(overlayNear-far);overlayProjection[14]=2*far*overlayNear/(overlayNear-far);
    if(origin){relativeView.set(view);relativeView[12]=relativeView[13]=relativeView[14]=0;}
    S.multiply(overlayProjection,origin?relativeView:view,overlayVP);clip=overlayVP;
   }
   if(blackout)selected.forEach(({light},i)=>{const c=light.color||[1,1,1],power=light.power===undefined?1:light.power;lightColors.set(c.map(v=>v*power),i*3);});
   if(colourOverlay.length){const batch=packOverlay(colourOverlay,environment,true,origin);ensureSlot(overlaySlot,batch);overlayPass.setPipeline(pipeline('world',{overlay:true}));overlayPass.setBindGroup(0,bind('world','overlay',{...worldValues,uViewProjection:clip,uDrawOrigin:origin},worldTextures));beginOpaque();renderBatch(overlayPass,batch,overlaySlot);flushMasked(overlayPass,'world',{overlay:true});}
   if(overlayParticles.length)renderEffects(overlayPass,overlayParticles,eye,t,clip,true,origin);
   if(overlaySurface)renderSurface(overlayPass,surface,clip,origin,eye,weather,true,keepWorld?mondeFini.view:null);
   overlayPass.end();gpu.samples=mainSamples;
  }
  const output=(presentationTexture?presentationTexture():context.getCurrentTexture()).createView(),brightness=Number.isFinite(fx.brightness)?Math.max(.5,Math.min(2,fx.brightness)):1;
  // Sans superposition, le préfiltre, les reflets et la composition lisent
  // directement la finition. Inutile de recopier la texture HDR entière.
  const finalScene=optique&&!hasOverlay?targets.optique:targets.scene;
  // LOT 0.3 : préfiltre, réflexions d'écran, réduction et élargissement Dual-Kawase, puis une composition unique vers le canvas.
  const tone=toneSettings(fx);stats.tonemap=tone.name;stats.exposure=tone.exposure;stats.bloomLevels=stats.bloom?BLOOM_LEVELS:0;
  const postPass=(view,slot,values,inputs,label,additive=false,last=false)=>{
   const postPassEncoder=begin({label,colorAttachments:[{view,loadOp:additive?'load':'clear',clearValue:[0,0,0,1],storeOp:'store'}]},last);
   postPassEncoder.setPipeline(additive?postAdditive():pipeline('post',{samples:1,target:last?canvasFormat:format}));
   postPassEncoder.setBindGroup(0,bind('post',slot,values,inputs));postPassEncoder.draw(3);postPassEncoder.end();stats.drawCalls++;
  };
  if(stats.bloom){
   postPass(targets.a.view,'prefilter',{uPass:0,uTexel:[1/canvas.width,1/canvas.height],uBloomKnee:bloomKnee,uExposure:tone.exposure},{uScene:finalScene},'FERRO bloom prefilter');
   if(stats.reflections){
    const reflectionPass=begin({label:'FERRO screen space reflections',colorAttachments:[{view:targets.reflection.view,loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}]});
    reflectionPass.setPipeline(pipeline('ssr',{samples:1}));
    const mask=hasOverlay&&canvas.width%4===0&&canvas.height%4===0;
    reflectionPass.setBindGroup(0,bind('ssr','main',{uProjection:[1/projection[0],1/projection[5],projection[10],projection[14]],uPixel:[1/canvas.width,1/canvas.height],uReceiverMask:mask?1:0,uFovea:foveaSsr},{uColor:hasOverlay?mondeFini:finalScene,uDepth:gpu.samples>1?targets.resolvedDepth:targets.depth,uReceiverTiles:targets.a}));
    reflectionPass.draw(3);reflectionPass.end();stats.drawCalls++;
   }
   const chain=[targets.a,targets.halo8,targets.halo16,targets.halo32];
   for(let i=1;i<chain.length;i++)postPass(chain[i].view,'down'+i,{uPass:1,uTexel:[1/chain[i-1].width,1/chain[i-1].height]},{uBloom:chain[i-1]},'FERRO bloom down '+i);
   for(let i=chain.length-1;i>0;i--)postPass(chain[i-1].view,'up'+i,{uPass:2,uTexel:[1/chain[i].width,1/chain[i].height]},{uBloom:chain[i]},'FERRO bloom up '+i,true);
  }
  postPass(output,'composite',{uPass:3,uBloomTexel:stats.bloom?[1/targets.a.width,1/targets.a.height]:[0,0],uBloomStrength:stats.bloom?config.bloomStrength/BLOOM_LEVELS*(1+Math.max(0,Number(optique?.halo)||0)*10):0,uExposure:tone.exposure,uTonemap:tone.index,uReflections:stats.reflections?1:0,uVignette:config.vignette,uScreenEffects:[fx.damage||0,Math.max(0,Math.min(1,fx.pulse||0)),brightness,config.dither?1:0],uResolution:[canvas.width,canvas.height]},{uScene:finalScene,uBloom:stats.bloom?targets.a:white,uReflection:stats.reflections?targets.reflection:white},'FERRO present',false,true);
  // L'image de préchauffage n'a pas de passé utile : l'historique repart de zéro à l'image suivante.
  if(runtimeTaa){taaPrevVp.set(taaStable);taaPrevTime=t;taaPrevEye.set(eye);taaPrevForward.set(forward);taaWidth=canvas.width;taaHeight=canvas.height;taaSequence++;taaHistoryValid=!warm;}
  finishTiming(encoder,timed);device.queue.submit([encoder.finish()]);readTiming(timed);evictIdleLots();stats.gpuBuffers=buffers.size;stats.gpuTextures=textures.size;stats.pipelineCount=pipelines.size;stats.uniformSlots=bindings.size;
 }
 function draw(camera,dynamic,fx,presentationTexture){
  counting=true;
  try{render(camera,dynamic,fx,presentationTexture);}
  catch(error){sunHistory.target=null;throw error;}
  finally{counting=false;}
 }
 // Préchauffage, mêmes signatures que WebGL 2. Les cibles des effets naissent à leur premier rendu. prewarm rend chaque variante une fois pour créer ce qui
 // naît au premier usage (tampons d'uniformes par passe, groupes de liaison, flux d'instances) et attend la file GPU.
 // Limite : le nombre d'échantillons fait partie de la clé des cibles ; basculer msaa ou halo les réalloue.
 const clock=()=>G.performance?.now?.()??Date.now();
 function effectiveKey(fx){const bloom=bloomEnabled(fx),samples=msaaEnabled(fx)?4:1,shadows=shadowsEnabled(fx),ssr=config.reflections&&bloom&&fx.reflections!==false&&fx.reflections!=='off';return 'halo:'+(bloom?1:0)+' msaa:'+(samples>1?1:0)+' ombres:'+(shadows?(fx.shadowMapScale===1?1:config.shadowMapScale):0)+' reflets:'+(ssr?1:0);}
 function prewarmVariants(fx,list){
  if(Array.isArray(list))return [...list.filter(v=>v&&typeof v==='object'),{}];
  // Comme en WebGL 2 : chaque fonction prend la valeur du jeu ou « coupé », jamais « forcé » (options.variants pour le reste).
  const seen=new Set([effectiveKey(fx)]),out=[],valeurs=v=>v===false?[false]:[false,v];
  for(const msaa of valeurs(fx.msaa))for(const bloom of valeurs(fx.bloom))for(const shadows of valeurs(fx.shadows))for(const reflections of valeurs(fx.reflections)){const variant={msaa,bloom,shadows,reflections},key=effectiveKey({...fx,...variant});if(!seen.has(key)){seen.add(key);out.push(variant);}}
  out.push({});return out;
 }
 function prewarmExtras(camera,allShapes){
  const p=camera.pos||[0,1.6,0],f=S.cameraAxes(camera).forward,at=[p[0]+f[0]*4,p[1]+f[1]*4,p[2]+f[2]*4],s=[.05,.05,.05],r=[0,0,0],c=[.5,.5,.5];
  const solid=allShapes?Object.keys(source.ranges):['box'],glow=allShapes?solid:['sphere'],out=[];
  for(const shape of solid)out.push({shape,p:at,s,r,mat:0},{shape,p:at,s,r,mat:0,overlay:true});
  for(const shape of glow)out.push({shape,p:at,s,r,mat:0,fx:true,alpha:.5,color:c},{shape,p:at,s,r,mat:0,overlay:true,fx:true,alpha:.5,color:c});
  return out;
 }
 function reserveSlot(slot,bytes){if(!(bytes>0)||slot.buffer&&slot.capacity>=bytes)return;freeBuffer(slot.buffer);slot.buffer=buffer(bytes,GPUBufferUsage.VERTEX,'FERRO instances');slot.capacity=align(bytes);slot.batch=null;}
 // Mémoire nominale des cibles (tous les formats employés font 4 octets par échantillon) et de l'atlas d'ombres.
 function targetBytes(){let bytes=0;if(targets)for(const t of Object.values(targets))if(t?.texture)bytes+=t.width*t.height*4*(t.sampleCount||1);if(shadowTarget)bytes+=shadowTarget.width*shadowTarget.height*4;return bytes;}
 function prewarm(camera,dynamic,fx,options){
  camera=camera||{};fx=fx||{};options=options||{};
  const start=clock(),timeoutMs=Number.isFinite(options.timeoutMs)&&options.timeoutMs>=0?options.timeoutMs:4000;
  const report={variants:0,draws:0,drawCalls:0,triangles:0,lots:0,nappes:0,subsets:0,creations:0,bytes:0,keys:[],ms:0,submitMs:0,waitMs:0,fallback:false};
  if(disposed||stats.contextLost||warm){report.fallback=warm?'busy':'lost';report.ms=clock()-start;return Promise.resolve(report);}
  retained=true;
  const list=prewarmVariants(fx,options.variants),snapshot=Object.assign({},stats);
  const savedLight=shadowLight,savedPlan=actorLightPlan,savedCasters=lampCasters.slice(),savedCaches=staticCaches.map(c=>({entries:c.entries,batch:c.batch}));
  warm={extra:prewarmExtras(camera,options.allShapes===true),creations:0,lots:0,nappes:0,subsets:0};let failure=null;
  try{
   report.variants=list.length;
   for(const variant of list){if(stats.contextLost)break;const merged={...fx,...variant,adaptive:false};render(camera,dynamic,merged);report.draws++;report.drawCalls+=stats.drawCalls;report.triangles+=stats.triangles;report.keys.push(effectiveKey(merged));}
   const reserve=options.reserve||{},instances=v=>Number.isFinite(v)&&v>0?Math.ceil(v)*64:0;
   if(!stats.contextLost){reserveSlot(dynamicSlot,instances(reserve.dynamic));reserveSlot(overlaySlot,instances(reserve.overlay));reserveSlot(fxSlot,instances(reserve.effects));reserveSlot(overlayFxSlot,instances(reserve.effects));}
  }catch(error){failure=error;}finally{
   report.creations=warm.creations;report.lots=warm.lots;report.nappes=warm.nappes;report.subsets=warm.subsets;warm=null;
   shadowLight=savedLight;actorLightPlan=savedPlan;lampCasters=savedCasters;
   if(!stats.contextLost)for(let i=0;i<staticCaches.length;i++){const c=staticCaches[i],k=savedCaches[i];if(c.entries===k.entries&&c.batch===k.batch)continue;c.entries=k.entries;c.batch=k.batch;if(k.batch.groups.length)ensureSlot(c,k.batch,true);}
   const lost=stats.contextLost,deviceLost=stats.deviceLost;Object.assign(stats,snapshot);stats.contextLost=lost;stats.deviceLost=deviceLost;stats.creations=0;
  }
  if(failure)return Promise.reject(failure);
  report.bytes=targetBytes();report.submitMs=clock()-start;
  // Pas de gl.finish en WebGPU : au-delà de timeoutMs, la promesse se résout (fallback « timeout ») et le travail continue.
  return new Promise(resolve=>{
   const begin=clock();let done=false,timer=null;
   const finish=fallback=>{if(done)return;done=true;if(timer!==null&&typeof G.clearTimeout==='function')G.clearTimeout(timer);report.waitMs=clock()-begin;report.ms=clock()-start;report.fallback=fallback;resolve(report);};
   if(typeof device.queue.onSubmittedWorkDone!=='function'){finish('unsupported');return;}
   if(typeof G.setTimeout==='function')timer=G.setTimeout(()=>finish('timeout'),timeoutMs);
   device.queue.onSubmittedWorkDone().then(()=>finish(stats.contextLost?'lost':false),()=>finish('failed'));
  });
 }
 // WebGPU ne libère aucune cible à l'inactivité : retain ne fait que mémoriser l'état demandé.
 function retain(value){if(value===undefined)return retained;retained=!!value;return retained;}
 function resetStats(){stats.creations=0;return stats;}
 // La copie doit être demandée dans la même tâche que draw(), avant la présentation implicite
 // de la source. Elle conserve les texels après post-traitement, sans transfert au processeur.
 const presentations=new Map();
 function createPresentation(target){
  if(disposed||stats.deviceLost||!target||target===canvas)throw Error('FERRO WebGPU : toile de présentation invalide');
  if(presentations.has(target))return presentations.get(target);
  const surface=target.getContext('webgpu');
  if(!surface)throw Error('FERRO WebGPU : présentation secondaire indisponible');
  surface.configure({device,format:canvasFormat,alphaMode:'opaque',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC});
  let active=true;
  function destination(width,height){
   if(target.width!==width)target.width=width;
   if(target.height!==height)target.height=height;
   return surface.getCurrentTexture();
  }
  const outputTexture=()=>destination(canvas.width,canvas.height);
  const presentation={
   // The final tone-mapping pass can target this canvas directly when the host only
   // needs the secondary image. Both canvases use the same device, format and size.
   draw(camera,dynamic,fx){
    if(!active||disposed||stats.deviceLost)return false;
    draw(camera,dynamic,fx,outputTexture);return true;
   },
   present(){
    if(!active||disposed||stats.deviceLost)return false;
    const source=context.getCurrentTexture();
    const output=destination(source.width,source.height),encoder=device.createCommandEncoder({label:'FERRO present to canvas'});
    encoder.copyTextureToTexture({texture:source},{texture:output},[source.width,source.height]);
    device.queue.submit([encoder.finish()]);return true;
   },
   dispose(){if(!active)return;active=false;presentations.delete(target);surface.unconfigure();}
  };
  presentations.set(target,presentation);return presentation;
 }
 function dispose(){if(disposed)return;disposed=true;cancelPreparations();for(const surface of presentations.values())surface.dispose();profiling=false;nativeSurface?.dispose();localWind.reset();terrainView.reset();releaseTerrain();releaseLots();try{context.unconfigure();}catch{}for(const b of buffers)b.destroy();for(const t of textures)t.destroy();buffers.clear();textures.clear();timing?.query.destroy();bindings.clear();pipelines.clear();copyPipelines.clear();chunks.clear();programs.clear();releaseDevice();}
 initializeCleanup=dispose;
 // Resolve expensive shader/pipeline compilation before the title screen or a
 // measured gameplay frame. Validation errors fail creation and permit fallback.
 if(programs.get('world').fragmentCoverage)for(const samples of config.msaa?[1,4]:[1]){
  for(const phase of masqueDouble)pipeline('world',{samples,masked:true,phase});
  if(fastLeaves)pipeline('world',{samples,masked:true,phase:2,leaf:true});
  if(fastLeaves&&fastTrees&&options.doubleLeaves===true&&programs.get('world').descriptor.doubleLeafEntryPoint){
   for(const phase of masqueDouble)pipeline('world',{samples,masked:true,phase,tree:27.125,leaf:phase===2});
  }
 }
 for(const samples of config.msaa?[1,4]:[1]){pipeline('world',{samples});pipeline('world',{samples,masked:true});pipeline('world',{samples,background:true,masked:true});pipeline('world',{samples,overlay:true});pipeline('world',{samples,overlay:true,masked:true});pipeline('world',{samples,nappe:true});pipeline('world',{samples,nappe:true,masked:true});pipeline('world',{samples,nappe:'rigid'});pipeline('fx',{samples});pipeline('sky',{samples});}
 if(fastTrees)for(const samples of config.msaa?[1,4]:[1])for(const tree of [27,26.375]){
  pipeline('world',{samples,tree});pipeline('world',{samples,tree,masked:true});
 }
 if(fastCards){
  pipeline('depth',{samples:1,phase:4});
  for(const samples of config.msaa?[1,4]:[1])for(const masked of [false,true])pipeline('world',{samples,tree:27,masked,phase:4});
 }
 if(fastTerrain)for(const samples of config.msaa?[1,4]:[1])pipeline('world',{samples,nappe:'rigid',smooth:true});
 pipeline('depth',{samples:1});pipeline('depth',{samples:1,masked:true});pipeline('ssr',{samples:1});pipeline('post',{samples:1});postAdditive();pipeline('post',{samples:1,target:canvasFormat});
 await settleMaterials();await ouvrirObservation();
 resize();const validationPromise=device.popErrorScope();scope=false;const validation=await validationPromise;if(validation)throw Error('WebGPU initialization: '+validation.message);if(stats.deviceLost)throw Error('FERRO WebGPU : périphérique perdu');
 return {setMaterialSampling,materialPlan,setEnvironment(value){environment=S.environmentInfo(value);},setWorld,updateWorld,draw,resize,dispose,createPresentation,stats,actorFilter,setNappes,setLots,preparerLot,preparerLotsEnAttente,preparerNappesEnAttente,updateShape,gpu,prewarm,retain,resetStats,setRenderScale:value=>nativeSurface?.setScale(value),setMaxPixels(value){runtimeMaxPixels=Number.isFinite(value)&&value>0?value:0;nativeSurface?.setMaxPixels?.(runtimeMaxPixels);return resize();},setBudgetTarget:value=>surfaceBudget?.setTarget(value),precalculerOmbre,...(primitiveIndexing?{setPrimitiveIndexing}:{}),setProfiling,getProfiling(){return {available:stats.gpuTimingAvailable,enabled:profiling,samples:timingSamples.slice(),dropped:timingDropped};}};
 }catch(error){if(scope)await device.popErrorScope().catch(()=>{});
  // Une cuisson lancée puis abandonnée rend ses textures (les détruire deux fois est sans effet).
  const late=baking&&await baking;for(const t of late?.bake?.textures||[])t.destroy();initializeCleanup();throw error;}
 finally{unlock();if(initializing.get(device)===current)initializing.delete(device);}
}
G.FRenderWebGPU={create,writeUniforms,uniformWriter,bootBake,bake:BAKE,pbrRecipe:PBR_RECIPE,materialResidence};
})(globalThis);
