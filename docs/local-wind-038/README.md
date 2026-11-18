# FERRO 0.3.8 — prairies vivantes, densité progressive et ciel nocturne

Base canonique : FERRO 0.3.7, commit `0250a5750d10789976186a1491ffdf011fb19611`. Cette livraison modifie uniquement le moteur de référence, ses tests, sa documentation et ses distributions. L'installation et la qualification des hôtes sont consignées dans leurs dépôts ; les preuves historiques 0.3.7 restent intactes.

## Pourquoi l'herbe paraissait immobile

Le matériau botanique 27 possédait déjà une animation, y compris sans `windResponsive`. Avec un brin de 36 cm et un vent de 0,6, son amplitude principale atteignait environ 1,6 cm, complétée par une pointe d'environ 0,3 cm. Sa fréquence principale, 0,85 rad/s, correspondait à une période d'environ 7,4 secondes. Plusieurs brins d'une même instance partageaient la phase. Une capture fixe ne démontre donc pas un arrêt du temps ; le signal était surtout faible et collectif.

La nouvelle branche vise les végétaux courts explicitement `windResponsive: true`. Elle combine quatre ondes : rafale spatiale, balancement individuel, déplacement transversal et froissement rapide de la pointe. La variation de fréquence dépend de la cellule locale du brin ; les phases dépendent aussi de sa position dans le monde. Une brise minimale subsiste lorsque le vent météo vaut zéro. Les objets sans ce flag gardent exactement leur ancienne déformation.

## Contrat hôte

```js
const grass = {
  shape: 'prairie-procedurale',
  p: [0, .18, 0], s: [4, .36, 6], r: [0, 0, 0], mat: 27,
  windResponsive: true,
  groundCover: true,
  groundShear: -1.25
};

renderer.draw(camera, dynamicMeshes, {
  time: simulationSeconds,
  windStrength: 1,
  windSources: stableVehicleSources,
  groundCover: {
    density: [25, 90, 1 / 8],
    distance: [250, 420]
  }
});

renderer.setEnvironment({ ...environment, night: .8 });
```

| Paramètre | Portée et comportement |
|---|---|
| `windResponsive: true` | Vent naturel et souffle local ; seuls ces objets adoptent la nouvelle animation. |
| `fx.windStrength` | Amplitude naturelle entre 0 et 2, défaut 1 ; zéro coupe le vent naturel des objets opt-in, sans couper le souffle des véhicules. |
| `fx.time` | Même temps pour toutes les vues d'une image. Le suivi des véhicules reste intégré une seule fois par temps, comme en 0.3.7. |
| `groundCover: true` sur le maillage | Autorise densité, portée progressive et cisaillement. Le flag de vent reste distinct. |
| `groundCover: true` sur le lot | Autorise son choix de LOD et sa portée à suivre le profil courant. Laisser `portee` absent ou infini. |
| `fx.groundCover.density` | `[début, fin, fractionConservée]`, distances positives croissantes ; fraction quantifiée en huitièmes, de 1/8 à 1. Le producteur doit fournir le sous-ensemble lointain correspondant. |
| `fx.groundCover.distance` | `[début, fin]` du fondu de portée, distances positives croissantes. |
| `groundShear` | Cisaillement en mètres, avant rotation, uniquement pour un maillage `groundCover`. |
| `environment.night` | Fraction entre 0 et 1, défaut 0 ; commande les astres du ciel standard. Les couleurs restent pilotées par l'hôte. |

Les intervalles absents ou invalides sont désactivés. Leurs distances sont exprimées pour un champ vertical de 60° et 1 080 pixels de hauteur, puis adaptées au champ et à la hauteur réels de chaque vue. Un rétroviseur, une deuxième caméra ou un changement de profil reçoit sa propre préparation. Les passes de profondeur utilisent toujours les paramètres de la caméra couleur correspondante, jamais la position du soleil ou de la lampe.

Les tableaux des paramètres GPU et les enregistrements de lots sont permanents. Aucun parcours de brins, calcul CPU de leur animation, copie ou renvoi des instances n'est ajouté à chaque image. Les sources de souffle conservent leurs limites 0.3.7 : 32 enregistrements CPU, quatre sources GPU, continuité du relâchement et rejet rapide des sources éloignées.

## Formes procédurales et densité sans rupture

