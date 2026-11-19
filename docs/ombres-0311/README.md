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
appels GL d'une scène complète, pour huit jeux de réglages de création : BITUME, défaut, EMPRISE, Point de rupture,
METAL avec ses modules de ciel, de reflets et de surface, composition, reflets de scène, divers). `precalculerOmbre`
rend alors `null`.

**Avec l'option**, `create` (et la restauration d'un contexte perdu) crée une fois pour toutes : le shader du monde
avec quatre insertions (chaque ancre de `FRAG` doit exister une seule fois, sinon `create` lève), un échantillonneur
de comparaison, une texture de profondeur 1 × 1 et la cible de la tuile (D16, 1024², ou 512² avec
`ombresPhoto: { tuile: 512 }`). `ombresPhoto: { pcss: false }` (correction du 19/11) compile le shader sans le bloc
PCSS ni son échantillonneur : il est plus court, et `fx.penombre` `'pcss'` y rend la part météo
(`stats.ombresPhoto.penombre` vaut alors `'meteo'`). Unités de texture réservées : 8 (atlas du soleil en comparaison, PCSS), 9 (tuile), 10 (carte
lointaine) ; l'échantillonneur de comparaison reste lié aux unités 8 et 10. Pendant les appels de la foule de l'hôte
(`fx.foule.ombre` et `fx.foule.couleur`), qui lit ses propres textures sur ces unités (BITUME : `public.js`, unités 8
et 9 ; FERRO : `crowd.js`, 8 à 10), `draw` retire cet échantillonneur et le remet au retour ; après
`fx.foule.couleur`, il relie aussi les textures de l'option (correction du 19/11, voir « Limites connues »). Les
autres programmes sont inchangés. `draw` ne crée rien : `stats.creations` reste à 0 en course, tous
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
`nombre` 0 (ou `contacts` absent) coupe le calcul par un uniforme. Depuis la correction du 19/11, `draw` envoie aussi
une sphère qui contient les portées de toutes les voitures (centre de leur boîte, rayon jusqu'à la plus lointaine,
plus 1 cm ; calculée sans allocation) : hors d'elle, le terme vaut 0 sans parcourir les voitures. L'image est la
même, le soleil n'est multiplié par le contact que là où il existe.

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
sur son bord. Absente, ou ombres coupées : aucune passe, aucune lecture ; la projection du point dans la tuile n'est
calculée que si la tuile sert (correction du 19/11 : elle l'était à chaque pixel).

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
Absent : pénombre de 0.3.10. Depuis la correction du 19/11, la moyenne des bloqueurs n'est accumulée que dans le
bloc PCSS (elle l'était à chaque pixel, même en `'meteo'`), et ce bloc n'existe pas avec `ombresPhoto.pcss: false`.

### Partage du lot dynamique

Avec une tuile, le packer range dans chaque groupe de forme les instances de la voiture filmée après les autres
(deux parts, même tampon) : la passe du soleil trace la part 1, la tuile la part 2, la passe couleur les deux. Sans
tuile, un seul groupe par forme, comme en 0.3.10. La répartition des pièces entre l'atlas et la tuile, et les groupes
de ce packer, sont écrits par indice dans des tableaux réutilisés : `length = 0` suivi de `push` rendait leur stockage
à V8 et en allouait un neuf à chaque image (correction du 19/11 ; mesuré dans le test, voir plus bas).

### WebGPU et Canvas

`precalculerOmbre` existe et rend `null`. Les champs de `fx` sont ignorés : l'image est celle de 0.3.10.

## Vérifications

`tests/ferro/renderer-ombres-photo.test.mjs` (13 tests, contexte WebGL2 simulé qui journalise les appels) :
identité avec 0.3.10 sans l'option pour huit jeux de réglages de création, avec et sans foule de l'hôte (empreintes
de 0.3.10 calculées sur `39eafee` ; `node tests/ferro/renderer-ombres-photo.test.mjs --empreintes <renderer.js>` les
recalcule), insertions uniques du shader, ressources créées à `create` et libérées à `dispose`, `creations` à 0 tous
effets allumés, partage du lot entre passe du soleil et tuile, foule de l'hôte qui lie ses textures aux unités 8 à 10
(aucun échantillonneur de comparaison pendant ses appels ; avant comme après elle, chaque dessin du monde trouve la
tuile, la carte lointaine et l'échantillonneur de l'option : ce test échoue sur 0.3.11 tel que relu, `b2fe5bf`),
bornes des réglages du contact, sphère des contacts (elle contient chaque
voiture), variante sans PCSS (seul le bloc PCSS sépare les deux shaders), modes de pénombre, cycle de vie de
`precalculerOmbre`, tuile du préchauffage, emprise automatique et validité selon les lots, et allocations de la
répartition de la tuile : l'échantillonneur du tas de V8 (objets ramassés compris, code optimisé, 316 pièces
dynamiques) y voit 0 octet par image, contre 7 184 avec l'ancien `length = 0` puis `push` (témoin du test, mesure
du 19/11).
Suite complète : `node --test tests/ferro/*.test.mjs tests/recipes.test.cjs`.

