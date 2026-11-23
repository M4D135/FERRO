import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const chrome = process.env.CHROME_BIN || [
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(existsSync);

test('WebGL2 links the world, depth and FX programs with absolute and camera-relative vertices',
  { skip: !chrome && 'set CHROME_BIN to a Chromium executable' }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'ferro-overlay-'));
    try {
      copyFileSync(fileURLToPath(new URL('../../src/ferro/renderer.js', import.meta.url)), join(dir, 'renderer.js'));
      const page = join(dir, 'compile.html');
      writeFileSync(page, `<!doctype html><meta charset="utf-8"><pre id="result"></pre><script src="renderer.js"></script><script>
      const reports = [];
      for (const sea of [false, true]) for (const relative of [false, true]) {
        const report = {sea, relative, linked: 0, originPrograms: 0};
        try {
          const canvas = document.createElement('canvas');
          const gl = canvas.getContext('webgl2');
          if (!gl) throw Error('WebGL2 unavailable');
          const programs = [], link = gl.linkProgram.bind(gl);
          gl.linkProgram = program => { programs.push(program); link(program); };
          const renderer = FRender.create(canvas, {cameraRelativeOverlay: relative, sea, ombresPhoto: true});
          if (!renderer.gl || renderer.gl !== gl) throw Error('WebGL2 renderer did not initialise');
          for (const program of programs) {
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
            report.linked++;
            if (gl.getUniformLocation(program, 'uDrawOrigin') !== null) report.originPrograms++;
          }
          renderer.dispose();
        } catch (e) { report.error = String(e); }
        reports.push(report);
      }
      document.querySelector('#result').textContent = JSON.stringify(reports);
      </script>`);
      const linuxCI = process.platform === 'linux' && (process.getuid() === 0 || process.env.CI);
      const result = spawnSync(chrome, [...(linuxCI ? ['--no-sandbox'] : []), '--headless=new', '--disable-dev-shm-usage', '--no-first-run',
        '--disable-background-networking', '--disable-component-update', '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader', '--user-data-dir=' + join(dir, 'profile'), '--dump-dom', pathToFileURL(page).href],
        { encoding: 'utf8', timeout: 90000, maxBuffer: 8 * 1024 * 1024 });
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stderr);
      const output = /<pre id="result">([^<]+)<\/pre>/.exec(result.stdout);
      assert.ok(output, 'missing Chromium report');
      const reports = JSON.parse(output[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
      assert.deepEqual(reports.map(r => [r.sea, r.relative]), [[false, false], [false, true], [true, false], [true, true]]);
      for (const r of reports) {
        assert.ifError(r.error ? Error(r.error) : null);
        assert.ok(r.linked >= 6, 'all production programs must link');
        assert.equal(r.originPrograms, r.relative ? 3 : 0);
      }
    } finally { rmSync(dir, {recursive:true, force:true}); }
  });
