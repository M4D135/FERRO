# FERRO 0.3.39 — scène HDR linéaire, halo Dual-Kawase et tonemap unique

Base : `e6bff2b` (FERRO 0.3.38). Troisième livrable du LOT 0 de FERRO 0.4 : point 0.3. Le point 0.4
(`boot_bake.wgsl`) suit dans une autre version.

## Ce qui change

Jusqu'en 0.3.38, chaque programme de la scène WebGPU appliquait lui-même la courbe d'affichage : Reinhard décalé
`c/(c+0,76)` puis gamma 1/2,2, et souvent le vignettage. C'était le cas du monde, du ciel, des effets et de la foule.
La scène était stockée en `rgba8unorm`, déjà en valeurs affichées. Le halo, les reflets d'écran, le mélange des
effets translucides et la résolution MSAA travaillaient donc sur des valeurs non linéaires, quantifiées à 8 bits.

Depuis 0.3.39, la scène WebGPU est une radiance linéaire :

| Programme | Sortie |
| --- | --- |
| `world`, `worldPhoto` | radiance : courbe, vignettage, blessure et onde retirés par `tools/webgpu-shaders.py` |
| `sky` | radiance : courbe et vignettage propre (0,76) retirés |
| `fx` (`fx.wgsl`) | radiance : `sceneOutput` ne fait plus que `max(c, 0)` |
| `crowd`, `crowdPoint` | radiance : l'épilogue PDR garde le brouillard, perd la courbe et le vignettage |
| `post` (`post.wgsl`, nouveau) | seul programme qui écrit des valeurs affichées |

Chaque programme porte `output: "linear"` dans le manifeste ; `post` porte `output: "display"`.

**Format de la scène.** `rgba16float` quand les reflets d'écran sont possibles (`reflections`, vrai par défaut),
car leur poids voyage dans l'alpha de la scène. Sinon `rg11b10ufloat`, 4 octets par pixel comme le RGBA8 d'avant,
quand le GPU offre `rg11b10ufloat-renderable` : le moteur demande cette capacité à la création. Le format s'applique
à la scène, à sa cible MSAA, à la copie avant le cockpit, au halo et aux reflets. BITUME et Point de rupture créent
leur moteur sans reflets et passent en `rg11b10ufloat` ; VOILE et EMPRISE gardent `rgba16float`.
`stats.sceneFormat` indique le format retenu. WebGL2 ne change pas.

**`post.wgsl`.** Ce programme WGSL natif est désormais la source canonique du post-traitement WebGPU. Ses passes :

1. **Préfiltre** (scène → 1/4) : exposition, puis seuil doux sur la composante maximale. Les seuils historiques
   (0,56 et 0,86 en valeurs affichées, `bloomThreshold`) sont ramenés en radiance par l'inverse exact de la courbe
   de 0.3.38 : 0,2945 et 1,9314. Suivent une borne à 64 et la moyenne de Karis des quatre lectures, qui éteint
   les lucioles. L'alpha garde l'occupation des tuiles de reflet de 0.3.38.
2. **Réduction Dual-Kawase** (5 lectures) : 1/4 → 1/8 → 1/16 → 1/32.
3. **Élargissement Dual-Kawase** (tente de 8 lectures) : chaque niveau s'ajoute au niveau supérieur par mélange
   additif. L'alpha du niveau 1/4 est conservé pour les reflets.
4. **Composition** vers le canvas, en un seul passage par pixel affiché :
   - scène exposée, plus le halo : tente du niveau 1/4 × `bloomStrength` / 4 ;
   - reflets d'écran, mélangés selon la règle de 0.3.38, en radiance ;
   - tonemap, puis vignettage, blessure (`fx.damage`), onde (`fx.pulse`), luminosité (`fx.brightness`) et tramage.

Les reflets d'écran tournent juste après le préfiltre, comme avant le flou en 0.3.38. Sans halo, la composition
reste nécessaire : elle remplace l'ancienne copie vers le canvas.

**Tonemaps.** Trois sont proposés : `agx` (défaut), `aces` et `ferro`.

- **`agx`** : AgX minimal de Benjamin Wrensch, d'après Troy Sobotka.
- **`aces`** : ajustement RRT + ODT de Stephen Hill, puis gamma 1/2,2.
- **`ferro`** : la courbe de 0.3.38.

Une exposition de calibrage rend au gris moyen 0,18 sa valeur affichée de 0.3.38 (0,4718) : 0,870119 pour AgX,
1,532848 pour ACES et 1 pour `ferro`. À ce calibrage, AgX reste à ±0,01 de l'ancienne courbe de 0,05 à 16 en
radiance. Il assombrit les noirs profonds (0,088 contre 0,139 pour une radiance de 0,01) et désature les hautes
lumières.

**Couleur d'effacement.** La couleur affichée des fonds vides de 0.3.38 (0,035 ; 0,06 ; 0,073) est ramenée en
radiance par la même inverse.

