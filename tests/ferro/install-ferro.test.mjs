import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {spawnSync} from 'node:child_process';

const root = new URL('../../', import.meta.url);
const installer = readFileSync(new URL('tools/install-ferro.py', root));
const checker = readFileSync(new URL('tools/check-ferro-lock.py', root));
const hash = data => createHash('sha256').update(data).digest('hex');

function fixture(t, packaged = false) {
  const dir = mkdtempSync(join(tmpdir(), 'ferro-install-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const reference = join(dir, 'reference'), host = join(dir, 'host');
  const put = (path, data) => { mkdirSync(dirname(path), {recursive: true}); writeFileSync(path, data); };
  const modules = [{id: 'render', path: 'src/ferro/renderer.js'}, {id: 'geometry', path: 'src/ferro/geometry.js'}];
  const spec = {version: 'test-1', modules, optionalModules: [], hostAPI: 'src/ferro/engine.js'};
  const entries = [...modules, {id: 'host', path: spec.hostAPI}].map(m => {
    const data = Buffer.from(`/* canonical ${m.id} */\n`);
    const packagePath = `modules/${m.path.split('/').at(-1)}`;
    put(join(reference, packaged ? packagePath : m.path), data);
    return {...m, sha256: hash(data), ...(packaged ? {packagePath, bytes: data.length} : {})};
  });
  put(join(reference, 'tools/install-ferro.py'), installer);
  put(join(reference, 'tools/check-ferro-lock.py'), checker);
  if (packaged) {
    spec.files = [...entries, {id: 'check-ferro-lock.py', path: 'tools/check-ferro-lock.py', packagePath: 'tools/check-ferro-lock.py', bytes: checker.length, sha256: hash(checker)}];
    put(join(reference, 'manifest.json'), JSON.stringify(spec));
  } else {
    put(join(reference, 'FERRO.json'), JSON.stringify(spec));
    put(join(reference, 'FERRO.lock.json'), JSON.stringify({version: spec.version, modules: entries}));
  }
  put(join(host, 'src/ferro/renderer.js'), 'previous host renderer');
  put(join(host, 'src/game.js'), 'host rules must remain unchanged');
  put(join(host, 'FERRO.lock.json'), '{"version":"previous"}\n');
  const run = (game = 'emprise') => spawnSync('python3', [join(reference, 'tools/install-ferro.py'), game, host], {encoding: 'utf8'});
  return {reference, host, put, run, spec, entries};
}

function snapshot(path) {
  const entries = [];
  function visit(base, prefix = '') {
    for (const f of readdirSync(base, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const relative = `${prefix}${f.name}`;
      if (f.isDirectory()) { entries.push([relative + '/']); visit(join(base, f.name), relative + '/'); }
      else entries.push([relative, hash(readFileSync(join(base, f.name)))]);
    }
  }
  visit(path);
  return entries;
}

test('a late missing reference file leaves every host file and its lock untouched', t => {
  const f = fixture(t), before = snapshot(f.host);
  rmSync(join(f.reference, 'src/ferro/engine.js'));
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /engine\.js/);
  assert.deepEqual(snapshot(f.host), before);
});

test('a corrupt canonical module is refused instead of being blessed by a new host lock', t => {
  const f = fixture(t), before = snapshot(f.host);
  f.put(join(f.reference, 'src/ferro/geometry.js'), 'unlocked change');
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /reference hash or size mismatch/);
  assert.deepEqual(snapshot(f.host), before);
});

test('a manifest/lock version disagreement leaves the host untouched', t => {
  const f = fixture(t), before = snapshot(f.host);
  f.put(join(f.reference, 'FERRO.lock.json'), JSON.stringify({version: 'older', modules: f.entries}));
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /versions differ/);
  assert.deepEqual(snapshot(f.host), before);
});

test('a missing helper is detected before any module is overwritten', t => {
  const f = fixture(t), before = snapshot(f.host);
  rmSync(join(f.reference, 'tools/check-ferro-lock.py'));
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /check-ferro-lock\.py/);
  assert.deepEqual(snapshot(f.host), before);
});

test('source checkout installation preserves host rules and mapped canonical hashes', t => {
  const f = fixture(t);
  const result = f.run('bitume');
  assert.equal(result.status, 0, result.stderr);
  const lock = JSON.parse(readFileSync(join(f.host, 'FERRO.lock.json')));
  assert.equal(lock.game, 'bitume');
  assert.equal(lock.version, f.spec.version);
  assert.deepEqual(lock.modules.map(m => m.path), ['src/moteur/renderer.js', 'src/carene.js', 'src/ferro/engine.js']);
  for (const entry of lock.modules) assert.equal(hash(readFileSync(join(f.host, entry.path))), entry.sha256);
  assert.equal(readFileSync(join(f.host, 'src/game.js'), 'utf8'), 'host rules must remain unchanged');
});

test('a distributed package installs and verifies the same module bytes', t => {
  const f = fixture(t, true);
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  const lock = JSON.parse(readFileSync(join(f.host, 'FERRO.lock.json')));
  assert.deepEqual(lock.modules.map(m => m.sha256), f.entries.map(m => m.sha256));
  const verified = spawnSync('python3', [join(f.host, 'tools/check-ferro-lock.py'), f.host], {encoding: 'utf8'});
  assert.equal(verified.status, 0, verified.stderr);
});

test('a damaged package helper leaves all host files untouched', t => {
  const f = fixture(t, true), before = snapshot(f.host);
  f.put(join(f.reference, 'tools/check-ferro-lock.py'), 'corrupt helper');
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /reference hash or size mismatch/);
  assert.deepEqual(snapshot(f.host), before);
});

test('canonical self-install refreshes its lock before a subsequent external propagation', t => {
  const f = fixture(t);
  const changed = '/* intentional canonical geometry change */\n';
  f.put(join(f.reference, 'src/ferro/geometry.js'), changed);
  f.put(join(f.reference, 'FERRO.json'), JSON.stringify({...f.spec, version: 'test-2'}));
  const refreshed = spawnSync('python3', [join(f.reference, 'tools/install-ferro.py'), 'emprise', f.reference], {encoding: 'utf8'});
  assert.equal(refreshed.status, 0, refreshed.stderr);
  assert.equal(readFileSync(join(f.reference, 'src/ferro/geometry.js'), 'utf8'), changed);
  const lock = JSON.parse(readFileSync(join(f.reference, 'FERRO.lock.json')));
  assert.equal(lock.version, 'test-2');
  assert.equal(lock.modules.find(m => m.id === 'geometry').sha256, hash(changed));
  const propagated = f.run();
  assert.equal(propagated.status, 0, propagated.stderr);
  assert.equal(readFileSync(join(f.host, 'src/ferro/geometry.js'), 'utf8'), changed);
});
