#!/usr/bin/env python3
"""Qualification WebGL2 et WebGPU de la vraie passe vitre FERRO."""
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



def run(args, backend):
    report={'backend':backend,'passed':False}
    with tempfile.TemporaryDirectory(prefix='ferro-rosee-') as profile, tempfile.TemporaryFile(mode='w+') as log:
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
            url=(args.fixture_root / 'tests/ferro/window-dew.html').as_uri()
            command('Page.navigate',{'url':url+('?webgpu' if backend=='webgpu' else '')})
            command('Page.bringToFront')
            deadline=time.monotonic()+70
            while not evaluate('globalThis.ready||globalThis.errors?.length'):
                if time.monotonic()>deadline: raise TimeoutError(backend)
                time.sleep(.05)
            assert not evaluate('errors'), evaluate('errors')
            report.update(evaluate('test()'))
            assert report['backend']==backend and not report['errors'],report
            assert report['near']['dry']==report['disabled'],report
            assert report['near']['wet']==report['repeat'],report
            assert report['ordinary']==report['other'],report
            if not args.witness:
                assert report['near']['count']>160 and report['near']['outside']==0,report
                assert report['rotation']['count']>100,report
                assert report['far']['dry']==report['far']['wet'] and report['farPlain']['count']>5,report
                assert report['near']['mask']==report['steady']['mask'],report
            report['passed']=True
            evaluate('finish()')
        except Exception as error:
            report['error']=str(error)
        finally:
            try: browser.envoyer('Browser.close')
            except (RuntimeError,TimeoutError,BrokenPipeError): pass
            browser.fermer()
    return report


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chrome',default=CHROME)
    parser.add_argument('--fixture-root',type=Path,default=ROOT)
    parser.add_argument('--witness',action='store_true',help='Ancien renderer sans opt-in')
    parser.add_argument('--compare-witness',type=Path,help='Rapport JSON de la version sans l’option')
    args=parser.parse_args()
    reports=[run(args,name) for name in ('webgl2','webgpu')]
    print(json.dumps(reports,ensure_ascii=False))
    if not all(report['passed'] for report in reports): raise SystemExit(1)
    if args.compare_witness:
        witnesses=json.loads(args.compare_witness.read_text())
        for report,witness in zip(reports,witnesses,strict=True):
            assert report['backend']==witness['backend'] and witness['passed']
            for name in ('near','rotation','far','steady'):
                assert report[name]['dry']==witness[name]['dry'],(report['backend'],name)
            assert report['ordinary']==witness['ordinary']
        print('Vitres sèches et effets ordinaires : mêmes empreintes RGB que le témoin.',file=sys.stderr)
