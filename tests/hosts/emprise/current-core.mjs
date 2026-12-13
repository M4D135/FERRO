// Complement to the untouched, pinned host tests. Use EMPRISE's real build order
// and the installed modules; this is a Node integration check, not a city/GPU run.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const manifest = JSON.parse(read('BUILD-CONTRACT.json'));
const lock = JSON.parse(read('FERRO.lock.json'));
const context = vm.createContext({console, performance});
for (const path of manifest.modulePaths) {
  vm.runInContext(read(path), context, {filename: path});
}
const engine = context.FERRO;
assert.equal(engine.version, lock.version, 'the host build loads the installed version');
assert.equal(engine.apiVersion, manifest.apiVersion);
for (const capability of ['render', 'backends', 'physics', 'physx', 'physicsGeometry', 'geometry',
  'vehicleDynamics', 'navigation', 'crowd', 'crowdWebGPU', 'materials', 'destruction',
  'input', 'audio', 'motion', 'effects', 'recipes', 'math']) {
  assert.equal(engine.capabilities()[capability], true, capability);
}
assert.equal(engine.geometry, context.BITUME.carene, 'EMPRISE keeps its geometry adapter');
assert.equal(engine.navigation, context.PDR.nav, 'EMPRISE keeps its navigation adapter');
const recipe = engine.recipes.demo();
const compiled = engine.compileRecipe(recipe);
assert(compiled.meshes.length > 0);
assert.equal(JSON.stringify(engine.compileRecipe(recipe)), JSON.stringify(compiled));

// Test the public geometry-aware world used by host adapters: a capsule cannot
// cross a wall, then a moving body survives a snapshot/reload with the same hash.
const options = {bounds: {minX: -20, maxX: 20, minZ: -20, maxZ: 20},
  capacity: 16, maxStatics: 16, maxContacts: 128, ground: 0};
const wall = {minX: 3, minY: 0, minZ: -3, maxX: 3.2, maxY: 4, maxZ: 3};
const world = engine.createPhysics(options);
world.setStatics([wall], []);
const sweep = world.sweepCapsule([0, 0, 0], [10, 0, 0], {radius: .28, height: 1.8});
assert(sweep.hit && sweep.fraction < .3);
const body = world.addBody({size: [.4, .4, .4], pos: [0, 3, 0], mass: 2, vel: [1, 0, 0]});
for (let i = 0; i < 30; i++) world.step(1 / 60);
const restored = engine.createPhysics(options);
restored.setStatics([wall], []);
restored.restore(world.snapshot());
for (let i = 0; i < 60; i++) {
  world.step(1 / 60); restored.step(1 / 60);
  assert.equal(world.hash(), restored.hash());
}
assert(world.body(body));
console.log(JSON.stringify({version: engine.version, hostManifestVersion: manifest.hostEngineVersion,
  installedModules: lock.modules.length, loadedCoreModules: manifest.modulePaths.length,
  deterministicRecipe: true, capsuleCollision: true, restoredPhysicsFrames: 60,
  scope: 'EMPRISE build order and real installed APIs; no complete city or GPU claim'}, null, 2));
