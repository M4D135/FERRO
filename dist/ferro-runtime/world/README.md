# FERRO World Library 0.4.0

Le contenu réutilisable vit dans le dépôt FERRO, séparément des 35 modules du moteur. La version 0.4.0 regroupe dix modules. La construction de chaque jeu sélectionne ceux dont il a besoin. Les jeux gardent leurs propres règles, leurs couleurs, la distribution des objets et la progression.

## Registre

`FERRO.library()` photographie les modules chargés au moment de l’appel. Sans moteur, utiliser `FerroWorld.library()`. Les modules portent le même numéro de version. Les clés doivent être uniques. Charger World et Surfaces avant Objects, Human avant Motions. L’index complet contient 140 clés. Une page qui embarque moins de modules voit seulement son propre contenu. Les repères du plan se trouvent dans la ressource Atlas.

```js
const lib = FERRO.library();
const plante = lib.generate('botany.agave', { seed: 37, height: .83, lod: 1 }, FRender);
const marche = lib.resolve('motion.walk');
const acteur = lib.get('motions').pose(marche.source.key, .25);
const camera = lib.get('camera').create({distance: 5.4, shoulder: 0});
```

Un modèle d’objet demande l’adaptateur FRender. Les générateurs de plantes peuvent retourner la géométrie seule. En production, enregistrer les variantes sélectionnées avant de créer les tampons graphiques. Conserver la graine et la variante lors du passage d’un niveau de détail à un autre.

## API

- `ferro-botany.js` regroupe 21 espèces, trois variantes, trois niveaux de détail et quatre saisons. `install` conserve le contrat de génération historique de BITUME. Les coordonnées sont en mètres.
- `ferro-camera.js` gère les deux vues, le zoom et la reprise de distance après un obstacle. Le jeu fournit ses sondes, sa cible et ses commandes.
- `ferro-motions.js` expose les 18 pistes CMU, leurs durées, les interpolations, les mélanges d’allure, les appuis de pivot, la nage et les phases de saut. `pose` et `skin` adaptent les canaux au mannequin d’aperçu. Le contrôle final du marin et ses contacts restent dans DESERT. Voir MOUVEMENTS.md pour la provenance et les crédits.
- `ferro-atlas.js` charge le plan de Marseille, ses 119 repères et les routines de construction du décor commun. Les jeux gardent leurs déplacements et les découpes propres à leurs rues. Données © [les contributeurs d’OpenStreetMap](https://www.openstreetmap.org/copyright), licence [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), tuiles OpenFreeMap, schéma OpenMapTiles.
- `ferro-world.js` expose `FerroWorld.materials`, 16 matières physiques identifiées par une clé stable `world.*`. Densité sèche en kg/m³, résistance de jeu en MPa, facteur de rétention, teinte linéaire et finition par défaut sont des paramètres de simulation.
- `ferro-surfaces.js` expose 60 recettes par nom. `FerroSurfaces.compare(FRender)` compare leurs paramètres. `resolve` conserve le support physique, résout l’identifiant local d’une finition et refuse un nom absent. Le moteur produit les textures au démarrage. Plusieurs finitions peuvent partager la même couche.
- `ferro-nature.js` génère huit modèles depuis cinq sources de BITUME. Les identifiants, les graines, les dimensions en mètres et les niveaux de détail sont indépendants du jeu. Les cylindres et boîtes de collision sont des approximations à placer par le jeu. Les végétaux souples et les oiseaux sont traversables. Les oiseaux acceptent les poses `pose`, `plane`, `vol` et `envol`. Leur teinte nécessite un choix explicite de matériau par l’hôte.

- `ferro-human.js` installe un visage paramétrique et un corps habillé facultatif (`{body:false}` pour le visage seul) dans un objet appartenant au jeu. `readClip` interpole les pistes en millimètres et milliradians sur une phase normalisée. `motion`, `deform` et les matrices d’os servent aux poses pondérées.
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

Modifier les générateurs dans `generators/` et conserver leur provenance dans `sources/origins.json`, `sources/human-origins.json` ou `sources/motion-origin.json`. Les adaptateurs se trouvent dans `sources/`. Les surfaces viennent directement de la palette de `src/ferro/renderer.js`. Les noms français et teintes d’aperçu restent dans `lab/labels.json`.

```sh
python3 tools/build-world.py
python3 tools/build.py
node --test world/*.test.cjs tests/ferro/*.test.mjs tests/recipes.test.cjs
python3 tools/verify-hosts.py --root "$PROJETS" --report "$RAPPORT"
python3 tools/build-world-lab.py --report "$RAPPORT"
```

Le laboratoire fonctionne hors ligne. Le rapport est facultatif. En son absence, le laboratoire évite de présenter des versions de jeux non vérifiées. Le catalogue général ne remplace pas la vérification d’une scène réelle par jeu.
