# FERRO 0.3.40 — cuisson d'amorçage `boot_bake.wgsl`

Base : `951571e` (FERRO 0.3.39). Dernier point du LOT 0 de FERRO 0.4 : le point 0.4. Les points 0.1 et 0.5 sont
sortis en 0.3.37, 0.2 en 0.3.38 et 0.3 en 0.3.39.

## Ce qui change

Jusqu'en 0.3.39, `materials.js` dessinait sur le CPU les couches PBR de la banque FERRO : six canvas 256 × 256
remplis par `putImageData` sur le fil principal. Cela prenait 33 ms à la première création d'une page, et encore
9 ms une fois le code chaud. WebGPU recevait ensuite ces images, puis calculait leurs mips par des passes de rendu.

Sous WebGPU, une seule passe compute fait désormais ce travail : `src/ferro/wgsl/boot_bake.wgsl`, programme WGSL
natif. Il écrit directement en VRAM, sans image ni canvas :

- **Les 16 motifs-mères** : 128 × 128 et leurs 8 niveaux, dans une `texture_2d_array` `rgba8unorm`. Ils sont exposés
  dans `renderer.gpu.motifs` : texture, vue `2d-array`, `slopeGain: 4`.
- **La LUT de BRDF** : 64 × 64 en `rgba16float`, exposée dans `renderer.gpu.brdfLut`.
- **Les couches PBR d'une banque `FMaterials`** : les deux couches 256 × 256 et leurs 9 niveaux, pour `diff`,
  `nor_gl` et `rough`. Elles remplacent les images envoyées.

Comportement selon la banque et le périphérique :

- **Banque FERRO** : `FMaterials.create()` porte `procedural: 'ferro-pbr-1'`. Une telle banque est toujours cuite
  sur le GPU sous WebGPU, même déjà chargée. `engine.createRenderer` ne la charge plus. `FRenderBackends` ne la charge
  que pour WebGL2, qui garde les canvas.
- **Banque d'hôte** (sans recette) : elle garde le chemin des images de 0.3.39. Les motifs et la LUT sont cuits
  quand même.
- **Périphérique sans compute** (faux périphériques des essais, EMPRISE) : la cuisson s'efface et la banque FERRO
  est chargée puis envoyée comme en 0.3.39. `stats.bootBake.error` en donne la raison.
- **Erreur de validation** : elle fait échouer la création, comme avant ; `FRenderBackends` se replie alors sur WebGL2.

Déroulement dans `create` :

- La cuisson part dès l'ouverture de la portée d'erreurs et n'est attendue qu'en fin de création, après la demande
  des pipelines de rendu. Sa compilation est ainsi lancée avant celle des programmes de rendu.
- Si la création échoue, toutes les textures cuites sont détruites.

Nouvelles entrées de l'API :

- **`renderer.stats.bootBake`** vaut `{pbr: 'gpu' | 'images' | 'none', motifs, motifSize, motifLevels, slopeGain,
  lutSize, dispatches, bytes, gpuMs, error}`. `gpuMs` arrive après la création, si le périphérique a `timestamp-query`.
- **`FRenderWebGPU.bootBake(device, {pbr, timestamps, label})`** est exposé pour le banc, avec `FRenderWebGPU.bake`
  (dimensions) et `FRenderWebGPU.pbrRecipe`.

| Point d'entrée | Groupe de travail | Répartition | Rôle |
| --- | --- | --- | --- |
| `motif_base` | 16 × 16 × 1, tuile partagée 18 × 18 | (8, 8, 16) | niveau 0 des motifs |
| `material_base` | 16 × 16 × 1, tuile partagée 18 × 18 | (16, 16, 2) | niveau 0 des trois couches PBR (portage exact de `materials.js`) |
| `brdf_lut` | 8 × 8 × 4, quatre fils par texel | (8, 8, 1) | LUT de BRDF |
| `mip_average` | 8 × 8 × 1 | (⌈s/8⌉, ⌈s/8⌉, couches) | un niveau : moyenne 2 × 2 du précédent |
| `mip_srgb` | 8 × 8 × 1 | idem | un niveau de `diff`, moyenné en linéaire |

Une cuisson avec banque fait 34 répartitions, et 9 sans banque. Leur nombre de groupes se déduit des groupes de
travail lus dans le manifeste.

`diff` passe par une texture intermédiaire. Le stockage n'accepte pas `rgba8unorm-srgb`, et Chrome refuse une vue
sRGB d'une texture de stockage. `diff` est donc cuit en `rgba8unorm`, mips compris, puis copié niveau par niveau dans
sa texture finale `rgba8unorm-srgb`, qui n'a pas l'usage de stockage. Les 9 copies sont faites dans la même soumission
que la passe, puis la texture de cuisson est détruite.

