#!/usr/bin/env python3
import concurrent.futures, hashlib, json, pathlib, subprocess, time
E = pathlib.Path(__file__).resolve().parent; D = E.parent / 'emprise-qualif-reflets'
logs = E / 'logs'; logs.mkdir(exist_ok=True)
tests = ['render-backends', 'render-backends-handoff', 'webgpu-renderer', 'shadow-bias',
         'renderer-overlay', 'renderer-recovery-lifecycle', 'frame-timestamp']
commandes = [(nom, ['node', 'tests/' + nom + '.mjs'], 'test EMPRISE non modifié') for nom in tests]
for nom in ['weather', 'day-night']:
    commandes.append((nom, ['node', '--experimental-loader', str(E / 'weather-loader.mjs'), 'tests/' + nom + '.mjs'],
                      'assertions EMPRISE inchangées ; import météo réel isolé de load.mjs, sans données de ville ni substitut'))
commandes.append(('options-host', ['node', str(E / 'options-host.mjs')], 'handlers et appel draw de game.js exécutés dans un contrat sans DOM/GPU'))
commandes.append(('ferro-lock', ['python3', 'tools/check-ferro-lock.py', str(D)], '34 modules installés vérifiés'))
def lancer(item):
    nom, commande, portee = item; debut = time.monotonic()
    try:
        p = subprocess.run(commande, cwd=D, capture_output=True, text=True, timeout=60)
        sortie = p.stdout + p.stderr; code = p.returncode
    except subprocess.TimeoutExpired as e:
        sortie = str(e); code = 124
    (logs / (nom + '.log')).write_text(sortie)
    return {'nom': nom, 'commande': commande, 'portee': portee, 'exit_code': code,
            'duree_s': round(time.monotonic() - debut, 3), 'log': str(logs / (nom + '.log'))}
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    resultats = list(pool.map(lancer, commandes))
syntaxe = []
def verifier_syntaxe(f):
    p = subprocess.run(['node', '--check', str(f)], cwd=D, capture_output=True, text=True)
    return {'path': str(f.relative_to(D)), 'exit_code': p.returncode, 'stderr': p.stderr,
            'sha256': hashlib.sha256(f.read_bytes()).hexdigest()}
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    syntaxe = list(pool.map(verifier_syntaxe, sorted((D / 'src').rglob('*.js'))))
build = {'executed':False,'exit_code':None,'reason':'Known missing src/city-data.js; previous 0.3.12 build attempt recorded in emprise-qualif-reflets-evidence; no new download or data substitution.'}
rapport = {'base_sha': 'cc004826a506e6979eaaec217748fe85d5cd6ac5', 'canonical_base_sha': '97939de3c8fe71848ae95893ebed2eff1331bb16', 'canonical_lock_sha256': hashlib.sha256((E.parent/'ferro-reflets/FERRO.lock.json').read_bytes()).hexdigest(),
           'ferro_base': '0.3.3', 'ferro_candidate': '0.3.13', 'controles': resultats, 'syntaxe': syntaxe, 'build': build,
           'missing_required_blob': 'src/city-data.js (13 975 402 octets, refus/fermeture de transport du connecteur)',
           'browser_scene_executed': False, 'hardware_fps_measured': False, 'remote_writes': False}
(E / 'qualification.json').write_text(json.dumps(rapport, indent=2) + '\n')
print(json.dumps({'controles': len(resultats), 'reussis': sum(r['exit_code'] == 0 for r in resultats),
                  'echecs': [r for r in resultats if r['exit_code']], 'syntaxes': len(syntaxe),
                  'syntaxes_valides': sum(r['exit_code'] == 0 for r in syntaxe), 'build_exit': build['exit_code']}, indent=2))
for r in resultats:
    if r['exit_code']: print(r['nom'] + ':\n' + pathlib.Path(r['log']).read_text()[-1800:])
