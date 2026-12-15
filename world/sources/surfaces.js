/* Contrat portable de surface. Aucun numéro de couche ou de matériau imposé à l'hôte. */
(function(host){
'use strict';
const recipes=/*__RECIPES__*/[];
const names=new Map(recipes.map(s=>[s.name,Object.freeze(s)]));
function resolve(material,palette,{finish,water=0,tint}={}){
  if(typeof material?.id!=='string'||!material.id.startsWith('world.')||!Number.isFinite(material.density)||!Number.isFinite(material.strength))throw new TypeError('Matière physique attendue');
  if(!Number.isFinite(water)||water<0||water>1)throw new RangeError('Humidité hors limites');
  const color=tint??material.color;
  if(!Array.isArray(color)||color.length!==3||!color.every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw new TypeError('Teinte RVB linéaire attendue');
  const name=finish??material.surface;
  if(!names.has(name))throw new RangeError('Finition inconnue · '+name);
  if(!Object.hasOwn(palette,name)||!Number.isFinite(palette[name]))throw new RangeError('Finition absente de cet hôte · '+name);
  return Object.freeze({physics:material,base:material.surface,finish:name,mat:palette[name],color:Object.freeze(color.slice()),water});
}
function compare(render){
  // Déclaration de paramètres, sans supposer que le shader ou les pixels coïncident.
  const entries=new Map((render.materialLibrary??[]).map(x=>[x.name,x]));
  return recipes.map(s=>{
    const present=Object.hasOwn(render.materials??{},s.name);
    const e=entries.get(s.name),sameParams=e?s.baked&&e.tile===s.tileMetres&&e.mode===s.projection&&e.relief===s.relief&&!!e.near===s.near:!s.baked;
    return {name:s.name,present,sameParams:present&&sameParams,localId:present?render.materials[s.name]:null,localLayer:e?.layer??null};
  });
}
const api=Object.freeze({version:'0.2.0',recipes:Object.freeze(recipes),resolve,compare});
if(typeof module!=='undefined'&&module.exports)module.exports=api;else host.FerroSurfaces=api;
})(globalThis);