### Motifs-mères

Convention de texel, figée dans l'en-tête de `boot_bake.wgsl`. uv est le centre du texel, h ∈ [-1, 1] :

- **R** = 0,5 + 0,5·h.
- **G** = 0,5 + 0,5·clamp(4·sx, -1, 1), avec sx = (h(uv + Δx) − h(uv − Δx)) / 2 et Δx = un texel.
- **B** : même chose selon y.
- **A** : valeur par cellule, masque propre ou variation lente (colonne A du tableau).

Chaque hauteur est périodique de période 1 : bruits de périodes entières, cellules prises modulo leur grille, ondes de
vecteurs d'onde entiers.

Le tableau donne la moyenne et l'écart-type de h, mesurés sur le GPU.

| Motif | Contenu | A | Moyenne | Écart-type |
| --- | --- | --- | --- | --- |
| M0 | grain minéral isotrope (fBm 16, bruit 64) | variation lente | -0,02 | 0,37 |
| M1 | galets et pores, Voronoï 8, plateaux arrondis | par cellule | 0,20 | 0,35 |
| M2 | fibres le long de u | variation lente | -0,01 | 0,40 |
| M3 | sergé 2/2 de 16 fils | chaîne 0,8 ou trame 0,2 | 0,23 | 0,35 |
| M4 | appareil à joints décalés, 4 rangées de 2 briques | par brique | 0,11 | 0,42 |
| M5 | plaques et fissures, Voronoï 6 et fêlures 17 | par plaque | 0,03 | 0,27 |
| M6 | six strates ondulées | teinte lente | 0,01 | 0,59 |
| M7 | griffures en deux familles | usure lente | 0,19 | 0,19 |
| M8 | nuages organiques doux | taches de lichen | 0,01 | 0,47 |
| M9 | dômes 8 × 8 | par dôme | -0,17 | 0,50 |
| M10 | feuilles tournées, 4 × 4 | masque de la feuille | -0,11 | 0,27 |
| M11 | paillettes, facettes Voronoï 24 | éclat | -0,01 | 0,43 |
| M12 | bandeau : couture, moulure, boulons, stries | variation lente | -0,04 | 0,44 |
| M13 | eau : quatre houles et caustiques | caustiques | -0,06 | 0,35 |
| M14 | façade 4 × 4 fenêtres, stores | allumée ou éteinte | 0,23 | 0,50 |
| M15 | bruit bleu, deux canaux | second bruit | 0,00 | 0,70 |

Deux motifs ont été recentrés pendant la qualification :

- **M8** : la moyenne exacte des deux premières octaves est retirée. Ses réseaux de 2 × 2 et 4 × 4 valeurs fixaient
  presque seuls la moyenne de la tuile, qui était de 0,50, et la hauteur saturait sur 15 % de la tuile.
- **M10** : le sol passe de -0,6 à -0,25 et le haut des feuilles de 0,1 à 0,35. Les feuilles ne couvrent que 18 %
  de la tuile : le sol fixait la moyenne, qui était de -0,45.

Planche : `motifs-meres.png`. Chaque motif y est répété 2 × 2 ; un liseré rouge sépare les motifs, et le raccord des
tuiles se trouve au milieu de chaque case, sans repère.

### LUT de BRDF

- **x** = N·V et **y** = rugosité perceptuelle r, aux centres des texels ; α = r².
- **R et G** : A et B du « split-sum » GGX (Smith-Schlick, k = α/2), si bien que F0·A + B intègre le spéculaire.
- **B** : albédo directionnel du diffus de Burley, avec F90 = 0,5 + 2α(L·H)² et des directions tirées selon le
  cosinus.
- **A** : 1.
- **Échantillons** : les mêmes 256 points de Hammersley, tirés selon GGX pour le spéculaire et selon le cosinus
  pour le diffus.

### Mémoire

| Ressource | Octets |
| --- | --- |
| Motifs, mips compris | 1 398 080 |
| LUT | 32 768 |
| Couches PBR | 2 097 144 (comme les images de 0.3.39) |

Le Master Prompt annonçait « ~540 Ko » pour les motifs. C'est impossible avec 16 motifs 128 × 128 en RGBA 8 bits :
le niveau 0 seul pèse 1 Mio. La spécification explicite (16 motifs, 128 × 128, RGBA, mips) a été suivie et la taille
réelle est donnée ici.

## Contrôles exécutés le 28 novembre 2026

Machine : Mac Apple M5 (GPU 10 cœurs), Chrome, adaptateur WebGPU `apple` / `metal-3`.

