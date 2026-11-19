# Sols procéduraux — recette 25

## Portée

Le fragment shader de `FRender.materials.organicSoil` (ID **25**, famille historique **8**) ajoute un grain rugueux, de petites cavités et des brins courts irréguliers. Tout est calculé en coordonnées de surface, sans image, texture générée, cache bitmap, géométrie supplémentaire ou nouveau passage de rendu.

Les contrôles de ce dossier sont des **sondes synthétiques du véritable shader GLSL sur EGL**. Les plans obliques reprennent la lumière et la palette côtière de BITUME/Port-Sable. Ils ne sont pas des captures du jeu, des tests navigateur ou des mesures de FPS sur le Mac du joueur.

La référence est le renderer FERRO 0.3.12, SHA256 `c93f4727e4922d176c7bd70f3ebb556c8c4f96538484b48bdb8cdd95ee386982`. Le renderer qualifié ici a le SHA256 `d7a14230d0525a03d2874206f458d2edc39fef3542a067d43f693fdec4d5ad41`.

## Décisions visuelles

La variation de teinte à grande échelle reste lisse. Le relief utilise les grains plus petits ; les normales de grosses mottes ont été écartées après revue parce qu'elles révélaient une structure proche d'un pavage à mi-distance. Les cavités reposent sur le grain fin, sans plateaux issus d'un masque saturé.

Les brins utilisent deux champs de cellules tournés et décalés. Chaque cellule a sa position, sa direction, sa largeur et sa longueur déterministes. Un brin mesure environ 4,7 à 7,2 cm dans son plan ; il s'agit d'une illusion de matière, sans silhouette ni déplacement du sol. Sa forme et le support du filtre restent entièrement dans la cellule : demi-longueur maximale `.17`, demi-largeur `.034`, support du filtre `.104`, total `.308`, inférieur à la marge `.34`. Cela évite le calcul de neuf cellules voisines et une couture à leur frontière.

Le champ de brins n'est pas calculé lorsque son détail a fini de se fondre (empreinte supérieure ou égale à 2,6 cm par pixel) ni sur les teintes sans indice végétal. Les grains passent par `surfaceNoise`, qui les intègre vers leur moyenne avant de devenir sous-pixel. Les brins ont un bord filtré et une couverture moyenne conservée pendant leur fondu.

La couleur fournie par l'hôte reste le pigment du sol. Les champs ne peignent pas en vert le sable ou le sol volcanique. Les teintes claires et neutres de neige atténuent le relief et conservent leur blanc ; l'humidité les assombrit beaucoup moins que la terre. Cette reconnaissance vient de la teinte fournie, sans nouvel uniforme météo ou mesure d'épaisseur de neige. Les brins de géométrie déjà présents dans un hôte restent indépendants de cette recette.

## Contrat hôte

```js
groundMaterial = FRender.materials.organicSoil; // 25
```

Les anciennes matières restent disponibles. Dans BITUME, le branchement prévu est explicite (`solsProceduraux: true`) et convertit uniquement les sommets de sol des nappes qui portaient la matière 8, après préparation de l'herbier, de l'écologie et des saisons. Les couleurs, triangles, normales géométriques et métadonnées d'adhérence PhysX ne changent pas. Le feuillage, les roches, les primitives et l'asphalte gardent leur matière. L'adaptateur hôte est qualifié séparément.

Le shader ne crée pas de relief physique : la surface de collision reste le maillage exact fourni à PhysX. Les détails de couleur et de normale n'entraînent donc ni enfoncement ni soulèvement d'une voiture.

## Preuves visuelles

- `host-material8-to25.png` : comparaison du chemin historique de BITUME (8) avec la nouvelle matière 25, sec, pluie et blanc hivernal.
- `coast-before-after.png` : ancienne/nouvelle recette 25, proche et distante, sec et pluie.
- `biomes-before-after.png` : blanc hivernal, sable et sol volcanique.
- `snow-wet-before-after.png` : blanc hivernal sous météo humide.
- `normals-before-after.png` : normales produites par la même exécution GLSL, avant éclairage.

