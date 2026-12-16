const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const M=require('./ferro-motions.js'),H=require('./ferro-human.js');
const manifest=require('./sources/captures-cmu.json');
const archive=require('./sources/motion-origin.json');

test('18 prises de référence, courbes identiques, canaux et continuité',()=>{
 const source=fs.readFileSync(require.resolve('./generators/captures.js'));
 assert.equal(require('node:crypto').createHash('sha256').update(source).digest('hex'),archive.sha256);
 const ctx=vm.createContext({Desert:{}});
 vm.runInContext(source.toString(),ctx);
 const raw=ctx.Desert.captures;
 assert.equal(JSON.stringify(M.bank),JSON.stringify(raw));
 assert.equal(M.index.length,18);
 for(const {key,frames,channels,capture,duration,loop,sha256} of M.index){
  assert.equal(manifest[capture].canal,key);
  assert.match(sha256,/^[a-f0-9]{64}$/);
  assert.equal(frames,48);assert.ok(duration>0);
  assert.ok(M.bank[key].every(x=>x.length===channels&&x.every(Number.isFinite)&&Object.isFrozen(x)));
  const out=new Float64Array(channels);
  for(let i=-1;i<=97;i++){
   const phase=i/96;
   assert.equal(M.read(key,phase,loop,out),out);
   assert.deepEqual(out,H.readClip(raw[key],phase,loop));
  }
  assert.deepEqual(M.read(key,1),M.read(key,loop?0:1,false));
 }
 assert.throws(()=>M.read('missing',.3));assert.throws(()=>M.read('walk',NaN));
});

test('Les segments restent rigides et les repères orthonormés pour chaque phase',()=>{
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' au lieu de '+b);
 const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
 for(const {key} of M.index)for(let f=0;f<=96;f++){
  const p=M.pose(key,f/96);
  for(const limb of [p.joints.left,p.joints.right]){
   near(dist(limb.hip,limb.knee),.45);near(dist(limb.knee,limb.ankle),.375);
   near(dist(limb.shoulder,limb.elbow),.24);near(dist(limb.elbow,limb.wrist),.28);
  }
  for(const {origin,x,y,z} of [...Object.values(p.bones),p.head]){
   assert.ok(origin.every(Number.isFinite));
   for(const axis of [x,y,z])near(Math.hypot(...axis),1);
   for(const [a,b] of [[x,y],[y,z],[z,x]])near(a.reduce((n,v,i)=>n+v*b[i],0),0);
  }
 }
});

test('Les poses de World réutilisent les tampons du corps et du visage',()=>{
 const actor=H.install({},{body:true});
 for(const [part,head] of [[actor.bodyData,false],[actor.humanData,true]]){
  const out=new Float32Array(part.positions.length*6);
  for(const {key} of M.index){
   assert.equal(M.skin(part,M.pose(key,.32),out,head),out);
   assert.ok(out.every(Number.isFinite));
   for(let i=3;i<out.length;i+=6)assert.ok(Math.abs(Math.hypot(out[i],out[i+1],out[i+2])-1)<1e-5);
  }
  assert.throws(()=>M.skin(part,M.pose('walk',.21),out.subarray(1),head));
 }
});
