#!/usr/bin/env python3
"""LOT 0.4 de FERRO 0.4 (0.3.40) : cuisson d'amorçage boot_bake.wgsl sur le vrai moteur WebGPU de Chrome.

1. Cuisson seule, relue sur le GPU :
   - couches PBR de FMaterials contre ses canvas (niveau 0), puis chaque mip contre la moyenne 2×2 de son niveau
     précédent, en linéaire pour diff ;
   - 16 motifs-mères : pente stockée contre les hauteurs voisines, au bord de la tuile comme à l'intérieur
     (périodicité), statistiques, mips ;
   - LUT de BRDF contre une intégration en double précision aux mêmes échantillons ;
   - temps GPU de la cuisson complète et de l'ancien dessin des canvas sur le CPU.
2. A/B de l'image entière contre la 0.3.39 (canvas envoyés) avec la même banque, courbe `ferro`, sans halo ni
   tramage : sol d'asphalte et murs de béton qui lisent les deux couches PBR.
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
MODULES = ['materials.js', 'render-shared.js', 'webgpu-shaders.js', 'webgpu-renderer.js']
# Cuisson mesurée sur vrai GPU Mac : 0.3.52 = 0,27 ms, 0.3.54 = 4,6 ms, une seule fois au
# démarrage (Claude, 11/12/2026) — le budget passe de 0,3 à 6 ms pour la bibliothèque de sols
# étendue (familles 8 et 9 du terrain) ; la mesure reste une seule fois au démarrage.
# 0.3.61 = 15,6 ms avec le catalogue de matières (neuf couches de plus, 15 en tout), toujours une seule fois au
# démarrage (Claude, 13/12/2026) : le budget passe à 24 ms.
# 0.3.63 = 23,6 ms (médiane) pour 16 matières, 22 couches ; le catalogue complet visé (35 matières, 41 couches)
# est attendu vers 45 ms, toujours payés une seule fois au démarrage (Claude, 13/12/2026) : le budget passe à 48 ms.
BUDGET_MS = 48


def png(path, width, height, rgb):
    rows = b''.join(b'\0' + rgb[y * width * 3:(y + 1) * width * 3] for y in range(height))
    chunk = lambda kind, data: struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
                     + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))


def page(path, modules, width, height):
    scripts = ''.join(f'<script src="{m.as_uri()}"></script>' for m in modules)
    path.write_text('<!doctype html><meta charset="utf-8"><title>FERRO — cuisson d’amorçage</title>'
                    f'<style>html,body{{margin:0;background:#20282c}}canvas{{display:block;width:{width}px;height:{height}px}}</style>'
                    '<canvas id="scene"></canvas>' + scripts
                    + f'<script src="{(ROOT / "tests/ferro/boot-bake-webgpu.js").as_uri()}"></script>')


def compare(base, candidate):
    histogram = [0, 0, 0, 0]
    worst = 0
    for i in range(0, len(base), 3):
        d = max(abs(base[i + c] - candidate[i + c]) for c in range(3))
        worst = max(worst, d)
        histogram[min(d, 3)] += 1
    return {'max': worst, 'pixels': len(base) // 3, 'histogram': {'0': histogram[0], '1': histogram[1], '2': histogram[2], '3+': histogram[3]}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chrome', default=CHROME)
    parser.add_argument('--drapeaux', default='', help='drapeaux Chrome supplémentaires séparés par des espaces (WebGPU logiciel : --enable-unsafe-webgpu --use-angle=vulkan …)')
    parser.add_argument('--baseline', default='951571e', help='révision Git de référence (0.3.39 par défaut)')
    parser.add_argument('--output', type=Path, default=ROOT / 'work/boot-bake-webgpu')
    parser.add_argument('--runs', type=int, default=40)
    parser.add_argument('--delai-page', type=int, default=90, help='délai d’initialisation de la page, en secondes')
    parser.add_argument('--delai-eval', type=int, default=60, help='délai des appels CDP lourds (bake, capture), en secondes')
    args = parser.parse_args()
    out = args.output.resolve()
    (out / 'base').mkdir(parents=True, exist_ok=True)
    for name in MODULES:
        data = subprocess.check_output(['git', 'show', f'{args.baseline}:src/ferro/{name}'], cwd=ROOT)
        (out / 'base' / name).write_bytes(data)
    pages = {'base': out / 'base.html', 'candidate': out / 'candidate.html'}
    page(pages['base'], [out / 'base' / m for m in MODULES], 640, 400)
    page(pages['candidate'], [ROOT / 'src/ferro' / m for m in MODULES], 640, 400)
    runs = [('bake', 'candidate'), ('base', 'base'), ('candidate', 'candidate'), ('base', 'base'), ('candidate', 'candidate'),
            ('base', 'base'), ('candidate', 'candidate')]
    report = {'passed': False, 'baseline': args.baseline, 'budgetMs': BUDGET_MS,
              'scope': 'boot_bake.wgsl : couches PBR de FMaterials, motifs-mères, LUT de BRDF et leurs mips relus sur le GPU ; '
                       'temps GPU de la cuisson ; A/B de l’image entière contre la 0.3.39 avec la même banque.'}
    results = {}
    with tempfile.TemporaryDirectory(prefix='ferro-bake-') as profile, tempfile.TemporaryFile(mode='w+') as log:
        flags = ['--remote-debugging-pipe', '--user-data-dir=' + profile, '--no-first-run', '--disable-background-networking',
                 '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
                 '--disable-backgrounding-occluded-windows', '--window-size=1280,800', '--allow-file-access-from-files',
                 # Horodatages GPU exacts : sans ce drapeau, Chrome les arrondit par pas de 65,536 µs, un cinquième du budget.
                 '--enable-webgpu-developer-features']
        if args.drapeaux.strip():
            flags += args.drapeaux.split()
        browser = Tube(args.chrome, flags + ['about:blank'], log)
        try:
            for label, modules_label in runs:
                target = browser.envoyer('Target.createTarget', {'url': 'about:blank'})['targetId']
                session = browser.envoyer('Target.attachToTarget', {'targetId': target, 'flatten': True})['sessionId']

                def command(method, params=None, delai=60):
                    return browser.envoyer(method, params, session, delai=delai)

                def evaluate(code, delai=None):
                    value = command('Runtime.evaluate', {'expression': code, 'returnByValue': True, 'awaitPromise': True}, delai=delai if delai is not None else args.delai_eval)
                    if value.get('exceptionDetails'):
                        raise AssertionError(value['exceptionDetails'])
                    return value.get('result', {}).get('value')

                command('Runtime.enable')
                command('Page.enable')
                command('Emulation.setDeviceMetricsOverride', {'width': 640, 'height': 400, 'deviceScaleFactor': 1, 'mobile': False})
                command('Page.navigate', {'url': pages[modules_label].as_uri()})
                command('Page.bringToFront')
                deadline = time.monotonic() + args.delai_page
                while not evaluate('globalThis.gpuTest?.ready || globalThis.errors?.length'):
                    if time.monotonic() > deadline:
                        raise TimeoutError('page WebGPU non initialisée : ' + label)
                    time.sleep(.05)
                assert not evaluate('errors'), (label, evaluate('errors'))
                if label == 'bake':
                    results['bake'] = evaluate(f'gpuTest.bake({args.runs})', delai=args.delai_eval)
                else:
                    results.setdefault(label, []).append(evaluate('gpuTest.capture()', delai=args.delai_eval))
                    evaluate('gpuTest.dispose()')
                results.setdefault('errors', []).extend(evaluate('errors') or [])
                browser.envoyer('Target.closeTarget', {'targetId': target})
        except Exception as error:
            report['error'] = repr(error)
        finally:
            try:
                browser.envoyer('Browser.close')
            except (RuntimeError, TimeoutError, BrokenPipeError):
                pass
            browser.fermer()
    if 'error' in report:
        (out / 'boot-bake-webgpu.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
        print(json.dumps(report, indent=2, ensure_ascii=False))
        return 1

    bake = results['bake']
    sheet = bake.pop('sheet')
    png(out / 'motifs-meres.png', sheet['width'], sheet['height'], base64.b64decode(sheet['pixels']))
    base, candidate = results['base'], results['candidate']
    pixels = {label: [base64.b64decode(run['pixels']) for run in results[label]] for label in ('base', 'candidate')}
    width, height = candidate[0]['width'], candidate[0]['height']
    png(out / 'scene-0340.png', width, height, pixels['candidate'][0])
    png(out / 'scene-0339.png', width, height, pixels['base'][0])
    ab = compare(pixels['base'][0], pixels['candidate'][0])
    repeat = {label: max(compare(pixels[label][0], p)['max'] for p in pixels[label][1:]) for label in pixels}
    for run in base + candidate:
        run.pop('pixels')
    motifs = bake['motifs']
    checks = {
        'sansErreur': not results.get('errors') and bake['validation'] is None
                      and all(not run['stats']['errors'] for run in base + candidate),
        'pbrNiveau0': all(row['max'] <= 1 for kind in bake['pbr'].values() for row in kind['level0']),
        'pbrMips': all(kind['mipsMax'] <= 1 for kind in bake['pbr'].values()),
        'motifsPeriodiques': all(m['seam']['max'] <= 3 and m['inner']['max'] <= 3 for m in motifs),
        'motifsMips': bake['motifMipsMax'] <= 1,
        'motifsCentres': all(abs(m['mean']) < .35 and m['std'] > .1 for m in motifs),
        'lut': bake['lut']['alphaOne'] and max(bake['lut']['maxError']) <= 2e-3 and bake['lut']['energyMax'] <= 1.002
               and .99 <= bake['lut']['smoothRow']['min'] and bake['lut']['smoothRow']['max'] <= 1.002,
        # Passe de cuisson + copie de diff vers sa texture sRGB, médianes à chaud (GPU à son régime de travail, seul).
        'budgetGpu': bake['timestamps'] and bake['timing']['bakeTotalMedianMs'] is not None and bake['timing']['bakeTotalMedianMs'] < BUDGET_MS,
        'banqueCuiteSansCanvas': all(run['bankLoaded'] == 0 and run['stats']['bootBake']['pbr'] == 'gpu' for run in candidate),
        'baseEnImages': all(run['bankLoaded'] == 2 and run['stats']['pbrLayers'] == 2 for run in base),
        'imageAB': ab['max'] <= 2,
        'imagesStables': repeat['base'] == 0 and repeat['candidate'] == 0,
    }
    report.update({'passed': all(checks.values()), 'checks': checks, 'bake': bake, 'ab': ab, 'repeat': repeat,
                   'creation': {label: {'loadedMs': statistics.median(r['loadedMs'] for r in results[label]),
                                        'createdMs': statistics.median(r['createdMs'] for r in results[label]),
                                        'runs': [{'loadedMs': r['loadedMs'], 'createdMs': r['createdMs']} for r in results[label]]}
                                for label in ('base', 'candidate')},
                   'stats': {label: results[label][0]['stats'] for label in ('base', 'candidate')}})
    (out / 'boot-bake-webgpu.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps({'passed': report['passed'], 'checks': checks,
                      'timing': {k: v for k, v in bake['timing'].items() if k != 'samples'}, 'ab': ab,
                      'creation': {k: {a: v[a] for a in ('loadedMs', 'createdMs')} for k, v in report['creation'].items()}},
                     indent=2, ensure_ascii=False))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    sys.exit(main())
