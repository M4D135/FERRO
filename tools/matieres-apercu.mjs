#!/usr/bin/env node
// Aperçu du catalogue de matières (FERRO 0.3.61) : cuit les couches de ground_base avec le vrai WGSL de
// boot_bake.wgsl + src/ferro/wgsl/matieres/*.wgsl dans Chrome (WebGPU), relit le niveau 0 et le niveau 1, puis
// compose une planche PNG : par couche, la tuile entière éclairée en lumière rasante, un quart de tuile à pleine
// résolution, la couleur seule, la normale, et les moyennes (couleur, hauteur, rugosité, occlusion).
//
//   node tools/matieres-apercu.mjs sortie.png [--couches 6-14] [--soleil 30]
//
// Chrome : /Applications/Google Chrome.app (ou CHROME). playwright-core : PLAYWRIGHT_CORE (dossier du paquet).
// Rien n'est servi ni installé : la page est construite en mémoire, aucune image n'entre dans le moteur.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), sortie = args.find(a => !a.startsWith('--') && !/^\d/.test(a)) || 'matieres-apercu.png';
const opt = (nom, defaut) => { const i = args.indexOf('--' + nom); return i >= 0 ? args[i + 1] : defaut; };
const wgsl = join(ROOT, 'src/ferro/wgsl');
const fichiers = ['boot_bake.wgsl', ...readdirSync(join(wgsl, 'matieres')).filter(f => f.endsWith('.wgsl')).sort().map(f => 'matieres/' + f)];
const code = fichiers.map(f => readFileSync(join(wgsl, f), 'utf8')).join('');
const total = 6 + Number(/const MATIERES_COUNT = (\d+)u;/.exec(code)[1]);
const noms = ['sable', 'terre', 'roche', 'prairie', 'gravier', 'neige'];
for (const m of code.matchAll(/case (\d+)u: \{ return (m\w+)\(uv\); \}/g)) noms[6 + Number(m[1])] = m[2];
const [a, b] = (opt('couches', '6-' + (total - 1))).split('-').map(Number), couches = [];
for (let l = a; l <= (b ?? a); l++) if (l < total) couches.push(l);
const soleil = Number(opt('soleil', 30));

