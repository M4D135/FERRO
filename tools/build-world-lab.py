#!/usr/bin/env python3
"""Build a self-contained, network-free FERRO World inspector."""
from pathlib import Path
import argparse, json, re, subprocess, sys
root=Path(__file__).resolve().parents[1]
lab=root/'world/lab'
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--report',type=Path,help='Qualification JSON from tools/verify-hosts.py')
parser.add_argument('--output',type=Path,default=root/'dist/FERRO-Catalogue.html')
parser.add_argument('--collection',action='store_true',help='Link adjacent game pages named by their host IDs')
args=parser.parse_args()
subprocess.run([sys.executable,str(root/'tools/build-world.py'),'--check'],check=True)
engine=json.loads((root/'FERRO.json').read_text())
world=json.loads((root/'WORLD.lock.json').read_text())
hosts={}
if args.report:
    source=json.loads(args.report.read_text())
    if source['format']!='ferro-qualification-1':raise SystemExit('Unsupported audit')
    for key,entry in source['hosts'].items():
        if key not in engine['targets'] or entry['FERRO']['version']!=engine['version'] or entry['WORLD']['version']!=world['version']:
            raise SystemExit('Audit mismatch · '+key)
        hosts[key]=dict(version=engine['version'],modules=entry['FERRO']['installed'],world=entry['WORLD']['installed'],embedded=entry['WORLD']['embedded'])
data=json.loads(subprocess.check_output(['node','-e',"""
require('./src/ferro/renderer.js');
require('./world/ferro-world.js');
const N=require('./world/ferro-nature.js');
const surfaces=Object.entries(FRender.materials).map(([name,id])=>{
 const entry=FRender.materialLibrary.find(m=>m.id===id);
 return {name,id,...(entry?{layer:entry.layer,tileMetres:entry.tile,projection:entry.mode,relief:entry.relief,near:!!entry.near}:{})}
});
process.stdout.write(JSON.stringify({assets:N.index.map(m=>({...m,surfaces:N.generate(m.id).surfaces})),physical:Object.values(FerroWorld.materials),surfaces}));
"""],cwd=root,text=True))
data.update(version=engine['version'],world=world,hosts=hosts,collection=args.collection)
labels=json.loads((lab/'labels.json').read_text())
for item in data['surfaces']+data['physical']:
    key=item.get('name',item['id'])
    item['label']=labels.get(key,{}).get('label',key)
    item['tint']=labels.get(key,{}).get('tint')
selected=['math','geometry','materials','demo','render','webgpu-shaders','webgpu','backends','host']
paths={row['id']:row['path'] for row in json.loads((root/'FERRO.lock.json').read_text())['modules']}
bodies=[(root/paths[key]).read_text() for key in selected]+[(root/m['path']).read_text() for m in world['modules']]
bodies+=['const catalogue='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';',(lab/'profiles.js').read_text(),(lab/'explore.js').read_text(),(lab/'preview.js').read_text(),(lab/'vue.js').read_text()]
def inline(body):return '<script>'+re.sub('</script',r'<\\/script',body,flags=re.I)+'</script>'
out=args.output
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text((lab/'vue.html').read_text().replace('<!--FERRO-->', '\n'.join(map(inline,bodies))))
print('FERRO World Lab',engine['version'],'·',len(data['assets']),'nature models ·',len(hosts),'host profiles')
