// LOT 0.1 de FERRO 0.4 : les effets translucides. Avant 0.3.37, les deux modifications de FX_VERT avaient perdu leur
// cible dans VERT et FX_VERT restait VERT en silence (anneaux non déformés, grain non borné sur les grands effets).
// Ces essais lisent les sources ; l'exécution des nuanceurs sur un GPU est qualifiée par tests/ferro/fx-webgpu.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');

function shaders() {
  const source = read('src/ferro/renderer.js').replace('globalThis.FRender={create,',
    'globalThis.__ferroShaders={VERT,FX_VERT,FX_FRAG};globalThis.FRender={create,');
  const context = {window: {}, console};
  context.globalThis = context;
  vm.runInNewContext(source, context, {filename: 'renderer.js'});
  return {...context.__ferroShaders, shared: context.FRender.shared};
}

function manifest() {
  const text = read('src/ferro/webgpu-shaders.js').split('globalThis.FRenderWebGPUShaders=', 2)[1];
  return JSON.parse(text.slice(0, text.lastIndexOf(';')));
}

test('FX_VERT (WebGL2) porte les anneaux, le grain borné et le poids de brouillard', () => {
  const {VERT, FX_VERT, FX_FRAG} = shaders();
  assert.notEqual(FX_VERT, VERT, 'FX_VERT must differ from VERT');
  assert.match(FX_VERT, /if\(iPosition\.w>=20\.\)\{/);
  assert.match(FX_VERT, /vWorld=rotation\*\(particlePosition\*iScale\.xyz\)\+iPosition\.xyz;/);
  assert.match(FX_VERT, /vSurface=\(vObject>\.5\?localPosition:vWorld\)\*min\(1\.,2\.6\/max\(/);
  assert.match(FX_VERT, /flat out float vFogWeight;/);
  assert.match(FX_VERT, /vFogWeight=1\.-mod\(floor\(iRotation\.w\/128\.\),256\.\)\/255\.;/);
  assert.doesNotMatch(VERT, /particlePosition|vFogWeight/, 'the world vertex shader is unchanged');
  assert.match(FX_FRAG, /flat in float vFogWeight;/);
  assert.match(FX_FRAG, /\)\)\)\*vFogWeight;/);
});

test('fx.wgsl natif est la source embarquée du programme WebGPU des effets', () => {
  const code = read('src/ferro/wgsl/fx.wgsl'), fx = manifest().programs.fx;
  assert.equal(fx.source, 'native');
  assert.equal(fx.vertex, code, 'webgpu-shaders.js embeds the current fx.wgsl (python3 tools/webgpu-shaders.py --only fx)');
  assert.equal(fx.fragment, code);
  assert.equal(fx.sourceSha256, createHash('sha256').update(code).digest('hex'));
  assert.deepEqual([fx.vertexEntryPoint, fx.fragmentEntryPoint], ['vs', 'fs']);
  // Ring, grain bound, per-instance fog, bulged implicit normal and the lit flag.
  assert.match(code, /if \(code >= 20\.\) \{/);
  assert.match(code, /mix\(inner \* \.5, \.5, side\) \/ max\(radial, \.0001\)/);
  assert.match(code, /min\(1\., 2\.6 \/ max\(max\(abs\(scale\.x\), abs\(scale\.y\)\), max\(abs\(scale\.z\), \.001\)\)\)/);
  assert.match(code, /out\.fogWeight = 1\. - f32\(\(packed >> 7u\) & 255u\) \/ 255\.;/);
  assert.match(code, /out\.lit = f32\(\(packed >> 15u\) & 1u\);/);
  assert.match(code, /let bulge = normalize\(across \+ view \* sqrt\(max\(0\., 1\. - dot\(across, across\)\)\)\);/);
  assert.match(code, /\* v\.fogWeight;/);
  // The manifest offsets follow the struct order (16-byte slots, mat4 = 64 bytes).
  const fields = fx.uniforms.fields.map(f => [f.name, f.type, f.offset]);
  assert.deepEqual(fields.slice(0, 3), [['uViewProjection', 'mat4', 0], ['uEye', 'vec3', 64], ['uAmbient', 'vec3', 80]]);
  assert.deepEqual(fields.slice(-2), [['uSunDirection', 'vec3', 192], ['uSunColor', 'vec3', 208]]);
  assert.equal(fx.uniforms.byteLength, 224);
  assert.deepEqual(fx.textures, []);
});

test('effectsPacker : brouillard et éclairage par instance, drapeaux inchangés par défaut', () => {
  const {shared} = shaders(), pack = shared.effectsPacker(), eye = [0, 0, 0];
  const base = {shape: 'sphere', p: [0, 0, -10], s: [1, 1, 1], alpha: .5, fx: true};
  const plain = pack([base], null, eye).values[11];
  assert.ok(plain < 128 && Number.isInteger(plain), `default flags ${plain}`);
  assert.equal(plain, shared.surfaceFlags(base, null, true), 'weight 1 and unlit: the historical flags');
  const packed = pack([{...base, fog: .3, lit: true}], null, eye).values[11];
  assert.equal(packed & 127, plain);
  assert.equal((packed >> 7) & 255, Math.round(.7 * 255));
  assert.equal((packed >> 15) & 1, 1);
  assert.ok(Math.abs(1 - ((packed >> 7) & 255) / 255 - .3) < 1 / 255, 'decoded weight');
  const clear = pack([{...base, fog: 0}], null, eye).values[11];
  assert.equal((clear >> 7) & 255, 255, 'fog 0: no fog at all');
  // A ring keeps its inner ratio in the material code read by both FX vertex shaders.
  const ring = pack([{...base, shape: 'ring', innerRatio: .4}], null, eye).values[3];
  assert.ok(Math.abs(ring - 20.4) < 1e-6, `ring code ${ring}`);
});

test('condensation : une vraie vitre opt-in seulement, sans modification de l’instance', () => {
  const {shared} = shaders(), eye=[0,0,0];
  const base={shape:'box',p:[0,0,-4],s:[4,3,.08],alpha:.32,fx:true,window:true};
  for (const pack of [shared.packEffects,shared.effectsPacker()]) {
    const data=source=>Array.from(pack([source],null,eye).values);
    const dry=data(base), wet=data({...base,condensation:true});
    assert.equal(dry[3],18);
    assert.deepEqual(data({...base,condensation:false}),dry);
    assert.deepEqual(data({...base,condensation:'true'}),dry);
    assert.deepEqual(wet,dry.map((v,i)=>i===3?18.25:v));
    assert.deepEqual(data({...base,window:false}),data({...base,window:false,condensation:true}));
  }
});
