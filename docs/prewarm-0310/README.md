# FERRO 0.3.10 — préchauffer un niveau, retenir ses cibles

Qualification locale du 18 novembre 2026, sur la base publiée FERRO 0.3.9 `89c784163b8671676b11f3d4114fab22f6200a7e`. Ce rapport ne constitue ni une publication Git, ni une installation dans un hôte, ni un déploiement.

## Problème traité

Les mesures de base de BITUME du 18 novembre (`docs/reprise/rapports/fluidite-2026-11-18/MESURES-BASE.md` dans BITUME) relèvent, en rendu logiciel, des accrocs de première utilisation en pleine course (1 383 ms à 1,5 s, puis plusieurs centaines de millisecondes jusqu’à 17,5 s). Le rapport les attribue aux compilations paresseuses du pilote au premier tracé : rien ne prépare le rendu avant le départ. Sur GPU réel, la première image du départ contient aussi la création des cibles du moteur principal.

Le moteur 0.3.9 crée ses cibles optionnelles (MSAA, reflets d’écran, atlas d’ombres) au premier rendu qui s’en sert et les libère après 120 rendus sans usage : une averse qui arrive en course recrée les cibles des reflets. Le pilote ne compile une variante de pipeline (programme × format de cible × mélange × échantillons) et ne valide un tampon ou un intervalle d’indices qu’au premier tracé correspondant. Enfin, chaque image re-spécifiait les flux d’instances (objets, effets, habitacle) à leur taille exacte et allouait de petits tableaux et objets (couleurs des lampes, marges, sélections, valeurs d’uniformes par défaut).

La version 0.3.10 ajoute un préchauffage explicite du niveau et des cibles retenues, à la demande de l’hôte, et retire une partie de ces allocations. Sans appel aux nouvelles fonctions, l’image et la simulation sont inchangées ; aucun shader n’est modifié.

## Contrat et repli

```js
renderer.prewarm(camera, dynamic, fx, options) // → Promise<rapport>
renderer.retain(valeur)                        // true | false ; sans argument : l'état courant
renderer.resetStats()                          // stats.creations = 0 ; rend stats
```

`prewarm` reçoit les arguments d’une image du jeu. `options.variants` liste des `fx` partiels ; par défaut, le produit MSAA × halo × ombres × reflets, borné aux capacités ouvertes à la création (`msaa`, `reflections`) et à la qualité courante, sans doublon de clé effective ; l’image du jeu (`fx`) vient en dernier. `options.allShapes` ajoute une instance de chaque forme enregistrée (opaque, effet, habitacle). `options.reserve = { dynamic, overlay, effects }` réserve des instances (64 octets chacune) dans les flux de chaque image. `options.timeoutMs` vaut 4 000 par défaut.

Chaque variante est rendue sous un ciseau d’un pixel, posé avant le premier effacement. Toutes les nappes sont tracées en couleur (elles ne projettent pas d’ombre) ; chaque lot proche **et** lointain, sans test de champ ni de portée, en couleur et dans la passe du soleil, plus chaque sous-ensemble d’indices des prairies une fois par passe. Quatre pièces témoins à l’échelle 0,05, à 4 m devant la caméra, garantissent les passes dynamiques : objet opaque, effet translucide, pièce et effet d’habitacle. Le préchauffage ne fait pas avancer le gouverneur de résolution, le budget natif, le vent local, le suivi de caméra, les caches de vue, le chronomètre GPU ni les captures de `FSceneReflections`. Il rend ensuite la lampe d’ombre, le plan de lumières, les projecteurs des lampes, les caches statiques (renvoyés au GPU s’ils ont été réécrits), le ciseau et les statistiques ; `stats.creations` repart de zéro.

L’attente pose une barrière (`fenceSync`, `flush`) et l’interroge par `clientWaitSync(sync, 0, 0)` à chaque `requestAnimationFrame`, ou toutes les 16 ms si la page est cachée ; la première lecture est différée, car le statut ne change pas pendant la tâche qui a posé la barrière. Le rapport contient `{ variants, draws, drawCalls, triangles, lots, nappes, subsets, creations, bytes, keys, ms, submitMs, waitMs, fallback }`. `fallback` vaut `false` si la barrière est signalée. Il vaut `'timeout'` après `timeoutMs`, `'failed'` sur `WAIT_FAILED` et `'unsupported'` sans barrière ni minuterie : ces trois cas appellent `gl.finish()`. `'lost'` signale un contexte perdu (sans `finish`) ; `'busy'` un appel imbriqué. Une erreur pendant les rendus rejette la promesse, après la remise en état.

