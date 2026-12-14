import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
const root=fileURLToPath(new URL('../..',import.meta.url));
const read=file=>readFileSync(join(root,file),'utf8');

test('each official host installs the same locked renderer and library',()=>{
 const expected=JSON.parse(read('FERRO.lock.json'));
 const tmp=mkdtempSync(join(tmpdir(),'ferro-profiles-'));
 try{
  for(const name of ['emprise','desert','bitume','metal','point-de-rupture']){
   const host=join(tmp,name);
   execFileSync('python3',[join(root,'tools/install-ferro.py'),name,host]);
   const actual=JSON.parse(readFileSync(join(host,'FERRO.lock.json')));
   assert.equal(actual.game,name);
   assert.equal(actual.version,expected.version);
   assert.deepEqual(actual.modules.map(m=>[m.id,m.sha256]),expected.modules.map(m=>[m.id,m.sha256]));
   for(const m of actual.modules)assert.equal(createHash('sha256').update(readFileSync(join(host,m.path))).digest('hex'),m.sha256,name+' '+m.id);
  }
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
test('surface variants survive float storage and both entries agree',()=>{
 const registries=['renderer','render-shared'].map(file=>{
  const ctx=vm.createContext({});
  vm.runInContext(read('src/ferro/'+file+'.js'),ctx);
  return ctx.FRender.materials;
 });
 assert.equal(JSON.stringify(registries[0]),JSON.stringify(registries[1]));
 const ids=Object.values(registries[0]);
 for(const name of ['coastalGround','linenCanvas','weatheredBrass','faceSkin','bodySkin','rightPalm','leftPalm']){
  const id=registries[0][name];
  assert.ok(Number.isFinite(id));
  assert.equal(Math.fround(id),id);
  assert.notEqual(Math.fround(id),18.0625,'réservé au cadran BITUME');
  assert.equal(ids.filter(i=>i===id).length,1,name);
 }
 const ctx=vm.createContext({});
 vm.runInContext(read('src/ferro/webgpu-shaders.js'),ctx);
 for(const name of ['world','worldPhoto']){
  const prog=ctx.FRenderWebGPUShaders.programs[name];
  assert.ok(prog.uniforms.fields.some(f=>f.name==='uMaterialDetail'));
  for(const key of ['fragment','fragmentMasked'])assert.match(prog[key],/29\.0625/);
 }
});
