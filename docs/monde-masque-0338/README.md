# FERRO 0.3.38 — monde opaque sans discard et monde masqué

Base : `dd9f53d` (FERRO 0.3.37). Deuxième livrable du LOT 0 de FERRO 0.4 : point 0.2. Les points 0.3 (HDR
linéaire) et 0.4 (`boot_bake.wgsl`) suivent dans d'autres versions.

## Ce qui change

Jusqu'en 0.3.37, un seul pipeline WebGPU traçait tout le monde, et son fragment contenait les rejets de la prairie,
des fondus d'opacité et de la mer trouée. Un `discard` dans le fragment prive le GPU de son test de profondeur
anticipé et de l'élimination des surfaces cachées, y compris pour les murs et le sol, qui n'en ont pas besoin.

`tools/webgpu-shaders.py` tire maintenant deux étages fragment du même GLSL pour `world`, `worldPhoto` et `depth` :

| Programme | `fragment` (opaque) | `fragmentMasked` |
| --- | --- | --- |
| `world`, `worldPhoto` | 0 `discard` | 6 `discard`, tous dans `ferroMaskPrologue()` |
| `depth` | `null` : aucun étage fragment | 5 `discard` |

Le générateur retire les rejets du fragment opaque et refuse le résultat s'il y reste un `discard`. Le fragment
masqué les regroupe dans un prologue, première instruction de `main`, avant tout éclairage, comme le demande le
prompt maître. Le prologue teste exactement les conditions d'origine : dans la plage de la mer, la matière `m` du
GLSL vaut toujours `vMaterial`, les recettes ne touchant que les matières 21 à 29, et la chaîne des matières mène
toute valeur de 11,5 à 12,5 dans la branche de la mer. Un `discard` WGSL fait du fragment une invocation
auxiliaire : les dérivées des voisins restent valides et les fragments conservés sont identiques. `sourceSha256` reste le SHA256 du GLSL ; WebGL2 garde son
shader unique.

`webgpu-renderer.js` classe chaque groupe d'instances à l'envoi de ses instances. Un groupe est masqué dès que l'une
d'elles peut rejeter des fragments, selon les règles des nuanceurs :

| Cas | Repère dans l'instance | Couleur | Profondeur |
| --- | --- | --- | --- |
| Prairie | drapeau 16 de `iRotation.w` | masqué | masqué |
| Fondu d'opacité | marqueur de `iColor.w` hors de [0, 1] | masqué | masqué |
| Plan de mer troué, océan lointain | matière 11,5 à 12,1 | masqué | opaque |
| Mer animée | matière 12,1 à 12,4 | opaque | masqué |

Dans chaque passe, les groupes opaques sont tracés d'abord ; les groupes masqués attendent dans une file réutilisée,
sans allocation par image, puis sont tracés sur le pipeline masqué de la même passe et de la même variante. C'est le
cas pour la couleur, le cockpit, les lampes, la torche, le soleil, le précalcul du soleil (`precalculerOmbre`) et la
tuile du véhicule. Les prairies des lots, préchauffage compris, et les sections de terrain qui portent une matière
de mer trouée passent toujours par le pipeline masqué. L'océan de fond n'a plus de variante opaque. Les groupes de
l'hôte ne sont pas modifiés. `stats.maskedDrawCalls` compte les appels masqués de l'image ; le précalcul du soleil
restaure ce compteur comme les autres. Les variantes masquées sont créées au démarrage, sauf celle de la tuile du
véhicule qui, comme sa variante opaque, naît à son premier usage. Chaque image repart d'une phase fermée : une
exception levée au milieu d'une passe ne retient pas de groupes dans la file de l'image suivante.

## Contrôles exécutés le 28 novembre 2026 (Mac, Chrome Metal-3)

- `python3 tools/build.py` : 35 modules conformes au verrou ; `dist/FERRO-0.3.38.zip` reproductible (44 fichiers,
  6 633 267 octets, SHA256 `d1d479aa8a66eacb4b4ef022d3f22fe5a713a7f2a0cd6269bde9926ea94453bf` aux deux
  constructions). Une régénération complète par `tools/webgpu-shaders.py` redonne le même `webgpu-shaders.js`.
