#!/usr/bin/env python3
"""Render optional surface recipes and check compatibility in a real WebGL2 context.

python3 tests/ferro/materials-browser.py --chrome /usr/bin/chromium --headless --no-sandbox --angle swiftshader --baseline-ref 7ced617
No timing from this readback fixture is a game performance measurement.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tests'))
from chrome import Tube


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chrome', default=os.environ.get('CHROME') or shutil.which('chromium') or '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    parser.add_argument('--headless', action='store_true')
    parser.add_argument('--no-sandbox', action='store_true', help='For an isolated container without Chromium sandbox support')
    parser.add_argument('--angle', choices=['swiftshader', 'metal', 'vulkan', 'gl'])
    parser.add_argument('--baseline-ref')
    parser.add_argument('--output', type=Path, default=ROOT / 'work/materials-validation')
    args = parser.parse_args()
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    fixture = ROOT / 'tests/ferro/materials-browser.html'
    report = {'rendererSha256': hashlib.sha256((ROOT / 'src/ferro/renderer.js').read_bytes()).hexdigest(),
              'baseline': None, 'cases': [], 'compatibility': [], 'errors': [],
              'scope': 'WebGL2 shader, procedural surfaces, shelter and legacy image checks. No FPS qualification.'}
    baseline_page = None
    if args.baseline_ref:
        baseline = subprocess.check_output(['git', 'show', args.baseline_ref + ':src/ferro/renderer.js'], cwd=ROOT)
        source = out / 'renderer-before.js'
        source.write_bytes(baseline)
        baseline_page = out / 'before.html'
        baseline_page.write_text(fixture.read_text().replace('../../src/ferro/renderer.js', source.as_uri()))
        report['baseline'] = {'ref': args.baseline_ref, 'rendererSha256': hashlib.sha256(baseline).hexdigest()}

    with tempfile.TemporaryDirectory(prefix='ferro-surfaces-') as profile, tempfile.TemporaryFile(mode='w+') as log:
        flags = ['--remote-debugging-pipe', '--user-data-dir=' + profile, '--no-first-run',
                 '--disable-background-networking', '--disable-background-timer-throttling',
                 '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
                 '--disable-dev-shm-usage', '--window-size=640,400', '--allow-file-access-from-files']
        if args.headless:
            flags += ['--headless=new']
        if args.no_sandbox or (hasattr(os, 'geteuid') and os.geteuid() == 0):
            flags += ['--no-sandbox', '--disable-gpu-sandbox']
        if args.angle:
            flags += ['--use-gl=angle', '--use-angle=' + args.angle]
        if args.angle == 'swiftshader':
            flags += ['--enable-unsafe-swiftshader']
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

            def load(page):
                command('Page.navigate', {'url': page.as_uri()})
                command('Page.bringToFront')
                deadline = time.monotonic() + 30
                while not evaluate('!!globalThis.surfaceTest?.ready || !!globalThis.errors?.length'):
                    if time.monotonic() > deadline:
                        raise TimeoutError('Surface fixture did not initialize')
                    time.sleep(.05)
                errors = evaluate('globalThis.errors')
                assert not errors, errors
                env = evaluate('surfaceTest.environment')
                assert env['webglVersion'] == 2, env
                return env

            def sample(material, wet, outdoor, capture=None):
                result = evaluate(f'surfaceTest.sample({material},{wet},{str(outdoor).lower()})')
                png = result.pop('png')
                if capture:
                    (out / capture).write_bytes(base64.b64decode(png.split(',', 1)[1]))
                    result['capture'] = capture
                assert result['glError'] == 0, result
                assert 5 < result['mean'] < 250, result
                assert result['stats']['instances'] == 1, result
                return result

            report['environment'] = load(fixture)
            old_current = {}
            for material in [8, 10, 11, 14, 3, 9, 16, 21, 22, 23, 24]:
                for wet in [0, 1]:
                    old_current[(material, wet)] = sample(material, wet, True)
            for material in [21, 22, 23, 24, 25, 26, 27]:
                dry = sample(material, 0, True, f'surface-{material}-dry.png')
                wet = sample(material, 1, True, f'surface-{material}-wet.png')
                shelter_dry = sample(material, 0, False)
                shelter_wet = sample(material, 1, False)
                assert dry['hash'] != wet['hash'], ('Wetness must affect exposed surfaces', material)
                assert shelter_dry['hash'] == shelter_wet['hash'], ('Rain must not wet a sheltered surface', material)
                assert dry['std'] > .1, ('Procedural variation disappeared', material)
                assert dry['stats'] == wet['stats'], ('Wetness introduced geometry or a pass', material)
                report['cases'].extend([dry, wet, shelter_dry, shelter_wet])
            if baseline_page:
                load(baseline_page)
                for (material, wet), current in old_current.items():
                    original = sample(material, wet, True)
                    same = original['hash'] == current['hash']
                    report['compatibility'].append({'material': material, 'wet': wet, 'identical': same,
                                                    'baselineHash': original['hash'], 'currentHash': current['hash']})
                    assert same, ('Legacy surface changed', material, wet, original, current)
            report['errors'] = evaluate('errors')
            report['passed'] = not report['errors']
        except Exception as error:
            log.flush()
            log.seek(0)
            (out / 'browser-error.log').write_text(log.read())
            report['passed'] = False
            report['error'] = str(error)
            (out / 'report.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
            raise
        finally:
            try:
                browser.envoyer('Browser.close')
            except (RuntimeError, TimeoutError, BrokenPipeError):
                pass
            browser.fermer()

    try:
        from PIL import Image, ImageDraw, ImageFont
        labels = ['Asphalte', 'Béton', 'Roche', 'Métal peint', 'Sol organique', 'Écorce', 'Feuillage']
        images = [Image.open(out / f'surface-{m}-{state}.png').convert('RGB') for m in [21, 22, 23, 24, 25, 26, 27] for state in ['dry', 'wet']]
        width, height = images[0].size
        sheet = Image.new('RGB', (width * 2, (height + 36) * len(labels)), '#182024')
        draw = ImageDraw.Draw(sheet)
        try:
            font = ImageFont.truetype('DejaVuSans.ttf', 20)
        except OSError:
            font = ImageFont.load_default()
        for i, image in enumerate(images):
            x, y = (i % 2) * width, (i // 2) * (height + 36)
            sheet.paste(image, (x, y + 36))
            draw.text((x + 12, y + 7), labels[i // 2] + (' — sec' if i % 2 == 0 else ' — mouillé'), font=font, fill='#f1f4f5')
        sheet.save(out / 'surface-contact-sheet.png')
        report['contactSheet'] = 'surface-contact-sheet.png'
    except ImportError:
        report['contactSheet'] = None
    (out / 'report.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps({'passed': report['passed'], 'cases': len(report['cases']), 'legacyCases': len(report['compatibility']),
                      'environment': report['environment'], 'report': str(out / 'report.json'), 'contactSheet': report.get('contactSheet')}, ensure_ascii=False))


if __name__ == '__main__':
    main()
