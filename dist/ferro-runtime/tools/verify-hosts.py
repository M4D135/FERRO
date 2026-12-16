#!/usr/bin/env python3
"""Compare host locks and actual source bytes to this FERRO source or runtime package."""
from pathlib import Path
import argparse, hashlib, json
ROOT=Path(__file__).resolve().parents[1]
PAGES={'bitume':'bitume.html','desert':'DESERT.html','emprise':'index.html','metal':'index.html','point-de-rupture':'point-de-rupture.html'}

def digest(data):
    return hashlib.sha256(data).hexdigest()

def read(path):
    return json.loads(path.read_text())

def require(condition,error):
    if not condition: raise SystemExit(error)

def module_file(base,relative):
    path=(base/relative).resolve()
    require(path.is_relative_to(base.resolve()) and path.is_file(),'Absent or invalid · '+relative)
    return path.read_bytes()

def reference():
    manifest=ROOT/'manifest.json'
    if (ROOT/'FERRO.json').exists():
        spec=read(ROOT/'FERRO.json')
        engine=read(ROOT/'FERRO.lock.json')
    else:
        spec=read(manifest)
        files={f['id']:f for f in spec['files']}
        entries=[dict(id=m['id'],path=files[m['id']]['packagePath'],sha256=files[m['id']]['sha256'])
                 for m in spec['modules']+spec['optionalModules']+[{'id':'host'}]]
        engine={'version':spec['version'],'modules':entries}
    world=read(ROOT/'WORLD.lock.json')
    require(engine['version']==spec['version'] and world['version']==spec['world']['version'],'Inconsistent engine and World versions')
    require({x['id'] for x in engine['modules']}=={x['id'] for x in spec['modules']+spec['optionalModules']}|{'host'},'Incomplete canonical engine')
    require({x['id'] for x in world['modules']}=={'nature','surfaces','world','human','sound','objects','atlas','botany','camera','motions'},'Incomplete canonical World')
    for lock in (engine,world):
        for m in lock['modules']:
            require(digest(module_file(ROOT,m['path']))==m['sha256'],'Changed reference · '+m['id'])
    return engine,world

def verify(game,root,refs,sources_only):
    page=None if sources_only else module_file(root,'dist/'+PAGES[game])
    result={}
    for prefix,expected in zip(('FERRO','WORLD'),refs):
        data=read(root/(prefix+'.lock.json'))
        tag=game+' · '+prefix+' · '
        require(data.get('version')==expected['version'],tag+'version')
        if prefix=='FERRO':
            require(data.get('game')==game,tag+'wrong host')
        declared={m['id']:m for m in data['modules']}
        names={e['id'] for e in expected['modules']}
        require(len(data['modules'])==len(declared) and set(declared)==names,tag+'inventory')
        loaded=[]
        for item in expected['modules']:
            key=item['id']
            m=declared[key]
            raw=module_file(root,m['path'])
            require(digest(raw)==m['sha256']==item['sha256'],tag+'diverged · '+key)
            if page is not None and raw in page:
                require(page.count(raw)==1,tag+'duplicate · '+key)
                loaded.append(key)
        if page is not None:
            extra={'desert':{'nature','objects','human','sound','motions','camera','botany'},
                   'bitume':{'nature','objects','human','botany'},
                   'emprise':{'objects','human','sound','atlas'},
                   'point-de-rupture':{'objects','atlas'},'metal':{'sound','camera','objects'}}
            required={'render','host'} if prefix=='FERRO' else {'world','surfaces'}|extra[game]
            require(required.issubset(loaded),tag+'missing in page · '+','.join(sorted(required-set(loaded))))
            if prefix=='WORLD':
                require(set(loaded)==required,tag+'unexpected · '+','.join(sorted(set(loaded)-required)))
        result[prefix]={'version':expected['version'],'installed':len(declared),'embedded':loaded}
    if page is not None:result['page']={'file':PAGES[game],'bytes':len(page),'sha256':digest(page)}
    return result

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,help='Parent of the five named project folders')
    parser.add_argument('--sources-only',action='store_true',help='Check the sources before building the HTML')
    parser.add_argument('--report',type=Path)
    for game in PAGES:parser.add_argument('--'+game,type=Path,help='Root of '+game+' (Jeu for Point de rupture)')
    args=parser.parse_args()
    hosts={}
    for game in PAGES:
        target=getattr(args,game.replace('-','_'))
        if not target and args.root:
            target=args.root/game
            if game=='point-de-rupture':target=target/'Jeu'
        if target:hosts[game]=target
    if not hosts:parser.error('Pass --root or at least one host path')
    refs=reference()
    report={'format':'ferro-qualification-1','hosts':{}}
    for game,folder in hosts.items():
        result=verify(game,folder,refs,args.sources_only)
        report['hosts'][game]=result
        print(game, '·', *(str(result[k]['installed'])+' '+k+' '+result[k]['version'] for k in ('FERRO','WORLD')), '·',result.get('page',{}).get('sha256','source only')[:16])
    if args.report:args.report.write_text(json.dumps(report,indent=2)+'\n')

if __name__=='__main__':main()
