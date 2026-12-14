// FERRO 0.3.74 : éclair localisé, transmis par weather.foudre = [x, y, z, éclat].
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const lire = f => readFileSync(new URL('../../src/ferro/' + f, import.meta.url), 'utf8');
test('the host bolt is normalised, bounded, and absent by default', () => {
  const ctx = vm.createContext({ performance, console }); vm.runInContext(lire('render-shared.js'), ctx);
  const meteo = ctx.FRender.shared.bitumeWeather;
  const env = { skyTop: [.1, .1, .1], skyBottom: [.2, .2, .2], fog: [.1, .1, .1], sunColor: [1, 1, 1], ambient: [.2, .2, .2], fogDensity: .001, wind: 0 };
  assert.deepEqual([...meteo(env, { pluie: 1 }, 0).bolt], [0, 1, 0, 0]);
  const b = meteo(env, { pluie: 1, foudre: [300, 150, -400, 2.5] }, 0).bolt;
  assert.ok(Math.abs(Math.hypot(b[0], b[1], b[2]) - 1) < 1e-6 && b[3] === 2.5);
  assert.equal(meteo(env, { foudre: [1, 0, 0, 99] }, 0).bolt[3], 4);
  assert.equal(meteo(env, { foudre: [NaN, NaN, NaN, 2] }, 0).bolt[3], 0);
  const sortie = meteo(env, { foudre: [1, 0, 0, 2] }, 0); assert.equal(meteo(env, { pluie: 1 }, 0, sortie).bolt[3], 0, 'éteint à l’image suivante');
});
test('a storm darkens the sky, the haze and the ambient, and changes nothing when absent', () => {
  const ctx = vm.createContext({ performance, console }); vm.runInContext(lire('render-shared.js'), ctx);
  const meteo = ctx.FRender.shared.bitumeWeather, env = { skyTop: [.3, .3, .3], skyBottom: [.6, .6, .6], fog: [.5, .5, .5], sunColor: [1, 1, 1], ambient: [.4, .4, .4], fogDensity: .001, wind: 0 };
  const calme = meteo(env, { pluie: 1, nuage: 1 }, 0), nul = meteo(env, { pluie: 1, nuage: 1, orage: 0 }, 0), noir = meteo(env, { pluie: 1, nuage: 1, orage: 1 }, 0);
  for (const k of ['skyTop', 'skyBottom', 'fog', 'ambient']) { assert.deepEqual([...calme[k]], [...nul[k]]); assert.ok(noir[k][0] < calme[k][0] * .75 && noir[k][0] > calme[k][0] * .3, k); }
});
test('sky, fog, wet road, paint and direct light share one bolt', () => {
  const src = lire('renderer.js');
  assert.equal(src.split('${BOLT_GLSL}').length - 1, 2, 'monde et ciel');
  for (const s of ['sky+=boltGlow(reflected)', 'coatSky+=boltGlow(reflected)', 'horizon+=boltGlow(mirror)', 'boltGlow(-view)', 'color+=boltGlow(ray)', 'dot(n,uBolt.xyz)']) assert.ok(src.includes(s), s);
  assert.equal(lire('webgpu-renderer.js').split('uBolt:weather.bolt').length - 1, 2);
});