- **`node --test tests/ferro/*.test.mjs tests/recipes.test.cjs`** : 251 essais sur 251 passent.
- **`renderer-bootbake-webgpu.test.mjs`** (nouveau, 7 essais) vérifie, sur une frontière WebGPU inerte :
  - le manifeste du programme compute : SHA256, points d'entrée, groupes de travail, tailles des tuiles ;
  - une banque FERRO cuite sans aucun canvas : la passe unique, ses 34 répartitions et leurs liaisons, les textures
    et leurs usages, les 9 copies de `diff` et la destruction de la texture de cuisson ;
  - que la cuisson est lancée avant les programmes de rendu, et que ses textures sont rendues si la création échoue ;
  - les chemins sans banque, avec une banque d'hôte et sans compute ;
  - que `engine` et `backends` ne chargent la banque que pour WebGL2.

  Ces 7 essais échouent tous sur les modules de 0.3.39.
- **`boot_bake.wgsl`** passe la validation stricte de Naga. Deux régénérations complètes du manifeste donnent le même
  `webgpu-shaders.js`, et seule l'entrée `bootBake` s'y ajoute.
- **`python3 tools/webgpu-validate.py`** crée sans message les 11 programmes, dont les 5 pipelines compute de
  `bootBake` (`webgpu-validation.json`).
- **`python3 tests/ferro/boot-bake-webgpu.py`**, base `951571e`, sur le vrai moteur WebGPU de Chrome : les 12
  contrôles passent (`boot-bake-webgpu.json`).
  - **Couches PBR relues sur le GPU, au niveau 0** : `diff` et `rough` sont identiques octet pour octet aux canvas
    de `materials.js`. `nor_gl` diffère d'un pas sur 1 octet par couche, sur 262 144.
  - **Mips des couches PBR**, chacune contre la moyenne en double précision de son niveau précédent : `diff` est
    exact. `nor_gl` et `rough` sont à un pas au plus, sur 6 % et 9 % des octets.
  - **Motifs** : au bord de la tuile comme à l'intérieur, la pente stockée égale la différence des hauteurs
    voisines repliées, à 1,5 pas près (quantification). Ils sont donc périodiques. Mips à un pas au plus ; moyennes
    de -0,17 à 0,23 et écarts-types d'au moins 0,19.
  - **LUT**, contre la même intégration en double précision : écart maximal de 4,9e-4, 8,2e-4 et 9,8e-4 sur R, G et
    B (seuil du contrôle : 2e-3). A + B ≤ 0,99995 ; à rugosité minimale, A + B est compris entre 0,9994
    et 0,99995.
  - **Image entière contre 0.3.39**, même banque, courbe `ferro`, sans halo ni tramage : 95,4 % des pixels sont
    identiques, 11 595 diffèrent d'un pas et 122 de deux, aucun de plus. Trois rendus de chaque version sont
    identiques entre eux.
  - **Temps GPU**, horodatages exacts (`--enable-webgpu-developer-features`), 40 mesures par série :

    | Mesure | Médiane | p90 | Min. |
    | --- | --- | --- | --- |
    | Cuisson complète, à chaud | 0,215 ms | 0,238 ms | 0,205 ms |
    | Copie de `diff` vers sa texture sRGB | 0,009 ms | | |
    | Total contrôlé (budget 0,3 ms) | **0,224 ms** | | |
    | Motifs et LUT seuls, à chaud | 0,153 ms | | |
    | Cuisson complète, isolée | 0,227 ms | 0,917 ms | 0,202 ms |
    | Premier appel, GPU au repos | 0,99 ms | | |

    « À chaud » veut dire que chaque mesure suit un chauffage de 30 répartitions de `motif_base`, attendu jusqu'à sa
    fin. Le GPU a alors monté sa fréquence et n'exécute rien d'autre. Sans ce chauffage, la médiane isolée varie
    d'un lancement du banc à l'autre, de 0,215 à 0,31 ms pour le même code, et le p90 approche 0,9 ms. Un chauffage non
    attendu chevauche la passe mesurée et fausse sa durée (0,7 à 1,25 ms mesurés ainsi).

    Répartition à chaud, chaque groupe rejoué seul :

    | Groupe | Temps | Répartitions |
    | --- | --- | --- |
    | `motif_base` | 0,106 ms | 1 |
    | mips PBR | 0,042 ms | 24 |
    | `brdf_lut` | 0,032 ms | 1 |
    | `material_base` | 0,019 ms | 1 |
    | mips des motifs | 0,019 ms | 7 |

    Avant les tuiles partagées, la table d'échantillons de la LUT et le modulo unique, une cuisson isolée prenait
    0,514 ms en médiane, dont 0,429 ms pour les motifs et la LUT ; `motif_base` évaluait alors cinq fois chaque
    texel. Mesurés de la même façon, ces temps sont désormais de 0,227 et 0,153 ms.
  - **Création du renderer** (médiane de trois) : 20 ms en 0.3.40, contre 52 ms en 0.3.39, dont 33 ms de dessin des
    canvas. Dans une page déjà active, l'ancien dessin seul coûte encore 9 ms de CPU par banque (16 ms au premier
    des cinq essais).
