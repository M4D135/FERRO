#!/usr/bin/env python3
"""Run original EMPRISE render contracts against baseline and candidate FERRO.

The isolated fixture is an exact, pinned source snapshot. This checks the real
host hooks without modifying the host or claiming a complete city/gameplay run.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
MODULES = ['renderer.js', 'backends.js', 'webgpu-shaders.js', 'webgpu-renderer.js']
# Historical host harness incompatibilities, observed on canonical 0.3.15.
# They remain visible failures, and only an identical candidate failure is accepted.
BASELINE_FAILURES = {
    'renderer-overlay.mjs': 'ReferenceError: photoOverlay is not defined',
    'webgpu-renderer.mjs': '128 !== 0',
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline', type=Path, required=True,
                        help='Baseline tree containing src/ferro/*.js')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    fixture = ROOT / 'tests/hosts/emprise'
    provenance = json.loads((fixture / 'SOURCE.json').read_text())
    for relative, expected in provenance['files'].items():
        data = (fixture / relative).read_bytes()
        actual = hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()
        assert actual == expected, 'EMPRISE fixture differs from its pinned blob: ' + relative
    report = {'host': provenance, 'scope': provenance['scope'], 'runs': {},
              'baselineFailureSignatures': BASELINE_FAILURES}
    for label, source in [('baseline', args.baseline.resolve()), ('candidate', ROOT)]:
        host = output / label
        host.mkdir(parents=True, exist_ok=True)
        for relative in provenance['files']:
            target = host / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(fixture / relative, target)
        (host / 'src/ferro').mkdir(parents=True, exist_ok=True)
        row = {'modules': {}, 'tests': []}
        report['runs'][label] = row
        for name in MODULES:
            data = (source / 'src/ferro' / name).read_bytes()
            (host / 'src/ferro' / name).write_bytes(data)
            row['modules'][name] = digest(data)
        for name in provenance['tests']:
            run = subprocess.run(['node', str(host / 'tests' / name)], cwd=host,
                                 capture_output=True, text=True, timeout=90)
            log = run.stdout + run.stderr
            (host / (name + '.log')).write_text(log)
            normalized = log.replace(str(host), '<HOST>')
            row['tests'].append({'name': name, 'exitCode': run.returncode,
                                 'logSha256': digest(log.encode()),
                                 'normalizedLogSha256': digest(normalized.encode()),
                                 'expectedBaselineFailure': BASELINE_FAILURES.get(name, '') in log
                                 if name in BASELINE_FAILURES else False})
            print(label + ': ' + name + ': ' + ('PASS' if run.returncode == 0 else 'FAIL'), flush=True)
    report['passed'] = all(test['exitCode'] == 0 for row in report['runs'].values()
                           for test in row['tests'])
    report['comparisons'] = []
    for before, after in zip(report['runs']['baseline']['tests'], report['runs']['candidate']['tests']):
        assert before['name'] == after['name']
        accepted = before['exitCode'] == 0 and after['exitCode'] == 0
        if before['name'] in BASELINE_FAILURES and before['exitCode'] != 0:
            accepted = (before['expectedBaselineFailure'] and after['expectedBaselineFailure']
                        and before['exitCode'] == after['exitCode']
                        and before['normalizedLogSha256'] == after['normalizedLogSha256'])
        report['comparisons'].append({'name': before['name'], 'noNewFailure': accepted,
                                      'baselineFailed': before['exitCode'] != 0})
    report['noNewFailures'] = all(row['noNewFailure'] for row in report['comparisons'])
    (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'allHostTestsPassed': report['passed'], 'noNewFailures': report['noNewFailures']}))
    return 0 if report['noNewFailures'] else 1


if __name__ == '__main__':
    sys.exit(main())
