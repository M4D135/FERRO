const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const hash = value => require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
const source = fs.readFileSync(require.resolve('./ferro-atlas.js'), 'utf8');
const atlas = require('./ferro-atlas.js');

test('Atlas · même plan en CommonJS, dans la page et dans un travailleur isolé', () => {
  const sandbox = vm.createContext({});
  vm.runInContext(source, sandbox);
  assert.deepEqual(Object.keys(sandbox), ['FerroAtlas']);
  const wm = sandbox.FerroAtlas;
  assert.equal(wm.version, '0.4.0');
  assert.equal(wm.version, atlas.version);
  const city = wm.load(wm.index[0].id);
  assert.equal(city.empreinte, 1651787597);
  // Plan décodé avant migration (Point de rupture 7e988b0 et EMPRISE ba26572).
  assert.equal(hash(city), 'dda6e9d2d41cee360f03ffd1627fb1ed6fea554e870b65ca4c123842af6e6c6d');
  assert.equal(hash(city), hash(atlas.load()));
  assert.match(city.attribution, /OpenStreetMap.*ODbL.*OpenFreeMap.*OpenMapTiles/);
  assert.equal(city.source.donnees, 'OpenStreetMap');
  assert.ok(city.licence.startsWith('ODbL 1.0'));
  assert.equal(city.batiments.length, 5274);
  assert.equal(city.rues.length, 1177);
  assert.deepEqual(Object.keys(sandbox), ['FerroAtlas']);
  assert.throws(() => atlas.load('atlas.missing'), RangeError);
});

test('Atlas · hauteurs, métadonnées et tampons indépendants par monde', () => {
  const a = atlas.load(), b = atlas.load();
  a.batiments[0].hauteur += 100;
  a.rues[0].points[0] += 5;
  a.source.fichiers[0] = 'local';
  a.lointain.boites[0] += 5;
  assert.notEqual(a.batiments[0].hauteur, b.batiments[0].hauteur);
  assert.notEqual(a.rues[0].points[0], b.rues[0].points[0]);
  assert.notEqual(a.lointain.boites[0], b.lointain.boites[0]);
  assert.notEqual(a.source.fichiers[0], b.source.fichiers[0]);
  const ctx = vm.createContext({});
  vm.runInContext(source.replace('"empreinte":1651787597', '"empreinte":1'), ctx);
  assert.throws(() => ctx.FerroAtlas.load(), /empreinte/);
});

test('Atlas · ville autonome, port, bâtiments et voies sans initialiser de jeu', () => {
  const ctx = vm.createContext({});
  vm.runInContext(source, ctx);
  const plan = ctx.FerroAtlas.load();
  const base = ctx.FerroAtlas.compose(plan);
  assert.deepEqual(Object.keys(ctx), ['FerroAtlas']);
  assert.equal(base.objets.length, 27707);
  assert.equal(base.mesures.comptes.bateaux, 420);
  assert.equal(base.batiments, undefined);
  assert.ok(base.emprises.length > 1000 && base.mobilier.length > 1000);
  assert.ok(base.objets.every(m => m.p.every(Number.isFinite) && m.s.every(x => Number.isFinite(x) && x > 0)));
  const clips = [];
  const wet = atlas.compose(atlas.load(), {buildings: true, clipWater(m, triangles, i) {
    clips.push(i);
    assert.ok(triangles.every(t => t.length === 6 && t.every(p => p.every(Number.isFinite))));
  }});
  assert.ok(wet.batiments.length > 1000 && clips.length > 0);
  assert.equal(hash(wet.objets), hash(base.objets));
  assert.equal(hash(wet.grillePraticable()), hash(base.grillePraticable()));
  assert.throws(() => atlas.compose(null), TypeError);
  assert.throws(() => atlas.compose(plan, {ilots: 8}), /ilots/);
});

test('Atlas · projection Canvas réversible et attribution aux deux formats', () => {
  const plan = atlas.load();
  for (const [width, height] of [[720, 490], [350, 460]]) {
    let states = 0, paths = 0;
    const words = [];
    const ctx = new Proxy({
      canvas: {width, height},
      save(){ states++; }, restore(){ states--; }, beginPath(){ paths++; },
      measureText(s){ return {width: s.length * 7}; },
      fillText(s){ words.push(s); }
    }, {get(o, k){ return o[k] ?? (() => {}); }});
    const {project, unproject} = atlas.draw(ctx, plan);
    const point = unproject(...project(43.2, -15.7));
    assert.ok(Math.abs(point[0]-43.2) < 1e-8 && Math.abs(point[1]+15.7) < 1e-8);
    assert.equal(states, 0);
    assert.ok(paths > 5000 && words.includes('Vieux-Port'));
    assert.match(words.join(' '), /OpenStreetMap.*ODbL.*OpenFreeMap.*OpenMapTiles/);
  }
});
