#!/usr/bin/env python3
"""Install identical reference modules; host build lists select only what they use.

Run from the reference checkout: python3 tools/install-ferro.py GAME CHECKOUT
For point-de-rupture, CHECKOUT is the Jeu directory. Never rewrites game logic.
"""
import argparse,hashlib,json,pathlib,shutil,subprocess,sys
ROOT=pathlib.Path(__file__).resolve().parents[1]
MAPPING={
 'emprise':{},
 'desert':{},
 'metal':{name:'src/'+name+'.js' for name in ['passages','brain','loop','schedule','jobs','demo','fmath','renderer','physics-geometry','physics','destruction','input','motion','effects','audio','music','imuse','surface','gpu-profile','skies','reflections']},
 'bitume':{'renderer':'src/moteur/renderer.js','geometry':'src/carene.js'},
 'point-de-rupture':{'renderer':'src/moteur/renderer.js','navigation':'src/sim/nav.js'}
}
def install_world(dest):
 # Verify the source before writing a game. The content lock remains separate.
 manifest=json.loads((ROOT/'WORLD.lock.json').read_text())
 if dest.resolve()==ROOT:
  return
 for entry in manifest['modules']:
  source=ROOT/entry['path']
  relative='src/world/'+source.name
  target=dest/relative
  target.parent.mkdir(parents=True,exist_ok=True)
  shutil.copy2(source,target)
  entry['path']=relative
 (dest/'WORLD.lock.json').write_text(json.dumps(manifest,indent=2)+'\n')
 shutil.copy2(ROOT/'tools/check-world-lock.py',dest/'tools/check-world-lock.py')
def install(game,dest):
 subprocess.run([sys.executable,str(ROOT/'tools/check-world-lock.py')],check=True)

 spec=json.loads((ROOT/('FERRO.json' if (ROOT/'FERRO.json').exists() else 'manifest.json')).read_text());entries=[];packaged={m['id']:m['packagePath'] for m in spec.get('files',[]) if m.get('path')}
 if dest.resolve()!=ROOT:
  if 'files' in spec:
   for item in spec['files']:
    src=ROOT/item['packagePath']
    if not src.is_file() or hashlib.sha256(src.read_bytes()).hexdigest()!=item['sha256']:
     raise SystemExit('FERRO distribution diverged · '+item['id'])
  else:
   subprocess.run([sys.executable,str(ROOT/'tools/check-ferro-lock.py')],check=True)
  if spec['world']['version']!=json.loads((ROOT/'WORLD.lock.json').read_text())['version']:
   raise SystemExit('World version mismatch')
 for module in spec['modules']+spec['optionalModules']+[{'id':'host','path':spec['hostAPI']}]:
  source=ROOT/packaged.get(module['id'],module['path']);name=source.stem
  relative=MAPPING[game].get(name,'src/ferro/'+source.name);target=dest/relative
  target.parent.mkdir(parents=True,exist_ok=True)
  if target.resolve()!=source.resolve():shutil.copy2(source,target)
  entries.append({'id':module['id'],'path':relative,'sha256':hashlib.sha256(source.read_bytes()).hexdigest()})
 lock={'format':'ferro-lock','version':spec['version'],'reference':spec.get('reference',{}).get('source','EMPRISE/src/ferro'),'game':game,'modules':entries}
 (dest/'FERRO.lock.json').write_text(json.dumps(lock,indent=2)+'\n')
 (dest/'tools').mkdir(exist_ok=True)
 check=dest/'tools/check-ferro-lock.py'
 if check.resolve()!=(ROOT/'tools/check-ferro-lock.py').resolve():shutil.copy2(ROOT/'tools/check-ferro-lock.py',check)
 for name in ['LICENSE','NOTICE.md','vendor-lock.json']:
  source=ROOT/'third_party/physx'/name
  if source.exists():
   target=dest/'third_party/physx'/name;target.parent.mkdir(parents=True,exist_ok=True)
   if source.resolve()!=target.resolve():shutil.copy2(source,target)
 if game=='emprise' and dest.resolve()!=ROOT:
  canonical={k:v for k,v in spec.items() if k!='files'}
  (dest/'FERRO.json').write_text(json.dumps(canonical,indent=2,ensure_ascii=False)+'\n')
 install_world(dest)
 print(game+': '+spec['version']+' installed, '+str(len(entries))+' identical modules')
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('game',choices=MAPPING);p.add_argument('checkout',type=pathlib.Path);a=p.parse_args();install(a.game,a.checkout.resolve())
