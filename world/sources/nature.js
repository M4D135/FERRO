/* FERRO World Library · Nature. Concatenation reproductible des sources validées.
   Les générateurs ne partagent ni espace global ni état avec les jeux. */
(function(host){
'use strict';
const generators=(function(globalThis){
/*__GENS__*/
return globalThis.BITUME.poste;
})({});
const sources=/*__SOURCES__*/{};
const version='0.3.0';
const index=[
  ['cocotier','Cocotier','cocotier','wood','stem',3],
  ['fougere-arbre','Fougère arborescente','fougere-arbre','wood','stem',2],
  ['fougere','Fougère','fougeres',null,'none',2],
  ['ronce','Roncier','fougeres',null,'none',2],
  ['souche','Souche','fougeres','wood','box',2],
  ['tronc-mort','Tronc mort','fougeres','wood','box',2],
  ['rocher-calcaire','Rocher calcaire','rocher-calcaire','stone','box',2],
  ['oiseaux-poses','Oiseaux posés','oiseaux-poses',null,'none',2]
].map(([key,label,source,physics,collision,levels])=>Object.freeze({
  id:'nature.'+key,key,label,source,origin:Object.freeze(sources[source]),physics:physics&&'world.'+physics,collision,levels
}));
function surface(entry,part) {
  switch(entry.source) {
    case 'cocotier': return part.mat===27?'botanicalFoliage':part.mat===7?'palmBark':'fibrousBark';
    case 'fougere-arbre': return part.mat===27?'botanicalFoliage':'fibrousBark';
    case 'fougeres': return part.mat===27.25?'broadLeaves':'plateBark';
    case 'rocher-calcaire': return 'limestoneRock';
    // Plumes non qualifiées. Le jeu choisit explicitement un matériau de teinte.
    case 'oiseaux-poses': return 'pigment';
    default: throw new Error('Générateur sans correspondance');
  }
}
function bounds(parts) {
  const min=[Infinity,Infinity,Infinity],max=min.map(n=>-n);
  for(const p of parts)for(const t of p.tri)for(let v=0;v<3;v++)for(let k=0;k<3;k++){
    const x=t[v][k];min[k]=Math.min(min[k],x);max[k]=Math.max(max[k],x);
  }
  return {min,max,size:max.map((x,k)=>x-min[k]),center:max.map((x,k)=>(x+min[k])/2)};
}
function proxy(entry,parts,b) {
  if(entry.collision==='none')return null;
  if(entry.collision==='box')return {shape:'box',center:b.center.slice(),size:b.size.slice(),approximate:true};
  const trunk=bounds(parts.filter(p=>surface(entry,p)===(entry.key==='cocotier'?'palmBark':'fibrousBark')));
  const height=Math.min(2,trunk.size[1]);
  // Seul le pied de l'arbre est bloquant. La couronne reste traversable.
  return {shape:'cylinder',center:[0,trunk.min[1]+height/2,0],height,radius:entry.key==='cocotier'?.33:.22,approximate:true};
}
function generate(id,{seed=1704,lod=0,pose}={}) {
  const entry=index.find(x=>x.id===id);
  if(!entry)throw new RangeError('Identifiant inconnu '+id);
  if(!Number.isSafeInteger(seed)||seed<0||seed>2147483647)throw new RangeError('Graine hors limites');
  if(!Number.isInteger(lod)||lod<0||lod>=entry.levels)throw new RangeError('Niveau de détail inconnu');
  if(pose!==undefined&&(entry.key!=='oiseaux-poses'||!['pose','plane','vol','envol'].includes(pose)))throw new RangeError('Pose inconnue');
  const read=niveau=>generators[entry.source].creer({graine:seed,niveau,pose,type:entry.source==='fougeres'?entry.key:undefined});
  const base=read(0),b=bounds(base),parts=(lod?read(lod):base).map(p=>({
    name:p.nom,surface:surface(entry,p),color:p.couleur.slice(),triangles:p.tri
  }));
  return {id,version,seed,lod,pose,unit:'m',bounds:b,collision:proxy(entry,base,b),physics:entry.physics,
    surfaces:[...new Set(parts.map(p=>p.surface))],triangles:parts.reduce((s,p)=>s+p.triangles.length,0),parts};
}
function resolve(asset,palette) {
  const result={};
  for(const key of asset.surfaces){
    if(!Object.hasOwn(palette,key)||!Number.isFinite(palette[key]))throw new TypeError('Surface absente · '+key);
    result[key]=palette[key];
  }
  return result;
}
// Enregistrer les formes au chargement, avant la création du rendu. Instancier ensuite à volonté.
function register(asset,render,geometry,palette=render.materials) {
  const ids=resolve(asset,palette);
  const items=asset.parts.map((p,i)=>{
    const shape=[asset.id,version,asset.seed,asset.lod,asset.pose||"pose",i].join('/');
    const norm=geometry.normaliser(p.triangles);
    render.forme(shape,norm.triangles);
    return {shape,offset:norm.centre,size:norm.taille,mat:ids[p.surface],color:p.color};
  });
  return function instance(origin=[0,0,0]){
    return items.map(p=>Object.assign(render.mesh(p.shape,p.offset.map((x,k)=>x+origin[k]),p.size.slice(),p.mat),
      {color:p.color.slice(),outdoor:true,surface:'object'}));
  };
}
const api=Object.freeze({version,index:Object.freeze(index),generate,resolve,register});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else host.FerroNature=api;
})(globalThis);
