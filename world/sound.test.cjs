const test=require('node:test'),assert=require('node:assert/strict'),S=require('./ferro-sound');
test('Huit contacts distincts, finis, reproductibles aux fréquences du périphérique',()=>{
 for(const rate of [22050,44100,48000]){
  const hashes=new Set();
  for(const kind of S.kinds){
   const a=S.sample(kind,{rate,seed:12});
   assert.deepEqual(a,S.sample(kind,{rate,seed:12}));
   assert.ok(a.every(x=>Number.isFinite(x)&&Math.abs(x)<=.86));
   assert.ok(Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length)>.025);
   assert.ok(Math.abs(a[0])+Math.abs(a.at(-1))===0);
   hashes.add(require('crypto').createHash('sha256').update(a).digest('hex'));
  }
  assert.equal(hashes.size,8);
 }
});
test('Grain, vitesse et humidité modifient le pas',()=>{
 const a=S.sample('wood');
 for(const opt of [{wet:.8},{speed:4},{seed:2}])assert.notDeepEqual(S.sample('wood',opt),a);
 assert.throws(()=>S.sample('other'),RangeError);
 assert.throws(()=>S.sample('water',{rate:0}),RangeError);
});
test('Cache par contexte, éviction et libération des nœuds',()=>{
 let active=0,starts=0;
 const node=()=>{active++;return {connect(){},disconnect(){active--},pan:{},gain:{},playbackRate:{},start(){starts++}}};
 const ac={sampleRate:24000,createGain:node,createStereoPanner:node,createBufferSource:node,
  createBuffer:(n,size)=>({getChannelData:()=>new Float32Array(size)})};
 const p=S.createPlayer(ac),a=p.buffer('wood');
 assert.equal(a,p.buffer('wood',{seed:4}));
 assert.notEqual(a,S.createPlayer(ac).buffer('wood'));
 for(const k of S.kinds)for(let seed=0;seed<4;seed++)p.buffer(k,{seed});
 assert.notEqual(a,p.buffer('wood'));
 assert.equal(starts,0);
 const src=p.play('soil',{pan:-1});
 assert.equal(starts,1);src.onended();assert.equal(active,0);
});