- `node --test tests/ferro/*.test.mjs tests/recipes.test.cjs` : 239 contrôles réussis, aucun échec, aucun TODO.
  `renderer-masked-webgpu.test.mjs`, nouveau, vérifie le routage sur une frontière WebGPU inerte : chaque cas du
  tableau dans la couleur, deux lampes et le soleil ; les étages des pipelines ; le cockpit et les sections de
  terrain ; les prairies des lots et leurs sous-ensembles préchauffés ; le précalcul du soleil et la tuile du
  véhicule. Ces cinq essais échouent sur les modules de la 0.3.37. Un sixième interrompt une image au milieu de sa
  phase opaque et vérifie que l'image suivante trace son océan de fond ; il échoue si la remise à zéro par image
  est retirée. `renderer-vegetation.test.mjs` suit le nouveau manifeste.
- `python3 tools/webgpu-validate.py` : les dix programmes et leurs treize pipelines, dont trois masqués, sont créés
  sans message ; nombre de `discard` par étage. Voir `webgpu-validation.json`.
- `python3 tests/ferro/masked-webgpu.py`, base `dd9f53d`, sur le vrai moteur WebGPU (apple, metal-3). La scène
  réunit opaques, fondus en couleur et en ombre, brins de prairie à couverture partielle, plan de mer troué, océan
  lointain 12,05, mer animée 12,2 et ombres du soleil. Sur 256 000 pixels, aucun ne change, pour la scène complète
  comme pour ses variantes sans trou et sans couverture. Les deux captures ont le même SHA256
  (`18347914ce29640096398677416e7655346b8824b5ff6cfd7af972c8ad8a7c21`). Les variantes diffèrent de la scène
  complète de 1 905 et 1 111 pixels : les rejets sont bien exercés. Huit appels dans les deux versions, dont quatre
  masqués en 0.3.38. Scène de recouvrement : 64 panneaux opaques tracés de l'arrière vers l'avant, médiane du temps
  GPU de 90 images après chauffe, deux tours alternés. La 0.3.37 prend 1,114 et 1,049 ms, la 0.3.38 0,721 et
  0,655 ms (rapport 0,64). Chrome arrondit les horodatages par pas d'environ 65,5 µs : 16 ou 17 pas contre 10 ou 11.
  Un passage antérieur, avant la remise à zéro par image, avait donné 0,655 et 0,655 ms. Voir `masked-webgpu.json`.
- `tools/qualification-opacity-emprise.py`, base 0.3.37 : les quatorze journaux normalisés sont identiques à ceux
  de la qualification de la 0.3.37, base 0.3.36 comprise. Cinq contrats EMPRISE passent ; `webgpu-renderer.mjs`
  échoue avec sa signature historique acceptée ; `renderer-overlay.mjs` échoue de la même façon dans les trois
  versions, pour la raison décrite en 0.3.37 (`docs/effets-wgsl-0337/README.md`). D'où `noNewFailures: false`,
  sans échec nouveau. Voir `emprise-report.json`.

## Limites

- À profondeur strictement égale, l'ordre de tracé change : un fragment masqué coplanaire d'un fragment opaque
  l'emporte désormais (comparaison `less-equal`), là où l'opaque tracé après lui l'emportait. La scène d'essai n'en
  montre aucun effet.
- Le classement est fait par groupe, donc par forme : une seule instance en fondu envoie tout son groupe au pipeline
  masqué. Le rendu ne change pas ; seul ce groupe perd le test de profondeur anticipé.
- Les pixels comparés sont ceux de `world`. `worldPhoto` est produit par la même transformation et ses deux
  pipelines sont validés, mais son rendu n'est pas comparé ici.
- Le gain de temps est mesuré sur une scène synthétique et un seul GPU (Apple, Metal-3). Aucun FPS de jeu n'est
  revendiqué ; la qualification à 60 FPS de BITUME accompagne son installation.
- Les effets (`fx`) et les points de foule (`crowdPoint`) gardent leur `discard` ; ils ne font pas partie du monde
  opaque.
- Version publiée dans FERRO seulement. L'installation dans les jeux, BITUME en premier, se fait à part.