- **`tools/qualification-opacity-emprise.py`**, base 0.3.39 : les sept journaux normalisés sont identiques à ceux de
  0.3.39, échecs compris.
  - Le script répond « nouveaux échecs » parce que les signatures de ses deux échecs historiques ont changé en
    0.3.39 ; c'était déjà le cas et c'est documenté dans `docs/hdr-lineaire-0339/`.
  - La copie adaptée du contrat WebGPU, préparée comme pour 0.3.39, s'arrête sur son échec historique (`128 !== 0`,
    ligne 57). Son journal est identique sur 0.3.39 et 0.3.40, et c'est le même que celui relevé pour 0.3.39
    (`509ff5f9…`).
  - Le faux périphérique d'EMPRISE n'a pas de compute : la cuisson s'y efface (`emprise-report.json`,
    `emprise-contrat-adapte.json`).
- **`python3 tools/build.py`**, lancé deux fois : 35 modules conformes au verrou ; `dist/FERRO-0.3.40.zip` est
  identique d'un build à l'autre (44 fichiers, 6 663 468 octets, SHA256
  `cccb371e712634fefa44c793114146dfcb0211ae95a9b07f78b025ca17e98703`).

## Limites

- **Rien ne lit encore les motifs ni la LUT.** Les matériaux par réemploi (LOT 1) et l'éclairage qui utilisera la LUT
  (LOT 3) viendront ensuite. D'ici là, ils occupent 1,4 Mo de VRAM par renderer WebGPU.
- **Chaque renderer cuit sa propre copie**, même sur un périphérique partagé : environ 3,5 Mo avec une banque.
- **WebGL2 garde les canvas** de `materials.js` et leur coût CPU.
- **EMPRISE appelle encore lui-même `R.materials.load()`** : son coût CPU demeure tant que l'hôte ne change pas. C'est
  un suivi pour EMPRISE ; l'hôte n'est pas modifié ici.
- **BITUME n'a pas de banque** : il ne reçoit que les motifs et la LUT, et son image ne change pas.
- **Le budget de 0,3 ms vaut à la fréquence de travail du GPU.** Au premier appel, sur un GPU au repos, la cuisson
  prend environ 1 ms.
- **La première compilation des pipelines**, quand le cache de Metal est froid (une fois par machine et par version
  du shader), a pris 0,26 et 0,28 s de temps CPU au premier appel. La cuisson est maintenant lancée avant les
  programmes de rendu, mais ce chevauchement n'a pas été mesuré à froid.
- **Pentes au gain 4** : elles saturent au-delà de 0,25 par texel. C'est voulu pour M15 (bruit bleu, 85 % de
  pentes saturées), sensible pour M11 (45 %).
- **Mips** : 31 des 34 répartitions et environ 0,06 ms. Les regrouper par niveau est un gain possible plus tard.
- **Mesures** sur un seul GPU (Apple M5, Metal-3), en scène synthétique. Aucun FPS de jeu n'est revendiqué.

## Relectures

- **Brouillon du Spark** (`boot_bake.spark.wgsl`, 582 lignes), repris avant intégration. Corrections :
  - **fBm** : sa fréquence baissait d'octave en octave par division entière ; ce n'était ni un fBm ni un bruit
    périodique.
  - **Coutures** de M4 et M7.
  - **LUT** : le poids était divisé par N·L au lieu de N·H, et le diffus de Burley n'avait pas la rugosité et
    reprenait les directions tirées pour le spéculaire.
  - **Naga** refusait une variable déclarée avec `let` puis réassignée.
- **Planche des motifs regardée par le Spark**, chaque remarque vérifiée sur l'image.
  - Ses « coutures » de M4, M6 et M12 se trouvaient aux liserés rouges, qui séparent deux motifs différents. Le
    raccord des tuiles, au milieu des cases, est continu, comme le confirme le contrôle numérique.
  - Ses remarques d'aspect (motifs trop réguliers ou trop propres) relèvent des matériaux par réemploi du LOT 1, qui
    combinent et déforment les motifs.
