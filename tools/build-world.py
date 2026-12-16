#!/usr/bin/env python3
"""Build a standalone procedural catalogue from pinned generators and canonical recipes."""
import argparse, hashlib, json, subprocess
from pathlib import Path
root = Path(__file__).resolve().parents[1]
world = root / 'world'
parser=argparse.ArgumentParser()
parser.add_argument('--check',action='store_true')
args=parser.parse_args()
def emit(path,text):
    if args.check:
        if not path.exists() or path.read_bytes()!=text.encode():
            raise SystemExit('Rebuild with python3 tools/build-world.py · '+path.name)
    else:
        path.write_text(text)
def compact(value):
    return json.dumps(value,ensure_ascii=False,separators=(',',':'))
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
origins=json.loads((world/'sources/origins.json').read_text())
bodies=[]
for key,entry in origins.items():
    source=world/'generators'/(key+'.js')
    if digest(source)!=entry['sha256']:
        raise SystemExit('Generator provenance changed · '+key)
    bodies.append(source.read_text())
nature=(world/'sources/nature.js').read_text().replace('/*__GENS__*/','\n;\n'.join(bodies)).replace('/*__SOURCES__*/{}',compact(origins))
emit(world/'ferro-nature.js',nature)
human=(world/'sources/human.js').read_text()
for part,origin in json.loads((world/'sources/human-origins.json').read_text()).items():
    source=world/'generators/human'/(part+'.js')
    if digest(source)!=origin['sha256']:
        raise SystemExit('Human generator provenance changed · '+part)
    human=human.replace('/*__'+part.upper()+'__*/',source.read_text().rstrip())
emit(world/'ferro-human.js',human)
motion_origin=json.loads((world/'sources/motion-origin.json').read_text())
raw=world/'generators/captures.js'
if digest(raw)!=motion_origin['sha256']:
    raise SystemExit('Motion source changed · verify the CMU manifest')
rows=raw.read_text().split('Desert.captures=',1)[1].strip().removesuffix(';')
motion=(world/'sources/motions.js').read_text().replace('/*__BANK__*/{}',rows)
emit(world/'ferro-motions.js',motion.replace('/*__CLIPS__*/{}',compact(json.loads((world/'sources/captures-cmu.json').read_text()))))
registry=subprocess.check_output(['node','-e',"""
require('./src/ferro/renderer.js');
const list=Object.entries(FRender.materials).map(([name,id])=>{
 const row=FRender.materialLibrary.find(m=>m.id===id);
 return row?{name,tileMetres:row.tile,projection:row.mode,relief:row.relief,near:!!row.near,baked:true}:{name,baked:false};
});
process.stdout.write(JSON.stringify(list));
"""],cwd=root,text=True)
emit(world/'ferro-surfaces.js',(world/'sources/surfaces.js').read_text().replace('/*__RECIPES__*/[]',registry))
version=subprocess.check_output(['node','-e',"""
require('./world/ferro-world.js');
const versions=[FerroWorld.version,...FerroWorld.modules.slice(1).map(id=>require('./world/ferro-'+id+'.js').version)];
if(new Set(versions).size!==1)throw Error('World versions diverged');
process.stdout.write(JSON.stringify({version:versions[0],modules:FerroWorld.modules}));
"""],cwd=root,text=True)
spec=json.loads(version)
version=spec['version']
lock=dict(format='ferro-world-lock',version=version,modules=[])
for key in spec['modules']:
    path=world/('ferro-'+key+'.js')
    lock['modules'].append(dict(id=key,path=path.relative_to(root).as_posix(),sha256=digest(path)))
emit(root/'WORLD.lock.json',json.dumps(lock,indent=2)+'\n')
print('FERRO World',version,'·',len(origins),'generators ·',len(json.loads(registry)),'recipes')