**Réglages de création** (`S.settings`, WebGPU seulement) :

- `tonemap` : `agx` par défaut, ou `aces`, ou `ferro` ;
- `exposure` : multiplie le calibrage ; 1 par défaut, entre 0 exclu et 16 ;
- `bloomStrength` : 1 par défaut, de 0 à 4 ;
- `dither` : vrai par défaut ; tramage triangulaire de ±1 pas de 8 bits.

`fx.tonemap` et `fx.exposure` les remplacent pour une image. La force 1 du halo a été choisie à l'œil, sur des
recadrages comparés aux forces 0,5 et 1,5 : elle redonne autour des sources lumineuses le halo de 0.3.38, plus large
et plus doux. `stats.tonemap`, `stats.exposure` et `stats.bloomLevels` décrivent l'image.

**Hôtes.** Une surface d'hôte (`fx.surfaceGPU`) reçoit `lineaire: true` et le format HDR dans `v.format`. Elle doit
écrire de la radiance linéaire, comme les programmes de la foule.

Les programmes de foule sont des profils d'hôte conservés d'une génération à l'autre, non régénérés depuis
`renderer.js`. Le générateur porte une fois leur épilogue en WGSL : chaque motif doit être trouvé exactement une
fois. Il valide le résultat par Naga et le marque `output: "linear"`. Une seconde génération redonne le même
`webgpu-shaders.js`.

## Contrôles exécutés le 28 novembre 2026 (Mac, Chrome Metal-3)

- `python3 tools/build.py` : 35 modules conformes au verrou ; `dist/FERRO-0.3.39.zip` reproductible (44 fichiers,
  6 638 199 octets, SHA256 `4a470e51028b69717ce3004029354d5d92528a99f1baef60bce84beebdc6f313` aux deux
  constructions). Une régénération complète par `tools/webgpu-shaders.py` redonne le même `webgpu-shaders.js`.
- `node --test tests/ferro/*.test.mjs tests/recipes.test.cjs` : 244 contrôles réussis, aucun échec, aucun TODO.
- **`renderer-hdr-webgpu.test.mjs`** (nouveau) vérifie, sur une frontière WebGPU inerte :
  - le choix du format, selon les reflets et la capacité ;
  - les cibles HDR de chaque pipeline, et le blanc de repli resté en RGBA8 ;
  - la chaîne 1/4 à 1/32 : tailles, chargement et mélange additif des élargissements, `uPass` et texels de
    chaque passe ;
  - les seuils linéarisés, l'exposition calibrée, les effets d'écran bornés ;
  - les reflets lus après le préfiltre ;
  - la composition sans halo ;
  - les priorités des réglages de création et d'image, y compris un nom de tonemap hérité de `Object.prototype`
    refusé ;
  - l'absence de courbe d'affichage dans les programmes de la scène, et le manifeste de `post`.

  Ses cinq essais échouent sur les modules de 0.3.38. `renderer-weather-webgpu.test.mjs` suit le nouveau format
  des surfaces.
- **`python3 tools/webgpu-validate.py`**, avec la capacité `rg11b10ufloat-renderable`, crée sans message tous les
  pipelines de chaque programme, en `rgba16float` puis en `rg11b10ufloat` :
  - monde, ciel et foule en MSAA 4 ;
  - effets en MSAA 4 avec leur mélange alpha ;
  - `post` en cible HDR, avec et sans mélange additif, et vers le canvas `bgra8unorm`.

  Voir `webgpu-validation.json`.
