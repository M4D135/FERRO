import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../../src/ferro/webgpu-renderer.js', import.meta.url), 'utf8'), context);
const { writeUniforms, uniformWriter } = context.FRenderWebGPU;

// The standalone writer is used with editable manifests. The persistent writer is used with fixed GPU layouts.
const fields = [
  { name: 'scalar', type: 'float', offset: 0 },
  { name: 'axis', type: 'vec3', offset: 16 },
  { name: 'indices', type: 'ivec2', offset: 32, count: 2, arrayStride: 16 },
  { name: 'flags', type: 'uvec4', offset: 64 },
  { name: 'transform', type: 'mat4', offset: 80 },
];
const states = [
  { scalar: true, axis: new Float32Array([0.25, -8, 3]), indices: [-1, 9.8, 200, -34],
    flags: [4294967295, true, false, NaN], transform: Array.from({ length: 16 }, (_, i) => i + .125) },
  { scalar: false, axis: 2, indices: { 0: -4 }, transform: null },
  {},
];
for (const [label, layout] of [['array', fields], ['object', Object.fromEntries(fields.map(({name,...field}) => [name,field]))]]) {
  test(`persistent ${label} uniform layout remains byte-identical across partial updates`, () => {
    const oracle = new ArrayBuffer(144), data = new ArrayBuffer(144);
    const write = uniformWriter(data, layout);
    for (const state of states) {
      assert.equal(write(state), data);
      writeUniforms(oracle, layout, state);
      assert.deepEqual(new Uint8Array(data), new Uint8Array(oracle));
    }
  });
}
