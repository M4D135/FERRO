import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const context=vm.createContext({});
vm.runInContext(readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8'),context);
const R=context.FRender,S=R.shared,tangent=degrees=>Math.tan(degrees*Math.PI/360);
const environment={outdoorZones:[]};

test('optional surfaces retain their original family and indoor/outdoor policy',()=>{
  assert(Object.isFrozen(R.materials));
  for(const [id,original] of [[21,14],[22,3],[23,9],[24,16],[25,8],[26,10],[27,11]]){
    assert.equal(S.materialFamily(id),original);
    for(const outdoor of [undefined,false,true]){
      const mesh={p:[0,0,0],mat:id,outdoor};
      assert.equal(S.outdoorMesh(mesh,environment),S.outdoorMesh({...mesh,mat:original},environment));
      assert.equal(S.surfaceFlags(mesh,environment),S.surfaceFlags({...mesh,mat:original},environment));
    }
  }
  for(let id=0;id<=20;id++)assert.equal(S.materialFamily(id),id);
  assert.equal(S.outdoorMesh({p:[0,0,0],mat:R.materials.weatheredConcrete},environment),false,
    'An opt-in concrete wall must not become outdoors merely because its new ID is above eight');
  assert.equal(S.outdoorMesh({p:[0,0,0],mat:R.materials.weatheredConcrete},{outdoorZones:[{x:0,z:0,w:10,d:10}]}),true);
});

test('mixed surface recipes remain instanced in one primitive batch and preserve their tints',()=>{
  const meshes=Object.values(R.materials).map((mat,i)=>({shape:'box',p:[i*3,0,0],s:[2,.2,2],mat,color:[.15+i*.1,.2,.25],outdoor:true}));
  const original=JSON.stringify(meshes);
  for(const batch of [S.pack(meshes,environment),S.instancePacker()(meshes,environment)]){
    assert.equal(batch.groups.length,1,'A material choice must not split the primitive batch');
    assert.equal(batch.groups[0].count,meshes.length);
    assert.equal(batch.values.length,meshes.length*16);
    for(let i=0;i<meshes.length;i++){
      assert.equal(batch.values[i*16+3],meshes[i].mat);
      assert.equal(batch.values[i*16+11],2);
      for(let k=0;k<3;k++)assert(Math.abs(batch.values[i*16+12+k]-meshes[i].color[k])<1e-6);
    }
  }
  assert.equal(JSON.stringify(meshes),original);
});

test('opt-in lot detail keeps the same projected size across FOV and resolution',()=>{
  const lot={bascule:520,lodReferenceFov:60,lodReferenceHeight:1080};
  const expected=1080/(2*tangent(60)*520);
  for(const fov of [10,35,60,90,110])for(const height of [240,540,1080,2160]){
    const distance=S.lotDetailDistance(lot,tangent(fov),height);
    assert(Number.isFinite(distance)&&distance>0);
    assert(Math.abs(height/(2*tangent(fov)*distance)-expected)<1e-12);
  }
  assert(S.lotDetailDistance(lot,tangent(10),1080)>3000,'A telephoto retains near geometry much farther away');
});

test('ordinary lots preserve their thresholds and separate camera queries do not leak state',()=>{
  const ordinary={bascule:520},zoomed={bascule:520,lodReferenceFov:60,lodReferenceHeight:1080};
  for(const fov of [10,60,110])for(const height of [240,1080,2160])assert.equal(S.lotDetailDistance(ordinary,tangent(fov),height),520);
  const first=S.lotDetailDistance(zoomed,tangent(60),1080);
  S.lotDetailDistance(zoomed,tangent(10),2160);
  S.lotDetailDistance(zoomed,tangent(100),240);
  assert.equal(S.lotDetailDistance(zoomed,tangent(60),1080),first);
  assert.equal(S.lotDetailDistance({},tangent(60),1080),240);
  for(const bad of [null,undefined,NaN,Infinity,-1,0,'60']){
    assert.equal(S.lotDetailDistance({bascule:520,lodReferenceFov:bad,lodReferenceHeight:bad},tangent(30),540),520);
    assert.equal(S.lotDetailDistance(zoomed,bad,bad),520);
  }
});
