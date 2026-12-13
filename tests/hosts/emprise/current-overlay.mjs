// Preserve the intent of the old source-extraction overlay test by calling the
// full renderer. Check packed bytes and actual submitted matrices, not its text.
import test from 'node:test';
import assert from 'node:assert/strict';
import {glFixture, gpuFixture, clippedDepth} from './current-render-fixtures.mjs';

const f32 = Math.fround;
const camera = {pos: [0, 0, 0], yaw: 0, pitch: 0, fov: 60, near: .15, overlayNear: .035, far: 180};
const flags = {time: 1, adaptive: false, shadows: false, torch: false, bloom: false, msaa: false, reflections: false};
const scene = () => ({
  world: {shape: 'box', p: [0, 0, -4], s: [1, 1, 1], mat: 3, color: [.1, .2, .3]},
  weapon: {shape: 'box', p: [0, 0, -.08], s: [.02, .02, .02], mat: 3, color: [.83, .4, .2], overlay: true},
  muzzle: {shape: 'sphere', p: [0, .01, -.09], s: [.02, .02, .02], mat: 3, color: [.9, .8, .2], overlay: true, fx: true, alpha: .6}
});
const glRow = (draws, z) => draws.find(draw => draw.kind === 'instances' && draw.packed[2] === f32(z));

test('GL: the close weapon and flash use their own clipping plane and keep the world projection intact', () => {
  const f = glFixture(), s = scene();
  try {
    f.reset(); f.renderer.draw(camera, [s.world, s.weapon, s.muzzle], flags);
    const world = glRow(f.draws, -4), weapon = glRow(f.draws, -.08), flash = glRow(f.draws, -.09);
    assert(world && weapon && flash, 'all three real packed draws must exist');
    assert(!clippedDepth(world.uniforms.uViewProjection, [0, 0, -.08]));
    for (const draw of [weapon, flash]) {
      assert(clippedDepth(draw.uniforms.uViewProjection, [0, 0, -.08]));
      assert(!clippedDepth(draw.uniforms.uViewProjection, [0, 0, -.02]));
      assert(clippedDepth(draw.uniforms.uViewProjection, [0, 0, -1]));
    }
    assert.deepEqual(weapon.uniforms.uViewProjection, flash.uniforms.uViewProjection);
    assert.deepEqual(world.program.uniforms.uViewProjection, world.uniforms.uViewProjection, 'world matrix is restored after overlay effects');
    assert.deepEqual(weapon.packed.slice(0, 3), s.weapon.p.map(f32));
    assert.deepEqual(weapon.packed.slice(12, 15), s.weapon.color.map(f32));

    // Same objects, changed pose and colour: the next frame must use the new
    // instance bytes, retain its stream handles, and never leak stale instances.
    const bufferCount = f.allocated.filter(handle => handle.kind === 'buffer').length;
    s.weapon.p[0] = .025; s.weapon.color[0] = .24; s.muzzle.p[1] = .04;
    f.reset(); f.renderer.draw(camera, [s.world, s.weapon, s.muzzle], {...flags, time: 2});
    const moved = glRow(f.draws, -.08), movedFlash = glRow(f.draws, -.09);
    assert.equal(moved.instanceBuffer, weapon.instanceBuffer);
    assert.equal(movedFlash.instanceBuffer, flash.instanceBuffer);
    assert.equal(moved.packed[0], f32(.025)); assert.equal(moved.packed[12], f32(.24));
    assert.equal(movedFlash.packed[1], f32(.04));
    assert.equal(f.allocated.filter(handle => handle.kind === 'buffer').length, bufferCount);
    f.reset(); f.renderer.draw(camera, [s.world], {...flags, time: 3});
    assert.deepEqual(f.draws.filter(draw => draw.instances).map(draw => draw.packed[2]), [f32(-4)]);
  } finally { f.renderer.dispose(); }
});