`retain(true)` suspend la libération à l’inactivité de l’atlas d’ombres, du tampon MSAA et des cibles des reflets ; `prewarm` l’appelle. `retain(false)` rétablit le comportement de 0.3.9, compteurs repartis de zéro. Un changement de taille ou de qualité libère toujours toutes les cibles : **appeler `prewarm` après le dernier `resize` du niveau**. Les rendus de préchauffage écrivent dans le tampon par défaut sous le ciseau ; si aucune image du jeu ne suit dans la même tâche, le navigateur peut présenter une image vide. Il faut donc appeler `prewarm` juste avant un `draw` du jeu (même `requestAnimationFrame`), ou sous un écran de chargement.

`stats.creations` cumule ce que `draw` crée : programmes, textures, cibles, tampons MSAA, atlas, morceaux statiques, tampons de foule et de lots PDR, agrandissements de flux. Les créations du préchauffage figurent dans `rapport.creations`. Un lot `ombre: false` est exclu de la seule passe d’ombre du soleil. Un index spatial vide (BITUME pose `setWorld([], [])`) ne calcule plus aucune clé de cellule ni tableau, pour la vue comme pour le soleil et les lampes.

L’initialisation lance toutes les compilations et tous les liens avant de lire le premier statut ; un source identique n’est compilé qu’une fois : 8 compilations au lieu de 12 pour les 6 programmes. `FX_VERT` est textuellement identique à `VERT` (ses remplacements ne trouvent pas leur cible) : il partage donc le shader de sommets du monde, sans changer l’image. Ce constat n’est pas corrigé ici. Les messages d’échec gardent leur forme et leur ordre.

Les flux d’instances de chaque image gardent une capacité réservée, doublée au besoin (16 384 octets au moins). `bufferData` à la capacité, sans données, conserve l’orphelinage ; `bufferSubData` n’écrit que les octets utiles, depuis l’espace de travail du packer, sans sous-vue. Sont aussi retirés : les tableaux temporaires des couleurs de lampes, les tableaux par défaut des uniformes, l’objet de marge et la sélection de vue de chaque image, les chaînes `toFixed` des statistiques de cache (lues à la demande) et la sphère de test de chaque nappe. Les valeurs écrites et les champs lus par les tests sont inchangés.

WebGPU expose les mêmes signatures. Ses pipelines sont compilés à la création et ses cibles naissent dans `resize()` sans libération à l’inactivité : `retain` n’y fait que mémoriser l’état. `prewarm` rend chaque variante sous `setScissorRect(0, 0, 1, 1)` pour créer ce qui naît au premier usage (tampons d’uniformes, groupes de liaison, flux), puis attend `queue.onSubmittedWorkDone()`. Sans équivalent de `gl.finish()`, un dépassement résout `'timeout'` pendant que le travail continue. Canvas répond immédiatement (`fallback: 'unsupported'`).

## Résultats dans BITUME

Copie de BITUME `c1d349c` hors dépôt, FERRO 0.3.10 installé par `tools/install-ferro.py`, page construite par `construire.py`. Chrome 157 sans interface, GPU réel (ANGLE Metal, Apple M5), outil `tools/page-essai.mjs` de BITUME. Le navigateur a servi à compter et à regarder : **aucune durée n’est retenue**. Scènes : `reference({ circuit: 0, qualite: "high" })` (soleil : ombres, MSAA 4×, halo) et `reference({ circuit: 2, qualite: "high", meteo: "pluie" })` (pluie : reflets d’écran en plus).