## Mesures dans BITUME

Apple M5 (MacBook Air, 10 cœurs, 24 Go), macOS 27.2.1, Chrome 157 sans fenêtre (ANGLE Metal), machine partagée avec
d'autres travaux (charge 2 à 3). BITUME 0.2.41 (base `fluidite/integration` `4b994c4`) sur 0.3.11 corrigé, avec
`ombresPhoto: { tuile: 512, pcss: false }`, pénombre `'meteo'` et carte lointaine de 2048², Val-Brûlé au soleil. Temps
de l'image principale encadrée par la lecture d'un pixel (soumission + GPU). Séances alternées (§ 2.5 du plan 21 de
BITUME) : dans une séance, les variantes se mêlent image par image dans un ordre tiré au hasard dans chaque bloc ;
d'une construction à l'autre, une séance par page et par tour, ordre inversé un tour sur deux ; médiane des tours, et
entre crochets l'intervalle où tombent 90 % des médianes de tours ré-échantillonnés. Rapport complet dans BITUME :
`docs/reprise/rapports/photo-ombres-2026-11-18/` (`mesures/couts.txt`, une ligne par séance dans
`mesures/couts-seances.log`).

0.3.10 contre 0.3.11 corrigé, 16 tours, en ms par image :

| Palier (toile) | Vue | Image 0.3.10 | Tout allumé | Tout coupé (coût fixe) | Les quatre effets, même séance |
|---|---|---|---|---|---|
| Fine (2880 × 1514) | cockpit | 14,3 | +0,45 [+0,20 ; +1,60] | −0,35 [−0,75 ; +0,30] | +0,90 [+0,80 ; +1,00] |
| Fine | poursuite | 14,9 | +0,40 [−0,90 ; +1,15] | −1,50 [−1,85 ; +0,45] | +0,85 [+0,65 ; +1,00] |
| Moyenne (1440 × 757) | cockpit | 13,9 | +0,65 [−0,45 ; +1,95] | 0,00 [−0,60 ; +1,30] | +0,50 [+0,45 ; +0,75] |
| Légère (1152 × 606), contact seul | cockpit | 7,3 | +0,30 [−0,75 ; +1,65] | +0,45 [−0,30 ; +1,15] | +0,20 [+0,20 ; +0,30] |

