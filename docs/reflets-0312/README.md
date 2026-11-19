# FERRO 0.3.12 — stries dans les reflets de flaques

Correction du SSR historique demandé par BITUME, depuis la référence
`e69445c03689d3094280dba6b4bf8b8a6ac987bd`. Les scènes ci-dessous sont des probes synthétiques : le shader SSR
et le shader de composition proviennent directement du moteur, mais ce ne sont pas des captures de BITUME.

## Cause isolée et correction

Le `sampler2D` de profondeur ne portait pas `highp`. Sa lecture en précision réduite suffit à produire des
bandes horizontales dans le shader GLSL ES sur EGL/llvmpipe. Elles apparaissent même sur une route sans objet.
L'essai `depth-highp` ne change que ce qualificatif par rapport à 0.3.11 : il permet de distinguer cette cause
des améliorations de parcours et de composition.

La correction complète ajoute des normales calculées avec des voisins cohérents en profondeur, au centre des
texels ; un parcours perspective en pixels ; six subdivisions et une revalidation par candidat ; la couleur
prémultipliée lors de l'agrandissement du reflet. Le budget est de 96 pas, de 1 à 4 pixels source selon la hauteur
de l'image, trois candidats et 122 lectures de profondeur maximum. Les bords, la distance et la fin du budget
s'effacent progressivement vers le rendu d'environnement existant.

`sceneReflections` n'est pas activé. Les options, appels GL, allocations, masques de pluie, MSAA et autres effets
restent inchangés. Seuls les modules `render` et `host` changent, le second pour annoncer la version ; les
32 autres empreintes du verrou sont identiques. PhysX n'a pas été régénéré.

## Comparaison du shader réel

Scène de 768 × 512 pixels, cible SSR de 384 × 256. Les « trous intérieurs » excluent seulement le contour
d'un pixel de la référence physique, pour ne pas confondre alias de silhouette et stries.

| Contrôle | 0.3.11 | Précision seule | 0.3.12 |
|---|---:|---:|---:|
| Route vide : faux impacts SSR | 30 134 | 2 590 | **0** |
| Route vide : pixels de composition modifiés | 39 640 | 2 936 | **0** |
| Boîte continue : trous intérieurs | 292 | 0 | **0** |
| Pièce fine : couverture du masque physique | 100 %* | 0 % | **66,7 %** |
| Pièce fine : trous intérieurs | 0* | 0 (absente) | **0** |
| Mélange d'alpha : erreur maximale, niveaux sur 255 | 63,675 | 63,675 | **0,575** |

*Les faux impacts très nombreux de 0.3.11 couvrent aussi le masque : ce chiffre ne représente pas un reflet
correct. La métrique de couverture physique ne constitue pas, seule, une mesure de qualité du SSR.*

Les primitives continues et fines restent sans trou intérieur après un déplacement latéral de caméra de
1,5 cm, à 768 × 512, 1 440 × 960 et 779 × 515. La route vide reste strictement identique après composition
aux trois inclinaisons essayées. Les fichiers `report.json` gardent également les défauts et les écarts au bord.

### Voiture schématique

Avant :

![SSR 0.3.11 : bandes parallèles](baseline/car-image.png)

Précision de profondeur seule :

![Même shader avec profondeur highp](depth-highp/car-image.png)

Correction complète :

![SSR 0.3.12 : stries supprimées, géométrie visible réfléchie](candidate/car-image.png)

Le reflet de la voiture n'est pas exhaustif. Le masque physique composé conserve **85 pixels intérieurs
manquants**, avec une couverture de 68,2 % à cette résolution. La profondeur d'écran ne contient pas les faces
cachées ou les objets hors champ ; la revalidation stricte refuse aussi les faux impacts de silhouette.
Leur remplacement reste le rendu d'environnement existant. Ce lot supprime les stries et vérifie la continuité
des primitives visibles ; il n'ajoute ni capture planaire, ni sonde, ni reconstruction des faces occultées.

