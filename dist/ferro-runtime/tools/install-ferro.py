#!/usr/bin/env python3
"""Install identical reference modules; host build lists select only what they use.

Run from the reference checkout: python3 tools/install-ferro.py GAME CHECKOUT
For point-de-rupture, CHECKOUT is the Jeu directory. Never rewrites game logic.
"""
import argparse,hashlib,json,pathlib
ROOT=pathlib.Path(__file__).resolve().parents[1]
MAPPING={
 'emprise':{},
 'metal':{name:'src/'+name+'.js' for name in ['passages','brain','loop','schedule','jobs','demo','fmath','renderer','physics-geometry','physics','destruction','input','motion','effects','audio','music','imuse','surface','gpu-profile','skies','reflections']},
 'bitume':{'renderer':'src/moteur/renderer.js','geometry':'src/carene.js'},
 'point-de-rupture':{'renderer':'src/moteur/renderer.js','navigation':'src/sim/nav.js'}
}
def _relative(value):
 path=pathlib.PurePosixPath(value)
 if path.is_absolute() or '..' in path.parts or not path.parts:
  raise ValueError('FERRO: invalid relative path: '+str(value))
 return str(path)


def prepare(game,refresh_reference=False):
 """Read and validate the whole reference before changing any host file.

 A missing late module used to leave the first modules overwritten with the old
 host lock still in place. Keep the validated bytes, not just their paths, so the
 write phase cannot discover a missing or changed source halfway through.
 """
 spec=json.loads((ROOT/('FERRO.json' if (ROOT/'FERRO.json').exists() else 'manifest.json')).read_text())
 modules=spec['modules']+spec['optionalModules']+[{'id':'host','path':spec['hostAPI']}]
 ids=[m['id'] for m in modules]
 if len(ids)!=len(set(ids)):
  raise ValueError('FERRO: duplicate module id in reference manifest')
 packaged=bool(spec.get('files'))
 if packaged:
  source_entries=spec['files']
 elif refresh_reference:
  # Historical release workflow: `install-ferro.py emprise "$PWD"` only
  # refreshes the authoritative checkout's lock after an intentional edit.
  # External propagation must always verify that freshly generated lock.
  source_entries=modules
 else:
  source_lock=json.loads((ROOT/'FERRO.lock.json').read_text())
  if source_lock.get('version')!=spec['version']:
   raise ValueError('FERRO: reference manifest and lock versions differ')
  source_entries=source_lock['modules']
  if {m['id'] for m in source_entries}!=set(ids) or len(source_entries)!=len(ids):
   raise ValueError('FERRO: reference lock does not contain exactly the declared modules')
 by_id={m['id']:m for m in source_entries}
 if len(by_id)!=len(source_entries):
  raise ValueError('FERRO: duplicate id in reference lock or package manifest')
 by_path={m.get('packagePath',m.get('path')):m for m in source_entries}
 entries=[];files=[];targets=set()

 def read(relative,expected=None):
  relative=_relative(relative);source=ROOT/relative;data=source.read_bytes()
  sha=hashlib.sha256(data).hexdigest()
  if expected and (sha!=expected['sha256'] or ('bytes' in expected and len(data)!=expected['bytes'])):
   raise ValueError('FERRO: reference hash or size mismatch: '+relative)
  return source,data,sha

 for module in modules:
  expected=by_id.get(module['id'])
  if expected is None or expected.get('path')!=module['path']:
   raise ValueError('FERRO: missing or mismatched reference module: '+module['id'])
  source,data,sha=read(expected['packagePath'] if packaged else module['path'],
                       None if refresh_reference else expected)
  relative=_relative(MAPPING[game].get(source.stem,'src/ferro/'+source.name))
  if refresh_reference and relative!=module['path']:
   raise ValueError('FERRO: reference refresh must preserve canonical module paths')
  if relative in targets:
   raise ValueError('FERRO: duplicate host destination: '+relative)
  targets.add(relative);files.append((relative,source,data))
  entries.append({'id':module['id'],'path':relative,'sha256':sha})
 for relative in ['tools/check-ferro-lock.py','third_party/physx/LICENSE','third_party/physx/NOTICE.md','third_party/physx/vendor-lock.json']:
  expected=by_path.get(relative) if packaged else None
  if relative.startswith('third_party/') and not (ROOT/relative).exists() and expected is None:
   continue
  source,data,_=read(relative,expected);files.append((relative,source,data))
 lock={'format':'ferro-lock','version':spec['version'],'reference':spec.get('reference',{}).get('source','EMPRISE/src/ferro'),'game':game,'modules':entries}
 return spec,files,lock


def install(game,dest):
 refresh_reference=(game=='emprise' and dest.resolve()==ROOT.resolve()
                    and (ROOT/'FERRO.json').is_file())
 spec,files,lock=prepare(game,refresh_reference)
 for relative,source,data in files:
  target=dest/relative
  if target.resolve()!=source.resolve():
   target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
 # Publish the lock only after every module and required helper was written.
 dest.mkdir(parents=True,exist_ok=True)
 (dest/'FERRO.lock.json').write_text(json.dumps(lock,indent=2)+'\n')
 print(game+': '+spec['version']+' installed, '+str(len(lock['modules']))+' identical modules')
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('game',choices=MAPPING);p.add_argument('checkout',type=pathlib.Path);a=p.parse_args();install(a.game,a.checkout.resolve())
