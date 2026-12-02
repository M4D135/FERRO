import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(__dirname, '../../src/ferro');

const rendererSrc = readFileSync(resolve(srcDir, 'renderer.js'), 'utf8');
const renderSharedSrc = readFileSync(resolve(srcDir, 'render-shared.js'), 'utf8');
const webgpuShadersSrc = readFileSync(resolve(srcDir, 'webgpu-shaders.js'), 'utf8');

function computeWindDisplacement(aPosition, iScale, iPositionW, uWindTime, uWindStrength, anchor, windResponsive = false, windPosition = [0, 0, 0]) {
  const [ax, ay, az] = aPosition;
  const [sx, sy] = iScale;
  const [ux, uy] = uWindTime;
  const [anchorX, , anchorZ] = anchor;
  const [windPosX, , windPosZ] = windPosition;

  const root = Math.max(0, Math.min(1, ay + 0.5));
  const reach = Math.max(0, Math.min(1, Math.hypot(ax, az) * 2.0));
  const phasePositionX = windResponsive ? windPosX : anchorX;
  const phasePositionY = windResponsive ? windPosZ : anchorZ;
  const windAmp = Math.max(0, Math.min(2, ux)) * uWindStrength;
  const phase = uy * 0.85 + phasePositionX * 0.37 + phasePositionY * 0.21;
  const trunk = root * root * windAmp * 0.062 * Math.max(0.25, Math.min(4, Math.abs(sy)));
  const branchPhase = uy * 1.95 + (ax * 3.7 - az * 2.9) + phasePositionX * 1.31 + phasePositionY * 0.89 + root * 2.1;
  const branch = root * reach * (0.35 + 0.65 * reach) * windAmp * 0.038 * Math.max(0.25, Math.min(3.5, Math.min(Math.abs(sx), Math.abs(sy))));

  let dx = Math.sin(phase) * trunk + Math.sin(branchPhase) * branch * 0.82;
  let dy = Math.sin(branchPhase * 1.15 + 0.6) * branch * 0.30;
  let dz = Math.cos(phase * 0.73) * trunk * 0.65 - Math.cos(branchPhase * 0.83) * branch * 0.58;

  if (iPositionW > 26.5) {
    const flutter = Math.sin(uy * 5.2 + anchorX * 1.9 + anchorZ * 0.43 + (ax * 9.1 + ay * 6.4 - az * 7.7))
      * root * (0.25 + 0.75 * reach) * windAmp * 0.013 * Math.min(Math.abs(sy), 2.2);
    dx += flutter;
    dz -= flutter * 0.6;
    dy += flutter * 0.25;
  }
  return [dx + 0, dy + 0, dz + 0];
}

describe('FERRO 0.3.52 Tree Wind Hierarchy Tests', () => {
  test('1. Source Code Verification: Range 25.5..27.5 and Culling Guards', () => {
    assert.ok(rendererSrc.includes('iPosition.w>25.5&&iPosition.w<27.5'), 'renderer.js must animate materials 26 and 27');
    assert.ok(rendererSrc.includes('material>25.5&&material<27.5 ? .95 : 0'), 'sunLotPlan must reserve .95 m wind margin for 26..27');
    assert.ok(renderSharedSrc.includes('25.5&&') && renderSharedSrc.includes('<27.5'), 'render-shared.js culling guards must cover 26..27');
    const ctx = { globalThis: {} };
    vm.runInNewContext(webgpuShadersSrc, ctx);
    const shaders = ctx.globalThis.FRenderWebGPUShaders;
    for (const prog of ['world', 'worldPhoto', 'depth']) {
      assert.ok(shaders.programs[prog].vertex.includes('25.5') && shaders.programs[prog].vertex.includes('27.5'),
        `${prog} WGSL vertex shader must animate 26..27`);
    }
    for (const c of ['.062', '.038', '.013', '1.95', '5.2']) {
      assert.ok(rendererSrc.includes(c), `renderer.js must contain hierarchical wind constant ${c}`);
    }
  });

  test('2. Hierarchical Displacement, Bare Winter Branches and Shadow Bound', () => {
    const anchor = [14.2, 0, -23.7];
    const scale = [9, 11, 9];

    // Base anchored at y = -0.5
    assert.deepEqual(computeWindDisplacement([0.2, -0.5, -0.1], scale, 26, [1.5, 2.3], 1, anchor), [0, 0, 0]);
    assert.deepEqual(computeWindDisplacement([0.2, -0.5, -0.1], scale, 27, [1.5, 2.3], 1, anchor), [0, 0, 0]);

    // Bare winter branches (mat 26) move and exceed trunk axis at same height
    const dBranchA = computeWindDisplacement([0.38, 0.25, 0.22], scale, 26, [1.2, 1.0], 1, anchor);
    const dBranchB = computeWindDisplacement([0.38, 0.25, 0.22], scale, 26, [1.2, 2.1], 1, anchor);
    const dTrunk = computeWindDisplacement([0, 0.25, 0], scale, 26, [1.2, 1.0], 1, anchor);
    assert.ok(Math.hypot(...dBranchA) > Math.hypot(...dTrunk), 'outer branch moves more than trunk axis');
    assert.notDeepEqual(dBranchA, dBranchB, 'bare winter branches animate over time');

    // Attachment coherence between mat 26 and mat 27, and 0.95 m shadow bound across full cube
    const steps = [-0.5, -0.25, 0, 0.25, 0.5];
    for (const ax of steps) for (const ay of steps) for (const az of steps) {
      for (const uy of [0.4, 1.7, 3.1, 4.8]) {
        const d26 = computeWindDisplacement([ax, ay, az], [12, 14, 12], 26, [2.0, uy], 1.0, anchor);
        const d27 = computeWindDisplacement([ax, ay, az], [12, 14, 12], 27, [2.0, uy], 1.0, anchor);
        const diff = Math.hypot(d27[0] - d26[0], d27[1] - d26[1], d27[2] - d26[2]);
        assert.ok(diff < 0.08, `leaf-to-branch flutter offset ${diff} must stay under 0.08 m`);
        assert.ok(Math.hypot(...d26) < 0.95, `bark displacement ${Math.hypot(...d26)} must stay under 0.95 m`);
        assert.ok(Math.hypot(...d27) < 0.95, `foliage displacement ${Math.hypot(...d27)} must stay under 0.95 m`);
      }
    }
  });
});
