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
      function verifyOcclusion(renderer,gl) {
        // Animated opaque layers, cutouts, coplanar markings and a separate translucent pass.
        const camera={pos:[0,1.35,2.65],yaw:0,pitch:0,fov:62,near:.3,overlayNear:.012,far:40};
        const mesh=(shape,p,s,mat,color,extra={})=>({shape,p,s,mat,color,overlay:true,...extra});
        const layers=[
          mesh('box',[0,1.2,0],[3,1.65,.25],14,[.52,.12,.18]),
          mesh('bevel',[.16,1.22,.24],[1.65,.96,.34],16,[.13,.45,.24]),
          mesh('box',[-.12,1.30,.49],[1.25,.64,.12],17,[.62,.28,.10],{opacity:.52}),
          mesh('box',[.58,1.15,.68],[.48,.4,.18],14,[.6,.2,.1],{opacity:0}),
          mesh('sphere',[.38,1.16,.8],[.55,.47,.39],11,[.81,.57,.18]),
          mesh('box',[-.46,1.20,.7],[.57,.37,.03],14,[.08,.38,.61]),
          mesh('box',[-.46,1.20,.7],[.57,.37,.03],14,[.62,.16,.23]),
          mesh('sphere',[-.32,1.32,.9],[.36,.29,.2],3,[1,.5,.11],{fx:true,fxSmoke:true,alpha:.48}),
        ];
        renderer.resize('medium');
        renderer.setWorld([],[],{sunDirection:[.3,.85,-.2],sunColor:[.9,.8,.7],ambient:[.36,.34,.3],
          skyTop:[.2,.35,.5],skyBottom:[.6,.7,.8],wind:1});
        const w=gl.canvas.width,h=gl.canvas.height;
        function capture(active,items,time) {
          renderer.draw(camera,items,{time,msaa:false,shadows:false,bloom:false,torch:false,prepassOpaqueOverlay:active});
          const pixels=new Uint8Array(w*h*4);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          return {pixels,draws:renderer.stats.overlayPrepassDrawCalls};
        }
        const diff=(a,b)=>a.reduce((n,v,i)=>n+(v!==b[i]),0);
        const images=[];
        for(const time of [.3,1.4,2.1]){
          camera.yaw=(time-1.2)*.12;
          layers[1].r=[0,0,time*.12];layers[4].p[0]=.2*Math.sin(time*3);
          const a=capture(false,layers,time),b=capture(true,layers,time),c=capture(false,layers,time);
          images.push({diff:diff(a.pixels,b.pixels),restored:diff(a.pixels,c.pixels),foreground:diff(a.pixels,capture(false,[],time).pixels),levels:new Set(b.pixels).size,draws:b.draws});
        }
        // The sea material can discard colour outside the dynamic ocean but inside its mesh.
        // It must not write foreground depth into those holes.
        const seaLayers=[...layers,mesh('box',[0,1.2,1.0],[2,1,.14],12.05,[.2,.3,.4])];
        const sea0=capture(false,seaLayers,1.3),sea1=capture(true,seaLayers,1.3);
        return {images,sea:{diff:diff(sea0.pixels,sea1.pixels),draws:sea1.draws},error:gl.getError()};
      }
      const reports = [];
      for (const sea of [false, true]) for (const relative of [false, true]) {
        const report = {sea, relative, linked: 0, originPrograms: 0};
        try {
          const canvas = document.createElement('canvas');
          canvas.style.cssText='width:160px;height:100px';document.body.appendChild(canvas);
          const gl = canvas.getContext('webgl2');
          if (!gl) throw Error('WebGL2 unavailable');
          const programs = [], link = gl.linkProgram.bind(gl);
          gl.linkProgram = program => { programs.push(program); link(program); };
          const renderer = FRender.create(canvas, {cameraRelativeOverlay: relative, prepassOpaqueOverlay: true, sea, ombresPhoto: true});
          if (!renderer.gl || renderer.gl !== gl) throw Error('WebGL2 renderer did not initialise');
          for (const program of programs) {
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
            report.linked++;
            if (gl.getUniformLocation(program, 'uDrawOrigin') !== null) report.originPrograms++;
          }
          if(!sea){
            report.occlusion=verifyOcclusion(renderer,gl);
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
        if(!r.sea) {
          for(const image of r.occlusion.images) {
            assert.ok(image.draws>0 && image.foreground>100 && image.levels>20, JSON.stringify(image));
            assert.equal(image.diff,0,'opaque prepass changed pixels');
            assert.equal(image.restored,0,'subsequent drawing changed pixels');
          }
          assert.deepEqual(r.occlusion.sea,{diff:0,draws:0});
          assert.equal(r.occlusion.error,0);
        }
      }
    } finally { rmSync(dir, {recursive:true, force:true}); }
  });