Les PNG sont sans perte. Aucun de ces fichiers n'est utilisé par le jeu ou le moteur.

## Contrôles exécutés

`report.json` conserve les résultats détaillés, empreintes et paramètres. Les shaders de sommets, profondeur, ciel, SSR et composition sont byte-identiques à la référence. Les chemins des matières **8, 14, 21, 22, 23, 24, 26 et 27** produisent des images strictement identiques, à sec et sous la pluie : **16 comparaisons réussies**. La correction des stries de reflets reste donc dans ses sources déjà qualifiées.

La sonde compare aussi le rendu distant à une moyenne d'un rendu de résolution double. L'écart moyen dans la région de sol vaut **0,608/255**, avec un 95e centile de **3/255**. Pendant huit déplacements de caméra de **2 mm** chacun, le plus grand écart moyen vaut **0,570/255** en proche et **0,016/255** en distant. Aucun pixel distant ne saute de plus de 20/255 ; en proche, le maximum observé est **0,0075 %** des pixels. Ces contrôles bornent les cas exécutés et ne garantissent pas l'absence de scintillement sur tout pilote, toute vitesse ou tout écran.

Sous la pluie, le blanc hivernal varie de moins de **1,58/255** par canal en moyenne par rapport au blanc sec, et conserve une faible différence entre canaux.

Les **17 tests Node** de surfaces et d'ombres photo passent. Les empreintes de sources dans le test d'ombres ont été actualisées pour le changement voulu de la matière 25 ; les empreintes des appels GL et de leurs ressources sont inchangées. Les journaux sont conservés dans `contracts-node.log` et `fingerprints.json`.

## Coût mesuré et limites

Les rendus avant/après sont alternés après préchauffage. La mesure finale fixe **un worker llvmpipe**, à **768 × 512** : la médiane de l'image, de la soumission des uniformes et de l'attente passe de **23,19 à 26,55 ms**, soit **+14,5 %** dans cette sonde logicielle. Les passes avec le nombre de workers par défaut ont fluctué fortement sous charge ; leurs reçus restent dans `timings/` et ne servent pas à promettre un débit sur le matériel du joueur.

Le rapport conserve également `GL_TIME_ELAPSED` à titre de diagnostic. Sur ce pilote logiciel, ce compteur est très inférieur au temps total observé et ne doit pas être interprété comme le coût CPU total du shader ou une mesure matérielle autonome. Aucune conversion de ces chiffres en FPS de jeu n'est faite.

Cette qualification locale vérifie la recette et ses contrats. Le programme WGSL `world` a ensuite été régénéré et revalidé avec Naga 30.0.1 verrouillé ; son shader de sommets, ses dispositions d'uniformes et de textures restent inchangés, ainsi que tous les autres programmes ([wgsl.json](wgsl.json)). Le build versionné et la qualification ciblée EMPRISE sont consignés dans la [qualification de release 0.3.13](../physx-sols-0313/README.md). Aucun rendu de scène WebGPU native n'est annoncé.

## Reproduction

Python, NumPy, Pillow, Node et Mesa/EGL sont nécessaires. La référence peut être extraite du commit publié 0.3.12 :

```sh
mkdir -p work/soil-reference
git show a22b738fbe2aa2b36b659fca94527acc2ffcd635:src/ferro/renderer.js > work/soil-reference/renderer.js
python3 tests/ferro/renderer-soil-egl.py --baseline work/soil-reference/renderer.js --output work/soil-reference/result
node --test tests/ferro/renderer-surfaces.test.mjs tests/ferro/renderer-ombres-photo.test.mjs
```

Le programme fixe `LP_NUM_THREADS=1` s'il n'est pas déjà fourni. Il ne charge aucun média ni aucune texture pour les sondes.
