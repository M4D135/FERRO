const test=require('node:test'),assert=require('node:assert/strict');
const h=require('./ferro-human');
test('Tête seule, extension et acteurs distincts',()=>{
 const a=h.install({},{body:false}),b=h.install();
 assert.equal(a.bodyData,undefined);
 const face=a.humanData;
 assert.equal(h.install(a),a);
 assert.equal(a.humanData,face);
 assert.notEqual(a.humanData,b.humanData);
 assert.equal(face.positions.length,1892);
 assert.equal(a.bodyData.positions.length,5164);
 assert.deepEqual(a.bodyData,b.bodyData);
 assert.equal(globalThis.RADE,undefined);
});
test('Interpolation millimétrique, boucle et lecture non cyclique',()=>{
 const rows=[[0,500],[1000,250],[2000,0],[3000,-250]];
 const out=new Float64Array(2);
 assert.equal(h.readClip(rows,.5,false,out),out);
 assert.deepEqual([...out],[1.5,.125]);
 assert.deepEqual(h.readClip(rows,-.125),h.readClip(rows,.875));
 assert.deepEqual(h.readClip(rows,-1,false),h.readClip(rows,0));
 assert.deepEqual(h.readClip(rows,2,false),h.readClip(rows,.75));
 assert.throws(()=>h.readClip([[0],[1,1]],.3),RangeError);
 assert.throws(()=>h.readClip([],0),RangeError);
});
test('Cycle locomoteur continu et alterné, genoux fléchis en position assise',()=>{
 const a=h.motion({walk:1}),b=h.motion({walk:1,phase:Math.PI});
 assert.deepEqual(a.right,b.left);
 assert.ok(Math.abs(a.left.hip-b.right.hip)<1e-8);
 assert.deepEqual(h.motion({seated:true}).left,h.motion({seated:true,walk:1}).right);
});
test('Déformation pondérée, normales unitaires et tampon réutilisable',()=>{
 const {bodyData:data}=h.install(),out=h.deform(data,h.motion());
 for(const pose of [h.motion({phase:2,walk:1}),h.motion({seated:true})]){
  assert.equal(h.deform(data,pose,out),out);
  for(let i=0;i<out.length;i+=6){
   assert.ok(Number.isFinite(out[i+1]+out[i+2]));
   assert.ok(Math.abs(Math.hypot(out[i+3],out[i+4],out[i+5])-1)<1e-5);
  }
 }
 assert.throws(()=>h.deform(data,h.motion(),new Float32Array(2)),RangeError);
});
