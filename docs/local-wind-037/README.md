# FERRO 0.3.7 — souffle local et coût des lots

Source de départ qualifiée : version 0.3.6, commit `7d7f1018db33632ae448e6fd6e0b4f6b6f8fe5d1`, arbre `6e3f68e82f06399facbd94afb9d31b130beb4028`. Le moteur a été modifié uniquement dans sa source canonique. Les hôtes sont installés et qualifiés séparément.

## Contrat public

```js
const sources = [{
  id: 'voiture-1',
  p: [0, .35, 0],          // mètres, coordonnées du monde
  velocity: [60, 0, 0],    // mètres/seconde, direction réelle du déplacement
  radius: 8,              // portée latérale en mètres
  wake: 30,               // longueur du sillage en mètres
  strength: 1
}];

const grass = {
  shape: 'ma-forme-procedurale',
  p: [0, .18, 6], s: [1, .36, 1], mat: 27,
  windResponsive: true
};

renderer.draw(camera, dynamicMeshes, { time: simulationSeconds, windSources: sources });
```

Les objets et les tableaux des sources peuvent être réutilisés et mis à jour en place. Une identité `id` stable et unique est recommandée ; sans `id`, l’identité de l’objet source sert de clé. La première occurrence d’un identifiant dans le tableau est retenue. `p` et `velocity` doivent contenir trois nombres finis. Le moteur ne modifie pas les sources fournies.

Le moteur examine au maximum les 32 premières sources. Il suit leur état dans 32 enregistrements fixes et sélectionne au maximum quatre sources pertinentes pour chaque caméra. Les limites sont `radius ∈ [0.25, 24]`, `wake ∈ [0, 48]` et `strength ∈ [0, 3]`. Les valeurs par défaut sont respectivement 5 mètres, `4 + 0.45 × vitesse` mètres (plafond 48), et 1. La pression augmente avec le carré de la vitesse horizontale puis se sature.

La montée emploie une constante de temps de 0,09 seconde ; le relâchement, 0,42 seconde. Supprimer une source ou mettre `strength: 0` la relâche progressivement. L’intégration a lieu une seule fois pour un même `fx.time`, indépendamment du nombre de vues. La sélection par caméra ne fait pas avancer cet état. Un retour en arrière du temps ou `setWorld` réinitialise les émetteurs. Une téléportation ne crée pas de segment de vent entre l’ancienne et la nouvelle position : le sillage reste attaché à la position courante et à la direction de vitesse.

La sélection emploie la proximité du corps et du sillage. La contribution du quatrième candidat s’atténue à l’approche du cinquième ; une priorité stable dérivée de l’identifiant départage les formations symétriques, avec un écart de classement limité à 8 %. Les tests incluent cinq émetteurs équidistants, une inversion de rang et des vues alternées au même instant.

## Instance, ancrage et coût GPU

`windResponsive: true` ajoute le bit 8 au champ de flags `iRotation.w`, sans élargir les instances de 64 octets. Les flags existants restent : overlay = 1, extérieur = 2, coordonnées de surface objet = 4. Les lots déjà empaquetés peuvent combiner directement ce bit avec leurs flags existants. Le nouveau bit est masqué lors du décodage des coordonnées de surface. Aucun matériau, arbre ou objet existant ne devient sensible sans cet opt-in.

Le pied du végétal doit être à `aPosition.y = -0.5`. Le déplacement utilise une pondération quadratique qui vaut exactement zéro au pied. Un souffle dirigé et une composante latérale agitent les pointes ; le sillage s’élargit progressivement. La somme des forces possède une saturation continue. Les sommets éloignés sont éliminés par des comparaisons de bornes avant les racines carrées, les transitions et le sinus du champ local.

Les tableaux GPU persistants contiennent quatre `vec4` position/rayon et quatre `vec4` direction/force/sillage, plus un compteur : 132 octets utiles, soit 144 octets après alignement dans les blocs WebGPU. Les instances végétales ne sont ni parcourues, ni copiées, ni renvoyées au GPU pour faire évoluer le souffle. Les blocs couleur et profondeur reçoivent les mêmes valeurs ; les shaders WGSL sont produits depuis le même GLSL canonique avec Naga 30.0.1.