Effet par effet, même séance, 8 tours, en ms (coût = image avec tout − image sans l'effet) :

| Palier, vue | `contacts` | `ombreProche` 512² | `ombreLoin` | `'meteo'` |
|---|---|---|---|---|
| Fine cockpit | +0,45 [+0,20 ; +0,75] | +0,30 [+0,05 ; +0,65] | 0,00 [−0,30 ; +0,25] | +0,10 [−0,10 ; +0,15] |
| Fine poursuite | +1,05 [+0,20 ; +1,20] | +0,55 [−0,05 ; +1,00] | +0,30 [−0,20 ; +0,45] | +0,45 [−0,20 ; +0,85] |
| Moyenne cockpit | +0,25 [−0,45 ; +0,75] | +0,50 [+0,20 ; +1,05] | +0,05 [−0,20 ; +0,30] | +0,05 [−0,30 ; +0,65] |
| Légère cockpit | +0,30 [+0,20 ; +0,45] | — | — | — |

En Moyenne, le coût des quatre effets dans une même séance change d'une campagne à l'autre : +0,50 ms ci-dessus,
+0,85 et +1,10 ms dans les deux passages du témoin.

Témoin et coût fixe (`mesures/couts.txt` de BITUME, § 1 bis) : une troisième page, la page finale de BITUME sans
`ombresPhoto` dans ses options de création (shaders et appels GL de 0.3.10), Moyenne et Légère cockpit, ordre des
pages en carré latin. Réunion des passages, en ms par image (nombre de tours) :

| Palier, vue | Sans l'option − 0.3.10 | Avec − sans l'option, tout coupé | Avec l'option − 0.3.10, tout coupé | Avec l'option − 0.3.10, tout allumé |
|---|---|---|---|---|
| Moyenne cockpit | +0,40 [−0,35 ; +1,10] (44) | +0,25 [−0,10 ; +0,85] (44) | +0,65 [0,00 ; +1,00] (60) | +1,40 [+0,65 ; +1,80] (60) |
| Légère cockpit | −0,05 [−0,50 ; +0,30] (44) | +0,65 [+0,20 ; +1,00] (44) | +0,35 [0,00 ; +0,80] (84) | +0,45 [+0,20 ; +0,90] (84) |

Sans l'option, 0.3.11 coûte ce que coûte 0.3.10. Avec l'option, effets coupés : rien de mesurable en Fine cockpit ;
en Légère, un fixe probable de 0,3 à 0,65 ms ; en Moyenne, rien qui se sépare du bruit. Le temps processeur de `draw`
(sans attendre le GPU) est le même avec et sans l'option : ce fixe se paie côté GPU. Deux pages de diagnostic, le
shader sans le code du soleil ou sans celui du contact, ne l'ont pas isolé (24 tours, écarts de ±0,5 ms entre
pages) : sa cause n'est pas trouvée (voir « Limites connues »).

Sur l'ancienne base de BITUME, 0.3.11 tel que relu (`b2fe5bf`) coûtait +1,95 ms tout allumé et +0,80 ms tout coupé en
Fine cockpit, construction contre construction (8 tours, alternance stricte comme la relecture, qui mesurait +1,8 ms).
`precalculerOmbre` (2048², GPU attendu) : 0,9 ms au chargement (de 0,4 à 1,9 ; 236 séances). `stats.creations` : 0
pendant les images mesurées dans les 744 séances, et 0 en course par le chemin du joueur de BITUME (préparation sous
le voile, préchauffage, départ, 15 s de course) dans sept configurations, rétroviseurs, duo, pluie et nuit comprises.
Appels de dessin : effets coupés, ceux de 0.3.10 au même nombre (416, 413, 382 et 181) ; la tuile seule en ajoute (31
en cockpit, 35 en poursuite). Allocations, page entière dans Chrome (Fine cockpit) : 247 320 octets par image contre
248 421 en 0.3.10, dont environ 250 dans les fonctions `photo*` (9 543 avant la correction).

Stabilité (`tools/controle-ombres.mjs` de BITUME, groupe `ombres` de `tools/serie-fluidite.sh` : arbre à 33 m de la
piste, décor immobile, caméra fixe, carré du soleil et tuile qui suivent la voiture) : d1 0,0079 en Fine (0,0085 en
0.3.10, 0,0080 sans ombres ; seuil 0,01) et 0,0053 en Moyenne ; avec `'pcss'`, 0,012 (0,033 avant l'accrochage de la
grille au monde ; mesures du 18/11). Habitacle immobile à l'écran, sans rivaux : la tuile de 512² ajoute de +0,003 à
+0,019 en d2 selon la région (seuil 0,05) ; celle de 1024² ajoutait +0,11 sous la casquette de la planche (18/11). En
poursuite, la tuile tient l'ombre de la voiture : d2 1,46 contre 3,20 sans elle.

