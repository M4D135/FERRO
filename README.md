# FERRO

Moteur procédural de référence pour **EMPRISE, METAL, BITUME et Point de rupture**. Dépôt canonique : [M4D135/FERRO](https://github.com/M4D135/FERRO). Version actuelle : **0.3.4**.

Géométrie, matériaux et audio calculés par le code. Aucun asset visuel ou sonore importé, aucune dépendance réseau au runtime, aucun plafond de taille du moteur ou des builds. Le moteur est prioritaire ; l'atelier de création reste un outil secondaire.

## Construire et vérifier

Python 3.10+ pour les builds ; Node.js avec son lanceur de tests intégré pour les vérifications. Aucune installation de paquet n'est nécessaire.

```sh
python3 tools/build.py
node --test tests/ferro/*.test.mjs tests/recipes.test.cjs
```

Ouvrir `dist/ferro-editor.html` pour utiliser l'atelier hors ligne. Le moteur distribuable est `dist/FERRO-0.3.4.zip` ; les modules et bundles se trouvent dans `dist/ferro-runtime/`. Les tests navigateur facultatifs utilisent Chrome sur Mac par un tube CDP, sans serveur ni port d'écoute :

```sh
python3 tests/ferro-runtime-browser.py
python3 tests/ferro-editor-browser.py
python3 tests/ferro-extras-browser.py
```

L'atelier publié est disponible sur [ferro.estrasse.fr](https://ferro.estrasse.fr/).

## Installer dans les jeux

```sh
python3 tools/install-ferro.py emprise /chemin/vers/emprise
python3 tools/install-ferro.py metal /chemin/vers/METAL
python3 tools/install-ferro.py bitume /chemin/vers/bitume
python3 tools/install-ferro.py point-de-rupture /chemin/vers/point-de-rupture/Jeu
python3 tools/check-ferro-lock.py /chemin/vers/le/jeu
```

Les 34 modules de `src/ferro/` sont la référence. Chaque jeu sélectionne les modules nécessaires à son build et conserve ses règles, réglages et styles dans ses adaptateurs. `FERRO.lock.json` contrôle les empreintes des copies. Les corrections du moteur se font ici, puis se propagent après validation sur EMPRISE et les jeux concernés.

## Origine et validation

Extraction du commit EMPRISE `0a68dbe2b907e6795c3c8fe2f7701fa9d59d191c`, sans modification des 32 modules ni du comportement de l'éditeur. Les empreintes et l'origine sont conservées dans [docs/IMPORT.json](docs/IMPORT.json).

Les preuves de qualification de la version déployée restent dans [docs/ferro-reference/](docs/ferro-reference/). Elles décrivent cette livraison historique ; les documents, métadonnées et outils adaptés au nouveau dépôt changent l'empreinte de l'archive reconstruite, sans changer les sources du moteur. Les anciens verrous des jeux citent EMPRISE comme origine de la livraison ; les installations futures citent ce dépôt.

Un TODO physique historique subsiste : le glissement d'un cube après basculement. Les fonctions avancées de ciel, reflets locaux et surface native utilisent WebGL2 ; leur parité WebGPU n'est pas annoncée.

Voir [l'architecture et les API](docs/FERRO-UNIFIED.md) et [la génération des shaders](tools/webgpu-compiler/README.md).

## Qualification 0.3.4

Les preuves de cette version sont dans [docs/procedural-034/](docs/procedural-034/). Les recettes passent les bancs WebGL2 et WebGPU, et les hôtes EMPRISE puis BITUME ont été vérifiés avec leurs vraies scènes. La suite moteur compte 121 tests réussis et un TODO physique historique. Ces essais utilisent SwiftShader ; ils ne qualifient pas les performances sur GPU matériel. METAL et Point de rupture conservent leur version précédente jusqu’à une qualification dédiée.