Pour les hauteurs entre 0,25 et 2 mètres, la borne analytique du déplacement horizontal total, vent ambiant maximal compris, est inférieure à `1.385 × hauteur`. Les métadonnées des maillages opt-in ajoutent au moins `1.5 × hauteur` de marge ; les hauteurs hors de cette plage reçoivent aussi le complément du vent ambiant. Les producteurs de lots doivent garder une marge correspondante dans `rayon`. La végétation de BITUME conserve une marge additionnelle de 0,25 mètre.

## Optimisation des lots

Les passes couleur et soleil recalculaient chacune la distance, le choix de détail et les objets temporaires de bornes. WebGPU créait également un tableau via `centre.map` pour chaque lot et chaque passe. Une préparation par vue fournit maintenant des enregistrements permanents aux deux passes. Le choix reste fondé sur le champ de vision et la hauteur du viewport courants ; les vues séparées ne partagent pas une décision périmée.

Le banc optionnel exécute les véritables fonctions de parcours avant/après sur 512 lots et deux passes. Il retrouve exactement les mêmes 455 dessins, dans le même ordre et avec les mêmes niveaux de détail. Les calculs de distance passent de 1 024 à 512. Dans ce banc Node instrumenté, la médiane observée passe de 0,649 à 0,620 ms en WebGL2 et de 0,721 à 0,648 ms en WebGPU. Ces chiffres décrivent uniquement ce parcours CPU ; ils ne mesurent pas les FPS du jeu ni le temps GPU.

## Vérifications et preuves

| Vérification | Résultat | Preuve |
|---|---|---|
| Suite moteur complète après build | 148 contrôles, 147 réussis, 0 échec, 1 TODO physique historique | `node-tests.log` |
| Verrou de distribution | 34 modules identiques | `build.log`, `summary.json` |
| Build runtime et éditeur | Réussi, version 0.3.7 | `build.log` |
| Traduction GLSL → WGSL | `world` et `depth` régénérés ; 18 stages du manifeste validés par Naga | `shader-regenerate.log`, `wgsl-validation.json` |
| Exécution réelle du vertex GLSL | Racines ancrées ; couleur/profondeur identiques ; objets non opt-in invariants ; rejet des sources lointaines | `egl-transform-feedback.json` |
| Comparaison au défaut 0.3.6 | Positions bit à bit identiques sur neuf combinaisons de temps et de vent ambiant | `egl-transform-feedback.json` |
| Coût des lots | Ordre, choix de détail et nombre de dessins identiques ; distances divisées par deux | `lot-cost.json` |

Le test EGL utilise Mesa llvmpipe, un GPU logiciel. Pour un brin de 0,36 mètre, le cas de passage testé déplace la pointe de 11,73 cm. L’écart du sommet intermédiaire à `t = 0.53` par rapport au segment lointain vaut 2,92 cm, soit 0,455 pixel à 60 mètres, 1 080 pixels de haut et 60° de champ vertical. Ces valeurs sont des mesures de ce cas, pas une borne de toute pose possible.

Le stress de quatre sources à force 3, avec vent ambiant 2 et hauteur 2 mètres, atteint 2,562 mètres de déplacement au maximum parmi 80 phases testées. La marge correspondante vaut 3 mètres. La borne analytique documentée ci-dessus complète cet échantillonnage.

Chromium n’a pas acquis de contexte dans cet environnement (échec de création de socket avant DevTools). Cette livraison locale ne prétend donc ni qualifier le navigateur du jeu, ni exécuter les shaders sur un périphérique WebGPU, ni mesurer un gain de FPS matériel. La validation Naga, l’exécution GLSL EGL, les contrats des deux API et les contrôles CPU sont distingués dans les rapports. Le TODO physique est le glissement historique d’un cube après basculement et ne concerne pas ce lot.

## Reproduire

```sh
python3 tools/webgpu-shaders.py --only world,depth
python3 tools/build.py
node --test tests/ferro/*.test.mjs tests/recipes.test.cjs
python3 tests/ferro/renderer-local-wind-egl.py --output /tmp/ferro-wind-egl.json
node tests/ferro/renderer-lot-cost.mjs BASELINE_RENDERER_JS BASELINE_WEBGPU_JS /tmp/ferro-lot-cost.json
```

Pour comparer les sommets à la version qualifiée précédente, ajouter `--baseline BASELINE_RENDERER_JS` au test EGL. Le compilateur Naga est un outil de développement local, absent des bundles du jeu ; les builds de distribution emploient les shaders déjà générés et ne nécessitent pas Rust ni le réseau.
