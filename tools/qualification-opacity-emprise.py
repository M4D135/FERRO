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
# Historical host harness incompatibilities, observed on canonical 0.3.15 and
# reproduced on main 0.3.52 before comparison with 0.3.55. They are never passes.
# They remain visible failures, and only an identical candidate failure is accepted.
BASELINE_FAILURES = {
    'renderer-overlay.mjs': ['ReferenceError: photoOverlay is not defined',
                             'assert(start>0&&end>start)'],
    'webgpu-renderer.mjs': ['128 !== 0', '7 !== 3'],
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def git_blob(data):
    return hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()


def verify_private_checkout(checkout, provenance, contract):
    """Verify private files in place without copying their implementation out."""
    for relative, expected in {**provenance['files'], **contract['sourceBlobs']}.items():
        assert git_blob((checkout / relative).read_bytes()) == expected, 'Private host differs from pinned blob: ' + relative
    spec = json.loads((checkout / 'FERRO.json').read_text())
    assert [module['path'] for module in spec['modules']] + [spec['hostAPI']] == contract['modulePaths']
    lock = json.loads((checkout / 'FERRO.lock.json').read_text())
    modules = spec['modules'] + spec['optionalModules'] + [{'id': 'host', 'path': spec['hostAPI']}]
    assert lock['version'] == spec['version']
    assert {(module['id'], module['path']) for module in lock['modules']} == {(module['id'], module['path']) for module in modules}
    assert len(lock['modules']) == len(modules)
    for module in lock['modules']:
        assert digest((checkout / module['path']).read_bytes()) == module['sha256'], module['path']
    return {'version': lock['version'], 'modulesVerified': len(modules), 'buildContractMatched': True,
            'scope': 'Read-only source/blob and module integrity; no private code copied and no gameplay execution.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline', type=Path, required=True,
                        help='Baseline tree containing src/ferro/*.js')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--host-checkout', type=Path,
                        help='Optional private EMPRISE checkout: verify its pinned build files and every locked module without copying private code')
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    fixture = ROOT / 'tests/hosts/emprise'
    provenance = json.loads((fixture / 'SOURCE.json').read_text())
    contract = json.loads((fixture / provenance['hostBuildContract']).read_text())
    assert contract['commit'] == provenance['commit']
    for relative, expected in provenance['files'].items():
        data = (fixture / relative).read_bytes()
        actual = git_blob(data)
        assert actual == expected, 'EMPRISE fixture differs from its pinned blob: ' + relative
    report = {'host': provenance, 'scope': provenance['scope'], 'runs': {},
              'baselineFailureSignatures': BASELINE_FAILURES, 'hostBuildContract': contract}
    report['currentContractSources'] = {name: digest((fixture / name).read_bytes()) for name in
                                       ['current-core.mjs', 'current-render-fixtures.mjs', 'current-overlay.mjs', 'current-webgpu.mjs']}
    if args.host_checkout:
        report['privateCheckoutVerification'] = verify_private_checkout(args.host_checkout.resolve(), provenance, contract)
    for label, source in [('baseline', args.baseline.resolve()), ('candidate', ROOT)]:
        host = output / label
        host.mkdir(parents=True, exist_ok=True)
        for relative in provenance['files']:
            target = host / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(fixture / relative, target)
        shutil.copyfile(fixture / provenance['hostBuildContract'], host / 'BUILD-CONTRACT.json')
        row = {'modules': {}, 'tests': []}
        report['runs'][label] = row
        # Exercise the real propagation tool, including the 35-module lock, not
        # four manually copied renderer files. The host build order is untouched.
        subprocess.run([sys.executable, str(source / 'tools/check-ferro-lock.py'), str(source)],
                       check=True, capture_output=True, text=True)
        install = subprocess.run([sys.executable, str(source / 'tools/install-ferro.py'),
                                  'emprise', str(host)], check=True, capture_output=True, text=True)
        (host / 'installation.log').write_text(install.stdout + install.stderr)
        lock = json.loads((host / 'FERRO.lock.json').read_text())
        reference = json.loads((source / 'FERRO.lock.json').read_text())
        expected = {module['id']: module for module in reference['modules']}
        assert lock['version'] == reference['version']
        assert {module['id'] for module in lock['modules']} == set(expected)
        assert len(lock['modules']) == len(expected)
        for module in lock['modules']:
            data = (host / module['path']).read_bytes()
            actual = digest(data)
            assert actual == module['sha256'] == expected[module['id']]['sha256'], module['id']
            row['modules'][module['path']] = actual
        row['installedVersion'] = lock['version']
        row['installedModules'] = len(lock['modules'])
        row['hostFilesUnchanged'] = all((host / relative).read_bytes() == (fixture / relative).read_bytes()
                                        for relative in provenance['files'])
        row['hostBuildContractUnchanged'] = (host / 'BUILD-CONTRACT.json').read_bytes() == (fixture / provenance['hostBuildContract']).read_bytes()
        assert row['hostFilesUnchanged'], 'Installation changed host rules or build order'
        assert row['hostBuildContractUnchanged'], 'Installation changed the host build contract'
        shutil.copyfile(ROOT / 'tests/hosts/emprise/current-core.mjs', host / 'tests/current-core.mjs')
        smoke = subprocess.run(['node', str(host / 'tests/current-core.mjs')], cwd=host,
                               capture_output=True, text=True, timeout=90)
        (host / 'current-core.log').write_text(smoke.stdout + smoke.stderr)
        row['hostCorePassed'] = smoke.returncode == 0
        row['hostCoreExitCode'] = smoke.returncode
        print(label + ': installed core: ' + ('PASS' if smoke.returncode == 0 else 'FAIL'), flush=True)
        for name in provenance['tests']:
            run = subprocess.run(['node', str(host / 'tests' / name)], cwd=host,
                                 capture_output=True, text=True, timeout=90)
            log = run.stdout + run.stderr
            (host / (name + '.log')).write_text(log)
            normalized = log.replace(str(host), '<HOST>')
            row['tests'].append({'name': name, 'exitCode': run.returncode,
                                 'logSha256': digest(log.encode()),
                                 'normalizedLogSha256': digest(normalized.encode()),
                                 'expectedBaselineFailure': any(signature in log for signature in BASELINE_FAILURES[name])
                                 if name in BASELINE_FAILURES else False})
            print(label + ': ' + name + ': ' + ('PASS' if run.returncode == 0 else 'FAIL'), flush=True)
        if label == 'candidate':
            row['currentTests'] = []
            for name in ['current-render-fixtures.mjs', 'current-overlay.mjs', 'current-webgpu.mjs']:
                shutil.copyfile(fixture / name, host / 'tests' / name)
            for name in ['current-overlay.mjs', 'current-webgpu.mjs']:
                run = subprocess.run(['node', '--test', '--test-reporter=tap', str(host / 'tests' / name)], cwd=host,
                                     capture_output=True, text=True, timeout=90)
                log = run.stdout + run.stderr
                (host / (name + '.log')).write_text(log)
                counts = {key: int(line.split()[-1]) for line in log.splitlines() for key in ['tests', 'pass', 'fail']
                          if line.startswith('# ' + key + ' ') and line.split()[-1].isdigit()}
                row['currentTests'].append({'name': name, 'exitCode': run.returncode, 'counts': counts,
                                            'logSha256': digest(log.encode())})
                print(label + ': ' + name + ': ' + ('PASS' if run.returncode == 0 else 'FAIL'), flush=True)
    report['currentCandidateContractsPassed'] = all(test['exitCode'] == 0 for test in report['runs']['candidate']['currentTests'])
    report['passed'] = all(row['hostCorePassed'] and all(test['exitCode'] == 0 for test in row['tests'])
                           for row in report['runs'].values()) and report['currentCandidateContractsPassed']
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
    report['noNewFailures'] = (all(row['noNewFailure'] for row in report['comparisons'])
                              and all(row['hostCorePassed'] for row in report['runs'].values())
                              and report['currentCandidateContractsPassed'])
    (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'allHostTestsPassed': report['passed'], 'noNewFailures': report['noNewFailures'],
                      'currentCandidateContractsPassed': report['currentCandidateContractsPassed']}))
    return 0 if report['noNewFailures'] else 1


if __name__ == '__main__':
    sys.exit(main())
