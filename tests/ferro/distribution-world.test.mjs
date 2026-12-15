import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
const root=fileURLToPath(new URL('../..',import.meta.url));
const spec=JSON.parse(readFileSync(root+'/FERRO.json','utf8'));
test('L’archive autonome installe le moteur et World dans les cinq arborescences, puis détecte une divergence',()=>{
 const script=`
from pathlib import Path
import tempfile, json, zipfile, subprocess, sys
def run(*arguments, valid=True):
    r=subprocess.run([sys.executable,*arguments],capture_output=True,text=True)
    assert (r.returncode==0)==valid, r.stdout+r.stderr
with tempfile.TemporaryDirectory(prefix='ferro-pack-') as name:
    dist=Path(name)/'dist'
    with zipfile.ZipFile(sys.argv[1]) as z:
        assert z.testzip() is None
        z.extractall(dist)
    contents=json.loads((dist/'manifest.json').read_text())
    spec=json.loads(Path('FERRO.json').read_text())
    assert len(spec['targets'])==5
    assert contents['world']==spec['world']
    for game in spec['targets']:
        from tempfile import TemporaryDirectory
        with TemporaryDirectory(dir=name) as temp:
            host=Path(temp)
            run(dist/'tools/install-ferro.py',game,host)
            run(host/'tools/check-ferro-lock.py')
            run(host/'tools/check-world-lock.py')
            run(dist/'tools/verify-hosts.py','--'+game,host,'--sources-only')
            if game=='emprise':
                assert json.loads((host/'FERRO.json').read_text())==spec
            # A local edit remains detectable even when the host rehashes its own lock.
            f=host/'src/world/ferro-world.js'
            f.write_bytes(f.read_bytes()+b' ')
            run(host/'tools/check-world-lock.py',valid=False)
            import hashlib
            lock=json.loads((host/'WORLD.lock.json').read_text())
            next(m for m in lock['modules'] if m['id']=='world')['sha256']=hashlib.sha256(f.read_bytes()).hexdigest()
            (host/'WORLD.lock.json').write_text(json.dumps(lock))
            run(dist/'tools/verify-hosts.py','--'+game,host,'--sources-only',valid=False)
    (dist/'modules/renderer.js').write_bytes(b'changed')
    target=Path(name)/'incomplete'
    run(dist/'tools/install-ferro.py','desert',target,valid=False)
    assert not target.exists()
`;
 assert.doesNotThrow(()=>execFileSync('python3',['-c',script,'dist/FERRO-'+spec.version+'.zip'],{cwd:root,stdio:'pipe'}));
});