test('GL: an absent overlayNear retains world clipping, including the real effects pass', () => {
  const f = glFixture(), s = scene();
  try {
    f.reset(); f.renderer.draw({...camera, overlayNear: undefined}, [s.world, s.weapon, s.muzzle], flags);
    const world = glRow(f.draws, -4), weapon = glRow(f.draws, -.08), flash = glRow(f.draws, -.09);
    assert(world && weapon && flash);
    assert.deepEqual(weapon.uniforms.uViewProjection, world.uniforms.uViewProjection);
    assert.deepEqual(flash.uniforms.uViewProjection, world.uniforms.uViewProjection);
    assert(!clippedDepth(weapon.uniforms.uViewProjection, [0, 0, -.08]));
  } finally { f.renderer.dispose(); }
});

test('WebGPU: actual overlay uploads update and the close pass preserves the SSR world depth', async () => {
  const f = await gpuFixture({msaa: 4}), s = scene();
  try {
    f.renderer.setWorld([], [], null); f.reset();
    f.renderer.draw(camera, [s.world, s.weapon, s.muzzle], {...flags, msaa: true, bloom: true, reflections: true});
    const frame = f.submissions.at(-1), world = frame.find(pass => pass.descriptor.label === 'FERRO scene');
    const close = frame.find(pass => pass.descriptor.label === 'FERRO close weapon');
    const reflections = frame.find(pass => pass.descriptor.label === 'FERRO screen space reflections');
    const resolve = frame.find(pass => pass.descriptor.label === 'FERRO SSR depth resolve');
    assert(world && close && reflections && resolve);
    assert.notEqual(world.descriptor.depthStencilAttachment.view, close.descriptor.depthStencilAttachment.view);
    assert(frame.indexOf(world) < frame.indexOf(resolve) && frame.indexOf(resolve) < frame.indexOf(close));
    assert(resolve.draws[0].groups[0].descriptor.entries.some(entry => entry.resource === world.descriptor.depthStencilAttachment.view));
    const reflectionInputs = reflections.draws[0].groups[0].descriptor.entries.map(entry => entry.resource);
    assert(reflectionInputs.includes(resolve.descriptor.depthStencilAttachment.view), 'SSR reads the resolved world depth');
    assert(reflectionInputs.includes(world.descriptor.colorAttachments[0].resolveTarget), 'SSR reads colour saved before the weapon');
    assert.notEqual(world.descriptor.colorAttachments[0].resolveTarget, close.descriptor.colorAttachments[0].resolveTarget);
    const worldDraw = world.draws.find(draw => draw.indexed && new Float32Array(draw.instanceData)[2] === f32(-4));
    const closeDraw = close.draws.find(draw => draw.indexed && new Float32Array(draw.instanceData)[2] === f32(-.08));
    assert(worldDraw && closeDraw);
    assert(!clippedDepth(f.uniform(worldDraw, 'uViewProjection', 'world'), [0, 0, -.08]));
    assert(clippedDepth(f.uniform(closeDraw, 'uViewProjection', 'world'), [0, 0, -.08]));
    assert(!clippedDepth(f.uniform(closeDraw, 'uViewProjection', 'world'), [0, 0, -.02]));
    const closeDepth = close.descriptor.depthStencilAttachment.view;
    assert(!reflections.draws[0].groups[0].descriptor.entries.some(entry => entry.resource === closeDepth), 'SSR must not sample the close weapon depth');
    const before = closeDraw.vertices[1].buffer;
    s.weapon.p[0] = .03; s.weapon.color[0] = .17;
    f.reset(); f.renderer.draw(camera, [s.world, s.weapon], {...flags, time: 2, msaa: true, bloom: true, reflections: true});
    const nextClose = f.submissions.at(-1).find(pass => pass.descriptor.label === 'FERRO close weapon');
    const updated = nextClose.draws.find(draw => draw.indexed && new Float32Array(draw.instanceData)[2] === f32(-.08));
    assert.equal(updated.vertices[1].buffer, before);
    const row = new Float32Array(updated.instanceData);
    assert.equal(row[0], f32(.03)); assert.equal(row[12], f32(.17));
    f.reset(); f.renderer.draw(camera, [s.world], {...flags, time: 3, msaa: true, bloom: true, reflections: true});
    assert(!f.submissions.at(-1).some(pass => pass.descriptor.label === 'FERRO close weapon'));
  } finally { f.renderer.dispose(); }
  assert.equal(f.contextState.configured, false);
  assert(f.allocated.every(handle => handle.destroyed));
});
