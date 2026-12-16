#!/usr/bin/env python3
"""Verify the standalone World modules in a source checkout, a package or a game."""
import hashlib, json, sys
from pathlib import Path
root=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1]
lock=json.loads((root/'WORLD.lock.json').read_text())
expected={'world','surfaces','nature','human','sound','objects','atlas','botany','camera','motions'}
modules=lock['modules']
if lock.get('format')!='ferro-world-lock' or len(modules)!=len(expected) or {m['id'] for m in modules}!=expected:
    raise SystemExit('Invalid FERRO World lock')
for entry in modules:
    name='ferro-'+entry['id']+'.js'
    if entry['path'] not in ('world/'+name,'src/world/'+name):
        raise SystemExit('Invalid World path · '+name)
    path=root/entry['path']
    if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest()!=entry['sha256']:
        raise SystemExit('World diverged · '+name)
print('FERRO World '+lock['version']+' · '+str(len(modules))+' modules verified')
