# FERRO 0.3.11 — ombres photo (option `ombresPhoto`)

Qualification locale du 18 novembre 2026, sur la base FERRO 0.3.10 `39eafee`. Ce rapport n'est ni une publication
Git, ni une installation dans un hôte publié, ni un déploiement. Étape 1 du plan photoréalisme de BITUME
(`docs/reprise/21-PHOTOREALISME.md` dans BITUME, effets O1 à O5 ; O6 écarté).

## Problème traité

Dans BITUME (Fine, 2880 × 1514), les ombres du soleil viennent d'un seul carré accroché au texel : elles s'arrêtent
à 176 m devant le pilote, les voitures n'ont pas de contact avec la piste, la pénombre est la même partout et
l'habitacle reçoit son ombre propre à texels de 10 cm. La version 0.3.11 ajoute, à la demande de l'hôte seulement :

- **O1, contact des voitures** : occlusion analytique d'ellipsoïdes (caisse et quatre roues), dans tous les paliers ;
- **O2, carte lointaine** : une passe de profondeur de tout le décor qui projette, au chargement, jamais en course ;
- **O3, tuile de la voiture filmée** : sa profondeur (pièces et habitacle) dans une tuile de 7 m, à chaque image ;
- **O4, pénombre** : plancher selon la couverture nuageuse ; en plus, PCSS allégé selon la distance au bloqueur.

## Contrat

```js
const rendu = FRender.create(canvas, { /* … */ ombresPhoto: true });   // tuile de 1024², ou ombresPhoto: { tuile: 512 }
rendu.setLots(lots);
rendu.precalculerOmbre({ taille: 2048, marge: 20, dessous: 300 });       // au chargement, après setLots
rendu.draw(camera, dynamic, { /* … */ contacts, ombreProche, ombreLoin, penombre });
```

**Sans l'option** (`ombresPhoto` absent ou faux), rien ne change : mêmes sources de shaders, mêmes appels GL dans le
même ordre avec les mêmes arguments, donc même image que 0.3.10, même avec les nouveaux champs de `fx`.
`tests/ferro/renderer-ombres-photo.test.mjs` le prouve par empreintes SHA-256 (sources des programmes et journal des
appels GL d'une scène complète, réglages BITUME et réglages par défaut). `precalculerOmbre` rend alors `null`.

**Avec l'option**, `create` (et la restauration d'un contexte perdu) crée une fois pour toutes : le shader du monde
avec quatre insertions (chaque ancre de `FRAG` doit exister une seule fois, sinon `create` lève), un échantillonneur
de comparaison, une texture de profondeur 1 × 1 et la cible de la tuile (D16, 1024², ou 512² avec
`ombresPhoto: { tuile: 512 }`). Unités de texture réservées : 8 (atlas du soleil en comparaison, PCSS), 9 (tuile), 10 (carte
lointaine). Les autres programmes sont inchangés. `draw` ne crée rien : `stats.creations` reste à 0 en course, tous
effets allumés ou coupés image par image. `stats.ombresPhoto = { contacts, tuile, loin, penombre, loinTaille }` dit
ce que l'image a réellement utilisé.

### `fx.contacts` (O1)

`{ nombre, boites, ambiance, soleil, exposant, marge }`. `boites` : `Float32Array` de 24 nombres par voiture, six au
plus, lus dans cet ordre : centre de la caisse (monde) et force (0 à 1) ; axe avant unitaire et demi-longueur ; axe
haut unitaire et demi-hauteur ; demi-largeur, hauteur du centre au-dessus du sol, position des essieux avant et
arrière sur l'axe avant (depuis le centre) ; rayon, demi-voie et demi-largeur des roues avant ; idem à l'arrière.
L'axe droit est `avant × haut`. Pour chaque pixel du monde (ni objet dynamique ni habitacle) à moins de
`demi-longueur + marge` d'un centre, l'occlusion de chaque ellipsoïde est celle d'une sphère unité vue depuis le
point (`cos θ / l²`, Quilez) dans l'espace où l'ellipsoïde devient cette sphère ; les cinq parts de ciel libres se
multiplient, puis les voitures entre elles, avec un fondu sur les 30 derniers pour cent de la portée. L'ambiance et
le reflet de l'environnement sont multipliés par `1 − ambiance × occ`, le soleil par `1 − soleil × occ^exposant`.
`nombre` 0 (ou `contacts` absent) coupe le calcul par un uniforme.

### `precalculerOmbre(demande)` et `fx.ombreLoin` (O2)