- **`python3 tests/ferro/hdr-webgpu.py`**, base `e6bff2b`, sur le vrai moteur WebGPU (apple, metal-3). Voir
  `hdr-webgpu.json`.
  - **`post.wgsl` seul**, contre des références JavaScript en double précision :
    - écart maximal des tonemaps sur trois rampes de 2^-12 à 2^6 : 8,8e-8 (`ferro`), 7,1e-6 (`agx`), 1,3e-7
      (`aces`) ;
    - gris moyen calibré : 0,47178 (AgX) et 0,47186 (ACES), pour 0,47177 attendu ;
    - effets d'écran : 2,6e-7 ;
    - tramage : au plus 0,98 pas, moyenne 0,006 pas, 4 092 pixels sur 4 096 touchés ;
    - préfiltre (seuil, genou, borne, occupation) : 7e-8 ;
    - réduction et élargissement d'un champ uniforme : exacts ;
    - mélange additif en `rgba16float`, alpha conservé : 3,7e-4, soit la quantification du demi-flottant ;
    - composition avec halo : 4,3e-8.
  - **A/B contre 0.3.38**, avec `tonemap: 'ferro'`, sans halo, MSAA ni tramage, sur une image de 640×400 :

    | Région | `rgba16float` | `rg11b10ufloat` |
    | --- | --- | --- |
    | Intérieur, monde (188 079 pixels) | au plus 1 pas, 7 636 pixels touchés | au plus 2 pas, 537 pixels à 2 pas |
    | Extérieur sous la lisière du sol (172 800 pixels) | au plus 1 pas | au plus 2 pas |
    | Ciel, corrigé de son ancien vignettage propre | au plus 1,07 pas | au plus 2,27 pas |
    | Fond vide, corrigé du vignettage qu'il reçoit | 1,02 pas | 1,15 pas |

    L'écart restant est celui de la quantification de la scène : un demi-flottant, ou 6 et 5 bits de mantisse en
    `rg11b10ufloat`. Avant la conversion de la couleur d'effacement, le fond vide s'écartait de 64 pas.
  - **Halo** : AgX trace 4 niveaux et change l'image. Captures AgX avec et sans halo, extérieur et intérieur :
    `planche-0338-agx.jpg` (0.3.38 à gauche, 0.3.39 AgX avec halo à droite).
  - **Temps GPU** de l'image entière en 1280×800 (médiane de 90 images après chauffe, deux tours alternés).
    Chrome arrondit les horodatages par pas d'environ 65,5 µs.

    | Version | Avec halo | Sans halo |
    | --- | --- | --- |
    | 0.3.38 (3 passes de halo, puis copie vers le canvas) | 3,54 et 3,60 ms | 3,28 et 3,34 ms |
    | 0.3.39 (AgX, `rg11b10ufloat`, 7 passes de halo, composition, tramage) | 3,80 et 3,74 ms | 3,54 et 3,47 ms |

    Le coût ajouté est d'environ 0,2 ms dans les deux cas.
- **`tools/qualification-opacity-emprise.py`**, base 0.3.38 : six journaux normalisés sur sept sont identiques à
  ceux de 0.3.38, échecs historiques compris.
  - `webgpu-renderer.mjs` échoue désormais plus tôt, ligne 38 (`7 !== 3`). Le contrat d'EMPRISE exige les trois
    passes « FERRO bloom » de 0.3.38 et lit `uPass` en entier ; la chaîne Dual-Kawase en a sept, et `uPass` est un
    flottant.
  - Une copie du contrat où seules ces deux assertions suivent la nouvelle chaîne s'arrête sur son échec historique
    (`128 !== 0`, ligne 57), avec un journal identique à celui de 0.3.38. Voir `emprise-contrat-adapte.json` et
    `emprise-report.json`. Le contrat épinglé d'EMPRISE n'est pas modifié.

## Limites

- **Un seul vignettage pour toute l'image** : le ciel prend désormais celui du monde (0,59 par défaut) au lieu de
  son 0,76 propre. Ses coins sont jusqu'à 7 % plus sombres en valeurs affichées. La blessure et l'onde couvrent
  aussi le ciel et la foule.
- **Mélanges en radiance** : les effets translucides et la résolution MSAA se font désormais en radiance, et non
  plus en valeurs affichées. Les fumées et les bords anticrénelés changent légèrement. L'A/B les écarte : sans
  effets, sans MSAA.
- **Voile du brouillard de guerre** : il assombrissait de 0,42 en valeurs affichées, soit 0,148 en radiance ; sa
  désaturation se fait aussi en radiance. Le rendu en est voisin, non identique.
- **Halo nouveau** : large, en radiance et ajouté avant le tonemap. Il ne reproduit pas le halo gaussien de 0.3.38,
  qui ajoutait 0,28 de valeurs affichées. Une grande surface très claire ne blanchit plus.
- **AgX et ACES** changent le rendu de chaque jeu : noirs plus profonds, hautes lumières désaturées. `tonemap:
  'ferro'` garde l'ancienne courbe, au pas près.
- **WebGL2 garde la courbe de 0.3.38**, son halo et ses vignettages. Avec AgX ou ACES, le même jeu n'a donc plus
  la même image sous WebGPU (Chrome) et sous WebGL2 (Safari par défaut pour BITUME). Un jeu qui veut une image
  identique sur les deux choisit `tonemap: 'ferro'`.
- **`rg11b10ufloat`** n'a ni alpha ni signe : sans reflets, rien ne s'y lit. Sa mantisse de 6 bits (5 pour le bleu)
  peut marquer de bandes très douces les grands dégradés. Le tramage de sortie les casse en partie.
- **Surfaces d'hôte** : une surface qui écrit encore des valeurs affichées (le verre de BITUME en 0.3.38) apparaît
  trop claire. Elle doit passer en radiance quand le jeu installe 0.3.39.
- **Mesures** : sur un seul GPU (Apple, Metal-3) et des scènes synthétiques. Aucun FPS de jeu n'est revendiqué ;
  la qualification à 60 FPS de BITUME accompagne son installation.
- Version publiée dans FERRO seulement. L'installation dans les jeux, BITUME en premier, se fait à part.
