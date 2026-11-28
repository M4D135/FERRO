# EXTRA MAXI PROMPT — FERRO 0.4 « WEBGPU PUR · CARMACK × NINTENDO 64 · 160+ MATÉRIAUX PAR RÉEMPLOI · DESTRUCTION HALF-LIFE 2 / PHYSX »

> **Décision d'architecture de David (28 novembre 2026)** :
> 1. **Backend 100 % WebGPU natif uniquement** : abandon complet de WebGL2, du repli Canvas2D et du transpileur regex GLSL → WGSL (`renderer.js` de 5 025 lignes + `tools/webgpu-compiler`). Tout FERRO passe en **WGSL natif modulaire + Compute Shaders**, validé par **Naga**.
> 2. **Philosophie « John Carmack × Nintendo EAD (Super Mario 64) »** :
>    - *Côté Carmack* : zéro polygone lourd inutile, intersections analytiques rayon-quadriques en fragment shader, culling + occultation Hi-Z + LOD 100 % sur GPU (`drawIndexedIndirect`), Reverse-Z, quantification binaire compacte.
>    - *Côté Nintendo / Mario 64 (discipline `TMEM` 4 Ko & `RDP Color Combiner`)* : **interdiction de gaspiller du GPU ou de la VRAM à fabriquer 160 shaders ou 160 textures différentes !** Générer une seule fois en VRAM un **micro-atlas ultra-léger de 16 « Motifs-Mères » procéduraux** (`< 600 Ko` au total, logeant **intégralement et en permanence dans le cache matériel L1 du GPU** !) et synthétiser **160+ matériaux photoréalistes** en **tapissant, recolorant, filtrant, inversant, étirant, tournant, mettant en miroir (`G_TX_MIRROR`) et combinant `(A - B) * C + D`** ces mêmes motifs de base, enrichis par la couleur/occlusion par sommet et par un **MatCap / Environment Lut dynamique façon *Metal Mario*** !
> 3. **Destruction & Physique poussée façon Half-Life 2 + PhysX 5.12.0 WASM** : chaque objet de la scène réagit selon son vrai poids, sa forme exacte et sa matière (dormant à `0 CPU` au repos, éveillé au choc, charnières `PxJoint` pliables/cassables, éclats Voronoi verre/béton, échardes dans le fil du bois, cabossage métal, flottabilité d'Archimède et synthèse sonore modale d'impact).
> 4. **Corrections intégrales des bugs et dettes de `0.3.36`** (`FX_VERT` cassé en silence, `discard` opaque tuant le *Early-Z*, tonemapping pré-SSR/Bloom non linéaire, les 6 besoins océan GPU de `VOILE`, le ciel et les sondes de `METAL`, et le dernier `TODO` de `fphysics.test.mjs`).

---

## CONTEXTE & INVARIANTS ABSOLUS

- **Dépôt canonique** : `/Users/david/Projects/ferro` (`M4D135/FERRO`, version actuelle `0.3.36`, commit `20ef396`).
- **Jeux hôtes** : `BITUME`, `VOILE`, `EMPRISE`, `METAL`, `Point de rupture`, `Chair à canon`.
- **Règle d'or FERRO** : **100 % procédural** (zéro image, modèle 3D, police ou fichier audio externe, zéro requête réseau au runtime). Les micro-motifs du cache GPU sont **calculés mathématiquement par un Compute Shader au démarrage en `< 0,3 ms`**.

---

## LOT 0 — CORRECTIONS IMMÉDIATES DES BUGS & GOULETS DE `0.3.36`

