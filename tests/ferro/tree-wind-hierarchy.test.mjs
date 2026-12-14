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
    assert.ok(rendererSrc.includes('material>25.5&&material<27.5 ? treeReach : 0') && rendererSrc.includes('treeReach=.95') && rendererSrc.includes('const GALE_REACH=9;'), 'sunLotPlan must reserve the gale margin for 26..27');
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

  // Miroir du grand vent (0.3.73), extrait du source : le shader et le calcul ne peuvent pas diverger en silence.
  test('3. Gale: rigid trunk, streaming limbs, travelling gusts and GALE_REACH bound', () => {
    const corps = rendererSrc.match(/if\(uWindGale\.z>0\.\)\{\n\s+float gale=uWindGale\.z\*\(\.45\+\.55\*uWindGale\.z\),surge=galeGust\(phasePosition\);[\s\S]*?\n      \}/);
    assert.ok(corps, 'bloc du grand vent présent dans renderer.js');
    const gust = (x, z, t, [dx, dz]) => { const al = x * dx + z * dz, ac = -x * dz + z * dx;
      return Math.max(0, Math.min(1, .5 + .34 * Math.sin(al * .052 - t * .95 + 1.4 * Math.sin(ac * .031 + t * .11)) + .22 * Math.sin(al * .121 - t * 2.1 + ac * .067))); };
    for (const c of ['al*.052-t*.95', '.121-t*2.1']) assert.ok(rendererSrc.includes(c.replaceAll('al', 'along').replaceAll('-t*', '-time*')), c);
    const gale = (a, s, anchor, t, dir, force0, feuille = true) => {
      const force = force0 * (.45 + .55 * force0), [px, , pz] = anchor, surge = gust(px, pz, t, dir);
      const rise = Math.max(0, Math.min(22, (a[1] + .5) * Math.abs(s[1]))), rx = a[0] * Math.abs(s[0]), rz = a[2] * Math.abs(s[2]);
      const limb = Math.max(0, Math.min(6, Math.hypot(rx, rz) - .45)) * Math.min(rise * .35, 1) * force, tip = Math.max(rise - 7, 0) * force;
      const beat = t * 1.95 + rx * .61 - rz * .47 + px * 1.31 + pz * .89 + rise * .17;
      const shake = .6 * Math.sin(t * 5.1 + beat * 1.7) + .4 * Math.sin(t * 8.3 + beat * 2.9);
      const push = .08 + .92 * surge * surge + .20 * Math.sin(t * 2.4 + px * .61 + pz * .47);
      const k = limb * (.40 * push + .13 * shake) + tip * (.15 * push + .02 * shake);
      const flap = feuille ? Math.sin(t * 13 + rx * 3.1 + a[1] * s[1] * 2.3 - rz * 2.7 + px) * force * .11 * Math.min(rise * .35, 1) : 0;
      return [dir[0] * k - dir[1] * limb * .09 * shake + flap, limb * (.14 * shake - .10 * push) - k * k * .045 + flap * .7, dir[1] * k + dir[0] * limb * .09 * shake - flap * .8];
    };
    const dir = [Math.cos(.3), Math.sin(.3)], echelle = [12, 22, 12];
    let max = 0, fut = 0, calme = Infinity, rafale = -Infinity;
    for (let t = 0; t < 40; t += .37) for (const p of [[.5, .5, .5], [-.5, .5, .3], [0, .5, 0], [.4, 0, -.4]]) {
      const ancre = [t * 13.7, 0, -t * 4.1], d = gale(p, echelle, ancre, t, dir, 1), w = computeWindDisplacement(p, echelle, 27, [2, t], 1, ancre);
      max = Math.max(max, Math.hypot(d[0] + w[0], d[1] + w[1], d[2] + w[2]));
      const long = d[0] * dir[0] + d[2] * dir[1]; if (p[0] === .4) { calme = Math.min(calme, long); rafale = Math.max(rafale, long); }
      // Gros tronc : 45 cm de rayon, jusqu'à 7 m de haut, strictement immobile (David, 14/12).
      for (const y of [-.4, -.3, -.19]) fut = Math.max(fut, Math.hypot(...gale([.03, y, .02], echelle, ancre, t, dir, 1, false)));
    }
    assert.ok(max < 9, `déplacement total ${max.toFixed(2)} m sous la marge des ombres`);
    assert.equal(fut, 0, 'le gros du tronc ne bouge pas');
    assert.ok(rafale > 2 && rafale - calme > 2, `les branches se voient : ${calme.toFixed(2)} à ${rafale.toFixed(2)} m`);
    // Un arbre modelé en mètres (échelle 1, pied à y = 0) se couche comme le même arbre unitaire.
    for (const t of [.4, 2.2, 7.9]) { const u = gale([.25, .5, 0], [8, 18, 8], [3, 0, 4], t, dir, 1, false), m = gale([2, 17.5, 0], [1, 1, 1], [3, 0, 4], t, dir, 1, false); for (let k = 0; k < 3; k++) assert.ok(Math.abs(u[k] - m[k]) < 1e-9); }
    assert.ok(Math.hypot(...gale([.3, -.5, .2], echelle, [5, 0, 9], 3, dir, 1)) === 0, 'le pied ne bouge pas');
    assert.ok(Math.hypot(...gale([.3, .5, .2], echelle, [5, 0, 9], 3, dir, 0)) === 0, 'force nulle : image inchangée');
    // Le front se déplace dans le sens du vent à 18 m/s : même rafale 18,27 m plus loin une seconde après (front principal).
    const onde = (x, t) => Math.sin(x * .052 - t * .95); assert.ok(Math.abs(onde(0, 0) - onde(.95 / .052, 1)) < 1e-9);
  });

  test('4. Weather frame: gale direction is normalized, bounded and optional', () => {
    const ctx = vm.createContext({}); vm.runInContext(renderSharedSrc, ctx);
    const S = ctx.FRender.shared; assert.ok(S && S.bitumeWeather, 'bitumeWeather partagé');
    assert.deepEqual([...S.bitumeWeather(null, { pluie: 0 }, 3).gale], [0, 0, 0, 0]);
    const g = S.bitumeWeather(null, { grandVent: [3, 4, 7] }, 3).gale; assert.ok(Math.abs(g[0] - .6) < 1e-6 && Math.abs(g[1] - .8) < 1e-6 && g[2] === 1);
    const a = S.bitumeWeather(null, { ventX: 30, ventZ: 5, deriveX: 100, deriveZ: 10 }, 50).cloudOffset, b = S.bitumeWeather(null, { ventX: 5, ventZ: 0, deriveX: 100, deriveZ: 10 }, 50).cloudOffset;
    assert.deepEqual([...a], [...b], 'la dérive, pas la vitesse instantanée, place les nuages');
  });
});
