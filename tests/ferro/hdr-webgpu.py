#!/usr/bin/env python3
"""LOT 0.3 de FERRO 0.4 (0.3.39) : scène HDR linéaire et post.wgsl sur le vrai moteur WebGPU de Chrome.

1. post.wgsl seul : chaque tonemap, les effets d'écran, le tramage, le préfiltre, la réduction et l'élargissement
   Dual-Kawase, le mélange additif et la composition avec halo, contre des références en double précision.
2. A/B contre les modules de référence (0.3.38 par défaut) avec la courbe historique (`tonemap: 'ferro'`), sans halo,
   sans MSAA ni tramage, en rg11b10ufloat (sans reflets) puis en rgba16float (avec reflets) : intérieur en image
   entière, extérieur sous la lisière du sol, ciel corrigé de son ancien vignettage propre.
3. Captures AgX (défaut) avec et sans halo, temps GPU de l'image entière en 1280×800, halo coupé et actif.
Pipe CDP uniquement : aucun port, aucun service.
"""
import argparse
import base64
import json
from pathlib import Path
import statistics
import struct
import subprocess
import sys
import tempfile
import time
import zlib

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tests'))
from chrome import Tube

CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
MODULES = ['render-shared.js', 'webgpu-shaders.js', 'webgpu-renderer.js']
SCENES = ['interieur', 'exterieur', 'ciel']
# Lisière du sol dans la caméra de la scène extérieure : en dessous, chaque pixel est du monde, jamais du ciel.
SOL = 130


def png(path, width, height, rgb):
    rows = b''.join(b'\0' + rgb[y * width * 3:(y + 1) * width * 3] for y in range(height))
    chunk = lambda kind, data: struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
                     + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))


def page(path, modules, width, height):
    scripts = ''.join(f'<script src="{m.as_uri()}"></script>' for m in modules)
    path.write_text('<!doctype html><meta charset="utf-8"><title>FERRO — scène HDR linéaire</title>'
                    f'<style>html,body{{margin:0;background:#20282c}}canvas{{display:block;width:{width}px;height:{height}px}}</style>'
                    '<canvas id="scene"></canvas>' + scripts
                    + f'<script src="{(ROOT / "tests/ferro/hdr-webgpu.js").as_uri()}"></script>')


