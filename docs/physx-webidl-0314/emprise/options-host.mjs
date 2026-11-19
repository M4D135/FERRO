// Exécution des expressions de production EMPRISE : contrôle UI -> options draw.
// Ce contrat vérifie le branchement, sans prétendre dessiner une scène ou mesurer un GPU.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root = process.argv[2], expectedVersion=JSON.parse(fs.readFileSync(root+'/FERRO.lock.json','utf8')).version;
const game = fs.readFileSync(root + '/src/game.js', 'utf8'), lignes = game.split('\n');
const controles = { reflections: {}, shadows: {} }, appels = [];
const contexte = vm.createContext({ RADE: {}, $: id => controles[id], graphics: null,
  renderer: { draw: (camera, meshes, effects) => appels.push({ camera, meshes, effects }) },
  models: () => [], sceneLights: () => ({ lights: [], headlight: false }), cam: {}, room: false,
  crowdView: { fx: {} }, ms: 16.7, drawCount: 0, R: {}, Math });
vm.runInContext(fs.readFileSync(root + '/src/weather.js', 'utf8'), contexte);
vm.runInContext(fs.readFileSync(root + '/src/ferro/engine.js', 'utf8'), contexte);
assert.equal(contexte.FERRO.version, expectedVersion); assert.equal(contexte.FERRO.apiVersion, 1);
assert.ok(Object.isFrozen(contexte.FERRO)); assert.equal(typeof contexte.FERRO.createRenderer, 'function');
const defaut = game.match(/graphics=(\{[^;]*?\})/); assert.ok(defaut);
vm.runInContext('graphics=' + defaut[1], contexte);
assert.equal(contexte.graphics.reflections, true); assert.equal(contexte.graphics.shadows, true);
const branchement = lignes.find(l => l.includes("$('reflections').onchange")); assert.ok(branchement);
vm.runInContext(branchement, contexte);
const dessin = lignes.find(l => l.includes('const lighting=sceneLights();') && l.includes('renderer.draw(cam,models(cam)'));
assert.ok(dessin, 'expression de rendu de production trouvée');
const meteo = contexte.RADE.weather.create(); meteo.force('pluie');
for (let i = 0; i < 600; i++) meteo.tick(1 / 120);
contexte.session = { time: 5, mode: 'foot', sim: { state: { flash: 0, damage: 0 } },
  player: { x: 0, y: 0, z: 0 }, urban: { fires: [] }, weather: meteo };
for (const reflections of [true, false, true]) {
  controles.reflections.onchange({ target: { checked: reflections } });
  for (const shadows of [false, true]) {
    controles.shadows.onchange({ target: { checked: shadows } });
    for (const room of [false, true]) {
      contexte.room = room; vm.runInContext(dessin.replace('const lighting=', 'var lighting='), contexte);
      const fx = appels.at(-1).effects;
      assert.equal(fx.reflections, reflections); assert.equal(fx.shadows, shadows);
      assert.equal(fx.msaa, true, 'MSAA demeure explicitement demandé par le jeu');
      assert.deepEqual(Array.from(fx.weather), room ? [0, .22, 0, 0]
        : [meteo.state.wet, meteo.state.cloud, meteo.state.storm, meteo.state.flash]);
      assert.deepEqual(Array.from(fx.cloudOffset), [meteo.state.cloudX, meteo.state.cloudZ]);
      if (!room) assert.ok(fx.weather[0] > 0, 'le mouillage de la météo réelle atteint le renderer');
    }
  }
}
assert.equal(appels.length, 12);
console.log('PASS EMPRISE : 12 combinaisons des vrais handlers/options draw, reflets activés/coupés, ombres, pluie extérieure/abri, dérive nuageuse, MSAA conservé ; API FERRO/version1. Aucun rendu GPU simulé ou revendiqué.');
