// Actual native-renderer command and data contracts. WGSL is not executed by
// the instrumented device; this complements, not replaces, browser validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {gpuFixture} from './current-render-fixtures.mjs';

const camera = {pos: [0, 1.6, 0], yaw: 0, pitch: 0, fov: 60, near: .15, far: 180, chunked: true};
const flags = {time: 1, adaptive: false, shadows: false, torch: false, msaa: false, bloom: true, reflections: false};
const f32 = Math.fround;
const bindingBuffer = draw => draw.groups[0].descriptor.entries.find(entry => entry.binding === 0).resource.buffer;
const samples = (draw, view) => draw.groups[0].descriptor.entries.some(entry => entry.resource === view);
const target = pass => pass.descriptor.colorAttachments[0].view;

test('WebGPU: submitted bloom passes form the complete resolution chain and retain independent uniform data', async () => {
  const f = await gpuFixture({reflections: false});
  try {
    f.renderer.setWorld([], [], null); f.reset(); f.renderer.draw(camera, [], flags);
    const passes = f.submissions.at(-1).filter(pass => pass.descriptor.label?.startsWith('FERRO bloom') || pass.descriptor.label === 'FERRO present');
    assert.deepEqual(passes.map(pass => pass.descriptor.label), [
      'FERRO bloom prefilter', 'FERRO bloom down 1', 'FERRO bloom down 2', 'FERRO bloom down 3',
      'FERRO bloom up 3', 'FERRO bloom up 2', 'FERRO bloom up 1', 'FERRO present']);
    assert.deepEqual(passes.slice(0, 4).map(pass => {
      const {width, height} = target(pass).texture.descriptor.size; return [width, height];
    }), [[160, 90], [80, 45], [40, 23], [20, 12]]);
    for (let i = 1; i < 4; i++) {
      assert(samples(passes[i].draws[0], target(passes[i - 1])), 'downsample reads the immediately preceding level');
      assert.equal(passes[i].descriptor.colorAttachments[0].loadOp, 'clear');
    }
    for (let i = 4; i < 7; i++) {
      const previous = i === 4 ? passes[3] : passes[i - 1];
      assert(samples(passes[i].draws[0], target(previous)), 'upsample reads the coarser chain it just accumulated');
      assert.equal(target(passes[i]), target(passes[6 - i]));
      assert.equal(passes[i].descriptor.colorAttachments[0].loadOp, 'load');
      const blend = passes[i].draws[0].pipeline.descriptor.fragment.targets[0].blend;
      assert.deepEqual(JSON.parse(JSON.stringify(blend)), {color: {srcFactor: 'one', dstFactor: 'one', operation: 'add'}, alpha: {srcFactor: 'zero', dstFactor: 'one', operation: 'add'}});
    }
    assert.equal(target(passes[7]).canvas, true);
    assert(samples(passes[7].draws[0], target(passes[6])));
    // Values are captured at queue.submit, not during command encoding.
    assert.deepEqual(passes.map(pass => f.uniform(pass.draws[0], 'uPass')), [0, 1, 1, 1, 2, 2, 2, 3]);
    assert.equal(new Set(passes.map(pass => bindingBuffer(pass.draws[0]))).size, passes.length);
    assert.deepEqual(f.uniform(passes[3].draws[0], 'uTexel'), [f32(1 / 40), f32(1 / 23)]);
    assert.deepEqual(f.uniform(passes[4].draws[0], 'uTexel'), [f32(1 / 20), f32(1 / 12)]);

    f.reset(); f.renderer.draw(camera, [], {...flags, bloom: false});
    const noBloom = f.submissions.at(-1).filter(pass => pass.descriptor.label?.startsWith('FERRO bloom') || pass.descriptor.label === 'FERRO present');
    assert.deepEqual(noBloom.map(pass => pass.descriptor.label), ['FERRO present']);
    assert.equal(f.uniform(noBloom[0].draws[0], 'uPass'), 3);
    assert.equal(f.uniform(noBloom[0].draws[0], 'uBloomStrength'), 0);
  } finally { f.renderer.dispose(); }
});

