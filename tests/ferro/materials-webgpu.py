#!/usr/bin/env python3
"""Compile every generated shader module and render the optional WebGPU surfaces.

This fixture verifies pipelines and pixels; its readbacks are not a benchmark.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tests'))
from chrome import Tube


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chrome', required=True)
    parser.add_argument('--racing', action='store_true', help='Exercise vehicle contact, detail depth, baked depth and PCSS')
    parser.add_argument('--headless', action='store_true')
    parser.add_argument('--no-sandbox', action='store_true')
    parser.add_argument('--swiftshader', action='store_true', help='Software validation only; no hardware performance claim')
    parser.add_argument('--vulkan-compositor', action='store_true', help='Use a Vulkan compositor in a headless Linux environment')
    parser.add_argument('--output', type=Path, default=ROOT / 'work/materials-webgpu')
    args = parser.parse_args()
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    report = {'passed': False, 'scope': 'All generated WGSL modules, main renderer pipelines and fourteen surface renders. No game FPS or hardware GPU qualification.',
              'sourceSha256': {name: hashlib.sha256((ROOT / 'src/ferro' / name).read_bytes()).hexdigest()
                               for name in ['render-shared.js', 'webgpu-renderer.js', 'webgpu-shaders.js']},
              'modules': [], 'cases': [], 'errors': []}
    with tempfile.TemporaryDirectory(prefix='ferro-webgpu-') as profile, tempfile.TemporaryFile(mode='w+') as log:
        flags = ['--remote-debugging-pipe', '--user-data-dir=' + profile, '--no-first-run',
                 '--disable-background-networking', '--disable-background-timer-throttling',
                 '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
                 '--disable-dev-shm-usage', '--window-size=640,400', '--allow-file-access-from-files']
        if args.headless:
            flags += ['--headless=new']
        if args.no_sandbox or (hasattr(os, 'geteuid') and os.geteuid() == 0):
            flags += ['--no-sandbox', '--disable-gpu-sandbox']
        if args.swiftshader:
            flags += ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--use-vulkan=swiftshader']
        if args.vulkan_compositor:
            flags += ['--enable-features=Vulkan', '--disable-vulkan-surface']
        report['browserFlags'] = [flag for flag in flags if not flag.startswith('--user-data-dir=')]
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
            command('Page.navigate', {'url': (ROOT / 'tests/ferro/materials-webgpu.html').as_uri() + ('?racing' if args.racing else '')})
            command('Page.bringToFront')
            deadline = time.monotonic() + 90
            while not evaluate('globalThis.gpuTest?.ready || globalThis.errors?.length'):
                if time.monotonic() > deadline:
                    raise TimeoutError('WebGPU fixture did not initialize')
                time.sleep(.05)
            report.update(evaluate('({supported:gpuTest.supported,environment:gpuTest.environment,modules:gpuTest.modules,errors})'))
            assert not report['errors'], report['errors']
            render_programs = ['world', 'worldPhoto', 'sky', 'fx', 'post', 'ssr', 'crowd', 'crowdShadow', 'crowdPoint']
            expected = {(name, stage) for name in render_programs for stage in ('vertex', 'fragment')}
            expected.update({('depth', 'vertex'), ('depth', 'fragmentMasked'), ('world', 'fragmentMasked'),
                             ('worldPhoto', 'fragmentMasked'), ('bootBake', 'compute')})
            compiled = {(item['name'], item['stage']) for item in report['modules']}
            assert expected == compiled, (expected - compiled, compiled - expected)
            report['rendererInitialized'] = True
            for material in [21, 22, 23, 24, 25, 26, 27]:
                hashes = []
                for wet in [0, 1]:
                    result = evaluate(f'gpuTest.sample({material},{wet})')
                    png = result.pop('png')
                    filename = f'surface-{material}-{"wet" if wet else "dry"}.png'
                    (out / filename).write_bytes(base64.b64decode(png.split(',', 1)[1]))
                    result['capture'] = filename
                    report['cases'].append(result)
                    assert not result['errors'], result
                    assert result['stats']['backend'] == 'webgpu', result
                    assert result['stats']['pipelineCount'] >= 15, result
                    assert result['stats']['msaa'] == 4, result
                    assert result['stats']['instances'] == 1, result
                    assert 5 < result['mean'] < 250 and result['std'] > .1, result
                    hashes.append(result['hash'])
                assert hashes[0] != hashes[1], ('Wetness has no visible effect', material)
            if args.racing:
                racing = evaluate('gpuTest.sample(21,0,true)')
                racing.pop('png')
                assert racing['photo'] == {'contacts':1,'tuile':True,'loin':True,'penombre':'pcss','loinTaille':256}, racing
                assert racing['farReport']['instances'] == 2 and racing['farReport']['appels'] > 0, racing
                assert racing['hash'] != report['cases'][0]['hash'], racing
                report['racing'] = racing
                report['optionsLegeres'] = evaluate('gpuTest.optionsLegeres()')
                assert report['optionsLegeres'] == [[0,0,0,False,False],[4,1024,512,False,True],[0,2048,1024,False,True],[4,0,0,False,False]]
                report['surfaces'] = evaluate('gpuTest.surfacesPersonnalisees()')
                for i, surface in enumerate(report['surfaces']):
                    left, right, occluded = surface['pixels']
                    assert surface['samples'] == [1,4][i % 2] and surface['reflect'] == (i >= 2) and not surface['errors'], surface
                    assert left[0] > 200 and max(left[1:]) < 40 and right[1] > 200 and max(right[::2]) < 40 and occluded != right and occluded != left, surface

            report['errors'] = evaluate('errors.concat(gpuTest.renderer.stats.errorEvents)')
            report['passed'] = not report['errors']
            evaluate('gpuTest.renderer.dispose();true')
        except Exception as error:
            report['error'] = str(error)
            try:
                report['lastRendererStats'] = evaluate('globalThis.gpuTest?.renderer?.stats')
                report['errors'] = evaluate('(globalThis.errors||[]).concat(globalThis.gpuTest?.renderer?.stats?.errorEvents||[])')
            except Exception:
                pass
        finally:
            try:
                browser.envoyer('Browser.close')
            except (RuntimeError, TimeoutError, BrokenPipeError):
                pass
            browser.fermer()
            log.flush()
            log.seek(0)
            (out / 'browser.log').write_text(log.read())
    (out / 'report.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps({'passed': report['passed'], 'modules': len(report['modules']), 'cases': len(report['cases']), 'errors': report['errors'], 'error': report.get('error'), 'report': str(out / 'report.json')}, ensure_ascii=False))
    if not report['passed']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
