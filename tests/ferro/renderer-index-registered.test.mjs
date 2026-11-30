import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { groundCoverFixture } from './ground-cover-fixture.mjs';

const code=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');

function renderer(){
  const env=vm.createContext({});
  vm.runInContext(code,env);
  return env.FRender;
}

test('reuse compares all six float32 words within the same registered shape',()=>{
  const R=renderer(),S=R.shared;
  const zero=[0,0,0],up=[0,1,0];
  const triangle=[zero,zero,zero,up,up,up];
  R.forme('qa-repeated',[triangle,triangle,triangle]);
  R.forme('qa-separate',[triangle]);
  const source=S.geometry();
  const first=source.ranges['qa-repeated'].offset/4,second=source.ranges['qa-separate'].offset/4;
  const words=new Uint32Array(source.vertices.buffer);
  words[(first+2)*6]=0x80000000;           // negative zero
  words[(first+3)*6+5]=0x7fc00020;         // distinct binary NaN payloads
  words[(first+4)*6+5]=0x7fc00021;
  words[(first+5)*6+5]=0x7fc00020;
  const legacy=S.indexPrimitiveVertices(source),compact=S.indexPrimitiveVertices(source,true);
  assert.deepEqual(Array.from(legacy.indices.slice(first,first+9)),Array.from(source.indices.slice(first,first+9)));
  assert.deepEqual(Array.from(compact.indices.slice(first,first+9)),
    [first,first,first+2,first+3,first+4,first+3,first,first,first]);
  assert.deepEqual(Array.from(compact.indices.slice(second,second+3)),[second,second,second]);
  const before=compact.indices.slice();
  assert.ok(compact.restore('qa-repeated'));
  assert.equal(compact.restore('qa-repeated'),null);
  for(let i=0;i<before.length;i++)assert.equal(compact.indices[i],i>=first && i<first+9?source.indices[i]:before[i]);
});

test('coverage subsets are exact, and an edited meadow restores every mutable occurrence',()=>{
  const R=renderer(),S=R.shared;groundCoverFixture(R);
  const source=S.geometry(),packed=S.indexPrimitiveVertices(source,true);
  const ordinary=S.groundCoverGeometry(source),indexed=S.groundCoverGeometry(source,packed.indices);
  const words=new Uint32Array(source.vertices.buffer);
  const name='qa-cover-near',range=source.ranges[name],first=range.offset/4;
  const compact=indexed.indices.slice();
  assert.ok(packed.stats.registered.reused>0);
  assert.equal(compact.length,ordinary.indices.length);
  for(let i=0;i<compact.length;i++){
    const a=ordinary.indices[i]*6,b=compact[i]*6;
    for(let k=0;k<6;k++)assert.equal(words[a+k],words[b+k]);
  }
  assert.deepEqual(indexed.select(source.indices),ordinary.indices);
  assert.deepEqual(indexed.select(packed.indices),compact);
  const writes=[];
  indexed.invalidate(name,packed.restore(name),(offset,values)=>writes.push([offset,values.length]));
  const record=indexed.records.get(name);
  assert.equal(record.active,false);
  const ranges=[range,...record.ranges.filter(r=>r.count && r.count!==range.count)];
  assert.deepEqual(writes,ranges.map(r=>[r.offset,r.count]));
  for(const r of ranges)assert.deepEqual(indexed.indices.slice(r.offset/4,r.offset/4+r.count),ordinary.indices.slice(r.offset/4,r.offset/4+r.count));
  for(let i=first;i<first+range.count;i++)words[i*6+2]^=i;
  const current=indexed.indices.slice();
  indexed.select(source.indices);indexed.select(packed.indices);
  assert.deepEqual(indexed.indices,current,'toggle after editing preserves the slot layout and every old reference');
});

test('each geometry snapshot packs the current registry independently at every detail level',()=>{
  const R=renderer(), S=R.shared;
  const p=new Float64Array([-.0,.3,-.4]), q=[.5,.2,.1], r=[-.3,.4,-.5];
  const u=[-.0,0,1], v=[0,1,0], w=[1,0,0];
  const triangle=[p,q,r,u,v,w];
  const stream=new Float32Array([...p,...u,...q,...v,...r,...w]);
  R.forme('qa-empty',[]);R.forme('qa-ordered',[triangle]);
  for(const low of [false,true,2]){
    const first=S.geometry(low),second=S.geometry(low);
    const range=first.ranges['qa-ordered'], start=range.offset/4;
    assert.equal(range.count,3);assert.equal(first.ranges['qa-empty'].count,0);
    assert.equal(start,first.ranges['qa-empty'].offset/4);
    assert.deepEqual([...first.indices.slice(start,start+3)],[start,start+1,start+2]);
    assert.deepEqual([...first.vertices.slice(start*6,start*6+18)],[...stream]);
    first.vertices.fill(42,start*6);first.indices[start]=0;range.count=0;
    assert.deepEqual([...second.vertices.slice(start*6,start*6+18)],[...stream]);
    assert.equal(second.indices[start],start);assert.equal(second.ranges['qa-ordered'].count,3);
  }
  const before=S.geometry(),start=before.ranges['qa-ordered'].offset/4;
  p[0]=.25;
  R.forme('qa-ordered',[triangle,triangle]);R.forme('qa-later',[triangle]);
  const current=S.geometry();
  assert.equal(before.vertices[start*6],-.0);assert.equal(before.ranges['qa-ordered'].count,3);
  assert.equal(current.vertices[start*6],.25);assert.equal(current.ranges['qa-ordered'].count,6);
  assert.equal(current.ranges['qa-later'].offset/4,start+6);
});
