# FERRO 0.3.41 · ombres en périphérie

Sur l’Ovale des Forges de Bitume, les ombres longues des rivales se terminaient par des marches bien visibles. Le profil photo utilisait neuf comparaisons au centre et une seule au-delà d’une excentricité de 0,42. Le nouveau chemin périphérique compare la profondeur de quatre texels à celle du récepteur, puis interpole leur visibilité selon la position dans le texel. Chaque lecture tient compte de la pente du récepteur et des limites de la tuile solaire. Entre 0,36 et 0,48 d’excentricité, le shader raccorde progressivement ce résultat à son filtre central.

Parmi les onze programmes WebGPU livrés, seul `worldPhoto` change. Les sources GLSL du mode photo restent l’origine du WGSL généré par Naga. Les quatre lectures périphériques utilisent la carte existante.

## Mesures du 29 novembre 2026

- FERRO. Les 251 tests Node passent. Deux constructions du paquet donnent les mêmes 6666917 octets et le SHA-256 `0e96c3ab2f8e4f6e708a0359e52f1ddb3e476ef93913a89c33ea1ab11c932102`. Le verrou vérifie 35 modules.
- WebGL2. Sur une carte de profondeur synthétique de 4 × 4 texels, le filtre GLSL canonique restitue deux rampes linéaires orthogonales et le produit des poids en diagonale. Les 16 positions de la tuile d’atlas ne reçoivent aucun texel de la tuile voisine. Le contrôle de pente passe aux 16 positions. La tolérance de lecture est d’un niveau sur 255. [Valeurs attendues et lues](filtre-webgl2.json)
- WebGPU. Le banc matériel des surfaces et des ombres photo compile 23 modules de shader. Il vérifie les surfaces sèches et mouillées, les contacts, la tuile de profondeur, la carte lointaine et le PCSS. La mire couvre aussi les fragments masqués et le compute. Son contrôle de compositing fixe la courbe ferro à exposition 2 pour vérifier ses primaires. Les quatorze images de matériaux ont les mêmes empreintes avec la version 0.3.40 soumise au même banc. [Résultats du banc](webgpu.json)
- EMPRISE 0.6.8. Le jeu à la révision `cc004826a506e6979eaaec217748fe85d5cd6ac5` démarre dans des copies isolées avec FERRO 0.3.40 puis 0.3.41. Dans chaque version, Chrome dessine la ville en WebGPU et WebGL2 pendant au moins 30 dessins de jeu. Cinq secteurs sont résidents, le moteur demandé reste actif et le jeu ne signale aucune erreur. [Réception EMPRISE](emprise.json)
- Contrats historiques d’EMPRISE. Cinq des sept tests passent dans les deux versions. Le contrôle `renderer-overlay.mjs` échoue sur sa recherche de source et `webgpu-renderer.mjs` attend trois passes de bloom alors que le moteur en produit sept. Les sept journaux normalisés sont identiques entre 0.3.40 et 0.3.41. Les signatures que reconnaît le script datent de 0.3.15, son verdict brut reste rouge. [Réception de la version précédente](../cuisson-amorcage-0340/README.md)
- BITUME 0.2.371. À 620 m sur l’Ovale, le bord de l’ombre sous la rivale de droite s’adoucit à pose et lumière identiques. Sur les neuf circuits, le Mac M5 dessine 60 images/s en moyenne, avec un p95 entre 17,2 et 17,7 ms. La recette du jeu fixe 16,7 ms. HTML `7fc0c99a47700799ae68e071502a77264da96b647bc5e958b06b78536f712e47`. [Candidate Bitume](https://github.com/M4D135/bitume/tree/candidat-c1-0.2.371)

## Reproduction

Depuis FERRO, reconstruire avec `python3 tools/build.py` puis exécuter `node --test tests/ferro/*.test.mjs tests/recipes.test.cjs`. Le banc GPU s’exécute avec `python3 tests/ferro/materials-webgpu.py --chrome "$CHROME" --racing --output "$DOSSIER"`.

Pour EMPRISE, installer chaque version de FERRO dans une copie du commit cité et y copier le `FERRO.json` correspondant, que le constructeur de cet hôte utilise pour ordonner ses modules. Exécuter `python3 build.py`. Ouvrir le HTML avec `?test=1&renderer=webgpu`, puis avec `?test=1&renderer=webgl2`. Quand `RADE.game.ready` est vrai, démarrer la session avec `RADE.game.start()` et observer `drawCount`, `renderer.stats.backend`, `session.world.cityStream.stats.residentChunks`, `errors` et `backendEvents`.