test('WebGPU: unchanged chunks do not upload, edits replace their real instance bytes, duplicates and deltas stay correct', async () => {
  const f = await gpuFixture({reflections: false});
  const wall = {shape: 'box', p: [0, 2, -8], s: [4, 4, 1], mat: 8, color: [.8, .7, .6]};
  const remote = {shape: 'box', p: [512, 2, -8], s: [4, 4, 1], mat: 8, color: [.6, .6, .6]};
  const scene = [wall, remote];
  const instanceWrites = () => f.writes.filter(write => write.buffer.descriptor.label === 'FERRO instances');
  const drawRows = () => {
    f.submissions.length = 0; f.renderer.draw(camera, [], {...flags, bloom: false});
    return f.submissions.at(-1).find(pass => pass.descriptor.label === 'FERRO scene').draws
      .filter(draw => draw.indexed && draw.instanceData).flatMap(draw => {
        const values = Array.from(new Float32Array(draw.instanceData)), rows = [];
        for (let i = 0; i < values.length; i += 16) rows.push(values.slice(i, i + 16));
        return rows;
      });
  };
  try {
    // EMPRISE's actual install() and frame loop retain revisionedMeshes=true.
    f.renderer.setWorld(scene, [], null, {revisionedMeshes: true}); f.reset();
    assert.equal(f.renderer.updateWorld(scene, 1, undefined, {revisionedMeshes: true}), true);
    assert.equal(f.renderer.stats.chunkBuildBytes, 0);
    assert.equal(instanceWrites().length, 0, 'unchanged world emits no native instance upload');

    wall.color = [.08, .07, .06]; wall.renderRevision = 1; f.reset();
    f.renderer.updateWorld(scene, 2, undefined, {revisionedMeshes: true});
    const changed = instanceWrites(); assert.equal(changed.length, 1);
    assert.equal(changed[0].data.byteLength, 64);
    assert.deepEqual(Array.from(new Float32Array(changed[0].data.buffer)).slice(12, 15), wall.color.map(f32));
    assert.deepEqual(drawRows().map(row => row.slice(12, 15)), [wall.color.map(f32)]);

    f.reset(); f.renderer.updateWorld([wall, wall, remote], 3, undefined, {revisionedMeshes: true});
    assert.equal(instanceWrites().reduce((sum, write) => sum + write.data.byteLength, 0), 128);
    const duplicates = drawRows(); assert.equal(duplicates.length, 2);
    assert.deepEqual(duplicates[0], duplicates[1]);

    f.reset(); f.renderer.updateWorld(scene, 4, undefined, {revisionedMeshes: true});
    assert.equal(instanceWrites().reduce((sum, write) => sum + write.data.byteLength, 0), 64);
    assert.equal(drawRows().length, 1);
    f.reset(); f.renderer.updateWorld(scene, 5, undefined, {revisionedMeshes: true});
    assert.equal(instanceWrites().length, 0);

    const replacement = {...wall, color: [.2, .3, .4]}, after = [replacement, remote]; f.reset();
    f.renderer.updateWorld(after, 6, undefined, {revisionedMeshes: true,
      meshDelta: {before: scene, after, full: false, splices: [{start: 0, deleteCount: 1, items: [replacement]}]}});
    assert.equal(f.renderer.stats.meshDeltaApplied, true);
    assert.equal(instanceWrites().reduce((sum, write) => sum + write.data.byteLength, 0), 64);
    assert.deepEqual(drawRows().map(row => row.slice(12, 15)), [replacement.color.map(f32)]);
    const last = instanceWrites().at(-1)?.buffer;
    f.renderer.updateWorld([remote], 7, undefined, {revisionedMeshes: true});
    assert(last?.destroyed, 'removing the changed wall releases its own instance buffer');
    assert.equal(drawRows().length, 0);
  } finally { f.renderer.dispose(); }
  assert.equal(f.contextState.configured, false);
  assert(f.allocated.every(handle => handle.destroyed));
});

test('WebGPU: leaving revisioned mode rebuilds content snapshots once, then detects unversioned edits', async () => {
  const f = await gpuFixture({reflections: false});
  const wall = {shape: 'box', p: [0, 2, -8], s: [4, 4, 1], mat: 8, color: [.8, .7, .6]};
  const remote = {...wall, p: [512, 2, -8], color: wall.color.slice()}, scene = [wall, remote];
  const instanceWrites = () => f.writes.filter(write => write.buffer.descriptor.label === 'FERRO instances');
  try {
    f.renderer.setWorld(scene, [], null, {revisionedMeshes: true}); f.reset();
    f.renderer.updateWorld(scene, 1);
    assert.equal(instanceWrites().reduce((sum, write) => sum + write.data.byteLength, 0), 128,
      'switching modes must establish content snapshots for both chunks');
    f.reset(); f.renderer.updateWorld(scene, 2);
    assert.equal(instanceWrites().length, 0, 'same unversioned content is retained after the transition');
    wall.p[0] = 1.25; wall.color[0] = .19; f.reset();
    f.renderer.updateWorld(scene, 3);
    const changed = instanceWrites(); assert.equal(changed.length, 1);
    const row = new Float32Array(changed[0].data.buffer);
    assert.equal(row[0], f32(1.25)); assert.equal(row[12], f32(.19));
  } finally { f.renderer.dispose(); }
});
