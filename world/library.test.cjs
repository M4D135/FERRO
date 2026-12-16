const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const sha=raw=>require('node:crypto').createHash('sha256').update(raw).digest('hex');
const lock=require('../WORLD.lock.json');
const N=require('./ferro-nature.js'),S=require('./ferro-surfaces.js');
require('./ferro-world.js');
const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file));
test('World est indépendant du moteur et de tout espace global hôte',()=>{
 const ctx=vm.createContext({BITUME:{poste:{exists:true}}});
 for(const entry of lock.modules){
   const code=read(entry.path);
   assert.equal(sha(code),entry.sha256);
   vm.runInContext(code.toString(),ctx);
 }
 assert.equal(ctx.RADE,undefined);
 assert.deepEqual(ctx.BITUME.poste,{exists:true});
 for(const name of ['FerroWorld','FerroNature','FerroSurfaces','FerroHuman','FerroSound','FerroObjects','FerroAtlas','FerroBotany','FerroCamera','FerroMotions'])assert.equal(ctx[name].version,lock.version);
 assert.equal(Object.keys(ctx.FerroWorld.materials).length,16);
});
for(const file of ['renderer','render-shared'])test('Recettes et matière physique · '+file,()=>{
 const ctx=vm.createContext({});vm.runInContext(read('src/ferro/'+file+'.js').toString(),ctx);
 const r=ctx.FRender,summary=S.compare(r);
 assert.equal(summary.length,60);
 assert.ok(summary.every(m=>m.present&&m.sameParams));
 assert.equal(new Set(summary.filter(m=>m.localLayer!=null).map(m=>m.localLayer)).size,40);
 for(const p of Object.values(FerroWorld.materials)){
  const a=S.resolve(p,r.materials);
  assert.equal(a.mat,r.materials[p.surface]);
  assert.ok(a.physics.density>0&&a.physics.strength>0);
 }
 const wood=FerroWorld.materials.wood;
 const a=S.resolve(wood,r.materials),b=S.resolve(wood,r.materials,{finish:'greyDeckWood',water:1});
 assert.notEqual(a.mat,b.mat);assert.equal(a.physics,b.physics);assert.equal(a.water,0);
 assert.equal(S.resolve(wood,{woodPlanks:0}).mat,0);
 assert.throws(()=>S.resolve(wood,{}));assert.throws(()=>S.resolve(wood,r.materials,{water:2}));
});
const ctx=vm.createContext({});
for(const file of ['geometry','renderer'])vm.runInContext(read('src/ferro/'+file+'.js').toString(),ctx);
const palette={...ctx.FRender.materials,pigment:7};
for(const entry of N.index)test(entry.id+' · provenance, dimensions, collisions et variantes',()=>{
 assert.equal(sha(read('world/generators/'+entry.source+'.js')),entry.origin.sha256);
 for(const seed of [1704,37,193]){
  const base=N.generate(entry.id,{seed});let count=Infinity;
  for(let lod=0;lod<entry.levels;lod++){
   const m=N.generate(entry.id,{seed,lod});
   assert.equal(sha(JSON.stringify(m)),sha(JSON.stringify(N.generate(entry.id,{seed,lod}))));
   assert.deepEqual(m.bounds,base.bounds);assert.deepEqual(m.collision,base.collision);
   assert.ok(m.triangles<count&&m.triangles>0);count=m.triangles;
   assert.ok(m.bounds.size.every(n=>n>0&&Number.isFinite(n)));
   for(const p of m.parts)for(const t of p.triangles)assert.ok(t.length===6&&t.every(v=>v.length===3&&v.every(Number.isFinite)));
   const instance=N.register(m,ctx.FRender,ctx.FGeometry,palette);
   const models=instance([1,0,2]);
   assert.equal(models.length,m.parts.length);
   for(const obj of models)assert.ok(Number.isFinite(obj.mat)&&obj.p.every(Number.isFinite));
  }
 }
 assert.throws(()=>N.generate(entry.id,{lod:entry.levels}));
 assert.throws(()=>N.generate(entry.id,{seed:-1}));
});
test('Les oiseaux posés et en vol ont des identifiants géométriques distincts',()=>{
 const id='nature.oiseaux-poses';
 const perched=N.generate(id),flight=N.generate(id,{pose:'plane'});
 assert.notDeepEqual(perched.bounds,flight.bounds);
 assert.throws(()=>N.resolve(flight,ctx.FRender.materials));
 const keys=m=>N.register(m,ctx.FRender,ctx.FGeometry,palette)().map(m=>m.shape);
 const reserved=new Set(keys(perched));
 assert.ok(keys(flight).every(key=>!reserved.has(key)));
 assert.throws(()=>N.generate('nature.cocotier',{pose:'vol'}));
});
test('Le registre résout chaque contenu par une clé unique, sans jeu installé',()=>{
 const ctx=vm.createContext({});
 for(const m of lock.modules)vm.runInContext(read(m.path).toString(),ctx);
 for(const file of ['geometry','renderer'])vm.runInContext(read('src/ferro/'+file+'.js').toString(),ctx);
 const lib=ctx.FerroWorld.library();
 assert.equal(lib.modules.length,lock.modules.length);
 assert.equal(lib.index.length,140);
 assert.equal(new Set(lib.index.map(i=>i.id)).size,lib.index.length);
 for(const entry of lib.index){
  assert.equal(lib.resolve(entry.id),entry);
  assert.ok(lib.generate(entry.id),entry.id);
 }
 assert.throws(()=>lib.resolve('world.absent'),/asset absent/);
 assert.throws(()=>ctx.FerroWorld.library({FerroMotions:ctx.FerroMotions}),/absent .*human/);
 assert.throws(()=>ctx.FerroWorld.library({FerroObjects:ctx.FerroObjects,FerroWorld:ctx.FerroWorld}),/absent .*surfaces/);
 assert.throws(()=>ctx.FerroWorld.library({FerroCamera:{version:'0.3.0'}}),/diverged/);
 assert.throws(()=>ctx.FerroWorld.library({FerroCamera:{version:lock.version,rigs:{},index:[{id:'a'},{id:'a'}]}}),/Duplicate asset/);
});