Le producteur doit respecter une grille **32 × 32** dans les coordonnées locales XZ, avant toute transformation. Tous les sommets d'un même brin doivent rester strictement dans la même cellule :

```js
cellX = Math.floor((localX + .5) * 32);
cellZ = Math.floor((localZ + .5) * 32);
rank = ((cellX * 13 + cellZ * 7) % 8 + 8) % 8;
```

`FRender.shared.groundCoverRank(x,z)` expose ce classement. Plusieurs brins peuvent partager une cellule. Pour la fraction 1/8, le maillage lointain conserve exactement les brins de rang 0, à leurs mêmes positions et avec leurs mêmes couleurs ; une subdivision supplémentaire du brin proche peut augmenter sa souplesse. Pour une autre fraction, il doit conserver les rangs strictement inférieurs à `fraction × 8`. Chaque racine est exactement à `localY = −0.5`.

Les sept rangs supplémentaires disparaissent progressivement au cours de l'intervalle de densité. Le fondu emploie un rejet stochastique opaque dans l'espace du monde ; il ne nécessite ni passe transparente, ni deuxième dessin, ni tri. Le même code de rejet existe dans le fragment couleur et le fragment de profondeur. Les brins gardent leur ancrage et leur forme pendant ce fondu.

La distance du fondu est celle du **centre de l'instance** à la caméra. Elle est donc identique pour tous les sommets de l'instance et évite de déchirer un triangle. Le classement reste propre à chaque cellule. À couverture nulle, tous les sommets du brin sont immédiatement placés hors clip, avant les rotations, les quatre ondes naturelles et le champ local. La géométrie lointaine enlève réellement les brins disparus du nombre de sommets soumis.

Le moteur repousse la bascule du lot au maximum entre son seuil historique et la fin du fondu de densité. Il emploie la distance caméra-centre du lot **moins son rayon**, conservatrice pour toutes les instances incluses. De même, un lot ne cesse d'être soumis pour cause de portée qu'une fois sa sphère entièrement au-delà de la fin du fondu. Les autres lots gardent leur comportement et leur portée habituels.

Une forme proche de six triangles par brin et une forme lointaine de deux triangles sur le huitième restant réduisent ainsi les triangles du paquet lointain à **1/24** du paquet proche. Ce rapport géométrique ne constitue pas une mesure de FPS ; le nombre de lots visibles et les coûts des autres passes restent déterminants.

## Cisaillement et bornes

Le flag `groundCover` occupe le bit 16 de `iRotation.w`, après overlay 1, extérieur 2, coordonnées objet 4 et vent 8. La taille d'instance reste de 64 octets. Sous ce flag uniquement, `iScale.w` contient `groundShear` et l'émission vaut zéro ; ailleurs ce champ garde sa signification d'émission.

Avant la rotation de l'instance, la position devient :

```text
x = localX × scaleX + localZ × groundShear
y = localY × scaleY
z = localZ × scaleZ
```

La normale reçoit l'inverse transposée correspondante. Ce contrat permet au producteur de placer une prairie canonique exactement sur un triangle de terrain oblique, sans créer un maillage unique par triangle. Le cisaillement est aussi pris en compte dans les métadonnées de rayon et dans les transformations du rendu Canvas.

Le vent naturel est pondéré par le carré de la hauteur locale ; son froissement de pointe utilise le cube. Le souffle est également nul au pied. Les hauteurs de déformation sont plafonnées à `h = min(abs(scaleY), 2)`.

Une borne indépendante de la phase est calculable :

- la somme locale de quatre sources de force 3 est bornée avant saturation par `12 × hypot(.75,.75)`, soit un déplacement final inférieur à `1.173 × h` ;
- le vent naturel avec `windStrength = 2` et météo 2 est inférieur à `1.039 × h` ;
- la somme est inférieure à **`2.211 × h`**.

Les métadonnées opt-in ajoutent donc **`2.3 × h`** au rayon conservateur après cisaillement. Les producteurs de lots doivent inclure la même marge pour leurs instances ; BITUME ajoute encore 0,25 mètre. Ce rayon sert au cadrage couleur comme au volume d'ombre et contient les pointes même sous le stress maximal autorisé.

## Nuit et rendu de secours

