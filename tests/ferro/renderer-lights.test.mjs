import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const context=vm.createContext({});
vm.runInContext(readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8'),context);
const select=context.FRender.shared.transientLights,eye=[0,1.7,0];
const plain=value=>JSON.parse(JSON.stringify(value));
const light=(x,power=20,extra={})=>({p:[x,5,0],power,range:19,color:[1,.77,.44],...extra});

test('nominal beacon power stabilizes steady light membership and primary ranks throughout a flash',()=>{
  const lamps=Array.from({length:8},(_,i)=>light(5+i*1.2,64));
  let expected=null,oldPrevious=null,oldMembershipChanges=0,oldPrimaryChanges=0;
  for(let frame=0;frame<=240;frame++){
    const power=frame===120?0:45*(.5+.5*Math.sin(frame/120*13));
    const beacon=light(3,power,{p:[3,1.6,0],color:[.08,.3,1],range:10});
    const current=select([...lamps,{...beacon,selectionPower:45}],eye,8);
    const ranks=Array.from(current,q=>q.p[0]);
    expected??=ranks;assert.deepEqual(ranks,expected);assert.equal(current.length,8);
    const emitted=current.find(q=>q.p===beacon.p);assert(emitted);assert.equal(emitted.power,power);
    assert.deepEqual(plain(emitted.color),beacon.color);
    const old=select([...lamps,beacon],eye,8),priorRanks=lamps.map(l=>old.findIndex(q=>q.p===l.p));
    if(oldPrevious)for(let i=0;i<lamps.length;i++){
      oldMembershipChanges+=(priorRanks[i]<0)!==(oldPrevious[i]<0);
      oldPrimaryChanges+=(priorRanks[i]>=0&&priorRanks[i]<2)!==(oldPrevious[i]>=0&&oldPrevious[i]<2);
    }
    oldPrevious=priorRanks;
  }
  assert(oldMembershipChanges>=8&&oldPrimaryChanges>=8,'The fixture reproduces both old cutoff and doubled-attenuation flicker');
});

test('omitted, invalid, negative or zero selection power preserves ordinary selection',()=>{
  const lights=[light(2,15),light(6,64),light(3,0),light(1,-1),light(1,NaN),light(1,Infinity)];
  const before=plain(lights),expected=plain(select(lights,eye,8));
  assert.deepEqual(expected.map(q=>q.p[0]),[6,2]);
  for(const selectionPower of [undefined,null,NaN,Infinity,-Infinity,-10,0,'45']){
    assert.deepEqual(plain(select(lights.map(q=>({...q,selectionPower})),eye,8)),expected);
  }
  assert.deepEqual(plain(lights),before,'Selection does not mutate source emitters');
});

test('nominal rank never lowers actual power, respects the shared cap, and preserves ties in input order',()=>{
  const sources=[light(3,70,{selectionPower:2,color:[5,-1,NaN],range:90}),light(3,0,{selectionPower:200}),light(3,0,{selectionPower:64})];
  const selected=select(sources,eye,8);
  assert.deepEqual(Array.from(selected,q=>sources.findIndex(s=>q.p===s.p)),[0,1,2]);
  assert.deepEqual(Array.from(selected,q=>q.power),[64,0,0]);
  assert(selected.every(q=>q.score===selected[0].score));assert.equal(selected[0].range,48);
  assert.deepEqual(plain(selected[0].color),[3,0,0]);
  assert.deepEqual(Array.from(select(sources,eye,2),q=>sources.findIndex(s=>q.p===s.p)),[0,1]);
  assert.equal(select(sources,eye,0).length,0);
});

test('nominal emitters still obey validity, distance, source-count and output budgets',()=>{
  const invalid=[light(2,-1,{selectionPower:45}),light(2,NaN,{selectionPower:45}),light(2,0,{selectionPower:45,range:0}),light(2,0,{selectionPower:45,p:[NaN,5,0]}),light(2,0,{selectionPower:45,color:[0,0,0]}),light(400,0,{selectionPower:45})];
  assert.equal(select(invalid,eye,8).length,0);
  assert.equal(select(null,eye,8).length,0);
  const input=Array.from({length:16},(_,i)=>light(i+10,1)),last=light(0,0,{selectionPower:64});
  const selected=select([...input,last],eye,8);assert.equal(selected.length,8);
  assert(!selected.some(q=>q.p===last.p),'Existing first-sixteen source budget is preserved');
});
