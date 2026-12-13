// FERRO 0.3.61 : catalogue de matières cuit avec les sols (boot_bake.wgsl, src/ferro/wgsl/matieres/). Accord entre le
// WGSL (MATIERES_COUNT et les deux switch), la cuisson (BAKE.groundLayers), la table du moteur (MATERIAL_LIBRARY) et
// les noms publiés par les deux points d'entrée du rendu (renderer.js et render-shared.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=file=>readFileSync(new URL('../../src/ferro/'+file,import.meta.url),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
const catalogue=source('wgsl/matieres/catalogue.wgsl');
const count=Number(/const MATIERES_COUNT = (\d+)u;/.exec(catalogue)[1]);

function loaded(...files){
  const context=vm.createContext({});
  for(const file of files)vm.runInContext(source(file),context);
  return context;
}

test('each catalogue layer has exactly one texel recipe and one gain, in order',()=>{
  assert(count>=1);
  for(const name of ['matiereTexel','matiereGain']){
    const start=catalogue.indexOf('fn '+name+'('),body=catalogue.slice(start,catalogue.indexOf('\n}\n',start));
    assert(start>=0,name);
    assert.deepEqual([...body.matchAll(/case (\d+)u:/g)].map(m=>Number(m[1])),Array.from({length:count},(_,k)=>k),name);
    assert.match(body,/default: \{ return /,name+' : un défaut pour les couches hors catalogue');
  }
});

test('the bake allocates six soils plus the catalogue, and the engine table only names baked layers',()=>{
  const context=loaded('webgpu-shaders.js','renderer.js','webgpu-renderer.js');
  assert.equal(context.FRenderWebGPU.bake.groundLayers,6+count);
  const library=clone(context.FRender.materialLibrary),materials=clone(context.FRender.materials);
  // La table peut avoir moins d'entrées que le catalogue (matière cuite, pas encore employée), jamais plus.
  assert(library.length>=1&&library.length<=count);
  library.forEach((e,k)=>{
    assert.equal(e.layer,6+k,e.name+' : la couche suit l’ordre du catalogue');
    const recipe=Math.floor(e.id+.5);
    // 0.3.61 : recettes 21 à 29 (décor) ; métal 0, mat 7, bois 10, laque 16, peinture 17 et tissu 18 (véhicules,
    // figurines, menuiseries).
    assert((recipe>=21&&recipe<=29||[0,7,10,16,17,18].includes(recipe))&&e.id!==recipe,e.name+' : variante fractionnaire d’une famille ouverte au catalogue');
    assert.equal(e.id*8,Math.round(e.id*8),e.name+' : identifiant exact en binaire (multiple de 1/8)');
    assert(e.tile>0&&e.tile<=8,e.name+' : tuile en mètres');
    assert([0,1,2,3,4].includes(e.mode),e.name+' : mode de projection');
    assert(e.relief>0&&e.relief<=2,e.name+' : relief');
    assert([0,1].includes(e.near),e.name+' : relecture fine');
    assert.equal(materials[e.name],e.id,e.name+' : nom publié dans FRender.materials');
  });
  assert.equal(new Set(library.map(e=>e.id)).size,library.length,'identifiants uniques');
  assert.equal(new Set(library.map(e=>e.name)).size,library.length,'noms uniques');
  // Les variantes ne réutilisent aucune valeur fractionnaire déjà réservée par le moteur (nappes du terrain, piste,
  // métal vernis, peinture et halo des véhicules).
  for(const reserved of [8.125,14.125,14.25,16.125,16.25,17.125,21.125,25.125])assert(!library.some(e=>e.id===reserved),String(reserved));
});

test('both render entry points publish the same material names',()=>{
  const full=loaded('renderer.js').FRender.materials,shared=loaded('render-shared.js').FRender.materials;
  assert.deepEqual(clone(shared),clone(full));
});
