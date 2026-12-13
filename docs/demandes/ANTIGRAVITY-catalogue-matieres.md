# Mission Antigravity : catalogue de matières FERRO, qualité « bitume et terre »

Demandeur : David (BITUME, moteur FERRO). Rédigé par Claude le 13/12/2026. Claude relira et intégrera ton travail.

## But

Dans BITUME, l'asphalte et la terre du bord des routes ont une qualité proche de la photo. Ce rendu vient d'une
bibliothèque de matières **calculée par le code sur le GPU au démarrage**, sans aucune image : six sols de 512 × 512
(couleur, hauteur, normale, rugosité, occlusion). David veut cette qualité sur **toutes** les matières du jeu
(arbres, bâtiments, toits, murs, roches, voitures, pilotes, public…) et un grand catalogue de matières nouvelles.

Le moteur est prêt : la cuisson accepte déjà des couches supplémentaires après les six sols. **Ta mission : écrire
les recettes WGSL de ces matières**, une fonction par matière, au niveau de qualité des six sols existants.

## Où travailler, ce que tu peux toucher

- Dossier : `/Users/david/Projects/ferro-matieres-ag` (worktree git, branche `antigravity/catalogue-20261213`).
  N'ouvre ni ne modifie aucun autre dossier ou dépôt.
- Fichiers que tu peux modifier ou créer :
  - `src/ferro/wgsl/matieres/*.wgsl` : les recettes, une famille par fichier. Tu remplaces les corps des
    remplaçants neutres et tu crées de nouveaux fichiers de famille.
  - `src/ferro/wgsl/matieres/catalogue.wgsl` : seulement trois choses. Tu ajoutes des `case` en fin des deux
    `switch`, tu montes `MATIERES_COUNT` et tu règles les gains.
  - `src/ferro/webgpu-renderer.js` : **une seule valeur**, `groundLayers` dans `BAKE`, qui doit toujours valoir
    `6 + MATIERES_COUNT`.
  - `src/ferro/webgpu-shaders.js` : seulement par régénération (commande plus bas), jamais à la main.
  - `docs/matieres/` : ton rapport et tes planches PNG.
- Interdit :
  - tout autre fichier, en particulier `renderer.js`, les tests et BITUME ;
  - toute image ou donnée chargée par le moteur ;
  - réseau, `npm install`, téléchargement, `git push`, changement de branche, réécriture de l'historique.
- Commits locaux sur ta branche, un par phase ou par famille. Chaque message se termine par la ligne
  `Co-Authored-By: Antigravity`.

## Comment une matière est faite

Lis d'abord `src/ferro/wgsl/boot_bake.wgsl` :

- les outils, lignes 1 à 150 environ : `rnd`, `vnoise`, `fbm`, `voronoi` et la structure `Cell` ;
- les six sols, à partir de la ligne « bibliothèque de sols (ground_base) » : `gSand`, `gEarth`, `gRock`, `gMeadow`,
  `gGravel` et `gSnow`, ainsi que `texelRnd`, `bladeLayer` et la structure `Ground`.

Ces six sols sont l'étalon de qualité et de style.

```wgsl
fn mNom(uv : vec2f) -> Ground   // uv ∈ [0, 1)², une tuile ; rend { col, h, rough, ao }
```

- **Périodicité de période 1, obligatoire** : la tuile se répète sans couture.
  - N'utilise que des bruits à nombre entier de cellules : `vnoise(uv * n, vec2i(n, n), graine)`, `fbm(uv, n, octaves, graine)`,
    `voronoi(uv, n, graine)` et `texelRnd`.
  - Toute onde doit avoir un nombre entier de périodes par tuile.
  - Un décalage de uv (par exemple `uv + .37`) reste périodique, une mise à l'échelle non entière ne l'est pas.
  - Pour des cellules allongées, écris ta variante de `voronoi` avec une grille `nx × ny` entière : distances en
    unités de uv, voisins repliés avec `wrapi`.
- `col` : couleur d'albédo, valeurs sRGB de 0 à 1.
  - Le moteur prend la teinte de l'objet comme pigment moyen : `couleur = col × teinte / moyenne(col)`. Seule la
    **variation relative** compte donc vraiment (taches, joints, veines, usure).
  - Garde malgré tout une palette réaliste et une luminance moyenne entre 0,25 et 0,65.
  - Pas de noir ni de blanc purs, pas de saturation criarde.
- `h` : hauteur de 0 à 1.
  - La normale en est déduite (pente par texel × gain de `matiereGain`). Le gain doit donner le **vrai relief en
    millimètres** rapporté à la taille d'un texel.
  - `h` sert aussi au mélange par hauteur. Joints et creux en bas, reliefs en haut.
