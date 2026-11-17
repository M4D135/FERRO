# FERRO 0.3.5 — surfaces naturelles

Référence visuelle : [Cat Garden](https://github.com/BubbleBrainBB/awesome-fable-5.2/tree/main/cat-garden). Ce lot est une implémentation originale de techniques générales adaptées au rendu temps réel. Aucun fichier de code, image, maillage ou son de ce projet n'est redistribué.

## Apports

- `FRender.materials.organicSoil` (25) : couverture végétale, humus, mottes et inclusions minérales à plusieurs échelles ; filtrage selon la taille projetée.
- `FRender.materials.fibrousBark` (26) : fibres alignées sur l'objet, creux et assombrissement du pied ; pas de couture cylindrique.
- `FRender.materials.botanicalFoliage` (27) : palette d'instance, pigments, nervures, cavité douce et transmission solaire colorée dépendant de l'ombre.
- Vent des nouvelles feuilles : pied immobile, flexion lente, vibration réduite des pointes ; vertex shader commun à l'image et à sa profondeur d'ombre.
- Météo de l'image courante partagée par les passes soleil, lampe, torche et couleur dans WebGL2 et WebGPU ; les rafales et la pluie ne décalent plus l'ombre par rapport au feuillage.
- Mouillage des surfaces naturelles : couleur et relief évoluent ensemble ; pas de conversion métallique ni de flaques sur les feuilles/écorces, zones abritées sèches.
- Les nouvelles matières partagent le lot d'instances existant. Aucun tampon, texture importée ou passage supplémentaire n'est requis.
- Aller-retour des recettes dans `FRecipes`, export JavaScript et sélection dans l'atelier.
- Cibles MSAA/SSR WebGL2 allouées au premier rendu qui les utilise : déclarer une capacité dans `FRender.create` ne réserve plus sa mémoire pour un profil qui la désactive.

Les anciens IDs 0 à 24 conservent leurs branches de rendu. La version 0.3.4 sert de référence pour les comparaisons de pixels ; les images antérieures restent dans leur dossier historique.

## Contrôles reproductibles

```sh
python3 tools/webgpu-shaders.py
node --test tests/ferro/*.test.mjs tests/recipes.test.cjs
python3 tools/build.py
python3 tests/ferro/materials-browser.py --chrome /chemin/vers/chrome --baseline-ref 457a967 --output work/botanical-webgl
python3 tests/ferro/materials-webgpu.py --chrome /chemin/vers/chrome --output work/botanical-webgpu
```

La génération vérifie les neuf paires de shaders avec Naga, puis valide leur WGSL après conversion. Les fixtures navigateur couvrent les sept recettes, la pluie, les surfaces abritées, le coût en géométrie/passes et les anciennes surfaces. Les lectures de pixels des fixtures ne mesurent pas les FPS du jeu.

`qualification.json` sépare résultats obtenus et vérifications restant à faire. Aucune équivalence avec le film hors ligne Cat Garden ni fréquence d'image sur GPU matériel n'est affirmée.

## Ressources des profils graphiques

`resize` prépare les cibles communes ; les cibles multisamples et les deux cibles SSR sont demandées par `draw`, seulement lorsque les effets correspondants sont actifs. Un changement de qualité ou de dimensions libère les anciennes cibles. À qualité et dimensions inchangées, 120 rendus consécutifs sans usage libèrent chaque cache facultatif ; l'alternance de vues qui utilisent ou coupent un effet conserve ses ressources. Un échec d'allocation est mémorisé jusqu'à la prochaine reconstruction des cibles. `dispose` et la restauration du contexte gardent leur contrat.

`tests/ferro/renderer-targets.test.mjs` exécute les vraies méthodes `create`, `resize`, `draw` et `dispose` avec une frontière WebGL instrumentée : démarrage sans cible facultative, activation de High, transitions, alternance de vues, restitution, échecs partiels et restauration du contexte. Les six contrôles suivent chaque création et suppression de ressource. Ils ne compilent pas les shaders sur un pilote et ne constituent pas une mesure de mémoire physique ou de performances.

L'atlas d'ombres reste piloté par la qualité et l'option de création `shadowMapScale`. Ce correctif ne change ni les shaders ni l'allocation des cibles WebGPU.

## Cohérence du vent et des ombres

La revue finale a reproduit un écart dans les uniformes : avec un vent de base de 0,2 et une météo donnant 0,76, les ombres recevaient encore 0,2. `draw` résout maintenant la météo avant les ombres et les quatre passes utilisent le même vent et le même temps. Le test WebGL de `renderer-targets.test.mjs` a échoué avant correction puis réussi après. `renderer-weather-webgpu.test.mjs` exécute `create` et `draw` du backend natif sur une frontière API inerte et lit les valeurs réellement soumises selon le manifeste WGSL. Les trois étapes couvrent pluie et rafales, retour au calme dès l'image suivante et ancien format de météo par tableau. Aucun de ces contrôles ne prétend rendre une image ni mesurer le GPU.

## Qualification finale BITUME

BITUME 0.2.27 reconstruit avec ce moteur final : **45/45 suites Node réussies**, **34/34 modules conformes**, build identique sur deux constructions. SHA256 HTML : `d601154634711947a584a1a12eb2f5979008107cab025b27d577959e6bac2269`. Les résultats détaillés sont conservés dans le dépôt du jeu, `docs/rapports/cat-garden-20261117/reprise-final/qualification-jeu.json`. Le rendu navigateur et les FPS matériels restent non qualifiés.
