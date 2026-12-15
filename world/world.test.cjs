const {test}=require('node:test'),assert=require('node:assert/strict');
require('./ferro-world.js');
const F=FerroWorld;
test('Colonnes de roche, galeries, étages et rebords de capsule',()=>{
 const field=F.field(()=>14);
 assert.equal(field.query(1,2,.26,7),14);
 for(const x of [10,11,12])for(const z of [20,21]){
  field.carve([x,z,2,4]);field.carve([x,z,3,6]);field.carve([x,z,7,10])
 }
 const col=field.cells.get(F.at(10,21));
 assert.deepEqual(col.holes,[[2,6],[7,10]]);
 assert.deepEqual(field.sample(10.5,21.5,3),[2,6]);
 assert.deepEqual(field.sample(10.5,21.5,8),[7,10]);
 assert.deepEqual(field.sample(10.5,21.5,14),[14,Infinity]);
 assert.equal(field.query(10.05,21.5,.26,2),14);
 assert.equal(field.query(10.3,21.5,.26,2),2);
 assert.equal(field.query(10.3,21.5,.26,2,14,true),6);
 field.carve([10,21,5,16]);assert.deepEqual(field.sample(10.5,21.5,14),[2,Infinity]);
 const mesh=F.excavate([],field,()=>14,2)[0];
 assert.ok(mesh.indices.length>0&&mesh.sommets.every(Number.isFinite));
 assert.ok(mesh.indices.every(n=>n<mesh.sommets.length/13))
});
test('Repères, deux niveaux de détail et remise en place des modules',()=>{
 const placement=[[-2,1,-2,'plank',3]],field=F.field(()=>1,[],placement);
 assert.equal(field.query(-1.5,-1.5,.2,1),1.25);
 const o=F.moduleAt('plank',-2,1,-2,3);
 assert.deepEqual(o.box,[-2,1,-2,-1,1.25,-1]);
 assert.equal(o.meshes((...a)=>a,{woodPlanks:1}).length,5);
 assert.equal(o.meshes((...a)=>a,{woodPlanks:1},true).length,1);
 placement.length=0;field.build();assert.equal(field.query(-1.5,-1.5,.2,1),1);
 for(const [k,v] of Object.entries(F.materials)){
  assert.equal(v.id,'world.'+k);assert.ok(v.density>0&&v.strength>0&&v.water>=0)
 }
});
