"""One copy of each repeated locked module, with a round trip for every page."""
from pathlib import Path
import base64
import gzip
import hashlib
import json
import shutil

ROOT = Path(__file__).resolve().parents[1]


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encode(data):
    return base64.b64encode(gzip.compress(data, compresslevel=6, mtime=0)).decode('ascii')


def decode(text):
    return gzip.decompress(base64.b64decode(text, validate=True))


def modules():
    for layer in ['FERRO', 'WORLD']:
        lock = json.loads((ROOT / (layer+'.lock.json')).read_text())
        for entry in lock['modules']:
            code = (ROOT / entry['path']).read_bytes()
            if digest(code) != entry['sha256']:
                raise ValueError('Module modifié · '+entry['id'])
            yield entry['sha256'], (layer+'.'+entry['id'], code)


def split_page(page, pieces):
    spans, remainder, last = [], bytearray(), 0
    for start, key, size in sorted(pieces):
        if start < last:
            raise ValueError('Chevauchement des modules')
        remainder.extend(page[last:start])
        spans.append([len(remainder), key])
        last = start + size
    remainder.extend(page[last:])
    return dict(sha256=digest(page), bytes=len(page), spans=spans, body=encode(remainder))


def launcher(name, recipe):
    tags = ''.join('<script src="commun/'+key+'.js"></script>\n' for _, key in recipe['spans'])
    return f'''<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>FERRO · {name}</title>
<style>body{{margin:11vh 9vw;background:#10292d;color:#faf3dc;font:18px system-ui}}b{{letter-spacing:.23em;color:#9be2d2}}</style></head>
<body><b>FERRO</b><p id="ferro-status">Ouverture de {name}…</p>
<noscript>Activez JavaScript pour lancer la collection.</noscript>
<script id="ferro-page" type="application/json">{json.dumps(recipe,separators=(',',':'))}</script>
<script>globalThis.ferroPieces=Object.create(null);</script>
{tags}<script>{(ROOT/'tools/collection-loader.js').read_text()}</script>
</body></html>'''


def verify(folder):
    """Read the actual emitted JSON and scripts without evaluating JavaScript."""
    for file in sorted(folder.glob('*.html')):
        recipe = json.loads(file.read_text().split('type="application/json">', 1)[1].split('</script>', 1)[0])
        body, last, output = decode(recipe['body']), 0, bytearray()
        for at, key in recipe['spans']:
            script = (folder/'commun'/(key+'.js')).read_text()
            prefix = 'globalThis.ferroPieces["'+key+'"]='
            raw = decode(json.loads(script.removeprefix(prefix).removesuffix(';\n')))
            if digest(raw) != key:
                raise ValueError('Bloc incorrect · '+key)
            output.extend(body[last:at])
            output.extend(raw)
            last = at
        output.extend(body[last:])
        if len(output) != recipe['bytes'] or digest(output) != recipe['sha256']:
            raise ValueError('Page incorrecte · '+file.name)


def pack(source, dest):
    common = dest/'commun'
    common.mkdir(parents=True)
    for f in source.iterdir():
        if f.suffix != '.html' and f.name != 'SHA256SUMS':
            shutil.copyfile(f, dest/f.name)
    files = sorted(source.glob('*.html'))
    pages = {f:f.read_bytes() for f in files}
    matches = {f: [] for f in files}
    inventory = {}
    saved, total = 0, 0
    for key, (name, code) in modules():
        positions = {}
        for file, page in pages.items():
            offset = page.find(code)
            if offset < 0:
                continue
            if page.find(code, offset+len(code)) != -1:
                raise ValueError('Double inclusion · '+name+' · '+file.name)
            positions[file] = offset
        if len(positions) < 2:
            continue
        saved += (len(positions)-1)*len(code)
        inventory[name] = dict(sha256=key, bytes=len(code), pages=[f.name for f in positions])
        (common/(key+'.js')).write_text('globalThis.ferroPieces["'+key+'"]="'+encode(code)+'";\n')
        for file, offset in positions.items():
            matches[file].append((offset, key, len(code)))
    hashes = {}
    for file, page in pages.items():
        total += len(page)
        recipe = split_page(page, matches[file])
        hashes[file.name] = recipe['sha256']
        label = 'FERRO World' if file.stem=='index' else file.stem.upper()
        (dest/file.name).write_text(launcher(label, recipe))
    verify(dest)
    report = dict(format='ferro-collection-1', pageHashes=hashes, originalBytes=total,
                  repeatedBytesRemoved=saved, sharedModules=inventory)
    (dest/'mutualisation.json').write_text(json.dumps(report,indent=2)+'\n')
    print(len(inventory),'modules partagés ·',saved,'octets dédupliqués sur',total)