`{ taille, marge, dessous }` : emprise calculée sur les sphères des lots qui projettent (ni `ombre: false`, ni
prairies), dans le repère du soleil, marge latérale `marge` (m), profondeur jusqu'à `dessous` (m) au-delà du lot le
plus lointain. `{ centre, etendue, taille, hauteur }` impose l'emprise ; un centre ou une étendue invalides lèvent
`precalculerOmbre : centre et etendue requis`. `null` libère la carte. Taille de 256 au double de l'atlas maximal,
2048 par défaut (8 Mo en D16). Une seule passe de profondeur : lots dans leur version lointaine, au repos (sans vent),
plus les objets statiques de `setWorld`. Le rapport : `{ taille, texel, etendue, profondeur, centre, octets, appels,
instances, ms }` (`ms` : temps de soumission, sans attente du GPU). Les compteurs d'images ne bougent pas.

La carte vaut pour la direction du soleil et les lots du calcul : mêmes objets, dans le même ordre (`setLots` refiltre
un tableau neuf à chaque appel ; la comparaison n'a lieu qu'une fois par nouvel appel). Sinon elle est ignorée,
jamais recalculée en course. Après une perte de contexte, la dernière demande est refaite à la restauration. Au shader :
quatre comparaisons filtrées, biais `min(0,02 ; 0,6 / profondeur)`, décalage selon la normale d'un texel ; hors du
carré proche et dans sa bande de bord, fondu avec lui par le même poids que le bord du carré (aucune ombre ne naît ni
ne s'éteint à la limite du carré). `fx.ombreLoin: false` la coupe pour l'image.

### `fx.ombreProche` (O3)

`{ centre, etendue, debut, fin, axe }` : tuile carrée de demi-côté `etendue` (3,5 m par défaut) autour de `centre`,
vue du soleil (œil relevé de 8 m, profondeur de 0,5 à 16 m). `[debut, fin)` : indices, dans la liste `dynamic` de
l'image, des objets de la voiture filmée. Ils sont tracés dans la tuile au lieu de l'atlas du soleil, avec l'habitacle
(overlay). Dans le repère du soleil, une ombre tombe aux coordonnées de ce qui la projette : une voiture qui tient dans
la tuile y garde toute son ombre, quelle que soit la hauteur du soleil. `axe` (unitaire) oriente la grille avec la
voiture : l'ombre ne glisse pas sur la voiture quand elle avance ; sans `axe`, la grille est accrochée au texel du
monde. Tracé par les faces arrière (biais constant, sans plan du récepteur) : les petites pièces courbes de
l'habitacle ne s'ombrent plus elles-mêmes. Au shader, la tuile multiplie l'ombre du soleil, avec un fondu de 30 cm
sur son bord. Absente, ou ombres coupées : aucune passe, aucune lecture.

### `fx.penombre` (O4)

`'meteo'` : le plancher de l'ombre monte de 0,055 à 0,45 quand la couverture nuageuse (`fx.weather`, champ `y`) va
de 0,25 à 0,9 (ombres plus claires par temps couvert) ; gratuit. `'pcss'` ou `{ mode: 'pcss', k, rayonMax }` : en
plus, dans l'atlas plein (`uShadowSettings.w` = 2), la recherche du bloqueur réutilise les neuf lectures de la
B-spline, pesées comme elle (la moyenne ne saute pas d'un texel à l'autre), et quatre lectures au rayon maximal
(motif fixe, sans bruit) ; le rayon vaut `(profondeur reçue − profondeur moyenne des bloqueurs) × portée × k / texel
× (1 + 2 × nuage)`, borné à [1, `rayonMax`] texels (`k` 0,02, `rayonMax` 4). Au-delà de 1,25 texel, une B-spline de
neuf comparaisons filtrées sur une grille de pas égal au rayon, fondue avec le filtre fin jusqu'à 2 texels. Cette
grille large est accrochée au monde (repère du soleil, en texels) et non à l'origine de l'atlas, qui suit la caméra :
accrochée à l'atlas, elle changeait de place sous chaque point quand le carré avançait d'un texel, et l'ombre
tremblait. Les quatre lectures de recherche partent du point reçu sans le bruit de calcul de la matrice du carré.
Absent : pénombre de 0.3.10.

### Partage du lot dynamique

Avec une tuile, le packer range dans chaque groupe de forme les instances de la voiture filmée après les autres
(deux parts, même tampon) : la passe du soleil trace la part 1, la tuile la part 2, la passe couleur les deux. Sans
tuile, un seul groupe par forme, comme en 0.3.10.

### WebGPU et Canvas

`precalculerOmbre` existe et rend `null`. Les champs de `fx` sont ignorés : l'image est celle de 0.3.10.

## Vérifications

`tests/ferro/renderer-ombres-photo.test.mjs` (9 tests, contexte WebGL2 simulé qui journalise les appels) :
identité avec 0.3.10 sans l'option (empreintes), insertions uniques du shader, ressources créées à `create` et
libérées à `dispose`, `creations` à 0 tous effets allumés, partage du lot entre passe du soleil et tuile, bornes des
réglages du contact, modes de pénombre, cycle de vie de `precalculerOmbre`, tuile du préchauffage, emprise
automatique et validité selon les lots. Suite complète : `node --test tests/ferro/*.test.mjs tests/recipes.test.cjs`.

## Mesures dans BITUME

Apple M5 (MacBook Air, 10 cœurs, 24 Go), macOS 27.2.1, Chrome 157 sans fenêtre (ANGLE Metal). BITUME 0.2.40 sur
0.3.11 avec `ombresPhoto: { tuile: 512 }`, pénombre `'meteo'` et carte lointaine de 2048². Temps de l'image principale
encadrée par la lecture d'un pixel (soumission + GPU) ; variantes alternées image par image dans une même séance ; écart
apparié par séance ; médiane de trois séances par effet (neuf pour « tous »). Rapport complet dans BITUME :
`docs/reprise/rapports/photo-ombres-2026-11-18/`.

| Palier (toile) | Vue | Image | `contacts` | `ombreProche` 512² | `ombreLoin` | `'meteo'` | Tous |
|---|---|---|---|---|---|---|---|
| Fine (2880 × 1514) | cockpit | 20,8 ms | +0,3 | +0,5 | 0,0 | 0,0 | +0,9 |
| Fine | poursuite | 17,5 ms | +0,6 | +0,2 | 0,0 | 0,0 | +1,0 |
| Moyenne (1440 × 757) | cockpit | 14,3 ms | +0,7 (bruité) | +0,1 | −0,1 | bruit | +1,0 |
| Légère (1152 × 606), sans ombres du soleil | cockpit, poursuite | 6,7 et 5,5 ms | +0,3 et +0,1 | — | — | — | — |

`precalculerOmbre` (2048², GPU attendu) : 0,5 ms (de 0,1 à 0,9 ; 51 séances). Tuile de 1024² : +0,65, +0,25 et
+0,50 ms (mêmes scènes, sous forte charge). `'pcss'` au lieu de `'meteo'` : rien de mesurable (+0,0 et −0,15 ms).
`stats.creations` : 0 en course, sauf une création en Fine poursuite dans 13 séances sur 63, déjà présente en 0.3.10.

Stabilité (`tools/controle-ombres.mjs` de BITUME : arbre à 33 m de la piste, décor immobile, caméra fixe, carré du
soleil et tuile qui suivent la voiture) : d1 0,008 en Fine (0,0085 en 0.3.10, 0,008 sans ombres ; seuil 0,01) et
0,0052 en Moyenne ; avec `'pcss'`, 0,012 (0,033 avant l'accrochage de la grille au monde). Habitacle immobile à
l'écran : la tuile de 512² ajoute +0,023 en d2 sous la casquette de la planche, celle de 1024² +0,11.

## Limites connues

- La carte lointaine ne suit pas le vent (lots au repos) ni un soleil qui tourne : un hôte qui change la direction du
  soleil doit rappeler `precalculerOmbre` hors course (BITUME garde la direction de chaque circuit, seules les couleurs
  du jour et de la nuit changent).
- Six voitures au plus au contact. L'hôte choisit lesquelles et règle leur force sans saut (BITUME : `src/ombres.js`).
- PCSS allégé : quatre lectures de recherche seulement, au rayon maximal ; un petit bloqueur isolé entre deux lectures
  peut être manqué (la pénombre reste alors celle du filtre fin, jamais un trou). Aucun bruit. Décor immobile et carré
  du soleil qui avance avec la voiture, l'image bouge encore un peu : dans BITUME en Fine, d1 0,012 avec PCSS contre
  0,008 sans (et sans aucune ombre) ; la règle du lot demande moins de 0,01. La première version, grille large
  accrochée à l'atlas, donnait 0,033. BITUME laisse donc PCSS coupée (`'meteo'` en Fine). Piste : la profondeur et la
  couverture de l'atlas varient encore d'un texel à l'autre quand le carré avance (calcul de la matrice en simple
  précision) ; les accrocher au monde comme la grille large.
- La tuile ne reçoit que la voiture filmée : l'ombre d'une autre voiture sur elle vient de l'atlas du soleil.
- À 1024² (texels de 7 mm), une pièce mince ou à facettes de l'habitacle projette une ombre en dents de scie qui rampe
  quand la caisse tangue : dans BITUME, sous la casquette de la planche (ligne droite, habitacle immobile à l'écran,
  +0,11 en d2 par rapport à la même passe sans tuile, contre +0,02 à 512²). BITUME demande donc 512² (texels de
  14 mm) : l'ombre du bras sur la portière et celle de la voiture sur la piste restent nettes, les dents disparaissent.
- La tuile ne s'adoucit pas sous un ciel couvert : l'ombre portée de la voiture filmée y reste nette, plus claire
  seulement (plancher de la pénombre météo).
- WebGPU : non porté.