| Contrôle | Soleil | Pluie |
|---|---:|---:|
| Variantes rendues (clés effectives distinctes) | 12 | 12 |
| Fin de l’attente GPU | barrière signalée | barrière signalée |
| Image du jeu juste avant et juste après `prewarm`, toile 2 880 × 1 800 | identique (SHA-256) | identique (SHA-256) |
| Rendus explicites coupant puis rallumant ombres, MSAA, halo, reflets | 0 création | 0 création |
| 60 images déterministes 0.3.9 / 0.3.10 sans préchauffage, 960 × 540 et 2 880 × 1 800 | 60/60 identiques | 60/60 identiques |
| 60 images déterministes 0.3.9 / 0.3.10 avec préchauffage | 60/60 identiques | 60/60 identiques |
| Créations dans `draw` après `prewarm` avec `reserve.effects` de 2 048 ou 4 096 (59 images commandées ; 240 libres) | 0 ; 0 | 0 ; 0 |
| Même chose sans réserve (59 images commandées ; 180 et 240 libres) | 1 ; 1 et 0 | 0 ; 0 et 0 |

La création restante au soleil sans réserve est un agrandissement du flux d’effets quand les particules augmentent en course : 16 384 → 32 768 octets à la 10e image de la séquence commandée (journal de `sequence-prewarm-journal.js`). Sans préchauffage, les premières images d’un niveau créent 4 à 5 objets au soleil (tampon MSAA, flux) et 8 à 9 sous la pluie (tampon MSAA, cibles des reflets, flux) ; leurs origines sont dans `navigateur-origines.json`.

`reference()` de BITUME appelle `resize("auto")` puis `resize(2)` : ce changement de qualité libère toutes les cibles, comme le prévoit le contrat. La pluie chargée après le préchauffage du soleil recrée donc 8 à 9 objets à ses premières images ; un `prewarm` placé après ce dernier `resize` ramène les images suivantes à 0.

Les séquences déterministes gèlent la boucle du jeu, la mènent à instants commandés, réamorcent le hasard avant chaque référence et lisent la toile 3D dans la tâche de son rendu. Deux séances 0.3.9 donnent les mêmes 60 empreintes, toutes différentes entre elles.

L’outil `controle-visuel.mjs` ne départage pas les moteurs sur cette machine : la détection graphique du premier lancement y tourne au temps réel, pendant les captures. Sous la pluie, deux séances 0.3.9 n’ont que 25 images identiques sur 48 (27 sur 48 entre 0.3.9 et 0.3.10). Sur la piste, deux séances 0.3.9 sont identiques (40/40). Entre 0.3.9 et 0.3.10, 32 images sur 40 le sont ; les 8 autres tombent dans la boîte « Réglage automatique », qui n’en est pas au même point (« Préparation · Légère » contre « Mesure · Moyenne »). Deux autres séances 0.3.10 ont quitté la course aux images 21 et 25, comme une séance 0.3.9 à l’image 47. Le verdict de cette détection, appelée seule, est « Légère » dans trois séances par moteur (`navigateur-controle-visuel.json`).

Suites Node de BITUME : **66/66** avec 0.3.9 et avec 0.3.10.

## Coûts et limites

Les cibles retenues restent en mémoire tant que `retain(false)` n’est pas appelé. Pour BITUME Fine, toile 2 880 × 1 800, `rapport.bytes` vaut **273 385 216 octets** (≈ 261 Mio) : MSAA 4× 165 888 000, scène 41 472 000, source des reflets 41 472 000 et reflets 5 184 000, atlas d’ombres 2 048² 16 777 216, halo 2 592 000. Ce sont des tailles nominales (octets par texel × échantillons). Le pilote peut allouer davantage (alignement) ou moins. Par rapport à 0.3.9, un niveau au soleil garde ainsi les cibles des reflets (46 656 000 octets à cette taille) qu’il n’utilise pas. Un profil sans MSAA garderait un tampon MSAA inutile : l’hôte doit alors passer `options.variants` limitées aux bascules réelles de son menu, ou appeler `retain(false)` en quittant le niveau.

Le balayage soumet beaucoup de géométrie : 139 972 appels et 382 millions de triangles au soleil, 94 690 appels et 313 millions sous la pluie (12 variantes, couleur et ombre). Le ciseau borne le travail des fragments, pas celui des sommets : l’attente GPU l’absorbe pendant le chargement. Sa durée n’a pas été mesurée.

