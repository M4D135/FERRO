import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const g={};vm.createContext(g);
vm.runInContext(readFileSync(new URL('../../src/ferro/physics-geometry.js',import.meta.url),'utf8'),g);
const box=(a,b)=>({minX:a[0],minY:a[1],minZ:a[2],maxX:b[0],maxY:b[1],maxZ:b[2]});
const wall=box([2,-10,-10],[2.1,10,10]),half=[.5,.5,.5];
const pos=q=>[q.x,q.y,q.z];
const clamp=(from,to,boxes=[wall],options={})=>g.FPhysicsGeometry.clampBox(from,to,half,boxes,options,{});
const penetrates=(p,h,b)=>p[0]+h[0]>b.minX+1e-8&&p[0]-h[0]<b.maxX-1e-8&&p[1]+h[1]>b.minY+1e-8&&p[1]-h[1]<b.maxY-1e-8&&p[2]+h[2]>b.minZ+1e-8&&p[2]-h[2]<b.maxZ-1e-8;
test('empty and distant scenes preserve the requested motion',()=>{
 for(const boxes of [[],[box([2,3,-10],[3,4,10])],[box([2,-10,3],[3,10,4])]]){
  const q=clamp([0,0,0],[10,0,0],boxes);assert.deepEqual(pos(q),[10,0,0]);assert.equal(q.hit,false);
 }
});
test('continuous box sweeps stop on either side of a thin wall',()=>{
 for(const [from,to,lo,hi] of [[[0,0,0],[100,0,0],1.49,1.5],[[10,0,0],[-100,0,0],2.6,2.61]]){
  const q=clamp(from,to);assert(q.hit);assert(q.x>=lo&&q.x<=hi);assert(!penetrates(pos(q),half,wall));
 }
});
test('a touching box can move away or tangentially, never into the wall',()=>{
 assert.deepEqual(pos(clamp([1.5,0,0],[0,0,0])),[0,0,0]);
 assert.deepEqual(pos(clamp([1.5,0,0],[1.5,0,5])),[1.5,0,5]);
 const q=clamp([1.5,0,0],[10,0,0]);assert(q.hit);assert(q.x<=1.5);assert(q.nx<0);
});
test('floor and ceiling stop vertical movement without corrupting horizontal motion',()=>{
 const floor=box([-20,-1,-20],[20,0,20]),ceiling=box([-20,4,-20],[20,5,20]);
 assert.deepEqual(pos(clamp([0,.5,0],[4,.5,0],[floor])),[4,.5,0]);
 assert(clamp([0,2,0],[0,-10,0],[floor]).y>=.5);
 assert(clamp([0,2,0],[0,10,0],[ceiling]).y<=3.5);
});
test('initial overlap is resolved geometrically and remains stable',()=>{
 const q=clamp([2.05,0,0],[2.05,0,0]);assert(q.hit);assert(!penetrates(pos(q),half,wall));
 const second=clamp(pos(q),pos(q));assert.deepEqual(pos(second),pos(q));
});
test('constrained depenetration stays on the actual rail',()=>{
 const q=clamp([2.05,9.7,0],[2.05,9.7,0],[wall],{axis:0});assert(!penetrates(pos(q),half,wall));assert.equal(q.y,9.7);assert.equal(q.z,0);
});
test('multiple walls select the nearest impact regardless of iteration order',()=>{
 const near=box([1,-10,-10],[1.1,10,10]);
 const a=clamp([0,0,0],[10,0,0],[wall,near]),b=clamp([0,0,0],[10,0,0],[near,wall]);
 assert.deepEqual(pos(a),pos(b));assert(a.x<=.5);assert(a.x>=.49);
});
test('a removed wall no longer blocks motion',()=>{
 assert(clamp([0,0,0],[10,0,0]).hit);assert.deepEqual(pos(clamp([0,0,0],[10,0,0],[])),[10,0,0]);
});