1. **Double bug silencieux de `FX_VERT` (`src/ferro/renderer.js:1277-1288` & `3501` + `docs/demandes/VOILE-mer-et-effets.md` §7)** :
   - Les deux `.replace()` de `FX_VERT` cherchaient des chaînes disparues de `VERT` (`aPosition*iScale.xyz`), laissant `FX_VERT` identique à `VERT` en silence : la déformation en anneau (`iPosition.w >= 20.`) et la mise à l'échelle du bruit `min(1.0, 2.6 / max(|iScale|))` sur les grands nuages/fumées lointains étaient toutes deux désactivées !
   - Réécrire `fx.wgsl` nativement avec : anneaux actifs, bornage d'échelle du grain à longue distance, poids de brouillard par instance (`fogWeight`, pour les grains d'orage de `VOILE` à 1–4 km), normales sphériques implicites sur billboards (astuce Nintendo : une simple particule 2 triangles reçoit la normale bombée d'une sphère + éclairage solaire/ombres `fx.lit = true` !), et test de non-régression dédié.

2. **Restauration du *Early-Z* matériel sur 100 % des opaques (`opaqueOpacityDiscard`, `renderer.js:1271`)** :
   - Le `discard` placé à la dernière ligne de `worldFrag` forçait le GPU à exécuter tout le shader avant rejet ET désactivait le **Early-Z / Hidden Surface Removal** matériel sur **tous les triangles opaques du jeu**.
   - Séparer **`world_opaque`** (zéro `discard` dans le shader -> Early-Z matériel plein débit) et **`world_masked`** (réservé aux découpes et fondus de LOD, avec `discard` en **première ligne** avant tout calcul d'éclairage).

3. **Pipeline HDR linéaire de bout en bout (`renderer.js:1252-1253` & `webgpu-renderer.js:700-713`)** :
   - Supprimer le Reinhard + gamma `pow(..., 0.4545)` exécuté prématurément dans `worldFrag` avant le SSR et le Bloom.
   - Cible scène en HDR linéaire compact **`rg11b10ufloat`** (32 bits/pixel = zéro surcoût mémoire par rapport à `rgba8unorm` !), SSR et Bloom Dual-Kawase en linéaire pur, puis **tonemapping AgX / ACES Filmic + gamma sRGB + vignettage exécuté une seule fois** dans `post.wgsl` (jamais sur les pixels recouverts par de l'overdraw).

4. **Suppression du `<canvas>` CPU lent au démarrage (`src/ferro/materials.js`)** :
   - Remplacer `getImageData`/`putImageData` CPU par un unique **Compute Shader d'amorçage (`boot_bake.wgsl`, `< 0,3 ms`)** construisant directement en VRAM les LUTs et les 16 Motifs-Mères mipmappés.

5. **Résolution du `TODO` physique historique (`tests/ferro/fphysics.test.mjs:328`)** :
   - Corriger le glissement résiduel du cube incliné pour obtenir **100 % de la suite canonique au vert (`0 fail, 0 todo`)**.

---

## LOT 1 — ÉCONOMIE RADICALE « NINTENDO 64 / MARIO 64 » EN WEBGPU MODERNE

Appliquer systématiquement les 6 secrets d'ingénierie de la Nintendo 64 (*Super Mario 64*, *Wave Race 64*, *F-Zero X* : maximum de variété et de richesse visuelle avec un budget mémoire minuscule tenant dans le cache L1) :

### 1.1 La discipline `TMEM` : 16 « Motifs-Mères » procéduraux résidents en cache L1 (`< 600 Ko` au total !)
- **Constat crucial** : calculer 5 octaves de bruit de Perlin/Voronoi en ALU sur chaque pixel de l'écran à 1440p/4K coûte très cher, tandis que stocker 160 grosses textures sature la bande passante VRAM.
- **Solution Nintendo** : au démarrage (`boot_bake.wgsl`), générer une seule `texture_2d_array<rgba8unorm>` de **16 Motifs-Mères canoniques tuilables (`128×128` avec chaîne complète de mipmaps filtrée en anisotrope matériel 8× = ~`540 Ko` au total !)**, stockant dans chaque texel `( R = hauteur signée, G = pente ∂h/∂u, B = pente ∂h/∂v, A = cavité / masque cellulaire )` :
  - `M0` Grain minéral isotrope (sable, fonte, crépi, asphalte fin, peau d'orange)
  - `M1` Pores & galets cellulaires ronds (cuir grainé, agrégats bitume, travertin, mousse polymère, écume)
  - `M2` Fibres directionnelles anisotropes (acier brossé, bois scié, écorce fine, carbone unidirectionnel, poils/Alcantara)
  - `M3` Armure tissée croisée (carbone 2×2, Nomex FIA, Kevlar, toile de voile Dacron, grillage, pneu, sangle)
  - `M4` Appareil maçonné à joints décalés (briques, pierres de taille, carrelage, pavés, ardoises, tuiles, dalles)
  - `M5` Réseau de fissures & cellules de Voronoi (boue craquelée, bitume fissuré, glace du Baïkal, verre trempé étoilé, basalte, écailles de pin)
  - `M6` Strates & ondes sinueuses (grès de canyon, cernes de bois, marbre veiné, rides de sable éolien, usinage circulaire CNC)
  - `M7` Griffures, usure & balafres croisées (métal frotté, rail percuté, patine, glace rayée de patins/clous)
  - `M8` Nuages organiques doux & taches de lichen/humidité (salissures, rouille diffuse, humus, camouflage naturel, nuages)
  - `M9` Matrice régulière de dômes/creux (cuir perforé de volant, tôle larmée, rivets, grille haut-parleur, panneau LED RVB FIA)
  - `M10` Nervures & silhouettes botaniques (feuillage, palmes, herbes, fougères, pétales)
  - `M11` Paillettes & facettes cristallines (neige fraîche scintillante, peinture métallisée auto, zinc galvanisé, mica du granit, microbilles de peinture routière)
  - `M12` Bandeau « Trim Sheet » d'ornements linéaires (coutures sellier, moulures architecturales, boulonnerie, stries de vibreur, flanc de pneu, joints de banches béton)
  - `M13` Ondelettes capillaires d'eau & caustiques (mer, flaques, rivières, verre cathédrale)
  - `M14` Trame architecturale fenêtres/stores (support d'Interior Mapping)
  - `M15` Bruit bleu spatiotemporel à moyenne nulle (fondus sans popping, anti-banding, rotation d'échantillons AO/ombres)
- **Gain matériel massif** : `540 Ko` tiennent **à 100 % dans le cache SRAM L1/L2 du GPU** (zéro *cache miss* DRAM !) et l'unité matérielle de texture (`TMU`) effectue gratuitement en **1 cycle** l'interpolation bilinéaire, le filtrage mipmap anti-scintillement ET l'anisotropie ×8 (économisant 60 à 120 instructions ALU par pixel !).

### 1.2 Le « Combiner » Nintendo (`RDP 2-Cycle Combiner` transposé au PBR) : 1 motif → 20 matériaux !
Un même Motif-Mère devient des dizaines de matériaux méconnaissables grâce à **6 opérateurs gratuits** paramétrés dans les 64 octets de chaque entrée matériau :
1. **Transformation matricielle 2D compacte `(scaleU, scaleV, rotation, aspect)`** :
   - Étirer `M4` en `4:1` donne de la brique romaine ; en `1:1` du pavé de granit ; en `1:2` tourné à `45°` de l'ardoise losange ; étirer `M1` en `12:1` donne du grain d'écorce !
2. **Miroir alterné `G_TX_MIRROR` & Dé-tuilage stochastique sans couture (`Nintendo Mirror + Hash Flip`)** :
   - Comme dans *Mario 64* (tapis du château, arches, routes, blasons), replier les coordonnées UV en triangle (`abs(fract(uv * 0.5) * 2.0 - 1.0)`) crée instantanément des motifs symétriques (vibreurs, cadres, moulures, bandes centrales) et supprime toute cassure de bord.
   - Sur les grandes étendues naturelles (herbe, roche, sable, bitume, neige), découper l'espace par une grille hex/carrée légère et appliquer par cellule une **rotation aléatoire `{0°, 90°, 180°, 270°}` + miroir X/Y (`sign`) + décalage de phase** sur le **même** Motif-Mère : **zéro répétition visible sur 30 km avec une seule tuile de 128 px !**
3. **Inversion de relief et de masque (`heightSign = -1` ou `+1`)** :
   - `M9` avec `heightSign = +1` = tôle métallique à picots / rivets en bosse ; le **même** `M9` avec `heightSign = -1` = cuir de volant perforé en creux ou béton bullé !
   - `M5` avec `heightSign = -1` = fissures creuses d'asphalte ou de boue sèche ; `M5` avec `heightSign = +1` = veines de quartz en relief dans le granit ou cordons de soudure !
4. ** Filtrage par rampe de palette tri-ton (`Color Ramp` : Ombre / Ton moyen / Crête) & Seuil (`smoothstep(lo, hi, v)`)** :
   - Au lieu d'une simple multiplication `base * noise`, le Combiner mappe la hauteur filtrée du motif sur un dégradé physique à 3 couleurs (`cCreux`, `cBase`, `cCrete`) + courbe de rugosité (`rCreux`, `rCrete`) + seuil métallique. Ainsi `M5` + seuil serré produit des **jointures de goudron noir brillant** dans un asphalte gris mat, ou de **l'acier nu brillant** sur les arêtes d'une peinture écaillée !
5. **Interférence bi-échelle du MÊME motif (`Dual-Tap Self-Detail` façon N64 2-Cycle)** :
   - Lire le **même** motif deux fois : une lecture macro tournée de `37°` (`uv * 0.13`) modulée avec une lecture micro (`uv * 2.7`) par l'équation `(Macro - 0.5) * contrast + Micro` ! Deux lectures en cache L1 suffisent à créer une richesse multi-échelle infinie (roche alpine, écorce noueuse, houle marine, cuir plissé).

### 1.3 La magie de la Couleur & Occlusion par Sommet (le secret n°1 de *Mario 64* pour salir, vieillir et fondre à `0 ms` GPU !)
- Dans *Super Mario 64*, l'ombre douce au pied des murs, la mousse sur les berges, la suie autour des torches et le fondu herbe ↔ rocher ne coûtaient **aucune passe supplémentaire** : tout était encodé dans les sommets !
- Dans FERRO 0.4, les constructeurs procéduraux de mondes/véhicules calculent une seule fois à la génération du maillage et encodent dans les **4 octets `aux` du sommet (`16 octets/sommet` au total)** :
  1. `ao` (`unorm8`) : occlusion ambiante analytique de coin/pied de mur/intérieur d'arche/sous-châssis,
  2. `blend` (`unorm8`) : poids de transition continue entre `matId` primaire et `secondaryMatId` (ex. route propre au centre → gomme sur la trajectoire → poussière/gravier au bord ; ou pierre sèche → mousse au nord ; ou roche → neige sur les pentes),
  3. `wear_wet` (`unorm8`) : exposition au ciel / ruissellement d'eau / usure d'arête convexe !
- **Résultat** : un mur de château ou de tunnel utilisant 1 seul matériau gagne automatiquement un pied humide moussu, des joints sombres et un haut sec éclairé pour **0 octet de texture et 2 instructions FMA en fragment** !

### 1.4 Réflexions « Metal Mario » par Lut Sphérique / Hémisphérique dynamique (`env_matcap.wgsl`)
- Comme le célèbre **Metal Mario** de *Super Mario 64* (normale vue projetée dans une minuscule vignette de reflet `32×32` à coût quasi nul), FERRO 0.4 génère **une seule fois quand la météo ou l'heure bouge** une petite texture octaédrique pré-filtrée **`64×64` à 5 niveaux de mipmap de rugosité (`rg11b10ufloat` = `22 Ko` total en cache L1 !)** capturant le ciel courant, le halo solaire, les nuages et le rebond du sol.
- Tous les matériaux lisses, chromes, carrosseries, casques, armes, flaques et débris lisent leur réflexion d'environnement exacte en **1 seul `textureSampleLevel(envLut, s, octEncode(R), roughness * 4.0)`** — supprimant 25 lignes de bruit nuageux et de `pow()` par pixel dans le shader principal ! Le raycast SSR écran n'est plus déclenché que sur les pixels proches à forte contribution (`fovea` + masque tuilé).

### 1.5 Découpes orientées à Normale Volumétrique (« Arbres, Fumées & Ombres Portées Mario 64 »)
- **Ombres de contact projetées analytiques** : chaque objet dynamique ou décor proche projette à ses pieds une ellipse douce analytique (comme l'ombre ronde sous Mario, les pièces et les caisses dans SM64), garantissant qu'**aucun objet ne semble jamais flotter**, même à contre-jour ou hors de la cascade d'ombre solaire !
- **Normale bombée implicite sur quads économiques** : pour les touffes basses lointaines, feuillages périphériques et panaches de fumée/poussière, courber analytiquement la normale du quad vers une demi-sphère/ellipsoïde (`normalize(billboardNormal + uvOffset * curvature)`) pour qu'un simple quad de **2 triangles** accroche le soleil, le contre-jour SSS et la brume exactement comme un volume de 500 triangles !

---

## LOT 2 — PUISSANCE BRUTE « JOHN CARMACK » & WEBGPU GPU-DRIVEN

Combiner l'économie Nintendo avec l'artillerie mathématique Carmack sur WebGPU :

1. **Formats ultra-compacts & Zéro trigonométrie par sommet** :
   - **Terrain (`setNappes`) : `16 octets/sommet`** (contre `40 à 88 octets` en `0.3.36` ! Gain bande passante $\times 2,5$ à $\times 5,5$) : `uint16x3` position locale AABB + `uint16` `matId` + `snorm8x2` normale octaédrique + `unorm8x2` `(ao, blend)` + `rgba8unorm` teinte/humidité.
   - **Instances : `32 octets/instance`** en `var<storage, read>` (contre `64 octets` d'attributs) : `vec3f` position, `u32` `(matId, secondaryMatId, flags)`, `snorm16x4` quaternion unitaire (zéro `sin`/`cos` en vertex shader !), `float16x4` `(scaleXYZ, damageDent)`, `rgba8unorm` teinte.

2. **Reverse-Z + Pyramide Hi-Z + Culling/LOD 100 % Compute Shader (`drawIndexedIndirect`)** :
   - Profondeur **Reverse-Z (`depth32float`, `1.0` proche → `0.0` loin, `greater-equal`)** : zéro *z-fighting* à 35 km.
   - Réduction `depth_pyramid.wgsl` en 1 passe Compute → `cull_and_lod.wgsl` teste en parallèle sur GPU le frustum, **élimine par occultation Hi-Z tout ce qui est masqué derrière le relief, les murs, les bâtiments ou le cockpit**, choisit le LOD continu sans popping (`LOD0 → LOD1 → Quadrique Analytique → Imposteur Octaédrique`) et écrit directement les arguments **`drawIndexedIndirect`** (zéro boucle JS de soumission par lot !).

3. **Quadriques analytiques Fragment & Interior Mapping 3D (Zéro polygone superflu)** :
   - **Cylindres, câbles, poteaux, garde-corps, boulons, tubes néon, sphères, capsules et tores à moyenne distance** : rendus sur un prisme englobant de 2 à 6 triangles par intersection analytique rayon-quadrique ($A t^2 + 2 B t + C = 0$, 8 FMA) + écriture de `@builtin(frag_depth)`. Courbure parfaite infinie pour 100× moins de triangles.
   - **Interior Mapping (`interior_map.wgsl`)** : sur un seul quad de façade utilisant le motif `M14`, 1 intersection rayon-boîte par fenêtre affiche une vraie pièce intérieure 3D avec murs, plafond, sol, stores et lumière par appartement pour **0 polygone intérieur**.
   - **Imposteurs octaédriques auto-cuits au chargement (`impostor_baker.wgsl`)** : au-delà de 100 m, un arbre procédural de 1 500 triangles bascule en fondu bleu vers un quad 2 triangles lisant ses $8 \times 8$ vues octaédriques cuites en VRAM au lancement (`< 3 ms`), rééclairées en temps réel.

4. **GTAO par masque de bits 32-bit (`bitmask_ao.wgsl`)** :
   - Occlusion ambiante + *bent normals* écran en demi-résolution via projection d'horizon dans un entier **`u32`** et comptage matériel en 1 cycle par **`countOneBits(mask)`** (`< 0,25 ms`).

5. **Océan Gerstner GPU (`VOILE`) & Ciel Rayleigh/Mie (`METAL`) natifs en WGSL** :
   - `renderer.setSea({ trains, cambrure, coques, tracesEcume })` : déplacement Gerstner jusqu'à 32 trains sur clipmap GPU (**zéro `updateShape` CPU de 2,8 Mo/image** !), découpe analytique de 8 coques OBB (cockpits secs à toute gîte), vaguelettes `M13` + écume de déferlement par déterminant **Jacobien**, diffusion sous-surfacique turquoise dans les crêtes, transparence de Beer-Lambert sur la profondeur réelle, et support de `FRender.forme(..., { couleurs: true })`.
   - Portage WGSL natif de `FSky` (diffusion atmosphérique Rayleigh/Mie) et des sondes locales SH L2 (`FSceneReflections`) pour que `METAL` tourne lui aussi à 100 % sur WebGPU.

---

## LOT 3 — 160+ MATÉRIAUX PHOTORÉALISTES PAR COMBINAISON DES 16 MOTIFS-MÈRES

Assembler dans `src/ferro/material-catalog.js` un tampon `MaterialTable` (`storage` buffer zéro-branche, rétrocompatible avec les IDs historiques `0..29`) définissant **au moins 160 matériaux photoréalistes calibrés physiquement**, **tous construits sans exception par réemploi, recoloration tri-ton, rotation/étirement, miroir `G_TX_MIRROR`, inversion de signe et combinaison `(A, B)` des 16 Motifs-Mères** + **BRDF physique complète** (GGX multi-scattering de Turquin, anisotropie, vernis *Clearcoat*, tissu/mousse *Charlie Sheen*, translucidité *SSS*, irisation couche mince *thin-film*, porosité météo réelle sous la pluie et filtrage anti-scintillement Toksvig) :

1. **Métaux & alliages (22)** — *réemploient `M2` (brossage étiré), `M0` (fonte), `M6` (usinage circulaire CNC), `M9` (tôle larmée/grillage), `M11` (fleurs de zinc galvanisé), `M7`+`M8` (rouille/piqûres)* : acier brossé, acier laminé, acier bleui trempé, fonte brute, alu anodisé (naturel, noir, rouge, bleu, or), alu CNC, chrome miroir (*Metal Mario Lut*), titane chauffé irisé, cuivre neuf & vert-de-gris, laiton, bronze patiné, zinc galvanisé, tôle larmée, grillage, plomb, or, argent, rouille poudreuse, acier marin corrodé.
2. **Auto, F1 & composites (16)** — *réemploient `M3` (carbone 2×2 / Kevlar), `M5` (carbone forgé), `M11` (paillettes métallisées sous Clearcoat), `M0`+`M7` (gommes slick/usée), `M12` (flanc de pneu/pluie)* : carbone 2×2 verni, carbone forgé, carbone mat fond plat, Kevlar, peintures F1 pailletées (laquée, satinée, mate, écaillée d'impact), pneu slick neuf, slick graining chaud, pneu pluie rainuré, disque carbone froid & incandescent, étrier anodisé, visière iridium, isolant thermique or froissé.
3. **Asphaltes, pistes & bordures (14)** — *réemploient `M0`+`M1` (granulats), `M5` inversé (fissures goudron), `M4` (pavés/dalles), `M12` en miroir (vibreurs FIA / marquages), `M11` (microbilles rétro-réfléchissantes)* : enrobé F1 neuf très sombre, asphalte routier drainant, bitume fissuré rapiécé, gomme déposée sur trajectoire, béton de stands taché d'huile, pavés de granit, dalles de tunnel, vibreur FIA rouge/blanc, ligne blanche aux microbilles, dégagement résine verte, gravier bac à sable, rail galvanisé éraflé.
4. **Bétons, maçonneries & toitures (20)** — *réemploient `M4` étiré/décalé/tourné (briques, pierres, tuiles, ardoises, carrelages), `M2`+`M12` (béton banché veiné bois + trous de banche), `M6` (marbre), `M1` (travertin/crépi)* : béton banché, béton armé éclaté, béton ciré, parpaing, brique rouge, brique réfractaire, pierre calcaire taillée, pierre sèche alpine, crépi taloché, stuc, plâtre humide, carrelage métro émaillé, marbre blanc veiné, travertin, ardoise clivée, tuile canal moussue, tôle ondulée (`M6` géométrique), bardeau, toit gravillonné, joint bâtiment.
5. **Roches, falaises & minéraux (16)** — *réemploient `M5`+`M6`+`M11` à échelles/angles variés* : granit quartz/mica, basalte prismatique, schiste feuilleté, calcaire karstique, grès rouge stratifié, dolomie, ardoise humide, obsidienne, quartz laiteux, galets polis, éboulis, roche côtière à balanes/algues, charbon, minerai de cuivre, tuf volcanique, paroi de grotte humide.
6. **Sols, sables, boues, neiges & glaces (16)** — *réemploient `M0`, `M5`, `M6`, `M8`, `M11`* : humus forestier, terre sèche craquelée, boue d'ornière gorgée d'eau, sable sec à rides éoliennes (`M6`), sable mouillé miroir, sable désertique, pouzzolane noire, gravier concassé, tourbe, neige fraîche poudreuse scintillante (`M11` + SSS bleu), congère soufflée (`M6` doux), neige sale routière, verglas noir, glace vive fissurée en profondeur (`M5` + parallaxe interne, type Baïkal), névé, croûte de sel.
7. **Bois, écorces & menuiserie (14)** — *réemploient `M2`+`M6`+`M5` avec rampes bois* : chêne verni, pin brut de caisse HL2, planche de palette grise, bois flotté, contreplaqué tranche, parquet chevrons (`M4`+`M2` miroir !), bois brûlé, traverse créosotée, bambou, liège (`M1`), écorces de pin maritime (`M5`), bouleau blanc (`M8` étiré horizontalement !), hêtre moussu, mélèze/épicéa.
8. **Végétation, mousses & cultures (12)** — *réemploient `M10`, `M1`, `M2`, `M8` + SSS / Charlie Sheen* : feuillage caduc tendre, aiguilles conifère, palme tropicale, feuillage d'automne, herbe alpine, herbe sèche de steppe, bruyère, mousse veloutée épaisse, lichen jaune/gris, algue laminaire humide, paille/chaume, haie dense.
9. **Cuirs, textiles, caoutchoucs & polymères (14)** — *réemploient `M1` (cuir), `M9` inversé (cuir perforé), `M2` (daim/Alcantara), `M3` (Nomex, voile, corde, sangle)* : cuir pleine fleur, cuir perforé volant, Alcantara brossé, sergé Nomex 2×2 mat, bâche PVC lourde, voile Dacron/Mylar translucide, cordage marin tressé, coton/jean, filet nylon, pneu de mur, barrière Tecpro, plastique ABS grainé, PVC cône orange fluo, sangle tissée.
10. **Verres Interior-Mapped (`M14`), Eaux (`M13`) & Émissifs / Matrices LED (`M9` émissif RVB)** (20 matériaux complétant les 160+).

---

## LOT 4 — PHYSIQUE & DESTRUCTION « HALF-LIFE 2 × PHYSX 5.12.0 »

Unifier `src/ferro/physx.js`, `src/ferro/destruction.js` et un nouveau module **`src/ferro/matter.js`** pour que **chaque objet de la scène réagisse selon son poids réel, sa forme exacte et sa matière** :

1. **Propriétés physiques automatiques par forme & matière (`matter.js`)** :
   - Associer chacun des 160 matériaux à sa densité réelle ($\text{kg/m}^3$), son `fillFactor` creux/plein (cône PVC ~4 kg, fût acier vide ~18 kg, caisse bois HL2 ~24 kg, pneu ~11 kg, bloc béton ~1 800 kg), ses frictions statique/dynamique, sa restitution et sa ténacité ($\text{J/m}^2$ mise à l'échelle par la section réelle).
   - Calcul analytique exact de la masse, du centre de masse et du tenseur d'inertie principal selon la primitive (`box`, `cylinder`, `ring` creux, `sphere`, `capsule`, `wedge`, `convex`, `compound`).

2. **Promotion « Dormant → PhysX → Sommeil » (`0 CPU` au repos)** :
   - Exposer dans `src/ferro/physx.js` les **joints natifs PhysX** (`PxFixedJoint`, `PxRevoluteJoint`, `PxSphericalJoint`, `PxD6Joint`) avec **`setBreakForce(maxForce, maxTorque)`**, ainsi que **`onConstraintBreak`**, **`onWake`**, **`onSleep`** et **`readActivePoses()`** groupé.
   - Les milliers d'objets du décor restent des instances statiques gratuites (`0` coût CPU) tant qu'aucun impact ne dépasse `wakeImpulse` ; au choc, ils deviennent instantanément des corps `PxRigidDynamic` avec réactions en chaîne façon *Half-Life 2*, puis se rendorment dès `onSleep`.

3. **Cinq régimes physiques de casse, pliage et flottaison** :
   - **`shatter` (verre, glace, céramique, béton mince)** : fracture **Voronoi 3D radiale** autour du point d'impact $\mathbf{p}_{\text{hit}}$ avec conservation de la quantité de mouvement ;
   - **`splinter` (caisses en bois HL2, clôtures, palettes, arbres)** : fendage anisotrope le long du fil du bois en vraies planches et échardes (les faces internes fraîchement fendues utilisent automatiquement la variante bois clair du même Motif-Mère `M2` !) ;
   - **`bend_and_dent` (panneaux routiers, glissières, portes, fûts, carrosseries)** : pliage plastique sur charnière `PxRevoluteJoint` avant arrachement + champ de cabossage analytique par instance dans les 32 octets GPU (enfonce les sommets et révèle le métal nu via le canal `wear` sans re-cooker le maillage !) ;
   - **`structural` (murs, piliers, arches, toits)** : graphe porteur faisant réellement basculer et s'effondrer les dalles privées d'appui sous gravité PhysX ;
   - **`buoyancy` + Synthèse sonore modale (`audio.js`)** : poussée d'Archimède multipoints dans l'eau (bois et pneus flottent sur les vagues, métal plein coule) et synthèse acoustique modale temps réel pilotée par `(impulseNormal, impulseTangent, matA, matB, mass)` sans aucun fichier son externe.

---

## LOT 5 — ATELIER WEBGPU, QUALIFICATION MATÉRIELLE & PROPAGATION

1. **Atelier FERRO WebGPU (`editor/` → `dist/ferro-editor.html`)** :
   - Visualiseur temps réel des **16 Motifs-Mères** et éditeur interactif du **Combiner Nintendo** (tester en direct la recoloration tri-ton, le miroir `G_TX_MIRROR`, l'étirement, la rotation et l'inversion pour créer de nouveaux matériaux en `64 octets` sans écrire une ligne de shader !), navigateur des **160+ matériaux**, et **stand de tir / physique Half-Life 2** (projectiles, souffle, chute, manipulation d'objets façon *Gravity Gun*).
2. **Documentation & Tests** :
   - Mettre à jour `FERRO.json` (`0.4.0`), `README.md` et `docs/FERRO-UNIFIED.md`.
   - `0` erreur Naga, `100 %` des tests Node verts (`0 fail, 0 todo`) + nouvelles suites dédiées (`mother-motifs-combiner`, `webgpu-culling-hiz`, `analytic-quadrics-interior`, `materials-160-catalog`, `hl2-physx-destruction`, `sea-gerstner-voile`).
3. **Mesures GPU certifiées & Propagation** :
   - Démontrer sur **Chrome Mac Metal-3 WebGPU** via `timestamp-query` la baisse massive de `gpuTimeMs`, de bande passante VRAM (`uploadBytes`, empreinte cache L1 `< 600 Ko` pour tous les motifs réunis) et de `drawCalls`, puis installer et qualifier dans `BITUME` (**60 FPS constants**, mobilier de piste/cônes/panneaux/pneus physiquement réactifs en PhysX) avant propagation aux 5 autres jeux.