const pw = process.env.PLAYWRIGHT_CORE || '/Users/david/.codex/worktrees/dock-evolution-20261212/FluxIPTV/ports/desktop/node_modules/playwright-core';
const { chromium } = await import(pathToFileURL(join(pw, 'index.mjs')).href);
const navigateur = await chromium.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false,
  args: ['--enable-unsafe-webgpu', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
const page = await navigateur.newPage({ viewport: { width: 1180, height: 400 } });
const erreurs = []; page.on('pageerror', e => erreurs.push(e.message)); page.on('console', m => { if (m.type() === 'error') erreurs.push(m.text()); });
// WebGPU demande un contexte sûr : une page file:// vide, écrite dans le dossier temporaire du système.
const vide = join(tmpdir(), 'ferro-matieres-apercu.html');
writeFileSync(vide, '<!doctype html><meta charset="utf-8"><body style="margin:0;background:#16181b;color:#d8dadf;font:12px -apple-system,sans-serif"><div id="p"></div></body>');
await page.goto(pathToFileURL(vide).href);
const resultat = await page.evaluate(async ({ code, total, couches, noms, soleil }) => {
  const adaptateur = await navigator.gpu?.requestAdapter(); if (!adaptateur) throw Error('WebGPU indisponible');
  const device = await adaptateur.requestDevice();
  const module = device.createShaderModule({ code });
  const info = await module.getCompilationInfo();
  const fautes = info.messages.filter(m => m.type === 'error').map(m => `${m.lineNum}:${m.linePos} ${m.message}`);
  if (fautes.length) return { fautes };
  const pipe = e => device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: e } });
  const sol = pipe('ground_base'), srgb = pipe('mip_srgb'), moyenne = pipe('mip_average');
  const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC;
  const tex = () => device.createTexture({ size: [512, 512, total], format: 'rgba8unorm', mipLevelCount: 2, usage });
  const couleur = tex(), detail = tex();
  const vue = (t, m) => t.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 });
  const enc = device.createCommandEncoder(), pass = enc.beginComputePass();
  const lier = (p, entrees) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: entrees });
  pass.setPipeline(sol); pass.setBindGroup(0, lier(sol, [{ binding: 7, resource: vue(couleur, 0) }, { binding: 8, resource: vue(detail, 0) }]));
  pass.dispatchWorkgroups(32, 32, total);
  pass.setPipeline(srgb); pass.setBindGroup(0, lier(srgb, [{ binding: 4, resource: vue(couleur, 0) }, { binding: 5, resource: vue(couleur, 1) }])); pass.dispatchWorkgroups(32, 32, total);
  pass.setPipeline(moyenne); pass.setBindGroup(0, lier(moyenne, [{ binding: 4, resource: vue(detail, 0) }, { binding: 5, resource: vue(detail, 1) }])); pass.dispatchWorkgroups(32, 32, total);
  pass.end();
  const lire = (t, m, taille) => { const b = device.createBuffer({ size: taille * taille * 4 * total, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    enc.copyTextureToBuffer({ texture: t, mipLevel: m }, { buffer: b, bytesPerRow: taille * 4, rowsPerImage: taille }, [taille, taille, total]); return b; };
  const c0 = lire(couleur, 0, 512), d0 = lire(detail, 0, 512), c1 = lire(couleur, 1, 256), d1 = lire(detail, 1, 256);
  const t0 = performance.now(); device.queue.submit([enc.finish()]);
  await Promise.all([c0, d0, c1, d1].map(b => b.mapAsync(GPUMapMode.READ)));
  const ms = performance.now() - t0;
  const [C0, D0, C1, D1] = [c0, d0, c1, d1].map(b => new Uint8Array(b.getMappedRange()));
  const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
  const LIN = new Float32Array(256).map((_, i) => lin(i)), enc8 = v => Math.round(255 * Math.min(1, v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
  const el = soleil * Math.PI / 180, L = [-Math.cos(el) * .7071, Math.sin(el), -Math.cos(el) * .7071];
  // Lumière rasante de haut-gauche : n = (nx, ny) codés, z = sqrt(1 - nx² - ny²). Repère : x à droite, y vers le bas.
  const eclairer = (C, D, taille, couche, x0, y0, n, mode) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = n; const ctx = cv.getContext('2d'), im = ctx.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = ((couche * taille + y0 + y) * taille + x0 + x) * 4, o = (y * n + x) * 4;
      const nx = D[i] / 127.5 - 1, ny = D[i + 1] / 127.5 - 1, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      if (mode === 'normale') { im.data[o] = D[i]; im.data[o + 1] = D[i + 1]; im.data[o + 2] = 255 * nz; }
      else if (mode === 'couleur') { im.data[o] = C[i]; im.data[o + 1] = C[i + 1]; im.data[o + 2] = C[i + 2]; }
      else { const ao = D[i + 3] / 255, r = D[i + 2] / 255, ndl = Math.max(0, nx * L[0] + ny * -L[2] + nz * L[1]);
        const h = [L[0], L[1] + 1, -L[2]], hn = Math.hypot(...h), ndh = Math.max(0, (nx * h[0] + ny * h[2] + nz * h[1]) / hn);
        const spec = .04 * (1 - r) * ndh ** (2 + 60 * (1 - r) ** 2) * 4, k = .32 * ao + 1.05 * ndl;
        for (let c = 0; c < 3; c++) im.data[o + c] = enc8(LIN[C[i + c]] * k + spec * ndl); }
      im.data[o + 3] = 255;
    }
    ctx.putImageData(im, 0, 0); return cv;
  };
  const p = document.getElementById('p'), stats = [];
  for (const l of couches) {
    const ligne = document.createElement('div'); ligne.style.cssText = 'display:flex;gap:4px;padding:4px;align-items:center';
    for (const [C, D, taille, x0, y0, mode] of [[C1, D1, 256, 0, 0, 'eclaire'], [C0, D0, 512, 0, 0, 'eclaire'], [C1, D1, 256, 0, 0, 'couleur'], [C1, D1, 256, 0, 0, 'normale']]) ligne.append(eclairer(C, D, taille, l, x0, y0, 256, mode));
    let s = [0, 0, 0, 0, 0, 0, 0, 1, 0];
    for (let i = l * 512 * 512 * 4, f = i + 512 * 512 * 4; i < f; i += 4) { for (let c = 0; c < 3; c++) s[c] += LIN[C0[i + c]]; s[3] += C0[i + 3]; s[4] += D0[i + 2]; s[5] += D0[i + 3]; s[7] = Math.min(s[7], C0[i + 3]); s[8] = Math.max(s[8], C0[i + 3]); }
    const N = 512 * 512, moy = { couleur: [0, 1, 2].map(c => enc8(s[c] / N)), hauteur: +(s[3] / N / 255).toFixed(2), hMin: +(s[7] / 255).toFixed(2), hMax: +(s[8] / 255).toFixed(2), rugosite: +(s[4] / N / 255).toFixed(2), occlusion: +(s[5] / N / 255).toFixed(2) };
    stats.push({ couche: l, nom: noms[l], ...moy });
    const t = document.createElement('div'); t.style.cssText = 'width:120px;line-height:1.5';
    t.innerHTML = `<b>${l} · ${noms[l] || '?'}</b><br>couleur ${moy.couleur.join(' ')}<br>h ${moy.hMin}–${moy.hMax} (moy. ${moy.hauteur})<br>rugosité ${moy.rugosite}<br>occlusion ${moy.occlusion}<br><span style="display:inline-block;width:40px;height:14px;background:rgb(${moy.couleur})"></span>`;
    ligne.append(t); p.append(ligne);
  }
  const legende = document.createElement('div'); legende.style.cssText = 'padding:6px;color:#9aa0a8';
  legende.textContent = `tuile entière éclairée · quart de tuile pleine résolution · couleur · normale — soleil ${soleil}° — cuisson + relecture ${ms.toFixed(0)} ms, ${total} couches`;
  p.prepend(legende); return { stats, ms };
}, { code, total, couches, noms, soleil });
if (resultat.fautes) { console.error('WGSL refusé par Chrome :\n' + resultat.fautes.join('\n')); await navigateur.close(); process.exit(1); }
await page.waitForTimeout(100);
await page.screenshot({ path: sortie, fullPage: true });
await navigateur.close();
writeFileSync(sortie.replace(/\.png$/, '') + '.json', JSON.stringify({ fichiers, ...resultat, erreurs }, null, 1));
console.log(`${sortie} : ${couches.length} couches, ${resultat.ms.toFixed(0)} ms${erreurs.length ? ', erreurs : ' + erreurs.join(' | ') : ''}`);