## Coût mesuré et limites

EGL 1.5, Mesa 25.0.7, llvmpipe LLVM 19.1.7 : sept mesures conservées, trois dessins par mesure, variantes
alternées après deux passages de chauffe. Médianes de la passe SSR à 768 × 512 : **0,412 ms** pour 0.3.11,
**1,358 ms** pour la précision seule, **2,205 ms** pour 0.3.12. Les échantillons sont dans `timing-final.json`.
Le coût augmente ; la version défectueuse termine notamment sur de faux impacts. Ces mesures logicielles
ne prédisent ni un temps GPU matériel, ni une cadence du jeu complet, ni le résultat sur Mac/Safari.

Le prototype à 192 pas coûtait environ 4,2 ms dans ce probe. Le choix de 96 pas conserve la couverture utile des
primitives testées tout en réduisant le travail. Le parcours reste volontairement borné : un reflet lointain
qui dépasse ce budget conserve son environnement de repli. `budgets.json` garde la comparaison des prototypes.

## Qualification et reproduction

**194 tests Node réussis, aucun échec, un TODO physique préexistant**, soit 195 tests. Les empreintes d'appels
GL de 0.3.10 restent vérifiées pour tous les hôtes, dont EMPRISE ; les empreintes shader ont été actualisées
explicitement pour les deux shaders corrigés. Le paquet et l'éditeur sont reconstruits à l'identique deux fois.
`qualification.json` contient les tailles, empreintes, bornes et limites. EMPRISE et BITUME demandent en plus
leur qualification d'hôte séparée avant propagation ; ce rapport ne la revendique pas.

```sh
python tests/ferro/renderer-reflections-egl.py --output work/reflets --images --assert-corrected
python tests/ferro/renderer-reflections-egl.py --width 1440 --height 960 --output work/reflets-grand --assert-corrected
python tests/ferro/renderer-reflections-egl.py --width 779 --height 515 --output work/reflets-impair --assert-corrected
node --test tests/ferro/*.test.mjs tests/recipes.test.cjs
python tools/check-ferro-lock.py
```

Pour le témoin, extraire `src/ferro/renderer.js` du commit de base puis le passer avec `--source`.
Pour le contrôle isolé, ajouter seulement `highp` à la déclaration `uniform sampler2D uDepth` de `SSR_FRAG`.
Le paramètre `--baseline` mesure les deux passes SSR dans le même contexte logiciel.

## Qualification ciblée des hôtes — 19 novembre 2026

EMPRISE : 9 contrôles réussis sur 11, deux échecs hérités reproduits sur 0.3.3 et identiques entre 0.3.11 et 0.3.12 (harness overlay et assertion allocation WebGPU), aucun nouvel échec isolé. 88 sources JavaScript valides,34 modules exacts,12 combinaisons des véritables options/reflets/météo. Le build complet a été tenté mais reste bloqué par le seul blob city-data.js inaccessible par le connecteur ; aucune donnée substituée. Rapport complet et journaux dans `emprise/`. Aucune publication EMPRISE.

BITUME : 38/39 suites ciblées après séparation explicite de l’oracle visuel historique des nouveaux vibreurs. L’unique réserve est la signature de traces déjà défaillante avant ce lot ; aucun hash d’oracle n’a été régénéré. Les 50 contrôles de repères confirment tous les solides des huit circuits,20 fichiers de lois/fixtures p13 sont identiques,54 scripts sont valides. Deux builds 0.2.54 identiques,14 089 230 octets. Rapports bruts, correction de l’oracle et qualification finale conservés dans `bitume/`. La CI complète de BITUME est suivie dans son dépôt.

Ces qualifications sont fonctionnelles et ciblées : ni scène des jeux en navigateur, ni Safari/Mac, ni FPS matériels ne sont présentés comme vérifiés. Les modules et paquets qualifiés n’ont pas changé pendant l’ajout de ces reçus.
