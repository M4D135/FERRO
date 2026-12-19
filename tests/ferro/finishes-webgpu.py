#!/usr/bin/env python3
"""Qualification WebGPU locale ; Chrome headless, aucune fenêtre de jeu."""
import argparse
import base64
import hashlib
import json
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
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--software', action='store_true')
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='ferro-finitions-') as profile, (args.output/'chrome.log').open('w+') as log:
        flags = ['--headless=new', '--remote-debugging-pipe', '--user-data-dir=' + profile,
                 '--no-first-run', '--disable-background-networking', '--allow-file-access-from-files',
                 '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
                 '--window-size=660,420', '--enable-unsafe-webgpu']
        if args.software:
            flags += ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
        with_tube(args.chrome, flags, log, args.output, args.software)


def with_tube(chrome, flags, log, output, software):
    tube = Tube(chrome, flags + ['about:blank'], log)
    try:
        tab = tube.envoyer('Target.createTarget', {'url': 'about:blank'})['targetId']
        session = tube.envoyer('Target.attachToTarget', {'targetId': tab, 'flatten': True})['sessionId']

        def cmd(method, p=None):
            return tube.envoyer(method, p, session)

        def evaluate(expression):
            result = cmd('Runtime.evaluate', {'expression': expression, 'returnByValue': True, 'awaitPromise': True})
            if 'exceptionDetails' in result:
                raise RuntimeError(result['exceptionDetails'])
            return result.get('result', {}).get('value')

        cmd('Emulation.setDeviceMetricsOverride', {'width':640, 'height':400, 'deviceScaleFactor':1, 'mobile':False})
        cmd('Page.navigate', {'url':(ROOT/'tests/ferro/finishes-webgpu.html').as_uri()})
        deadline = time.monotonic() + 15
        while not evaluate('typeof finishesQA !== "undefined"'):
            if time.monotonic() > deadline:
                raise TimeoutError(evaluate('document.body?.innerText'))
            time.sleep(.05)
        results = evaluate('finishesQA.run()')
        results['softwareRequested'] = software
        for case in results['cas']:
            pixels = base64.b64decode(case.pop('png').split(',',1)[1])
            (output/(case['nom']+'.png')).write_bytes(pixels)
            case['sha256'] = hashlib.sha256(pixels).hexdigest()
        (output/'resultats.json').write_text(json.dumps(results,indent=2,ensure_ascii=False)+'\n')
        cases, diffs = results['cas'], results['differences']
        assert all(not c['errors'] and not c['stats']['errors'] for c in cases),cases
        assert all(c['stats']['layers']==1 and c['stats']['pbr']=='images' for c in cases),cases
        assert len({(c['stats']['triangles'],c['stats']['drawCalls'],c['stats']['pipelines']) for c in cases})==1,cases
        assert cases[0]['count']==cases[1]['count']==0 and cases[2]['count']>1000,cases
        assert diffs[0]['pixels']==0 and all(d['significatifs']>300 for d in diffs[1:]),diffs
        assert diffs[1]['occulteur']==diffs[2]['occulteur']==0,diffs
        assert all(c['maximum']>3 for c in cases),cases
        print(json.dumps(results,indent=2,ensure_ascii=False))
    finally:
        try:
            tube.envoyer('Browser.close')
        except (RuntimeError, TimeoutError, BrokenPipeError):
            pass
        tube.fermer()


if __name__ == '__main__':
    main()