- `rough` : rugosité de 0 à 1. `ao` : occlusion de 0 à 1, sombre au fond des creux, à 1 sur les faces exposées.
- Échelle réelle : chaque matière a une **taille de tuile en mètres**, donnée plus bas. Une tuile fait 512 texels, donc
  un objet de L mètres mesure `L / taille` en uv.
- Pas de motif unique dominant (une grosse tache, une seule veine) : le moteur lit chaque tuile deux fois, décalée,
  contre la répétition, et un motif unique se verrait quand même.
- Coût : la cuisson tourne une fois, au démarrage. Vise au plus environ quatre `voronoi` et une douzaine d'octaves
  de `fbm` par texel et par matière. Pas de boucle de plus de 16 tours. La cuisson complète doit rester sous
  environ 80 ms (l'aperçu l'affiche).
- Noms de fonctions en français : `mBrique`, `mGommePneu`…

## Vérifier

```sh
cd /Users/david/Projects/ferro-matieres-ag
export FERRO_WEBGPU_COMPILER=/Users/david/Projects/ferro-claude-sols/build/webgpu-compiler-target/release/ferro-webgpu-compiler
python3 tools/webgpu-shaders.py --only bootBake          # validation stricte (Naga), régénère le manifeste
node tools/matieres-apercu.mjs docs/matieres/apercus/phase1.png --couches 6-14
node tools/matieres-apercu.mjs /tmp/sols.png --couches 0-5   # l'étalon
```

L'aperçu ouvre Chrome un instant, cuit les couches sur le GPU et écrit une planche. Pour chaque couche, la planche
montre :

- la tuile entière en lumière rasante ;
- un quart de tuile en pleine résolution ;
- la couleur ;
- la normale ;
- les moyennes de couleur, hauteur, rugosité et occlusion.

Regarde chaque planche toi-même et corrige jusqu'à ce que chaque matière tienne la comparaison avec les sols. En
pleine résolution, une matière doit se lire immédiatement : grains, joints, arêtes, usure, aucun flou de bruit.

## Phase 1 : les neuf emplacements existants (k = 0 à 8, couches 6 à 14)

Remplace `mNeutre` par une vraie recette. Pour chacune : la taille de tuile, puis ce qui doit se voir.

- **k0 `mEcorcePlaques`** (`ecorces.wgsl`), écorce de platane, tuile 0,90 m (v = le long du tronc).
  - Mosaïque de plaques qui s'exfolient. Polygones arrondis irréguliers de 3 à 15 cm, à deux échelles, un peu
    allongés en hauteur (× 1,4).
  - Couleurs des plaques :
    - fraîchement découvertes : crème jaune pâle (0,85 0,82 0,66) ;
    - olive pâle (0,66 0,68 0,50) et gris-vert (0,58 0,60 0,52) ;
    - anciennes : gris-brun (0,50 0,46 0,38) ;
    - rares petites taches ocre (0,72 0,56 0,36).
  - Bords : chaque plaque est à son propre niveau (décroché de 1 à 2 mm), avec un liseré plus sombre et un bord
    légèrement relevé.
  - Fibres verticales très fines, lenticelles rares (petits tirets horizontaux).
  - Rugosité de 0,70 (plaques fraîches) à 0,90.
