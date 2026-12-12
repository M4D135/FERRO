// CI entry point: the normal Node suite exercises the six current EMPRISE
// contracts against an isolated host populated by the real 35-module installer.
// Only the public build contract and current tests are copied, no private host.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, copyFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root = fileURLToPath(new URL('../../', import.meta.url));
const fixture = join(root, 'tests/hosts/emprise');

test('the installed EMPRISE host passes its public core, overlay and WebGPU command contracts', t => {
  const host = mkdtempSync(join(tmpdir(), 'ferro-emprise-ci-'));
  const run = (command, args) => {
    // This is a separate test runner, not a worker of the parent Node runner.
    // Inheriting child-v8 would suppress its TAP output and its test totals.
    const env = {...process.env};
    delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(command, args, {cwd: root, env, encoding: 'utf8', timeout: 90000, maxBuffer: 8 * 1024 * 1024});
    assert.ifError(result.error);
    assert.equal(result.status, 0, `${command}:\n${result.stdout}\n${result.stderr}`);
    return result.stdout;
  };
  try {
    copyFileSync(join(fixture, 'BUILD-CONTRACT.json'), join(host, 'BUILD-CONTRACT.json'));
    mkdirSync(join(host, 'tests'));
    for (const name of ['current-core.mjs', 'current-render-fixtures.mjs', 'current-overlay.mjs', 'current-webgpu.mjs']) {
      copyFileSync(join(fixture, name), join(host, 'tests', name));
    }
    run('python3', [join(root, 'tools/install-ferro.py'), 'emprise', host]);
    run('python3', [join(host, 'tools/check-ferro-lock.py'), host]);
    run(process.execPath, [join(host, 'tests/current-core.mjs')]);
    const output = run(process.execPath, ['--test', '--test-reporter=tap',
      join(host, 'tests/current-overlay.mjs'), join(host, 'tests/current-webgpu.mjs')]);
    const count = key => Number(new RegExp(`^# ${key} (\\d+)$`, 'm').exec(output)?.[1]);
    assert(count('tests') > 0, output);
    assert.equal(count('pass'), count('tests'), output);
    assert.equal(count('fail'), 0, output);
    assert.equal(count('skipped'), 0, output);
    t.diagnostic(`Installed EMPRISE core passed; ${count('pass')} current rendering contracts passed, none skipped.`);
  } finally { rmSync(host, {recursive: true, force: true}); }
});
