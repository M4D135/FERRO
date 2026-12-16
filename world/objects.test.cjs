const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const objects=require('./ferro-objects.js');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');

function renderer(name){
  const ctx=vm.createContext({});
  for(const file of ['../src/ferro/'+name,'ferro-world','ferro-surfaces','ferro-objects']){
    vm.runInContext(read(file+'.js'),ctx,{filename:file});
  }
  return ctx;
}
const gl=renderer('renderer'),gpu=renderer('render-shared');

test('Objets · même catalogue sur la page et en CommonJS',()=>{
  assert.equal(objects.version,require('../WORLD.lock.json').version);
  assert.equal(JSON.stringify(gl.FerroObjects.index),JSON.stringify(objects.index));
  assert.deepEqual(objects.index.map(a=>a.id),['object.crate','object.barrel','object.bench','object.pier']);
  assert.ok(Object.isFrozen(objects.index)&&objects.index.every(a=>Object.isFrozen(a)&&Object.isFrozen(a.size)));
});

// Les coins des boîtes locales enferment aussi les cylindres et chanfreins.
// Vérifier l'OBB annoncée dans son repère et les bornes mondiales point par point.
function inside(m,{bounds,collision:{center,size,yaw}}){
  const [rx,ry,rz]=m.r;
  assert.equal(rz,0);
  const c=Math.cos(ry),s=Math.sin(ry),u=Math.cos(rx),v=Math.sin(rx);
  for(const dx of [-.5,.5])for(const dy of [-.5,.5])for(const dz of [-.5,.5]){
    const x=dx*m.s[0],y=dy*m.s[1],z=dz*m.s[2];
    const p=[m.p[0]+x*c+(z*u+y*v)*s,m.p[1]+y*u-z*v,m.p[2]-x*s+(z*u+y*v)*c];
    const [a,b,d]=p.map((val,i)=>val-center[i]);
    const q=[a*Math.cos(yaw)-d*Math.sin(yaw),b,a*Math.sin(yaw)+d*Math.cos(yaw)];
    for(let i=0;i<3;i++){
      assert.ok(p[i]>=bounds.min[i]-1e-8&&p[i]<=bounds.max[i]+1e-8);
      assert.ok(Math.abs(q[i])<=size[i]/2+1e-8);
    }
  }
}

for(const entry of objects.index)test('Objets · '+entry.id+' · variantes, matières, emprise et budgets',()=>{
  const {id}=entry;
  assert.equal(entry.levels,2);
  for(const [seed,yaw,scale] of [[0,0,[1,1,1]],[183,-1.23,[1,.5,1.05]],[0xffffffff,Math.PI/2,[1.25,1.4,.8]]]){
    const size=entry.size.map((q,i)=>q*scale[i]);
    const options={seed,yaw,size,origin:[2,-.75,7.6]};
    const model=lod=>objects.generate(id,{...options,lod},gl.FRender);
    const near=model(0),far=model(1);
    assert.deepEqual(near.collision,far.collision);
    assert.deepEqual(near.bounds,far.bounds);
    assert.deepEqual(near.collision.size,size);
    assert.equal(near.collision.yaw,yaw);
    assert.equal(near.collision.shape,'box');
    assert.deepEqual(near.collision.center,[2,-.75+size[1]/2,7.6]);
    assert.deepEqual(near,model(0));
    assert.notDeepEqual(near.meshes,objects.generate(id,{...options,seed:(seed+1)>>>0},gl.FRender).meshes);
    assert.deepEqual(new Set(near.surfaces),new Set(entry.surfaces));
    assert.deepEqual(new Set(near.physics),new Set(entry.physics));
    assert.ok(near.meshes.length>far.meshes.length&&near.meshes.length<=64);
    assert.ok(far.meshes.length<=5&&far.meshes.length>=3);
    for(const obj of [near,far]){
      const opts={...options,lod:obj.lod};
      for(const ctx of [gl,gpu]){
        const generated=ctx.FerroObjects.generate(id,opts);
        assert.equal(JSON.stringify(generated),JSON.stringify(obj));
      }
      const materials=new Set(obj.surfaces.map(k=>gl.FRender.materials[k]));
      for(const mesh of obj.meshes){
        assert.ok(materials.has(mesh.mat)&&mesh.surface==='object'&&mesh.outdoor);
        assert.ok(mesh.s.every(v=>Number.isFinite(v)&&v>0));
        assert.ok(mesh.color.every(v=>v>=0&&v<=1));
        assert.ok(mesh.p.every(Number.isFinite)&&mesh.r.every(Number.isFinite));
        inside(mesh,obj);
      }
    }
  }
});
test('Objets · arguments invalides, palette locale et origine indépendante',()=>{
  const make=(opts,r=gl.FRender)=>objects.generate('object.bench',opts,r);
  assert.throws(()=>objects.generate('object.missing',{},gl.FRender),RangeError);
  for(const opts of [{seed:-1},{seed:2**32},{seed:.5},{lod:2},{lod:-1},{size:[1,0,1]},{size:[1,1,Infinity]},{size:[1,,1]}])
    assert.throws(()=>make(opts),RangeError);
  for(const opts of [{origin:null},{origin:[0,NaN,0]},{origin:[1,2]},{yaw:Infinity}])assert.throws(()=>make(opts),TypeError);
  assert.throws(()=>make({},{materials:{},mesh:gl.FRender.mesh}),/Finition absente/);
  const origin=[0,0,0],palette={...gl.FRender.materials,woodPlanks:0};
  const moved=make({origin},{materials:palette,mesh:gl.FRender.mesh});
  origin[0]+=5;
  assert.equal(moved.origin[0],0);
  assert.ok(moved.meshes.some(m=>m.mat===0));
  assert.deepEqual(moved.size,objects.index.find(x=>x.key==='bench').size);
});
