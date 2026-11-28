#!/usr/bin/env python3
"""LOT 0.2 de FERRO 0.4 : monde opaque sans discard et monde masqué, sur le vrai moteur WebGPU de Chrome.

Charge la même scène avec les modules WebGPU de référence (0.3.37 par défaut) puis avec les modules candidats de
src/ferro. Compare les pixels d'une scène qui mêle opaques, fondus d'opacité, prairie à couverture partielle, plans de
mer troués et ombres ; mesure le temps GPU d'une scène à fort recouvrement (requêtes d'horodatage du moteur, médiane
de 90 images après chauffe, deux tours alternés). Pipe CDP uniquement : aucun port, aucun service.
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
VARIANTS = ['complet', 'sansTrou', 'sansCouverture']


def png(path, width, height, rgb):
    rows = b''.join(b'\0' + rgb[y * width * 3:(y + 1) * width * 3] for y in range(height))
    chunk = lambda kind, data: struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
                     + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))


def page(path, modules):
    scripts = ''.join(f'<script src="{m.as_uri()}"></script>' for m in modules)
    path.write_text('<!doctype html><meta charset="utf-8"><title>FERRO — monde opaque et masqué</title>'
                    '<style>html,body{margin:0;background:#20282c}canvas{display:block;width:640px;height:400px}</style>'
                    '<canvas id="scene"></canvas>' + scripts
                    + f'<script src="{(ROOT / "tests/ferro/masked-webgpu.js").as_uri()}"></script>')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chrome', default=CHROME)
    parser.add_argument('--baseline', default='dd9f53d', help='révision Git de référence (0.3.37 par défaut)')
    parser.add_argument('--output', type=Path, default=ROOT / 'work/masked-webgpu')
    args = parser.parse_args()
    out = args.output.resolve()
    (out / 'base').mkdir(parents=True, exist_ok=True)
    for name in MODULES:
        data = subprocess.check_output(['git', 'show', f'{args.baseline}:src/ferro/{name}'], cwd=ROOT)
        (out / 'base' / name).write_bytes(data)
    pages = {'base': out / 'base.html', 'candidate': out / 'candidate.html'}
    page(pages['base'], [out / 'base' / m for m in MODULES])
    page(pages['candidate'], [ROOT / 'src/ferro' / m for m in MODULES])
    report = {'passed': False, 'baseline': args.baseline,
              'scope': 'Monde opaque sans discard et monde masqué : pixels comparés à la référence, temps GPU sous recouvrement.'}
    runs = {'base': [], 'candidate': []}
    with tempfile.TemporaryDirectory(prefix='ferro-masked-') as profile, tempfile.TemporaryFile(mode='w+') as log:
        flags = ['--remote-debugging-pipe', '--user-data-dir=' + profile, '--no-first-run', '--disable-background-networking',
                 '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
                 '--disable-backgrounding-occluded-windows', '--window-size=640,400', '--allow-file-access-from-files']
        browser = Tube(args.chrome, flags + ['about:blank'], log)
        try:
            for label in ['base', 'candidate', 'base', 'candidate']:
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
                command('Emulation.setDeviceMetricsOverride', {'width': 640, 'height': 400, 'deviceScaleFactor': 1, 'mobile': False})
                command('Page.navigate', {'url': pages[label].as_uri()})
                command('Page.bringToFront')
                deadline = time.monotonic() + 90
                while not evaluate('globalThis.gpuTest?.ready || globalThis.errors?.length'):
                    if time.monotonic() > deadline:
                        raise TimeoutError('fixture WebGPU non initialisée : ' + label)
                    time.sleep(.05)
                assert not evaluate('errors'), (label, evaluate('errors'))
                report.setdefault('adapter', evaluate('(async()=>{const a=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});return {vendor:a.info.vendor,architecture:a.info.architecture};})()'))
                mixed = {variant: evaluate(f'gpuTest.cases.mixed({json.dumps(variant)})') for variant in VARIANTS}
                overdraw = evaluate('gpuTest.cases.overdraw()')
                errors = evaluate('errors.concat(gpuTest.renderer.stats.errorEvents)')
                evaluate('gpuTest.renderer.dispose();true')
                browser.envoyer('Target.closeTarget', {'targetId': target})
                runs[label].append({'mixed': mixed, 'overdraw': overdraw, 'errors': errors})
        except Exception as error:
            report['error'] = str(error)
        finally:
            try:
                browser.envoyer('Browser.close')
            except (RuntimeError, TimeoutError, BrokenPipeError):
                pass
            browser.fermer()
    if 'error' not in report:
        decode = lambda run, variant: base64.b64decode(run['mixed'][variant]['pixels'])
        def changed(a, b):
            return sum(1 for i in range(0, len(a), 3) if a[i:i + 3] != b[i:i + 3])
        images = {label: {v: decode(runs[label][0], v) for v in VARIANTS} for label in runs}
        for label in runs:
            first = runs[label][0]['mixed']['complet']
            png(out / f'{label}.png', first['width'], first['height'], images[label]['complet'])
            for run in runs[label]:
                for v in VARIANTS:
                    assert decode(run, v) == images[label][v], label + ' : rendu non déterministe (' + v + ')'
        a, b = images['base']['complet'], images['candidate']['complet']
        report['mixed'] = {'pixels': len(a) // 3, 'changedPixels': {v: changed(images['base'][v], images['candidate'][v]) for v in VARIANTS},
                           'maxChannelDelta': max(abs(x - y) for x, y in zip(a, b)),
                           'distinctColours': len({a[i:i + 3] for i in range(0, len(a), 21)}),
                           'exercised': {v: changed(images['candidate']['complet'], images['candidate'][v]) for v in VARIANTS[1:]},
                           'base': runs['base'][0]['mixed']['complet']['stats'], 'candidate': runs['candidate'][0]['mixed']['complet']['stats']}
        timing = {}
        for label in runs:
            rows = [run['overdraw'] for run in runs[label]]
            timing[label] = {'available': all(r.get('available') for r in rows), 'medianMs': [r.get('medianMs') for r in rows],
                             'p10Ms': [r.get('p10Ms') for r in rows], 'p90Ms': [r.get('p90Ms') for r in rows],
                             'samples': [r.get('samples') for r in rows], 'maskedDrawCalls': [r.get('maskedDrawCalls') for r in rows]}
        report['overdraw'] = timing
        report['errors'] = [e for label in runs for run in runs[label] for e in run['errors']]
        checks = {
            'pixelsIdentiques': all(n == 0 for n in report['mixed']['changedPixels'].values()),
            'rejetsExerces': all(n > 0 for n in report['mixed']['exercised'].values()),
            'sceneNonTriviale': report['mixed']['distinctColours'] > 200,
            'masquesTracesAPart': (report['mixed']['candidate'].get('maskedDrawCalls') or 0) > 0,
            'appelsInchanges': report['mixed']['candidate']['drawCalls'] == report['mixed']['base']['drawCalls'],
            'recouvrementSansMasque': all(v == 0 for v in timing['candidate']['maskedDrawCalls']),
            'sansErreur': not report['errors'],
        }
        if timing['base']['available'] and timing['candidate']['available']:
            base_ms = statistics.median(timing['base']['medianMs'])
            cand_ms = statistics.median(timing['candidate']['medianMs'])
            report['overdraw']['ratio'] = cand_ms / base_ms if base_ms else None
            checks['pasPlusLent'] = cand_ms <= base_ms * 1.1
        report['checks'] = checks
        report['passed'] = all(checks.values())
    (out / 'report.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
    summary = {k: report.get(k) for k in ('passed', 'adapter', 'checks', 'error')}
    summary['mixed'] = {k: v for k, v in (report.get('mixed') or {}).items() if k in ('changedPixels', 'maxChannelDelta', 'distinctColours', 'exercised')}
    summary['overdraw'] = {k: {m: v.get(m) for m in ('medianMs',)} if isinstance(v, dict) else v for k, v in (report.get('overdraw') or {}).items()}
    print(json.dumps(summary, ensure_ascii=False))
    if not report['passed']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
