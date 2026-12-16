# FERRO World Library 0.3.0

Le contenu réutilisable vit dans le dépôt FERRO, séparément des 35 modules du moteur. La version 0.3.0 regroupe six modules. La construction de chaque jeu sélectionne ceux dont il a besoin. Les jeux gardent leurs propres règles, leurs couleurs, la distribution des objets et la progression.

## API

- `ferro-world.js` expose `FerroWorld.materials`, 16 matières physiques identifiées par une clé stable `world.*`. Densité sèche en kg/m³, résistance de jeu en MPa, facteur de rétention, teinte linéaire et finition par défaut sont des paramètres de simulation.
- `ferro-surfaces.js` expose 60 recettes par nom. `FerroSurfaces.compare(FRender)` compare leurs paramètres. `resolve` conserve le support physique, résout l’identifiant local d’une finition et refuse un nom absent. Le moteur produit les textures au démarrage. Plusieurs finitions peuvent partager la même couche.
- `ferro-nature.js` génère huit modèles depuis cinq sources de BITUME. Les identifiants, les graines, les dimensions en mètres et les niveaux de détail sont indépendants du jeu. Les cylindres et boîtes de collision sont des approximations à placer par le jeu. Les végétaux souples et les oiseaux sont traversables. Les oiseaux acceptent les poses `pose`, `plane`, `vol` et `envol`. Leur teinte nécessite un choix explicite de matériau par l’hôte.

- `ferro-human.js` installe un visage paramétrique et un corps habillé facultatif (`{body:false}` pour le visage seul) dans un objet appartenant au jeu. `readClip` interpole les pistes en millimètres et milliradians sur une phase normalisée. `motion`, `deform` et les matrices d’os servent aux poses pondérées. Les pistes de capture du marin restent dans DESERT.
- `ferro-objects.js` crée caisse, tonneau, banc et ponton. La base du modèle est centrée au point choisi. Les dimensions sont en mètres, le lacet en radians et la graine en entier non signé de 32 bits. Les niveaux 0 et 1 partagent l’emprise. L’hôte choisit l’usage de la boîte de collision.
- `ferro-sound.js` produit huit contacts mono déterministes sans démarrer le son. `createPlayer` utilise le contexte et la destination fournis par le jeu, avec 24 tampons au maximum par lecteur. Les pas de `FAudio` passent par le bus d’effets et conservent le réglage de volume, les limites de voix et la spatialisation. Sans type de contact explicite, ils conservent le son historique.

```js
const acteur = FerroHuman.install({});
const pose = FerroHuman.motion({ phase: Math.PI / 3, walk: 1 });
const sommets = FerroHuman.deform(acteur.bodyData, pose);
const caisse = FerroObjects.generate('object.crate', { seed: 37, lod: 1 });
const pcm = FerroSound.sample('wood', { wet: .8, speed: 4, rate: 48000 });
```

```js
const bois = FerroSurfaces.resolve(FerroWorld.materials.wood, FRender.materials, {
  finish: 'greyDeckWood', water: 0.7
});
const arbre = FerroNature.generate('nature.cocotier', { seed: 1704, lod: 1 });
const planter = FerroNature.register(arbre, FRender, FGeometry);
const objets = planter([12, 0, -4]);
```

Enregistrer les formes avant de créer le rendu. Le jeu transmet ensuite les maillages et l’humidité selon son système météo. La finition et le taux d’humidité de l’aperçu ne modifient pas les propriétés physiques de base. La sélection d’une finition remplace la précédente. Le mélange de peinture, de salissures et d’usure par masques reste à développer.

## Construction et terrain

- `moduleAt` produit le volume de collision en mètres et les maillages proche et lointain pour un module de chantier. Le constructeur de maillage et la palette sont fournis par l’hôte.
- `field` indexe les retraits de matière par cellule de 1 m et fusionne les intervalles en hauteur. Les coordonnées restent entre −4 095 m et +4 095 m. `query` et `sample` distinguent le sol et le plafond propres à chaque étage.
- `excavate` adapte les nappes carrées de 80 m à pas de 1 ou 4 m. Les 13 valeurs par sommet et les triangles sont au format du rendu FERRO. Les murs non exposés sont retirés.

## Maintenance

Modifier les générateurs dans `generators/` et conserver leur provenance dans `sources/origins.json` ou `sources/human-origins.json`. Les adaptateurs se trouvent dans `sources/`. Les surfaces viennent directement de la palette de `src/ferro/renderer.js`. Les noms français et teintes d’aperçu restent dans `lab/labels.json`.

```sh
python3 tools/build-world.py
python3 tools/build.py
node --test world/*.test.cjs tests/ferro/*.test.mjs tests/recipes.test.cjs
python3 tools/verify-hosts.py --root "$PROJETS" --report "$RAPPORT"
python3 tools/build-world-lab.py --report "$RAPPORT"
```

Le laboratoire fonctionne hors ligne. Le rapport est facultatif. En son absence, le laboratoire évite de présenter des versions de jeux non vérifiées. Le catalogue général ne remplace pas la vérification d’une scène réelle par jeu.