- **k1 `mEcorceCrevassee`** (`ecorces.wgsl`), pin d'Alep âgé ou chêne, tuile 0,80 m.
  - Crevasses verticales profondes (1 à 2,5 cm), ondulées et anastomosées, espacées de 4 à 8 cm.
  - Entre elles, des crêtes de 3 à 7 cm de large, coupées en plaques de 8 à 20 cm par des fissures transversales.
    La surface des plaques est en écailles feuilletées.
  - Couleurs :
    - dessus des crêtes gris-brun (0,45 0,40 0,36), éclaircis gris (0,55 0,52 0,48) ;
    - fond des crevasses brun-rouge orangé (0,50 0,28 0,16), jusqu'à presque noir (0,10 0,07 0,05).
  - Occlusion forte dans les crevasses (jusqu'à 0,3). Rugosité de 0,90 à 0,97.
- **k2 `mFeuilles`** (`feuillages.wgsl`), feuillage de feuillus vu de près, tuile 0,70 m.
  - Mosaïque dense de feuilles de 5 à 12 cm, ovales à lancéolées, pointe marquée, orientations au hasard.
  - Deux ou trois couches superposées : la plus haute masque les autres.
  - Chaque feuille porte :
    - une nervure centrale et 4 à 6 nervures latérales, plus claires et un peu saillantes ;
    - un léger bombé ;
    - sa propre teinte : plus claire, plus foncée, jaunie ou délavée au soleil.
  - Interstices très sombres (fond du houppier, `ao` de 0,2 à 0,35) sur 10 à 20 % de la surface.
  - Vert moyen proche de (0,30 0,42 0,16) : l'hôte recolore selon la saison.
  - Rugosité de 0,55 à 0,75 (cuticule cireuse).
- **k3 `mAiguilles`** (`feuillages.wgsl`), pin d'Alep, tuile 0,55 m.
  - Touffes d'aiguilles de 6 à 10 cm, fines (2 texels, bords doux), en pinceaux qui rayonnent depuis des points de
    rameau. Nombreuses couches croisées, quelques rameaux bruns visibles, interstices sombres.
  - Aiguilles du vert-jaune au vert-bleu. Rugosité de 0,60 à 0,75.
- **k4 `mEnduit`** (`maconneries.wgsl`), enduit de façade à la chaux, taloché fin (Marseille), tuile 2,40 m.
  - Grain de sable de 1 à 2 mm, bien visible en pleine résolution, et traces de taloche en arcs de 20 à 40 cm.
  - Légère ondulation, faïençage rare et très fin, quelques reprises de 10 à 40 cm (ton et grain un peu
    différents, plus lisses), petits pores sombres.
  - Relief faible. Couleur blanc cassé chaud (0,80 0,76 0,68), marbrures de ± 4 %, quelques points de salissure.
  - Rugosité de 0,85 à 0,95. Doit se lire comme un enduit minéral, pas comme du bruit.
- **k5 `mMoellons`** (`maconneries.wgsl`), murs de moellons calcaires de la Corniche, tuile 3,20 m.
  - Appareil irrégulier vaguement assisé : pierres de 15 à 45 cm de large et de 10 à 25 cm de haut, en polygones
    arrondis de tailles variées, avec des cales entre elles.
  - Joints de mortier de 1 à 3 cm, en retrait de 1 à 2 cm, gris-beige plus clair (0,70 0,67 0,60) et granuleux.
  - Pierres :
    - teintes crème (0,78 0,74 0,64), gris (0,70 0,68 0,62), ocre (0,66 0,58 0,46) ;
    - quelques-unes plus sombres ;
    - face piquetée, arêtes arrondies, légèrement bombées.
  - Coulures grises ou noires, rares lichens orange (0,80 0,55 0,20) ou gris-vert.
  - Occlusion de 0,35 à 0,5 dans les joints.
- **k6 `mPierreTaille`** (`maconneries.wgsl`), pierre de taille calcaire en appareil réglé (quais, parapets,
  églises), tuile 3,00 m.
  - Assises de 30 à 40 cm (hauteur tirée par assise), blocs de 50 à 110 cm, joints verticaux décalés.
  - Joints fins de 6 à 10 mm, un peu en retrait.
  - Faces planes avec de fines stries de taille parallèles, en biais, différentes d'un bloc à l'autre.
  - Arêtes légèrement épaufrées. Teinte propre à chaque bloc, du crème (0,82 0,78 0,68) au gris (0,72 0,70 0,65).
  - Coulures de suie discrètes et petits trous de fossiles. Rugosité de 0,80 à 0,90.
- **k7 `mTuilesCanal`** (`toitures.wgsl`), tuiles canal en terre cuite d'un toit provençal, tuile 2,00 m. v suit
  la pente et croît vers l'égout.
  - 10 colonnes au pas de 20 cm, alternant tuiles de courant (concaves, canaux) et tuiles de couvert (convexes).
  - Chaque colonne est faite de tuiles de 40 à 45 cm qui se recouvrent, avec un pureau de 33 cm (6 rangs par tuile).
    Les tuiles sont légèrement coniques, et le bas de chaque tuile de couvert forme une marche ombrée.
  - Couleur propre à chaque tuile :
    - orange terre cuite (0,72 0,40 0,24) ;
    - rouge-brun (0,60 0,30 0,20) ;
    - saumon pâle (0,80 0,56 0,42) ;
    - brun brûlé (0,45 0,24 0,16).
  - Usure :
    - mousses et lichens sombres dans les canaux ;
    - taches de lichen gris-blanc ;
    - salissure au bas des tuiles.
  - Hauteur : couverts en haut, avec un profil cylindrique, canaux en bas. Occlusion dans les canaux et sous les nez
    de tuiles.
- **k8 `mRocheCalcaire`** (`maconneries.wgsl`), calcaire urgonien blanc des calanques et de la Corniche, tuile
  4,00 m (projection triplanaire).
  - Roche anguleuse, plans de fracture dans 2 ou 3 directions, facettes vives, joints de strates discrets.
  - Lapiaz : petites rigoles parallèles de 1 à 3 cm le long de v, cupules et vacuoles de 1 à 8 cm.
  - Teinte de crème blanc (0,84 0,82 0,76) à gris clair (0,72 0,72 0,70), patine grise.
  - Traînées noires de cyanobactéries le long de v, rares taches orangées, petits trous sombres.
  - Rugosité de 0,75 à 0,90.

Commite la phase 1, écris son rapport et sa planche, puis passe à la phase 2.

## Phase 2 : nouvelles matières (k = 9 et suivants, dans cet ordre, une famille par fichier)

Taille de tuile entre parenthèses.

- **Béton et sols urbains** (`urbains.wgsl`) :
  - k9 `mBetonBanche` (2,40 m) : béton banché, empreintes de planches de coffrage horizontales de 10 à 15 cm avec
    fantôme de fil du bois, bullage, trous d'entretoises, coulures d'efflorescence ;
  - k10 `mBrique` (1,20 m) : brique pleine rouge 22 × 6,5 cm, joints de 1 cm, briques à teintes variées, arêtes
    usées ;
  - k11 `mPaves` (1,60 m) : pavés de granit de 10 × 10 à 14 × 20 cm en rangs ou en arcs, joints sableux, grains
    de feldspath ;
  - k12 `mDallesCalcaire` (2,40 m) : dalles de trottoir de 40 × 60 cm, joints fins, taches, chewing-gums, épaufrures.
- **Bois** (`bois.wgsl`, v suit le fil) :
  - k13 `mBoisPlanches` (1,20 m) : lames de 12 à 15 cm, fil, nœuds, interstices sombres ;
  - k14 `mBoisGris` (1,20 m) : bois de ponton vieilli gris argenté, fentes, fibres relevées, têtes de clous
    rouillées ;
  - k15 `mBoisPeintEcaille` (1,00 m) : bois peint écaillé de volet, peinture craquelée en écailles, bois apparent.
- **Métaux** (`metaux.wgsl`) :
  - k16 `mAcierRouille` (1,00 m) : rouille orange-brun, piqûres, cloques et écailles ;
  - k17 `mToleEcaillee` (1,00 m) : peinture sur métal avec éclats qui montrent rouille et métal ;
  - k18 `mAcierGalvanise` (0,80 m) : fleurs de zinc (spangles cristallins) ;
  - k19 `mAluBrosse` (0,40 m) : stries fines dans une seule direction, rayures rares.
- **Véhicules** (`vehicules.wgsl`) :
  - k20 `mGommePneu` (0,30 m) : gomme moulée à grain fin, micro-stries, zones lustrées d'usure, poussière grise ;
  - k21 `mCarbone` (0,12 m) : sergé 2 × 2 de mèches 3K (environ 2 mm), reflet de tissage dans la hauteur, résine
    lisse ;
  - k22 `mPlastiqueGraine` (0,25 m) : plastique noir grainé façon cuir fin, pour planche de bord et pare-chocs.
- **Textiles et cuir** (`textiles.wgsl`) :
  - k23 `mDenim` (0,15 m) : sergé de jean, fils de chaîne bleus et de trame blancs ;
  - k24 `mCotonJersey` (0,10 m) : maille jersey ;
  - k25 `mLaineTricot` (0,20 m) : tricot en côtes ;
  - k26 `mCuirGraine` (0,30 m) : cuir grainé, pores, plis.
- **Végétaux** (`ecorces.wgsl`) :
  - k27 `mEcorcePalmier` (1,00 m) : stipe de palmier, cicatrices foliaires en losanges et bases de palmes ;
  - k28 `mEcorceOlivier` (0,80 m) : olivier gris, torsadé, fissuré.
- **Toitures** (`toitures.wgsl`) :
  - k29 `mArdoise` (2,00 m) : ardoises rectangulaires à pureau régulier, bords cassés, reflets ;
  - k30 `mTuilesPlates` (2,00 m) : tuiles mécaniques à emboîtement, côtes et nez ;
  - k31 `mZinc` (2,00 m) : zinc à joints debout, panneaux de 50 cm, patine gris-bleu.

Pour chaque matière, monte `MATIERES_COUNT` et `groundLayers`, ajoute le `case` et règle le gain.

## Rapport

Écris `docs/matieres/RAPPORT.md` avec une ligne par matière :

- k et nom de fonction ;
- taille de tuile en mètres ;
- projection prévue (boîte, tronc, feuillage, toit, triplanaire ou objet) ;
- objets du jeu visés ;
- remarques.

Ajoute aussi :

- le temps de cuisson affiché par l'aperçu ;
- les planches dans `docs/matieres/apercus/` ;
- ce qui reste à améliorer, honnêtement.

Si tu es bloqué, écris la question dans le rapport et arrête-toi.