Le ciel standard possédait déjà un champ d'étoiles dépendant de l'obscurité du gradient. `night` apporte une commande explicite, remplace progressivement le disque solaire par une lune bleutée douce dans la même direction et masque étoiles et lune par les nuages. Il n'ajoute aucune passe ni asset. Les shaders WebGL2 et WebGPU viennent du même GLSL canonique. Avec `night = 0`, le ciel testé reste bit à bit identique à celui de 0.3.7, y compris ses anciennes étoiles automatiques.

Les presets avancés de `FSky` gardent leur propre chemin de rendu. Le rendu Canvas conserve son ciel simplifié sans astres détaillés. Sa correction de cache est néanmoins fonctionnelle : `setEnvironment` marque une nouvelle révision, et seules les faces visibles recalculent leur éclairage ambiant et solaire, en réutilisant leurs coefficients de lampes. Les sommets, les faces et les buffers du monde ne sont pas reconstruits. Le retour nuit → jour retrouve les mêmes couleurs de faces.

Les fonctions GPU de couverture et de souffle ne sont pas présentées comme une parité complète du rendu Canvas. Les validations de cette livraison distinguent le contrat des API, la compilation WGSL et l'exécution GLSL réelle.

## Preuves

Les résultats détaillés sont conservés dans ce dossier : `summary.json`, `node-tests.log`, `build.log`, `wgsl-validation.json`, `vegetation-egl.json` et `local-wind-egl.json`.

| Vérification finale | Résultat |
|---|---|
| Suite moteur après build | 157 tests : 156 réussis, 0 échec, 1 TODO physique historique |
| Verrou | 34 modules canoniques vérifiés |
| Build | Runtime et éditeur 0.3.8 réussis ; ancienne archive 0.3.7 conservée |
| WGSL | Les 18 stages du manifeste sont validés par Naga 30.0.1 |
| Contrats API GL/GPU | Même caméra, amplitude et couverture dans toutes les passes ; remise à zéro entre vues |
| Réutilisation | Changement de LOD, portée, caméra et vent sans renvoi des buffers d'instances |
| Rendu Canvas | Jour → nuit → jour sans relecture ni reconstruction des positions du monde |

Le test surfaceless EGL exécute les shaders de production sur Mesa llvmpipe. Il mesure, pour un brin de 36 cm, une excursion naturelle de **7,13 cm**, encore **4,11 cm** avec météo calme, et un déplacement maximal de **3,16 mm** entre deux échantillons à 60 Hz. Les 1 024 cellules ont des variations distinctes. Les racines restent exactement fixes, les positions couleur/profondeur sont identiques et les requêtes d'occlusion confirment le même nombre réel de fragments conservés dans les deux passes.

La somme des couvertures des 1 024 cellules passe de 1 024 au départ à 128 à 90 mètres, puis à zéro à 420 mètres. Les sommets cachés sortent effectivement avant les calculs restants. Le cisaillement et sa normale sont vérifiés sur les trois racines d'un triangle. Le stress échantillonné atteint `1.899 × h`, sous la borne analytique et la marge. Le test 0.3.7 des véhicules confirme encore les racines, le relâchement, le sillage et l'invariance des objets non opt-in.

`natural-wind-phase-0.png` et `natural-wind-phase-06.png` sont deux petites **sondes synthétiques** avec les vrais shaders couleur, à 0 et 0,6 seconde. Elles illustrent le mouvement d'un motif de test ; ce ne sont ni des captures du jeu ni une qualification artistique de ses prairies.

Aucun navigateur n'a été acquis dans cet environnement. Les 18 stages WGSL sont validés par Naga, mais aucun périphérique WebGPU n'est exécuté ici. Aucun gain de FPS matériel n'est annoncé. Le TODO physique historique sur le glissement d'un cube reste distinct de ce lot.

## Reproduire

```sh
python3 tools/webgpu-shaders.py --only world,depth,sky
python3 tools/install-ferro.py emprise "$PWD"
python3 tools/build.py
node --test tests/ferro/*.test.mjs tests/recipes.test.cjs
python3 tests/ferro/renderer-vegetation-egl.py --output /tmp/ferro-vegetation.json --images
python3 tests/ferro/renderer-local-wind-egl.py --output /tmp/ferro-local-wind.json
```

Ajouter `--baseline CHEMIN_RENDERER_037` aux tests EGL pour la comparaison au ciel et aux sommets précédents. Le compilateur Naga est uniquement un outil de développement ; les distributions utilisent les shaders déjà générés et n'en dépendent pas au runtime.