## Limites connues

- Correction du 19/11 : la foule de l'hôte. Sur la base de BITUME qui porte le public des tribunes (lot 18), 0.3.11 tel
  que relu laissait l'échantillonneur de comparaison sur l'unité 8 pendant `fx.foule.couleur` et `fx.foule.ombre` :
  la texture flottante des spectateurs y devenait incomplète et la foule disparaissait. Après la foule, l'habitacle
  trouvait la texture entière des spectateurs sur l'unité 9 à la place de la tuile, et ses dessins échouaient :
  l'habitacle disparaissait dès que des spectateurs étaient à l'écran. Entre deux images, l'échantillonneur reste lié
  aux unités 8 et 10 : un code de l'hôte qui lit une texture sur ces unités hors de `fx.foule` doit lier son propre
  échantillonneur ou `bindSampler(unité, null)`.
- Coût fixe probable de l'option en Légère (BITUME, Apple M5) : de 0,3 à 0,65 ms par image, effets coupés, côté GPU
  (le temps processeur de `draw` ne change pas). Retirer du shader le code du soleil ou celui du contact ne l'explique
  pas. À remesurer sur une machine calme puis sur une machine modeste, et à expliquer, avant de compiler une variante
  du shader sans le code photo.
- La carte lointaine ne suit pas le vent (lots au repos) ni un soleil qui tourne : un hôte qui change la direction du
  soleil doit rappeler `precalculerOmbre` hors course (BITUME garde la direction de chaque circuit, seules les couleurs
  du jour et de la nuit changent).
- Six voitures au plus au contact. L'hôte choisit lesquelles et règle leur force sans saut (BITUME : `src/ombres.js`).
- PCSS allégé : quatre lectures de recherche seulement, au rayon maximal ; un petit bloqueur isolé entre deux lectures
  peut être manqué (la pénombre reste alors celle du filtre fin, jamais un trou). Aucun bruit. Décor immobile et carré
  du soleil qui avance avec la voiture, l'image bouge encore un peu : dans BITUME en Fine, d1 0,012 avec PCSS contre
  0,008 sans (et sans aucune ombre) ; la règle du lot demande moins de 0,01. La première version, grille large
  accrochée à l'atlas, donnait 0,033. BITUME laisse donc PCSS coupée (`'meteo'` en Fine) et, depuis la correction
  du 19/11, ne la fait plus compiler (`ombresPhoto.pcss: false`, sauf s'il rallume `pcssFine` avant de créer le
  rendu). Piste : la profondeur et la couverture de l'atlas varient encore d'un texel à l'autre quand le carré avance
  (calcul de la matrice en simple précision) ; les accrocher au monde comme la grille large.
- La tuile ne reçoit que la voiture filmée : l'ombre d'une autre voiture sur elle vient de l'atlas du soleil.
- À 1024² (texels de 7 mm), une pièce mince ou à facettes de l'habitacle projette une ombre en dents de scie qui rampe
  quand la caisse tangue : dans BITUME, sous la casquette de la planche (ligne droite, habitacle immobile à l'écran,
  +0,11 en d2 par rapport à la même passe sans tuile, contre +0,02 à 512²). BITUME demande donc 512² (texels de
  14 mm) : l'ombre du bras sur la portière et celle de la voiture sur la piste restent nettes, les dents disparaissent.
- La tuile ne s'adoucit pas sous un ciel couvert : l'ombre portée de la voiture filmée y reste nette, plus claire
  seulement (plancher de la pénombre météo).
- WebGPU : non porté.
