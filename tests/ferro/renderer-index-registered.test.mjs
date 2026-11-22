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
