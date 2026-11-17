# Surfaces procédurales et détail projeté — FERRO 0.3.4

## Contrat d'intégration

Quatre recettes originales sont sélectionnées explicitement par la matière d'une instance ou d'un sommet de terrain. Les identifiants historiques ne changent pas. Aucune image, texture, police ou ressource réseau n'est ajoutée.

| API | Identifiant | Usage générique |
|---|---:|---|
| `FRender.materials.weatheredAsphalt` | 21 | Asphalte, reprises de surface, granulat filtré |
| `FRender.materials.weatheredConcrete` | 22 | Béton, variations de mélange, coulures et pied de paroi |
| `FRender.materials.weatheredStone` | 23 | Roche, strates et lichen sur les faces exposées |
| `FRender.materials.weatheredPaint` | 24 | Métal peint, usure localisée des arêtes |

La couleur du jeu est conservée comme teinte de base. La sélection des surfaces et leur style restent dans l'adaptateur du jeu. Une carrosserie neuve ne devient pas usée sans sélection explicite de la matière 24. La matière 22 conserve la classification intérieure/extérieure de l'ancien béton 3 ; `outdoor: false` empêche l'humidité météo de mouiller une surface abritée.

Les nouvelles recettes combinent des échelles bornées de bruit. Le granulat tend vers sa valeur moyenne quand son empreinte dépasse un pixel. Sous la pluie, un même champ spatial modifie assombrissement, rugosité et lissage du relief. L'asphalte reste un diélectrique ; aucune nouvelle passe de reflet n'est créée. Les textures PBR optionnelles des anciennes matières restent inchangées et ne remplacent pas les nouvelles recettes.

Les principes de cohérence des matières et de génération procédurale ont été étudiés dans Cat Garden (`BubbleBrainBB/awesome-fable-5.2`, révision `e0933c7cfd2c26897cd64cc5e4eccc73ffbb3eab`). Aucun fichier, fonction, constante de recette, modèle ou asset de ce projet n'a été copié.

## Détail des lots selon la caméra

Un lot peut ajouter `lodReferenceFov: 60` et `lodReferenceHeight: 1080`. `bascule` devient alors la distance de référence pour ce champ vertical et cette hauteur de rendu. `FRender.shared.lotDetailDistance()` adapte le seuil au champ et à la résolution de la vue courante. Le monde et les ombres utilisent la même caméra ; chaque rétroviseur et vue partagée calcule sa propre sélection.

La signature du helper est `lotDetailDistance(lot, tangenteVerticale, hauteurDeRendu)` : la tangente vaut `Math.tan(fovVerticalEnDegres * Math.PI / 360)`. Les deux options sont indépendantes ; une valeur absente ou invalide ne modifie pas le facteur correspondant.

Le calcul conserve la taille projetée au seuil : une caméra au téléobjectif conserve davantage de géométrie, une petite vue peut utiliser plus tôt sa variante simplifiée. Un lot sans ces options conserve son seuil historique. Cette évolution ne constitue pas un fondu entre deux maillages : les variantes doivent garder une silhouette commune et leurs différences doivent devenir sous-pixel au seuil choisi. Aucun obstacle ni objet de simulation n'est retiré.

## Qualification

- `node --test tests/ferro/renderer-surfaces.test.mjs` vérifie le classement intérieur/extérieur, la conservation des matières et couleurs dans un même lot d'instances, les tailles projetées et l'indépendance des caméras.
- `tests/ferro/materials-browser.html` compile le vrai shader WebGL2 et expose `surfaceTest.sample(id, humidite, exterieur)`. Il fournit les statistiques d'image, le résultat WebGL, les compteurs et une capture. La lecture de pixels est réservée à ce banc, hors boucle du jeu.
- `python3 tests/ferro/materials-browser.py --baseline-ref 7ced617209c510810e284de6e93744674625ef74` vérifie ces recettes, les surfaces abritées et les anciens identifiants contre la source d'origine. `--chrome`, `--headless` et `--angle` permettent de décrire le navigateur testé ; `--no-sandbox` est réservé à un conteneur isolé sans prise en charge du sandbox Chromium. Une planche des huit captures est produite si Pillow est installé.
- Régénérer **toutes** les passes avec `python3 tools/webgpu-shaders.py` avant distribution. Le backend WebGPU utilise les mêmes recettes générées et la même fonction de sélection des lots.
- `tests/ferro/materials-webgpu.py` compile les 18 modules des neuf programmes et rend les quatre nouvelles matières sèches et mouillées. Le banc copie la texture WebGPU dans un buffer lisible pour ses captures ; aucun readback n'est ajouté au moteur.
- Les mesures logicielles ne qualifient pas un GPU matériel. Les résultats navigateur et les performances doivent être consignés avec l'environnement réel.

Les résultats du 17 novembre 2026 et les limites de l'environnement sont détaillés dans [QUALIFICATION.md](QUALIFICATION.md).

La version du moteur, le verrou, le paquet distribué et la propagation dans les hôtes sont gérés par l'intégration principale.
