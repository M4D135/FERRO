#!/usr/bin/env python3
"""LOT 0.1 de FERRO 0.4 : rendre les effets natifs WGSL sur le vrai moteur WebGPU de Chrome et lire leurs pixels.

Anneaux (rapport intérieur), poids de brouillard par instance et éclairage des effets `lit`. Pas une mesure de
performance. Pipe CDP uniquement : aucun port, aucun service.
"""
import argparse
import json
from pathlib import Path
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tests'))
from chrome import Tube

CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'


def luminance(rgb):
    return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chrome', default=CHROME)
    parser.add_argument('--output', type=Path, default=ROOT / 'work/fx-webgpu')
    args = parser.parse_args()
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    report = {'passed': False, 'scope': 'fx.wgsl natif : anneaux, brouillard par instance, effets éclairés (pixels lus hors boucle).'}
    with tempfile.TemporaryDirectory(prefix='ferro-fx-') as profile, tempfile.TemporaryFile(mode='w+') as log:
        flags = ['--remote-debugging-pipe', '--user-data-dir=' + profile, '--no-first-run', '--disable-background-networking',
                 '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
                 '--disable-backgrounding-occluded-windows', '--window-size=640,400', '--allow-file-access-from-files']
        browser = Tube(args.chrome, flags + ['about:blank'], log)
        try:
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
            command('Page.navigate', {'url': (ROOT / 'tests/ferro/fx-webgpu.html').as_uri()})
            command('Page.bringToFront')
            deadline = time.monotonic() + 60
            while not evaluate('globalThis.gpuTest?.ready || globalThis.errors?.length'):
                if time.monotonic() > deadline:
                    raise TimeoutError('fixture WebGPU non initialisée')
                time.sleep(.05)
            assert not evaluate('errors'), evaluate('errors')
            report['adapter'] = evaluate('(async()=>{const a=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});return {vendor:a.info.vendor,architecture:a.info.architecture};})()')
            ring = {inner: evaluate(f'gpuTest.cases.ring({inner})') for inner in (.2, .8)}
            fog = {str(weight): evaluate(f'gpuTest.cases.fog({json.dumps(weight)})') for weight in (None, 0, .3)}
            lit = {str(flag): evaluate(f'gpuTest.cases.lit({json.dumps(flag)})') for flag in (False, True)}
            report.update(ring=ring, fog=fog, lit=lit)
            for case in [*ring.values(), *fog.values(), *lit.values()]:
                assert case['backend'] == 'webgpu' and case['fxInstances'] == 1 and not case['errors'], case
            # 2,4 m du centre : couvert à 0,2, dans le trou à 0,8.
            covered, hole = luminance(ring[.2]['samples'][0]), luminance(ring[.8]['samples'][0])
            report['ringContrast'] = covered - hole
            assert covered - hole > 15, ('anneau : le rapport intérieur ne déforme pas la couronne', covered, hole)
            # Brouillard : la teinte rouge du grand effet lointain revient quand son poids baisse.
            redness = {k: v['samples'][0][0] - v['samples'][0][2] for k, v in fog.items()}
            report['fogRedness'] = redness
            assert redness['0'] > redness['0.3'] > redness['None'] + 10, ('brouillard par instance sans effet', redness)
            # Éclairage : droite (face au soleil) plus claire que gauche, symétrique sans `lit`.
            spread = {k: luminance(v['samples'][1]) - luminance(v['samples'][0]) for k, v in lit.items()}
            report['litSpread'] = spread
            assert spread['True'] > 15 and abs(spread['False']) < 6, ('effet éclairé sans relief solaire', spread)
            report['errors'] = evaluate('errors.concat(gpuTest.renderer.stats.errorEvents)')
            report['passed'] = not report['errors']
            evaluate('gpuTest.renderer.dispose();true')
        except Exception as error:
            report['error'] = str(error)
        finally:
            try:
                browser.envoyer('Browser.close')
            except (RuntimeError, TimeoutError, BrokenPipeError):
                pass
            browser.fermer()
    (out / 'report.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps({k: report.get(k) for k in ('passed', 'adapter', 'ringContrast', 'fogRedness', 'litSpread', 'error')}, ensure_ascii=False))
    if not report['passed']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
