#!/usr/bin/env python3
"""Qualify five local games and assemble a portable, offline FERRO collection."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

sys.dont_write_bytecode = True
from pack_collection import pack

ENGINE = Path(__file__).resolve().parents[1]
TOOLS = ENGINE / 'tools'
BUILD = {'emprise': 'build.py', 'metal': 'tools/build.py', 'bitume': 'construire.py',
         'desert': 'construire.py', 'point-de-rupture': 'construire.py'}


def sha(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def run(tool, *args):
    subprocess.run([sys.executable, TOOLS / tool, *args], cwd=ENGINE, check=True)


def git(folder, *args):
    return subprocess.check_output(['git', '-C', folder, *args], text=True).strip()


def snapshot(dirs):
    revisions = {}
    branches = set()
    for name, folder in dirs.items():
        if git(folder, 'status', '--porcelain', '--untracked-files=normal'):
            raise SystemExit('Modifications locales à conserver avant de livrer · ' + name)
        revisions[name] = git(folder, 'rev-parse', 'HEAD')
        branches.add(git(folder, 'branch', '--show-current'))
    return {'branch': next(iter(branches)) if len(branches) == 1 else None, 'commits': revisions}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True, help='Dossier parent des cinq dépôts')
    parser.add_argument('--output', type=Path, required=True, help='Nouveau dossier de livraison')
    parser.add_argument('--rebuild', action='store_true', help='Relancer les constructeurs locaux des cinq jeux')
    parser.add_argument('--notes', type=Path, help='Compte rendu Markdown de cette qualification')
    parser.add_argument('--webgpu', type=Path, help='Résultat de webgpu-validate.py')
    parser.add_argument('--shared', action='store_true', help='Dédupliquer le ZIP, conserver le dossier autonome')
    args = parser.parse_args()
    base, result = args.root.resolve(), args.output.resolve()
    projects = {name:base/name for name in BUILD}
    projects['point-de-rupture'] /= 'Jeu'
    archive = result.with_name(result.name.replace('FERRO-', 'FERRO-5-jeux-', 1)+'.zip')
    if result.exists() or archive.exists():
        raise SystemExit('Une livraison existe déjà à cet emplacement.')
    initial = snapshot(dict(ferro=ENGINE, **projects))
    run('verify-hosts.py', '--root', base, '--sources-only')
    if args.rebuild:
        for name, folder in projects.items():
            subprocess.run([sys.executable, folder/BUILD[name]], cwd=folder, check=True)
    result.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.ferro-', dir=result.parent) as tmp:
        stage = Path(tmp)/result.name
        stage.mkdir()
        report = stage/'verification.json'
        run('verify-hosts.py', '--root', base, '--report', report)
        data = json.loads(report.read_text())['hosts']
        if data.keys() != projects.keys():
            raise SystemExit('Liste des jeux incomplète')
        for game, folder in projects.items():
            meta = data[game]['page']
            rel = 'dist/'+meta['file']
            target = stage/(game+'.html')
            shutil.copyfile(folder/rel, target)
            if sha(target) != meta['sha256'] or git(folder, 'hash-object', target) != git(folder, 'rev-parse', 'HEAD:./'+rel):
                raise SystemExit('Page différente de la révision qualifiée · '+game)
        run('build-world-lab.py', '--collection', '--report', report, '--output', stage/'index.html')
        shutil.copyfile(ENGINE/'world/README.md', stage/'WORLD.md')
        shutil.copyfile(ENGINE/'docs/MOUVEMENTS.md', stage/'MOUVEMENTS.md')
        shutil.copyfile(ENGINE/'world/sources/captures-cmu.json', stage/'captures-cmu.json')
        info = stage/'MOUVEMENTS.md'
        info.write_text(info.read_text().replace('../world/sources/captures-cmu.json','captures-cmu.json'))
        for filename in ['LICENSE','NOTICE.md','vendor-lock.json']:
            shutil.copyfile(ENGINE/'third_party/physx'/filename, stage/('PhysX-'+filename))
        if args.notes:
            shutil.copyfile(args.notes, stage/'LIRE-MOI.md')
        if args.webgpu:
            gpu = json.loads(args.webgpu.read_text())
            if (gpu.get('errors') != [] or gpu.get('shaderFileSha256') != sha(ENGINE/'src/ferro/webgpu-shaders.js')
                    or not gpu.get('programs') or not all(p['pipeline'] and p.get('maskedPipeline', True) for p in gpu['programs'])):
                raise SystemExit('Rapport WebGPU incompatible')
            shutil.copyfile(args.webgpu, stage/'webgpu.json')
        if snapshot(dict(ferro=ENGINE, **projects)) != initial:
            raise SystemExit('Les révisions ont changé pendant la construction')
        (stage/'commits.json').write_text(json.dumps(initial, indent=2)+'\n')
        sums = ''.join(sha(f)+'  '+f.name+'\n' for f in sorted(stage.iterdir()))
        (stage/'SHA256SUMS').write_text(sums)
        folder = stage
        if args.shared:
            folder = Path(tmp)/'compact'/stage.name
            pack(stage, folder)
            sums = ''.join(sha(f)+'  '+f.relative_to(folder).as_posix()+'\n'
                           for f in sorted(folder.rglob('*')) if f.is_file())
            (folder/'SHA256SUMS').write_text(sums)
        package = Path(tmp)/archive.name
        with zipfile.ZipFile(package, 'w', compression=zipfile.ZIP_DEFLATED) as z:
            for file in sorted(folder.rglob('*')):
                if file.is_file():
                    z.write(file, file.relative_to(folder.parent))
        with zipfile.ZipFile(package) as z:
            if z.testzip():
                raise SystemExit('Archive illisible')
        stage.rename(result)
        package.rename(archive)
        print(archive, sha(archive))


if __name__ == '__main__':
    main()