def compare(base, candidate, width, rows=None, correction=None, keep=None):
    """Écart par pixel (canal le plus éloigné), en pas de 8 bits ; `correction` est un facteur par pixel du candidat,
    `keep` choisit les pixels comparés d'après leur index dans l'image de référence."""
    histogram = [0, 0, 0, 0, 0]
    changed = 0
    worst = 0
    for i in range(0, len(base), 3):
        y, x = divmod(i // 3, width)
        if rows and not rows[0] <= y < rows[1]:
            continue
        if keep and not keep(i):
            continue
        k = correction(x, y) if correction else 1
        delta = max(abs(base[i + c] - min(255, candidate[i + c] * k)) for c in range(3))
        step = round(delta) if correction else delta
        histogram[min(4, step)] += 1
        changed += step > 0
        worst = max(worst, delta)
    return {'pixels': sum(histogram), 'changed': changed, 'maxDelta': round(worst, 3), 'histogram0to4plus': histogram}


def sky_correction(width, height):
    """Le ciel de 0.3.38 portait son propre vignettage (0,76) ; post applique celui du monde (0,59) à toute l'image."""
    def factor(x, y):
        u, v = (x + .5) / width, (y + .5) / height
        g = max(0., 16 * u * v * (1 - u) * (1 - v)) ** .13
        return (.76 + .24 * g) / (.59 + .41 * g)
    return factor


# Fond vide des intérieurs : couleur d'effacement de 0.3.38, en valeurs affichées et sans vignettage.
FOND = bytes((9, 15, 19))


def world_vignette_inverse(width, height):
    """Le fond n'avait pas de vignettage en 0.3.38 ; il reçoit maintenant celui de l'image entière (0,59)."""
    def factor(x, y):
        u, v = (x + .5) / width, (y + .5) / height
        return 1 / (.59 + .41 * max(0., 16 * u * v * (1 - u) * (1 - v)) ** .13)
    return factor


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chrome', default=CHROME)
    parser.add_argument('--baseline', default='e6bff2b', help='révision Git de référence (0.3.38 par défaut)')
    parser.add_argument('--output', type=Path, default=ROOT / 'work/hdr-webgpu')
    args = parser.parse_args()
    out = args.output.resolve()
    (out / 'base').mkdir(parents=True, exist_ok=True)
    for name in MODULES:
        data = subprocess.check_output(['git', 'show', f'{args.baseline}:src/ferro/{name}'], cwd=ROOT)
        (out / 'base' / name).write_bytes(data)
    modules = {'base': [out / 'base' / m for m in MODULES], 'candidate': [ROOT / 'src/ferro' / m for m in MODULES]}
    pages = {}
    for label, mods in modules.items():
        for size in ((640, 400), (1280, 800)):
            path = out / f'{label}-{size[0]}.html'
            page(path, mods, *size)
            pages[label, size] = path
    # Configurations : (modules, taille, fragment d'URL).
    runs = [
        ('base', 'base', (640, 400), ''),
        ('rg11', 'candidate', (640, 400), 'tonemap=ferro&dither=0&reflections=0'),
        ('f16', 'candidate', (640, 400), 'tonemap=ferro&dither=0&reflections=1'),
        ('agx', 'candidate', (640, 400), 'reflections=0'),
        ('timeBase', 'base', (1280, 800), ''),
        ('timeAgx', 'candidate', (1280, 800), 'reflections=0'),
        ('timeBase', 'base', (1280, 800), ''),
        ('timeAgx', 'candidate', (1280, 800), 'reflections=0'),
    ]
    report = {'passed': False, 'baseline': args.baseline,
              'scope': 'Scène WebGPU en radiance linéaire, post.wgsl (préfiltre, Dual-Kawase, tonemap, effets d’écran) : '
                       'contrôle numérique, A/B avec la courbe historique, captures AgX et temps GPU.'}
    results = {}
    with tempfile.TemporaryDirectory(prefix='ferro-hdr-') as profile, tempfile.TemporaryFile(mode='w+') as log:
        flags = ['--remote-debugging-pipe', '--user-data-dir=' + profile, '--no-first-run', '--disable-background-networking',
                 '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
                 '--disable-backgrounding-occluded-windows', '--window-size=1280,800', '--allow-file-access-from-files']
        browser = Tube(args.chrome, flags + ['about:blank'], log)
        try:
            for label, modules_label, size, fragment in runs:
                target = browser.envoyer('Target.createTarget', {'url': 'about:blank'})['targetId']
                session = browser.envoyer('Target.attachToTarget', {'targetId': target, 'flatten': True})['sessionId']

                def command(method, params=None):
                    return browser.envoyer(method, params, session)

                def evaluate(code):
                    value = command('Runtime.evaluate', {'expression': code, 'returnByValue': True, 'awaitPromise': True})
                    if value.get('exceptionDetails'):
                        raise AssertionError(value['exceptionDetails'])
                    return value.get('result', {}).get('value')

                command('Runtime.enable')
                command('Page.enable')
                command('Emulation.setDeviceMetricsOverride', {'width': size[0], 'height': size[1], 'deviceScaleFactor': 1, 'mobile': False})
                command('Page.navigate', {'url': pages[modules_label, size].as_uri() + ('#' + fragment if fragment else '')})
                command('Page.bringToFront')
                deadline = time.monotonic() + 90
                while not evaluate('globalThis.gpuTest?.ready || globalThis.errors?.length'):
                    if time.monotonic() > deadline:
                        raise TimeoutError('fixture WebGPU non initialisée : ' + label)
                    time.sleep(.05)
                assert not evaluate('errors'), (label, evaluate('errors'))
                report.setdefault('adapter', evaluate('(async()=>{const a=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});return {vendor:a.info.vendor,architecture:a.info.architecture,rg11b10ufloatRenderable:a.features.has("rg11b10ufloat-renderable")};})()'))
                row = results.setdefault(label, [])
                result = {}
                if label in ('base', 'rg11', 'f16'):
                    result['captures'] = {scene: evaluate(f'gpuTest.cases.capture({json.dumps(scene)})') for scene in SCENES}
                    if label == 'base':
                        result['captures']['exterieur-halo'] = evaluate('gpuTest.cases.capture("exterieur",{bloom:true})')
                if label == 'agx':
                    result['captures'] = {name: evaluate(f'gpuTest.cases.capture({json.dumps(scene)},{json.dumps(extra)})')
                                          for name, scene, extra in (('exterieur', 'exterieur', {}), ('exterieur-halo', 'exterieur', {'bloom': True}),
                                                                     ('interieur', 'interieur', {}), ('interieur-halo', 'interieur', {'bloom': True}))}
                    result['numeric'] = evaluate('gpuTest.numeric()')
                if label.startswith('time'):
                    result['timing'] = {'halo': evaluate('gpuTest.cases.timing("exterieur",{bloom:true})'),
                                        'sansHalo': evaluate('gpuTest.cases.timing("exterieur",{bloom:false})')}
                result['errors'] = evaluate('errors.concat(gpuTest.renderer.stats.errorEvents)')
                evaluate('gpuTest.renderer.dispose();true')
                browser.envoyer('Target.closeTarget', {'targetId': target})
                row.append(result)
        except Exception as error:
            report['error'] = repr(error)
        finally:
            try:
                browser.envoyer('Browser.close')
            except (RuntimeError, TimeoutError, BrokenPipeError):
                pass
            browser.fermer()
    if 'error' not in report:
        images = {}
        for label in ('base', 'rg11', 'f16', 'agx'):
            for name, capture in results[label][0]['captures'].items():
                rgb = base64.b64decode(capture['pixels'])
                images[label, name] = (rgb, capture['width'], capture['height'], capture['stats'])
                png(out / f'{label}-{name}.png', capture['width'], capture['height'], rgb)
        ab = {}
        for label in ('rg11', 'f16'):
            rows = {}
            for scene in SCENES:
                base, width, height, _ = images['base', scene]
                cand, _, _, stats = images[label, scene]
                if scene == 'exterieur':
                    rows['exterieurSol'] = compare(base, cand, width, rows=(SOL, height))
                    rows['exterieurImage'] = compare(base, cand, width)
                elif scene == 'ciel':
                    rows['cielCorrige'] = compare(base, cand, width, correction=sky_correction(width, height))
                    rows['cielBrut'] = compare(base, cand, width)
                else:
                    rows['interieurMonde'] = compare(base, cand, width, keep=lambda i: base[i:i + 3] != FOND)
                    rows['interieurFond'] = compare(base, cand, width, keep=lambda i: base[i:i + 3] == FOND,
                                                    correction=world_vignette_inverse(width, height))
                rows['sceneFormat'] = stats['sceneFormat']
            ab[label] = rows
        report['ab'] = ab
        report['stats'] = {f'{label}/{name}': images[label, name][3] for label, name in images}
        numeric = results['agx'][0]['numeric']
        report['numeric'] = numeric
        timing = {}
        for label in ('timeBase', 'timeAgx'):
            timing[label] = {mode: {'medianMs': [r['timing'][mode].get('medianMs') for r in results[label]],
                                    'p90Ms': [r['timing'][mode].get('p90Ms') for r in results[label]],
                                    'available': all(r['timing'][mode].get('available') for r in results[label]),
                                    'sceneFormat': results[label][0]['timing'][mode].get('stats', {}).get('sceneFormat'),
                                    'size': [results[label][0]['timing'][mode].get('width'), results[label][0]['timing'][mode].get('height')]}
                             for mode in ('halo', 'sansHalo')}
        report['timing'] = timing
        report['errors'] = [e for label in results for run in results[label] for e in run['errors']]
        tolerance = lambda key, limit: numeric[key]['maxAbs'] <= limit
        rg11 = report['adapter'].get('rg11b10ufloatRenderable')
        checks = {
            'formats': ab['rg11']['sceneFormat'] == ('rg11b10ufloat' if rg11 else 'rgba16float') and ab['f16']['sceneFormat'] == 'rgba16float',
            'tonemapsExacts': all(tolerance('tonemap_' + n, 2e-3) for n in ('ferro', 'agx', 'aces', 'agx_exposed')),
            'grisMoyenCalibre': all(abs(numeric['agxMidGrey'][k] - numeric['agxMidGrey']['expected']) <= 2e-3 for k in ('got', 'ferroAt18', 'acesAt18')),
            'effetsEcran': tolerance('screenEffects', 2e-3),
            'tramage': numeric['dither']['maxLsb'] <= 1.001 and abs(numeric['dither']['meanLsb']) <= .1 and numeric['dither']['nonzero'] >= numeric['dither']['pixels'] // 2,
            'prefiltre': all(numeric['prefilter'][k]['maxAbs'] <= 2e-3 for k in ('bright', 'knee', 'clamp')),
            'dualKawase': tolerance('kawaseDown', 1e-3) and tolerance('kawaseUp', 1e-3) and tolerance('additive', 2e-3),
            'compositionHalo': tolerance('compositeBloom', 2e-3),
            'abF16': ab['f16']['interieurMonde']['maxDelta'] <= 1 and ab['f16']['exterieurSol']['maxDelta'] <= 1 and ab['f16']['cielCorrige']['maxDelta'] <= 2
                     and ab['f16']['interieurFond']['maxDelta'] <= 2,
            'abRg11': ab['rg11']['interieurMonde']['maxDelta'] <= 2 and ab['rg11']['exterieurSol']['maxDelta'] <= 2 and ab['rg11']['cielCorrige']['maxDelta'] <= 3
                      and ab['rg11']['interieurFond']['maxDelta'] <= 2,
            'fondExerce': all(ab[l]['interieurFond']['pixels'] > 1000 for l in ab),
            'halo': images['agx', 'exterieur-halo'][3]['bloomLevels'] == 4 and images['agx', 'exterieur-halo'][0] != images['agx', 'exterieur'][0],
            'tempsDisponibles': all(timing[l][m]['available'] for l in timing for m in timing[l]),
            'sansErreur': not report['errors'],
        }
        report['checks'] = checks
        report['passed'] = all(checks.values())
    (out / 'report.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
    summary = {k: report.get(k) for k in ('passed', 'adapter', 'checks', 'error')}
    summary['ab'] = {label: {k: (v['maxDelta'], v['changed']) if isinstance(v, dict) else v for k, v in rows.items()} for label, rows in (report.get('ab') or {}).items()}
    summary['timing'] = {l: {m: v['medianMs'] for m, v in t.items()} for l, t in (report.get('timing') or {}).items()}
    print(json.dumps(summary, ensure_ascii=False))
    if not report['passed']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
