import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const context=vm.createContext({});
vm.runInContext(readFileSync(new URL('../../src/ferro/webgpu-shaders.js',import.meta.url),'utf8'),context);
const {world,exterior,landscape,sky,cloudscape}=context.FRenderWebGPUShaders.programs;

test('Natural light shares its object and terrain bindings with the world pass',()=>{
 for(const shader of [exterior,landscape]){
  assert.deepEqual(shader.uniforms,world.uniforms);
  assert.deepEqual(shader.textures,world.textures);
  assert.equal(shader.vertex,world.vertex);
  assert.equal(shader.output,'linear');
  assert.match(shader.fragment,/textureSampleGrad/);
  assert.doesNotMatch(shader.fragment,/\bdiscard\b/);
  assert.match(shader.fragmentMasked,/\bdiscard\b/);
 }
});

test('Outdoor passes keep the two full-detail microstructure families disjoint',()=>{
 assert.match(landscape.fragment,/gritF/);
 assert.doesNotMatch(exterior.fragment,/gritF/);
 assert.match(exterior.fragment,/poreField/);
 assert.match(exterior.fragment,/threadF/);
 assert.doesNotMatch(landscape.fragment,/poreField|threadF/);
 assert.match(world.fragment,/poreField/);
 assert.match(world.fragment,/gritF/);
});

test('The outdoor sky is linear and shares the original weather uniforms',()=>{
 assert.deepEqual(cloudscape.uniforms,sky.uniforms);
 assert.deepEqual(cloudscape.textures,sky.textures);
 assert.equal(cloudscape.output,'linear');
 assert.match(cloudscape.fragment,/condensate/);
 assert.notEqual(cloudscape.vertex,sky.vertex);
});

test('Les deux ciels partagent les mêmes coins de bruit, sans sinus dans les nuages',()=>{
 const field=({fragment})=>{
  const begin=fragment.indexOf('fn cloudCorner('),end=fragment.indexOf('fn cloud(');
  assert.ok(begin>=0&&end>begin);
  const code=fragment.slice(begin,end);
  assert.match(code,/cloudCorner\(\w+: vec2<i32>\)/);
  assert.match(code,/floor\(/);
  assert.equal(code.match(/\bcloudCorner\(/g).length,5);
  assert.doesNotMatch(code,/\b(?:sin|hash)\(/);
  return code;
 };
 assert.equal(field(sky),field(cloudscape));
});
