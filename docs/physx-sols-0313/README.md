# FERRO 0.3.13 — qualification locale

Cette livraison étend le wrapper du véritable PhysX WASM pour les véhicules et améliore la recette explicite de sol `organicSoil` (25). Les règles de conduite, les suspensions, les dimensions des voitures et le choix des nappes de terrain restent dans les hôtes. Les preuves sont locales ; ce dossier ne certifie ni un déploiement ni des performances sur le matériel du joueur.

## Provenance

La base publiée est `a22b738fbe2aa2b36b659fca94527acc2ffcd635`, arbre `c858dea55ae3b38c307910124936394671cfbf74`. Le checkout de travail avait le commit local `7bbcb0c6378e113f92599cd1011c24a2e1a8e88f`, portant exactement le même arbre. Le commit publié a été récupéré par son API Git, reconstitué et accepté seulement après égalité de son SHA Git exact ; il sert de parent direct à cette livraison. Aucune référence distante n'est modifiée par cette qualification.

Quatre des 34 modules changent : `physx.js`, `renderer.js`, `webgpu-shaders.js` et la version de l'API hôte dans `engine.js`. Les 30 autres modules et le runtime PhysX embarqué restent identiques à 0.3.12. Les fichiers upstream nécessaires au build ont été restaurés à leurs empreintes exactes : les sept entrées de `third_party/physx/vendor-lock.json` concordent. Les archives et preuves historiques sont conservées.

## Résultats

| Contrôle | Résultat et portée |
| --- | --- |
| Suite canonique Node | **208 réussites, 0 échec, 1 TODO hérité**, 209 tests au total ; journal `tests-node.log`. |
| API PhysX | **23/23** sur le véritable WASM embarqué : forces et couples, masse/inertie, maillages, raycasts filtrés, remap des triangles, corps composés, roues convexes, impulsions de contacts, CCD et gestion des ressources. [Contrat et preuves](../physx-vehicles/API.md). |
| Contrats de surfaces et d'ombres | **17/17**, compris dans la suite canonique ; empreintes des appels GL préservées. |
| Shader GLSL sous EGL | Comparatifs obliques, proche/loin, sec/pluie/neige ; **16 images de matières non concernées identiques**. Les autres programmes, dont SSR et composition, sont inchangés. [Sondes et limites](../sols-proceduraux/README.md). |
| Compilation WebGPU | Programme `world` compilé et WGSL revalidé avec **Naga 30.0.1**, `Cargo.lock` inchangé ; sommets, dispositions d'uniformes et de textures inchangés ; autres programmes identiques. [Reçu](../sols-proceduraux/wgsl.json). |
| Build officiel | `python3 tools/build.py` : runtime PhysX inchangé, verrou de 34 modules vérifié, archive et éditeur produits ; journal `build.log` et empreintes dans `qualification.json`. |
| EMPRISE isolé | **34/34** modules identiques, **88/88** fichiers JavaScript valides, **9/11** contrôles ciblés réussis. Les deux autres reproduisent les réserves antérieures. |
| BITUME isolé | Installation officielle avec `tools/install-ferro.py`, **34/34** modules identiques signalés par l'intégrateur. La physique des voitures, le décor et les builds du jeu sont qualifiés dans son propre dépôt. |

Le TODO canonique concerne le glissement du cube du prototype historique `FPhysics` après basculement. Il ne provient pas des nouveaux tests PhysX et reste explicitement marqué TODO.

## EMPRISE et réserves héritées

La base hôte est `cc004826a506e6979eaaec217748fe85d5cd6ac5`, encore équipée de FERRO 0.3.3 avant l'installation isolée. Les résultats, empreintes et journaux sont dans `emprise/`. Les tests météo et jour/nuit exécutent le vrai module de météo et les assertions existantes avec un chargeur isolé ; ils n'inventent pas les données de ville manquantes. Le contrat d'options exécute les vrais handlers de `game.js` et leur appel de rendu sur douze combinaisons, sans prétendre dessiner une scène.

Le test `webgpu-renderer` attend zéro et observe 128. Le test `renderer-overlay` isole un extrait qui ne définit pas `photoOverlay` ; en 0.3.3, le même harnais ne définissait pas `packOverlay`. Ces deux tests échouaient déjà sur les versions de référence. Les journaux 0.3.13 sont identiques à ceux de 0.3.12 après normalisation des chemins, et la comparaison avec 0.3.3/0.3.11 est conservée dans `emprise/comparison.json`. Aucun correctif de ces harnais hôtes n'est inclus dans FERRO.

Le blob `src/city-data.js` de 13 975 402 octets n'a pas pu être récupéré lors de la qualification précédente. Le build complet EMPRISE n'est donc pas rejoué pour 0.3.13 ; aucune donnée de substitution n'est ajoutée et aucun nouveau téléchargement de ce gros blob n'est tenté. Aucun rendu complet navigateur d'EMPRISE ni mesure de FPS matériel n'est annoncé. Les scripts de `emprise/` conservent les chemins du montage de session dans lequel leurs journaux ont été produits ; ce sont les traces du contrôle ciblé, pas un nouveau lanceur de build hôte.

## Limites de rendu et coût

Les PNG des sols sont des sondes synthétiques du shader de production sur Mesa/EGL, avec une palette et une lumière côtières. Ils ne sont pas des captures du jeu. La mesure finale utilise un worker llvmpipe à 768 × 512 et donne une médiane totale de 23,19 à 26,55 ms, soit +14,5 % pour le banc exécuté. Les mesures multithread ont varié sous charge. Ces nombres ne constituent pas une promesse de FPS ni une mesure GPU Mac.

Le détail du sol modifie couleur et normale, sans déplacer la surface de collision. Les reflets conservent la correction de stries livrée en 0.3.12 et ses limites d'occlusion SSR. La compilation WGSL est vérifiée hors ligne ; aucune scène WebGPU native n'a été exécutée pour cette qualification.

## Rejouer le canon

```sh
python3 tools/build.py
node --test tests/ferro/*.test.mjs tests/recipes.test.cjs
node --test tests/ferro/physx-vehicles.test.mjs tests/ferro/physx.test.mjs
```

La [documentation des sols](../sols-proceduraux/README.md) donne le comparatif EGL. La génération WGSL utilise `python3 tools/webgpu-shaders.py --only world`, le compilateur existant et son verrou de dépendances inchangé. Les sources des hôtes doivent être installées avec `tools/install-ferro.py`, jamais retouchées en copie.
