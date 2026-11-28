# FERRO 0.3.37 — effets WGSL natifs et frottement des rebonds

Base : `68bd477` (FERRO 0.3.36 et prompt maître de FERRO 0.4). Premier livrable du LOT 0 de FERRO 0.4 :
points 0.1 (effets) et 0.5 (cube incliné). Les points 0.2 à 0.4 suivent dans d'autres versions.

## Effets (LOT 0.1)

Avant 0.3.37, les deux remplacements qui dérivent `FX_VERT` de `VERT` avaient perdu leur cible, et `FX_VERT`
restait égal à `VERT` sans le signaler. Les anneaux gardaient le trou fixe du tore (rapport 0,74) quel que soit
`innerRatio`. Le grain des grands effets suivait les coordonnées du monde et tombait sous le pixel en trame
régulière. `exactReplace` lève désormais une erreur quand une cible manque ou apparaît plusieurs fois.

Le programme WebGPU des effets est écrit en WGSL (`src/ferro/wgsl/fx.wgsl`). Il est validé par Naga en mode
`wgsl-strict` et embarqué avec son manifeste dans `webgpu-shaders.js`, sans compilateur au runtime. WebGL2 garde
`FX_VERT` et `FX_FRAG`, corrigés et rendus de la même façon.

Deux champs facultatifs s'ajoutent aux effets (`fx: true`) :

- `fog` (0 à 1, 1 par défaut) pondère le brouillard de l'instance : un nuage lointain garde sa forme au lieu de
  se fondre dans l'horizon. WebGL2 et WebGPU l'appliquent.
- `lit: true` éclaire l'effet comme une sphère de son rayon, quelle que soit sa forme : soleil enveloppant,
  ciel et diffusion avant du contre-jour. Les flammes, étincelles et vitres restent émissives. Seul WebGPU
  l'applique.

L'instance garde 16 flottants. Les drapeaux de `iRotation.w` restent un entier exact : bits 0 à 6 pour
`surfaceFlags`, bits 7 à 14 pour la réduction du brouillard `q` (poids `1 - q/255`), bit 15 pour `lit`. Sans ces
champs, les octets d'instance sont ceux de 0.3.36. WebGL2 compile un shader de plus à l'initialisation ;
une fois les handles renumérotés, les 16 traces d'appels GL des huit profils d'hôtes restent celles de 0.3.27.
WebGPU lie maintenant la direction et la couleur du soleil au programme des effets.

Outils : `tools/webgpu-shaders.py` compile les programmes natifs à partir de leurs annotations `// @uniform` et
`// @texture`. Le compilateur Naga gagne le mode `wgsl-strict`. `tools/webgpu-validate.py` respecte les points
d'entrée de chaque programme et donne à `worldPhoto` ses tampons de sommets et sa profondeur ; c'était un défaut
antérieur, qui empêchait la création de son pipeline.

## Physique (LOT 0.5)

Le rebond d'un impact conserve son frottement. Après l'impulsion de restitution, le solveur résout de nouveau le
frottement de ce contact dans le cône élargi par l'impulsion normale ajoutée. Les contacts sans rebond ne
changent pas. Ordre et nombre des itérations sont inchangés.

L'ancien critère du TODO P08 (d), un centre déplacé de moins de 0,1 m, était impossible. Le basculement seul
déplace le centre de 0,195 m. Le cube quitte son arête pivot (ω²R > g cos θ), et l'impact demande un rapport de
frottement de 3/5 face à μ = 0,65. L'essai compare maintenant le glissement depuis le premier contact à celui du
même solveur convergé (1/960 s, 32 sous-pas, 8 itérations, 4 relaxations) :

| Solveur | Arête à 120 Hz | Arête convergée | Centre à 120 Hz | Centre convergé |
| --- | --- | --- | --- | --- |
| 0.3.36 | 1,389 m | 0,796 m | 1,559 m | 0,950 m |
| 0.3.37 | 0,673 m | 0,503 m | 0,843 m | 0,680 m |

Il exige un écart inférieur à 0,25 m et un glissement d'arête inférieur à 0,75 m. Le dernier TODO de
`fphysics.test.mjs` est levé. Les piles, pyramides et gravats gardent leurs seuils.

## Contrôles exécutés le 28 novembre 2026 (Mac, Chrome Metal-3)

- `python3 tools/build.py` : 35 modules conformes au verrou ; `dist/FERRO-0.3.37.zip` reproductible
  (SHA256 `94716613898b6117c1722a2f65eb821ef3d229daf46fd0d20244c1d6be6066ed` aux deux constructions).
- `node --test tests/ferro/*.test.mjs tests/recipes.test.cjs` : 233 contrôles réussis, aucun échec, aucun TODO.
  `renderer-fx.test.mjs` vérifie `FX_VERT`, le WGSL embarqué et l'encodage des drapeaux. Trois contrats
  historiques sont mis à jour : empreintes des shaders (`SHADERS_FX_0337`), traces GL renumérotées
  (`TRACES_0327_RENUMEROTEES`), neuf compilations au lieu de huit, `fx` natif dans le manifeste.
- `python3 tests/ferro/fx-webgpu.py` sur le vrai moteur WebGPU (apple, metal-3) : contraste d'anneau 28,4
  (seuil 15) ; rougeur du nuage lointain 15, 60 et 78 pour les poids 1, 0,3 et 0 ; écart gauche/droite 21,2
  avec `lit` contre −0,2 sans. Voir `fx-webgpu.json`.
- `python3 tools/webgpu-validate.py` : les dix pipelines WebGPU sont créés sans message. Voir
  `webgpu-validation.json`.
- `tools/qualification-opacity-emprise.py`, base 0.3.36 : cinq contrats EMPRISE sur sept passent sur les deux
  versions. `webgpu-renderer.mjs` échoue avec sa signature historique, acceptée. `renderer-overlay.mjs` échoue de
  la même façon sur 0.3.36 et 0.3.37 : son repère d'extraction a quitté `renderer.js` en 0.3.22 (`aae3fa1`). Le
  script, dont les signatures datent de 0.3.15, conclut donc `noNewFailures: false`. Cet échec n'est pas
  attribué à 0.3.37. Voir `emprise-report.json`.

## Limites

- `lit` n'agit que sous WebGPU ; WebGL2 l'ignore. FERRO 0.4 retire WebGL2.
- `fx.wgsl` applique encore la courbe d'affichage du monde (Reinhard puis gamma). Le LOT 0.3 la déplace dans
  `post.wgsl`, en HDR linéaire.
- Aucune mesure de FPS n'est revendiquée ; l'essai de pixels n'est pas une mesure de performance.
- Version publiée dans FERRO seulement. L'installation dans les jeux, BITUME en premier, se fait à part.
