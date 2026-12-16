/* FERRO World Library. Procedural content only, metres and SI units.
   No renderer state or game rules. A host supplies mesh and material adapters. */
(function(G){
'use strict';
const {floor,min,max,abs,hypot}=Math;
const catalog={
 ironOre:['limestoneRock',3820,71,.038,[.32,.132,.068],'hématite'],
 copperOre:['limestoneRock',3270,48,.047,[.056,.29,.221],'malachite'],
 tinOre:['limestoneRock',5230,87,.025,[.28,.25,.195],'cassitérite'],
 iron:['rustySteel',7800,212,.007,[.32,.289,.275],'fer'],
 copper:['weatheredBrass',8920,98,.005,[.55,.206,.081],'cuivre'],
 bronze:['weatheredBrass',8720,275,.004,[.462,.282,.097],'bronze'],
 rope:['harnessWebbing',710,64,.28,[.5,.38,.16],'cordage'],
 canvas:['linenCanvas',434,31,.54,[.56,.489,.38],'toile'],
 stone:['limestoneRock',2540,98,.018,[.37,.334,.265],'bloc'],
 clay:['limeStucco',1640,7,.28,[.46,.207,.111],'pisé'],
 wood:['woodPlanks',414,32,.37,[.36,.18,.072],'bastaing'],
 plank:['woodPlanks',618,51,.27,[.46,.253,.123],'plancher'],
 branch:['fibrousBark',758,73,.21,[.26,.136,.061],'rondin'],
 cork:['fibrousBark',248,8,.35,[.354,.194,.071],'écorce'],
 fiber:['harnessWebbing',625,23,.64,[.57,.356,.173],'corde'],
 vine:['harnessWebbing',828,39,.33,[.21,.26,.075],'liane']
};
const materials=Object.fromEntries(Object.entries(catalog).map(([id,[surface,density,strength,water,color,model]])=>
 [id,Object.freeze({id:'world.'+id,surface,density,strength,water,color,model})]));
// Modules de construction. Le même gabarit sert à la collision et aux deux LOD.
function moduleAt(kind,x,y,z,seed=0){
 const m=materials[kind];if(!m)throw Error('Matière inconnue');
 const h=kind==='plank'?.25:.5,n=kind==='plank'?5:kind==='wood'?3:1;
 return {id:m.id,seed,material:m,box:[x,y,z,x+1,y+h,z+1],height:h,
  meshes(mesh,palette,far=false){
   const count=far?1:n,parts=[];
   for(let i=0;i<count;i++){
    const k=.935+.073*Math.sin(13*seed+i*7+x*21+z*2);
    parts.push(mesh(far?'box':'bevel',[x+(i+.5)/count,y+h/2,z+.5],[1/count,h,1],palette[m.surface],m.color.map(v=>v*k)))
   }
   return parts
  }}
}
const at=(x,z)=>floor(x)*8192+floor(z);
function field(ground,cuts=[],placed=[]){
 const cells=new Map(),blocks=new Map();
 function carve([x,z,a,b]){
  const key=at(x,z),col=cells.get(key)||{x,z,holes:[],top:min(ground(x,z),ground(x+1,z),ground(x,z+1),ground(x+1,z+1))};
  if(b>=col.top-.08)b=Infinity;
  // Fusionner les galeries adjacentes sans aplatir les étages indépendants.
  const next=[];
  for(const [lo,hi] of col.holes){
   if(lo>b||hi<a)next.push([lo,hi]);
   else{a=min(a,lo);b=max(b,hi)}
  }
  next.push([a,b]);col.holes=next.sort((p,q)=>p[0]-q[0]);cells.set(key,col)
 }
 for(const op of cuts)carve(op);
 function build(){
  blocks.clear();
  for(const op of placed){
   const [x,y,z,kind,seed]=op,k=at(x,z),a=blocks.get(k)||[];
   a.push({...moduleAt(kind,x,y,z,seed),op});blocks.set(k,a)
  }
 }
 build();
 function sample(x,z,y,base=ground(x,z)){
  const key=at(x,z),col=cells.get(key),list=blocks.get(key);
  let low=base,high=Infinity;
  if(col)for(const [a,b] of col.holes)if(y<b-.001||b===Infinity){low=min(base,a);high=b;break}
  if(list)for(const m of list){
   if(m.box[1]>y+.025)high=min(high,m.box[1]);
   else low=max(low,m.box[4])
  }
  return [low,high]
 }
 function query(x,z,r,y,base,roof=false){
  if(!cells.size&&!blocks.size)return roof?Infinity:(base??ground(x,z));
  const ix=floor(x),iz=floor(z),main=sample(x,z,y,base);
  let h=main[roof?1:0];
  if(!r)return h;
  for(let i=floor(x-r);i<=x+r;i++)for(let j=floor(z-r);j<=z+r;j++){
   if(i===ix&&j===iz||max(0,i-x,x-i-1)**2+max(0,j-z,z-j-1)**2>=r*r)continue;
   if(!cells.has(at(i,j))&&!cells.has(at(ix,iz))&&!blocks.has(at(i,j)))continue;
   const q=sample(max(i+.001,min(x,i+.999)),max(j+.001,min(z,j+.999)),y);
   h=roof?min(h,q[1]):max(h,q[0])
  }
  return h
 }
 return {cells,blocks,carve,build,sample,query}
}
// Conserver les tuiles intactes et remplacer uniquement les triangles percés.
// Sommets FERRO à 13 composantes. Les cavités restent fermées sous la surface.
function excavate(source,field,ground,material){
 const {cells}=field;
 if(!cells.size)return source;
 const open=new Map(),vertices=[],indices=[];
 let left=Infinity,right=-Infinity,low=Infinity,high=-Infinity,near=Infinity,far=-Infinity;
 function quad(a,b,c,d,normal){
  const n=vertices.length/13;
  for(const [x,y,z] of [a,b,c,d]){
   const k=.93+.07*Math.sin(19*x+17*z+4*y);
   vertices.push(x,y,z,...normal,.354*k,.293*k,.21*k,material,0,0,0);
   left=min(left,x);right=max(right,x);near=min(near,z);far=max(far,z);low=min(low,y);high=max(high,y)
  }
  const u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
  if(normal[0]*(u[1]*v[2]-u[2]*v[1])+normal[1]*(u[2]*v[0]-u[0]*v[2])+normal[2]*(u[0]*v[1]-u[1]*v[0])>0)
   indices.push(n,n+1,n+2,n,n+2,n+3);
  else indices.push(n,n+2,n+1,n,n+3,n+2)
 }
 for(const {x,z,holes} of cells.values()){
  for(const [a,b] of holes){
   quad([x,a,z],[x,a,z+1],[x+1,a,z+1],[x+1,a,z],[0,1,0]);
   if(isFinite(b))quad([x,b,z],[x,b,z+1],[x+1,b,z+1],[x+1,b,z],[0,-1,0]);
   else{
    const key=at(floor(x/80),floor(z/80));
    if(!open.has(key))open.set(key,[]);
    open.get(key).push([x,z])
   }
   for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const u=x+max(dx,0),v=z+max(dz,0),U=u+abs(dz),V=v+abs(dx);
    let spans=[[a,b]];
    for(const [l,h] of cells.get(at(x+dx,z+dz))?.holes||[]){
     const rest=[];
     for(const [p,q] of spans){
      if(p<l)rest.push([p,min(q,l)]);
      if(q>h)rest.push([max(p,h),q])
     }
     spans=rest
    }
    for(const [p,q] of spans){
     const y=max(p,min(q,ground(u,v))),Y=max(p,min(q,ground(U,V)));
     if(y>p||Y>p)quad([u,p,v],[U,p,V],[U,Y,V],[u,y,v],[-dx,0,-dz])
    }
   }
  }
 }
 const list=source.map(p=>{
  const x=p.centre[0]-40,z=p.centre[2]-40,holes=open.get(at(floor(x/80),floor(z/80)));
  if(!holes)return p;
  const n=Math.round(Math.sqrt(p.sommets.length/13))-1,step=80/n;
  const removed=new Set(holes.map(([i,j])=>floor((i-x)/step)+floor((j-z)/step)*n));
  const result=[];
  for(let i=0;i<n*n;i++){
   if(!removed.has(i)){for(let j=0;j<6;j++)result.push(p.indices[6*i+j]);continue}
   if(step===1)continue;
   // Au large une maille de 4 m contient seize unités excavables.
   for(let a=0;a<step;a++)for(let b=0;b<step;b++){
    const u=x+(i%n)*step+a,v=z+floor(i/n)*step+b;
    if(cells.get(at(u,v))?.holes.at(-1)[1]===Infinity)continue;
    const pos=(i,j)=>[i,ground(i,j),j];
    quad(pos(u,v),pos(u,v+1),pos(u+1,v+1),pos(u+1,v),[0,1,0])
   }
  }
  return {...p,indices:new Uint32Array(result)}
 });
 if(indices.length)list.push({sommets:new Float32Array(vertices),indices:new Uint32Array(indices),centre:[(left+right)/2,(low+high)/2,(near+far)/2],rayon:hypot(right-left,high-low,far-near)/2+.5,vertexTint:'smooth'});
 return list
}
// A host can supply an isolated module scope. No cross-game singleton or
// evaluation of modules absent from its page. Catalogue keys are portable.
const version='0.4.0';
const modules=Object.freeze(['world','surfaces','nature','human','sound','objects','atlas','botany','camera','motions']);
const dependencies=Object.freeze({objects:Object.freeze(['world','surfaces']),motions:Object.freeze(['human'])});
function library(scope=G){
 const loaded=new Map(),items=new Map();
 for(const id of modules){
  const key='Ferro'+id[0].toUpperCase()+id.slice(1);
  const api=scope[key];
  if(!api)continue;
  if(api.version!==version)throw Error('World versions diverged · '+id);
  loaded.set(id,api);
 }
 function get(id){
  if(!loaded.has(id))throw Error('World module absent · '+id);
  return loaded.get(id);
 }
 for(const [id,api] of loaded){
  for(const name of dependencies[id]||[])get(name);
  function add(key,label,source){
   if(items.has(key))throw Error('Duplicate asset · '+key);
   items.set(key,Object.freeze({id:key,module:id,label,source}));
  }
  if(id==='world')for(const m of Object.values(materials))add(m.id,m.label||m.id,m);
  if(id==='surfaces')for(const s of api.recipes)add('surface.'+s.name,s.name,s);
  if(id==='sound')for(const name of api.kinds)add('sound.'+name,name,name);
  if(id==='camera')for(const [k,v] of Object.entries(api.rigs))add('camera.'+k,k==='heavy'?'Épaule':'Recul centré',v);
  if(id==='human'){add('human.head','Visage','head');add('human.body','Corps','body')}
  if(Array.isArray(api.index))for(const entry of api.index)add(entry.id,entry.label,entry);
 }
 const index=Object.freeze([...items.values()]);
 function resolve(key){
  const value=items.get(key);
  if(!value)throw new RangeError('World asset absent · '+key);
  return value;
 }
 function generate(key,options,render){
  const item=resolve(key),mod=get(item.module);
  if(item.module==='nature')return mod.generate(key,options);
  if(item.module==='objects'||item.module==='botany')return mod.generate(key,options,render);
  if(item.module==='atlas')return mod.load(key);
  if(item.module==='sound')return mod.sample(item.source,options);
  if(item.module==='motions')return mod.read(item.source.key,options?.phase??0,options?.loop);
  if(item.module==='human'){
   const body=item.source==='body',person=mod.install({},{body});
   return body?person.bodyData:person.humanData;
  }
  return item.source;
 }
 return Object.freeze({version,index,get,generate,resolve,modules:Object.freeze([...loaded.keys()])});
}
G.FerroWorld=Object.freeze({version,modules,dependencies,library,materials,moduleAt,field,excavate,at})
})(globalThis);
