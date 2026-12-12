# Rendu progressif des lots opt-in `lodBlend:true` — solution retenue (diagnostic, 12/12/2026)

Demande David du 12/12 (19h11) : changement de précision trop visible en approchant des arbres/herbes,
environ DIX niveaux selon la distance et la régularité des FPS. Lot indivisible : rendu progressif des
deux modèles des lots opt-in `lodBlend:true` (aucun hôte sans la propriété), poids réellement dessiné
dans une bande autour de `lotDetailDistance()`, couverture complémentaire stable sur dix intervalles de
distance, pas de trou plein ni apparition en bloc, hors bande un seul modèle, portée/masques cohérents,
précuisson, pas de variantes de géométrie ×10 ni réallocations à chaque image, WebGPU principal
indispensable, WebGL si raisonnable, la propriété doit opérer si la variante proche ou lointaine est
vide (les deux lots bois/couronne d'un bosquet se complètent).

## Pourquoi la solution n'est pas livrée en code depuis le Spark

Le shader du monde n'existe pas en WGSL éditable dans ce dépôt : `src/ferro/wgsl/` ne contient que
boot_bake, fx et post ; le monde (VERT/FRAG) vit en GLSL dans `src/ferro/renderer.js` et le WGSL WebGPU
est **régénéré au Naga sur le Mac** (workflow établi : Claude/Codex). Sans Naga ici, aucun WGSL régénéré
n'est livrable ; un poids JS seul ne serait « pas réellement dessiné » — le lot étant indivisible, la
moitié ne se livre pas. Signal donné vite conformément à la demande (« si complexité du shader trop
grande signale vite la solution retenue »).

## Solution retenue (spécification pour Codex/Claude, Mac/Naga)

1. **Propriété** : `lot.lodBlend === true` (opt-in strict ; aucun hôte sans). Posée au préparage du lot
   (`preparerLot`), précuisson : les tables de poids sont remplies une fois par lot, jamais par image.
2. **Dix niveaux** : bande autour de `lotDetailDistance()` = [d − Δ, d + Δ] ; la distance du lot à la
   caméra découpe la bande en **dix intervalles** ; table statique de dix poids par lot
   (`Float32Array(10)`, buffer d'instances statique ou binding de groupe immuable — méthode suggérée par
   David) : le poids w de la variante proche est lu par intervalle (quantization d'un dixième = stabilité,
   pas de flicker) ; hors bande w = 0 ou 1 → un seul modèle dessiné.
3. **Couverture complémentaire par dither écran** : dans la bande, les DEUX modèles sont dessinés ; au
   fragment, hash écran stable (coordonnées de pixel) : la variante proche se dessine là où hash < w, la
   lointaine là où hash ≥ w — complémentaire sur le même pixel, pas de trou plein, pas d'apparition en
   bloc ; w varying par intervalles = dix niveaux perceptibles en approche.
4. **Variantes vides** : si `slot.far` vide → proche seul (w = 1) ; si `slot.near` vide → lointain seul ;
   ainsi les deux lots bois/couronne d'un bosquet en `lodBlend` se complètent (l'un porte le proche,
   l'autre le lointain).
5. **Portée/masques** : la bande et les intervalles se bornent par `portee`/`range` du lot et les masques
   existants (lod, épave, sous-pixel) inchangés ; `kImpose`/cibles explicites hors périmètre.
6. **WebGL2** : même dither au fragment avec `gl_FragCoord` (raisonnable : un discard conditionnel par
   modèle) ; WebGPU : variante WGSL opt-in du monde, binding de groupe immuable des dix poids (Naga).
7. **Aucune** variante de géométrie ×10, aucune réallocation par image : tables statiques par slot,
   mises à jour uniquement au préparage et au changement de lot.

## Ce que le Spark livre sur cette branche

Cette spécification (commit de design) et rien d'autre en code : pas de demi-lot cassé. Construction,
propagation, régénération Naga, banc GPU, budget de scène et qualification Mac : Codex/David, comme
convenu. Production inchangée, aucune publication.