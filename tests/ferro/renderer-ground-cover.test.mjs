import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {groundCoverFixture} from './ground-cover-fixture.mjs';
const context=vm.createContext({});vm.runInContext(readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8'),context);
const R=context.FRender,S=R.shared,fixture=groundCoverFixture(R),source=S.geometry(),primitive=S.indexPrimitiveVertices(source),index=S.groundCoverGeometry(source,primitive.indices);
const tangent=Math.tan(Math.PI/6);
function make(distances){
  const objects=distances.map(fixture.mesh),far=objects.map(o=>({...o,shape:'qa-cover-far'}));
  const lot={groundCover:true,centre:[0,0,-100],rayon:200,bascule:60,lodReferenceFov:60,lodReferenceHeight:1080,objets:objects,loin:far};
  const nearBatch=S.pack(objects,null),farBatch=S.pack(far,null),plan=S.groundCoverPlan(lot,nearBatch,farBatch,index);
  return {lot,plan,nearBatch,farBatch};
}
function prepare(value,frame=1,eye=[0,0,0]){
  const cover=S.vegetationFrame().update({groundCover:{density:[25,90,.125],distance:[250,420]}},eye,tangent,1080);
  const entry=S.lotViewState().prepare([value.lot],eye,tangent,1080,cover)[0];
  return S.prepareGroundCover(value.plan,entry,frame,cover.eye,cover);
}
function modes(plan){
  const result=Array(plan.length).fill(-1);
  for(let r=0;r<plan.count;r++){const at=r*4;for(let i=plan.runs[at+2];i<plan.runs[at+2]+plan.runs[at+3];i++)result[i]=plan.runs[at+1];}
  return result;
}

test('ground-cover subsets keep exact original triangle order, attributes and ordinary indices',()=>{
  assert.deepEqual(Array.from(index.indices.subarray(0,source.indices.length)),Array.from(primitive.indices));
  assert(!index.records.has('box'));assert(!index.records.has('qa-cover-invalid'));
  const shape=source.ranges['qa-cover-near'],record=index.records.get('qa-cover-near');
  assert.equal(record.mask,255);
  for(let keep=1;keep<=8;keep++){
    const expected=[];
    for(let i=shape.offset/4;i<(shape.offset/4)+shape.count;i+=3){
      const at=source.indices[i]*6,rank=S.groundCoverRank(source.vertices[at],source.vertices[at+2]);
      if(rank<keep)expected.push(...source.indices.subarray(i,i+3));
    }
    const range=record.ranges[keep-1];assert.equal(range.count,keep*18);
    assert.deepEqual(Array.from(index.indices.subarray(range.offset/4,range.offset/4+range.count)),expected);
  }
});

test('unmatched rows, unsupported forms and non-opt-in lots retain the original path',()=>{
  const value=make([0,40]);assert(value.plan);
  assert.equal(S.groundCoverPlan({...value.lot,groundCover:false},value.nearBatch,value.farBatch,index),null);
  value.farBatch.values[0]+=1;assert.equal(S.groundCoverPlan(value.lot,value.nearBatch,value.farBatch,index),null);
  const ordinary=S.pack([{...fixture.mesh(),shape:'box'}]);assert.equal(S.groundCoverPlan(value.lot,ordinary,ordinary,index),null);
  const other=make([20]),cover=S.vegetationFrame().update({groundCover:{density:[10,30,.5],distance:[60,100]}},[0,0,0],tangent,1080);
  const entry=S.lotViewState().prepare([other.lot],[0,0,0],tangent,1080,cover)[0];
  assert.equal(S.prepareGroundCover(other.plan,entry,1,cover.eye,cover),false,'an incompatible far retained-rank contract falls back');
  assert.equal(S.prepareGroundCover(other.plan,entry,1,cover.eye,cover),false,'the shadow pass also uses fallback');
});

test('selection drops only fully extinguished ranks, stays conservative at transition boundaries, and reuses runs',()=>{
  const distances=Array.from({length:1001},(_,i)=>i*.5),value=make(distances),run=value.plan.runs,points=value.plan.points;
  assert(prepare(value));const selected=modes(value.plan);
  for(let i=0;i<distances.length;i++){
    const d=Math.hypot(distances[i],.18),mode=selected[i];
    if(mode<0){assert(d>=420);continue;}
    if(mode===0){assert(d>=90);continue;}
    const t=Math.max(0,Math.min(1,(d-25)/65)),progress=t*t*(3-2*t);
    for(let rank=mode;rank<8;rank++)assert(progress>=(8-rank)/7,'a rank with positive GPU coverage cannot be omitted');
  }
  const before=Array.from(run),tested=value.plan.tested;
  assert(prepare(value));assert.deepEqual(Array.from(run),before);assert.equal(value.plan.tested,tested,'shadow reuses the prepared view');
  for(let frame=2;frame<120;frame++){assert(prepare(value,frame,[frame*.01,0,0]));assert.equal(value.plan.runs,run);assert.equal(value.plan.points,points);}
  assert(selected.some(k=>k>0&&k<8));assert(selected.includes(-1));
});

test('contiguous instances coalesce and changed custom geometry immediately disables the optimisation',()=>{
  const value=make(Array(256).fill(50));assert(prepare(value));assert.equal(value.plan.count,1);assert.equal(value.plan.runs[3],256);
  index.invalidate('qa-cover-near');assert.equal(prepare(value,2),false);assert.equal(value.plan.valid,false);
});
