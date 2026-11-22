#!/usr/bin/env python3
"""Compare the public terrain API against an unmodified renderer in Chromium/WebGL2."""
import argparse
import html
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline', required=True, type=Path, help='Reference renderer.js')
    parser.add_argument('--chrome', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='ferro-terrain-') as name:
        work = Path(name)
        shutil.copyfile(args.baseline, work / 'baseline.js')
        shutil.copyfile(ROOT / 'src/ferro/renderer.js', work / 'candidate.js')
        page = work / 'test.html'
        shutil.copyfile(Path(__file__).with_suffix('.html'), page)
        command = [str(args.chrome), '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
                   '--disable-background-networking', '--no-first-run', '--disable-component-update',
                   '--user-data-dir=' + str(work / 'profile'), '--use-angle=swiftshader',
                   '--enable-unsafe-swiftshader', '--dump-dom', page.as_uri()]
        result = subprocess.run(command, capture_output=True, check=True, timeout=100, text=True)
    match = re.search(r'<pre id="bilan">(.*?)</pre>', result.stdout)
    assert match, 'The fixture did not produce its report'
    report = json.loads(html.unescape(match[1]))
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(report, indent=2) + '\n')
    assert 'SwiftShader' in report.get('GPU', ''), report
    assert not report['erreurs'] and len(report['default']) == 60, report['erreurs']
    assert all(x['nappe']['max'] == x['objet']['max'] == 0 for x in report['default'])
    assert len(report['interpolation']) == 2
    for x in report['interpolation']:
        assert x['diagonalePlate']['max'] > 5 and x['differenceVisible']['max'] > 5, x
        assert x['diagonaleLisse']['max'] <= 1 and x['constante']['max'] <= 1, x
        assert x['retourPlat']['max'] == 0, x
    print('120 matching baseline renders and 2 verified continuous terrain gradients.')


if __name__ == '__main__':
    main()