Les captures temporelles de `FSceneReflections` (sonde, écran) ne sont pas préchauffées. Ne sont pas comptés dans `stats.creations` : ses textures internes, les requêtes de `FGPUProfile`, les envois de données par image de la foule et des lots PDR (seule la création de leurs tampons l’est) et les renvois des caches statiques. En WebGPU, les groupes de liaison ne sont pas comptés. Le nombre d’échantillons y fait partie de la clé des cibles : basculer MSAA ou halo les réalloue, ce que `retain` n’empêche pas. Le chemin WebGPU n’a été exercé que sur un GPU simulé.

**Aucun gain de fluidité, d’accroc ou de FPS n’est annoncé** : l’effet du préchauffage sur les accrocs mesurés par BITUME reste à mesurer dans le jeu, une fois `prewarm` appelé par l’hôte. La compilation groupée n’apporte un parallélisme que si le pilote le pratique. La baisse du ramasse-miettes attendue du retrait des allocations n’a pas été mesurée.

## Qualification

- Suite moteur après build : **175 tests, 174 réussis, aucun échec, un TODO physique historique** (glissement d’un cube après basculement).
- 34 modules conformes au verrou ; archive 0.3.10 et atelier reconstruits.
- 12 nouveaux tests de contrat (`tests/ferro/renderer-prewarm.test.mjs`, WebGL2 et WebGPU simulés).
  - Balayage proche/lointain, sous-ensembles, nappes et ciseau ; 12 variantes, cibles retenues et octets.
  - Trace GL de l’image suivante identique avec et sans préchauffage, avec un témoin qui la fait changer.
  - Barrière interrogée plus tard, `timeout`, `failed`, `unsupported`, page cachée, contexte perdu ; `retain`.
  - Index vide sans clé ni filtre, `ombre: false`, `stats.creations`.
  - Compilation groupée : statuts lus après le dernier lien, messages d’échec, aucun objet orphelin.
  - Flux réservés et doublés ; signatures Canvas ; balayage et attente WebGPU.
- 20 mutations du code ajouté (restaurations, ciseau, balayage lointain, sous-ensembles, ordre des statuts, partage des shaders, flux, attente, remise à zéro, `ombre: false` en WebGL2 et WebGPU) : **20 détectées** (`mutations.log`).
- Sources GLSL et WGSL : les 20 littéraux de gabarit des deux renderers, qui portent leurs shaders, sont identiques à 0.3.9 ; `webgpu-shaders.js` n’a pas changé.

## Reproduire

```sh
python3 tools/build.py
node --test tests/ferro/*.test.mjs tests/recipes.test.cjs
rsync -a --exclude=.git --exclude=.claude /chemin/BITUME/ /tmp/bitume-essai/
python3 tools/install-ferro.py bitume /tmp/bitume-essai
(cd /tmp/bitume-essai && python3 construire.py)
node /chemin/BITUME/tools/page-essai.mjs /tmp/bitume-essai/dist/bitume.html docs/prewarm-0310/navigateur/prechauffage.js --taille 1440,900 --dpr 2
node /chemin/BITUME/tools/page-essai.mjs /tmp/bitume-essai/dist/bitume.html docs/prewarm-0310/navigateur/sequence-sans.js --taille 960,540 --dpr 1
```

`navigateur/` contient les scripts évalués par `page-essai.mjs` : contrôle de `prewarm`, origine des créations (sans préchauffage, avec, avec réserve), séquences déterministes (avec ou sans préchauffage, avec réserve, avec journal) et verdict de la détection. Pour un avant/après, construire une seconde copie avec le FERRO de base et comparer les empreintes de `sequence-sans.js`. Les résultats bruts sont dans les JSON à côté de ce document : `navigateur-prechauffage.json`, `navigateur-origines.json`, `navigateur-sequences.json` et `navigateur-controle-visuel.json`. Les journaux du build, des tests et des mutations, ainsi que `bitume-suites.log`, s’y trouvent aussi. Les PNG du contrôle ne sont pas versionnés ; leurs empreintes figurent dans les JSON. `page-essai.mjs` ouvre Chrome avec un port de débogage temporaire sur 127.0.0.1, fermé à la fin de chaque séance.
