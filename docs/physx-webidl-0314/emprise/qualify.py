#!/usr/bin/env python3
"""Run unchanged EMPRISE contracts against an isolated installed FERRO version."""
import argparse
import concurrent.futures
import hashlib
import json
from pathlib import Path
import subprocess
import time

parser=argparse.ArgumentParser()
parser.add_argument('--host',required=True,type=Path)
parser.add_argument('--phase',choices=['baseline','candidate'],required=True)
args=parser.parse_args();host=args.host.resolve();evidence=Path(__file__).resolve().parent
logs=evidence/args.phase;logs.mkdir(exist_ok=True)
commands=[(name,['node','tests/'+name+'.mjs'],'Unmodified EMPRISE test') for name in
 ['render-backends','render-backends-handoff','webgpu-renderer','shadow-bias',
  'renderer-overlay','renderer-recovery-lifecycle','frame-timestamp']]
for name in ['weather','day-night']:
 commands.append((name,['node','--experimental-loader',str(evidence/'weather-loader.mjs'),'tests/'+name+'.mjs'],
  'Unmodified assertions; external loader imports actual weather module without unrelated city data'))
commands.extend([
 ('options-host',['node',str(evidence/'options-host.mjs'),str(host)],'Production game handlers and draw options, external contract without GPU'),
 ('physx-host',['node',str(evidence/'physx-host.mjs'),str(host)],'Installed public host API and existing sweep bridge, real embedded WASM'),
 ('ferro-lock',['python3','tools/check-ferro-lock.py',str(host)],'Installed module SHA256 lock')])

def run(item):
 name,command,scope=item;start=time.monotonic()
 try:
  p=subprocess.run(command,cwd=host,capture_output=True,text=True,timeout=60)
  output=p.stdout+p.stderr;code=p.returncode
 except subprocess.TimeoutExpired as exc:
  output=str(exc);code=124
 (logs/(name+'.log')).write_text(output)
 return {'name':name,'command':command,'scope':scope,'exit_code':code,
  'seconds':round(time.monotonic()-start,3),'log':args.phase+'/'+name+'.log'}

with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
 results=list(pool.map(run,commands))
lock=json.loads((host/'FERRO.lock.json').read_text())
outside=json.loads((evidence/'host-files-before.json').read_text())
changed=[name for name,digest in outside.items() if not (host/name).is_file() or hashlib.sha256((host/name).read_bytes()).hexdigest()!=digest]
report={'phase':args.phase,'ferro_version':lock['version'],'tests':len(results),
 'passed':sum(result['exit_code']==0 for result in results),'results':results,
 'host_files_outside_installation_checked':len(outside),'changed_host_files':changed,
 'city_data_present':(host/'src/city-data.js').is_file(),'full_build_attempted':False,
 'full_build_blocker':'src/city-data.js remains absent; known blocker, no replacement generated',
 'game_browser_scene':False,'hardware_fps':False,'remote_writes':False,
 'lock_sha256':hashlib.sha256((host/'FERRO.lock.json').read_bytes()).hexdigest()}
(evidence/(args.phase+'.json')).write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({'phase':args.phase,'ferro':lock['version'],'passed':report['passed'],'total':len(results),
 'failed':[r['name'] for r in results if r['exit_code']],'changed_host_files':changed},indent=2))
