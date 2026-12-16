# FERRO — moteur procédural de référence

Décision de David, 16 novembre 2026 : moteur commun prioritaire, EMPRISE pilote, éditeur secondaire. Aucun plafond de taille des sources, du moteur ou des builds. La taille est mesurée ; elle ne décide pas des fonctionnalités.

La source de référence est `src/ferro` du dépôt [M4D135/FERRO](https://github.com/M4D135/FERRO). Elle a été extraite du pilote EMPRISE sans changer les 32 modules qualifiés. Les 35 modules sont distribués à EMPRISE, METAL, BITUME, DESERT et Point de rupture. Chaque hôte garde la version de son verrou jusqu’à sa prochaine qualification. Chaque jeu possède `FERRO.lock.json` ; son build vérifie les SHA256 et refuse une copie divergente. Les réglages, règles et styles propres au jeu restent dans des adaptateurs.

## Livraison 0.3.97 · World 0.4.0

Les branches locales `codex/ferro-unifie-20261215` associent le moteur et la bibliothèque de contenu aux cinq jeux. Elles gardent les variantes de rendu, le comportement et les règles de chaque projet. Le paquet installe tous les modules. Chaque page autonome embarque sa sélection.

| Étape | Source canonique | Vérification |
|---|---|---|
| Moteur | `src/ferro/` | 35 empreintes dans `FERRO.lock.json` |
| Contenu | `world/` | 10 empreintes dans `WORLD.lock.json` |
| Jeu | Adaptateurs propres à chaque dépôt | `tools/verify-hosts.py` compare les copies à la référence et inspecte la page reconstruite. |

La palette nommée comprend 60 recettes. Les 42 entrées WebGPU partagent 40 couches cuites, en plus des 6 couches de terrain. Les 18 recettes analytiques complètent la palette. Le profil de textures de BITUME traduit la clé enregistrée du granulat vers la commande 46. Elle agit sur la lecture de la couche 4 indépendamment de la litière 43, de l’argile 44 et du sable 45.

### Modules de contenu embarqués

Tous les jeux chargent World et Surfaces. Le contrôle lit les octets des pages autonomes après compilation.

| Jeu | Autres modules | Usage |
|---|---|---|
| DESERT | Nature, Human, Objects, Sound, Botany, Camera, Motions | Escales, collection de roseaux, pilote de caméra, visage et 18 prises du marin, caisse de l’établi, pas selon le sol et l’eau |
| BITUME | Nature, Human, Objects, Botany | Arbres de la route, pilote et pontons |
| EMPRISE | Human, Objects, Sound, Atlas | Vieux-Port, personnages et marche, caisses, contacts au sol |
| METAL | Sound, Camera, Objects | Pas, recul de caméra, renforts des caisses |
| Point de rupture | Objects, Atlas | Vieux-Port, bancs et caisses |

Le catalogue hors ligne propose l’inspection des modèles et des matières, les saisons et niveaux de détail des plantes, la lecture des 18 mouvements sur le mannequin, le plan du Vieux-Port et la synthèse des bruits de pas. La rubrique Architecture indique les modules effectivement trouvés dans chaque page.

### Collection des cinq jeux

Depuis le dépôt FERRO, réunir les cinq dépôts propres sous un répertoire commun et enregistrer les pages reconstruites dans leurs commits respectifs. Le chemin de Point de rupture est `point-de-rupture/Jeu`.

```sh
python3 tools/build-collection.py --root "$PROJETS" --output "$SORTIE/FERRO-0.3.97" --rebuild --shared
```

Le dossier contient les HTML autonomes. Dans le ZIP produit avec `--shared`, chaque module utilisé au moins deux fois est stocké une seule fois dans `commun/` sous son empreinte SHA-256. Le lanceur décompresse en mémoire les seuls fichiers requis et recompose la page d’origine avant son exécution. Cette opération conserve les scripts destinés aux workers. Le constructeur reconstitue et contrôle chaque page. Le navigateur vérifie aussi son empreinte si Web Crypto est disponible. La décompression nécessite DecompressionStream et ajoute du travail au démarrage.

Dans l’archive extraite, `SHA256SUMS` couvre les lanceurs, la documentation et les blocs communs. Les empreintes de `verification.json` portent sur les HTML reconstitués. Le détail des fichiers partagés est dans `mutualisation.json`. La commande `node tests/collection.cjs DOSSIER_EXTRAIT` vérifie les démarrages hors ligne avec Playwright et Chrome. Sans `--shared`, l’archive contient les mêmes HTML autonomes que le dossier.

## Apports réunis

| Origine | Fonctions communes |
|---|---|
| DESERT | Matières de proximité, peau, milieux tropicaux, profils extérieurs, modules de chantier et galeries |
| EMPRISE | Rendu WebGPU et WebGL2, PBR généré, mer procédurale, SSR, grands mondes, lots de décor, mises à jour locales de destruction, fragmentation bornée, humanoïdes et démarche pilotée par la distance |
| METAL | Géométrie de collision, capsules continues, joints, réveil local, requêtes physiques, ciels avancés, captures de reflets locaux, composition, résolution native, mesure GPU, cache temporel de visibilité, audio spatial et musique synthétisée, boucle fixe, ordonnanceur, tâches en arrière-plan, réseau tactique procédural et outils de démo/rejeu |
| BITUME | Indexation des primitives sans changer leurs triangles, surfaces et décors par lots, carrosseries procédurales, noyau de conduite, météo humide persistante, matériaux et éclairage du cockpit |
| Point de rupture | Navigation par champs, foule GPU, interpolation des états, sélection et niveaux de détail, brouillard de guerre, lots et éclairage des grandes foules |

La géométrie, les surfaces, les sons et les instruments sont calculés. Les recettes, partitions, paramètres, règles et données cartographiques du jeu sont des données d'auteur ; les captures de validation ne sont pas des assets chargés par le jeu. Aucun modèle, image, police ou son externe n'est nécessaire au runtime du moteur.

## Contenu partagé

Charger `src/world/ferro-world.js` pour accéder aux 16 matières physiques et `src/world/ferro-surfaces.js` pour associer un support à une finition locale. Charger ensuite les modules choisis selon le profil, en plaçant Human avant Motions. Après le chargement, `FERRO.library()` renvoie un index des ressources présentes. La documentation du contenu est dans `world/README.md` et les sources des captures sont recensées dans `docs/MOUVEMENTS.md`. Le moteur accepte la palette fournie par le jeu. Les fichiers installés sont remplacés à la synchronisation, les adaptateurs de jeu restent séparés.

## Distribution

- `ferro-runtime.js` : noyau et API `FERRO`.
- `ferro-render-extras.js` : ciel avancé, reflets locaux, surface native et profilage.
- `ferro-music.js` : musique synthétisée et transitions.
- `ferro-simulation.js` : passages, réseau tactique, boucle fixe, ordonnanceur, tâches et démo/rejeu.
- `modules/` : fichiers séparés pour composer le build de chaque jeu.
- `manifest.json` : version, origines et empreinte de chaque fichier.
- `tools/install-ferro.py` et `tools/check-ferro-lock.py` : installation et contrôle des copies.

Les modules optionnels sont disponibles dans les cinq dépôts. Les jeux sélectionnent les modules qu’ils utilisent. L'absence de plafond de fichier n'impose pas de charger des systèmes inutilisés.

Depuis le dépôt de référence, ou depuis l'archive décompressée :

```sh
python3 tools/install-ferro.py desert /chemin/vers/DESERT
python3 tools/install-ferro.py emprise /chemin/vers/EMPRISE
python3 tools/install-ferro.py metal /chemin/vers/METAL
python3 tools/install-ferro.py bitume /chemin/vers/bitume
python3 tools/install-ferro.py point-de-rupture /chemin/vers/point-de-rupture/Jeu
python3 tools/check-ferro-lock.py /chemin/vers/le/jeu
python3 tools/check-world-lock.py /chemin/vers/le/jeu
# Après reconstruction de la page
python3 tools/verify-hosts.py --desert /chemin/vers/DESERT
```

Pour corriger le moteur : modifier la référence, qualifier le pilote, changer la version, reconstruire le paquet, réinstaller les modules et qualifier les jeux concernés. Une modification propre à un jeu passe par son adaptateur, pas par une copie locale du moteur.

La version 0.3.1 ajoute l’option `preferWebGL2OnSafari`, opt-in pour le choix automatique. Les scènes `revisionedMeshes` évitent les copies de contrôle réservées aux mutations implicites. `setWorld([])` libère les références à l’ancien monde sans supprimer les programmes compilés.

## Éclairage transitoire stable

Depuis 0.3.2, une source transitoire peut définir `selectionPower` comme puissance nominale de sélection. Sa puissance instantanée `power` reste celle du rendu, y compris zéro : un gyrophare ne remplace plus périodiquement un lampadaire voisin. Le budget de lampes et les shaders restent identiques. Sans cette propriété, la sélection historique est inchangée. Le helper est partagé par WebGL2 et WebGPU ; `tests/ferro/renderer-lights.test.mjs` couvre les phases, limites et compatibilité.

## PhysX embarqué et collisions continues

Depuis 0.3.3, `physx-runtime.js` embarque PhysX 5.12.0 en WebAssembly (bindings physx-js-webidl 2.9.1). Le JavaScript, le WASM et les licences sont intégrés au build : aucune requête réseau ni installation n'est nécessaire au démarrage. Il s'agit d'une bibliothèque de calcul ; les objets, matériaux et sons restent entièrement procéduraux. `third_party/physx/vendor-lock.json` verrouille les sources amont et leurs SHA256. `tools/build-physx-runtime.py` vérifie ces empreintes avant génération.

```js
await FERRO.initPhysics(); // attendre avant de lancer le jeu
const physics = FERRO.createRigidWorld({fixedStep: 1 / 60});
physics.setStatics([{center: [0, -0.5, 0], half: [10, 0.5, 10]}]);
const body = physics.addBox([0, 3, 0], [0.5, 0.5, 0.5], {mass: 2, ccd: true});
physics.step(1 / 60);
const pose = physics.readPose(body); // x, y, z, quaternion x, y, z, w
physics.dispose(); // libère scène, corps, formes et dispatcher
```

Le module `FPhysX` fournit boîtes, sphères, capsules verticales, corps statiques/dynamiques/cinématiques, impulsions, vitesses, filtres de groupes, pas fixe, CCD et requêtes de balayage. Les positions et demi-dimensions sont des tableaux de trois nombres. Les capsules reçoivent un rayon et une hauteur totale. Les cibles cinématiques utilisent le même tableau de pose à sept nombres. `setStatics` accepte aussi les AABB `minX/maxX/minY/maxY/minZ/maxZ`. Une impulsion ou vitesse n'agit que sur un corps dynamique.

`FPhysicsGeometry.clampBox(from, to, half, boxes, options, out)` arrête une boîte avant le premier obstacle. Il conserve un éventuel axe de rail (`axis: 0, 1 ou 2`), répare les chevauchements initiaux et renvoie position, normale et fraction parcourue. Après initialisation, ses candidats de collision sont balayés par le vrai PhysX ; une borne analytique conserve la marge de séparation. METAL utilise ce chemin pour ses pièges et le vol du léger. Rendu et collision partagent la position corrigée du piège.

EMPRISE, BITUME, METAL et Point de rupture embarquent ce SDK. DESERT conserve son contrôleur et ses collisions propres. Les simulations historiques `FPhysics` et les sauvegardes restent compatibles : cette livraison ne remplace pas automatiquement tous les corps existants par des corps PhysX. Le nouveau solveur est accessible par `createRigidWorld`; une migration complète d'un jeu doit qualifier ses sauvegardes et règles. PhysX fonctionne ici sur CPU, sans CUDA, et ne garantit pas des replays identiques bit à bit entre machines.

`FMotion.update` accepte `signals.flying` pour supprimer démarche, respiration et rebond d'atterrissage tout en gardant recul des armes et réactions aux impacts.

## API et profils

`FERRO.capabilities()` indique les modules chargés. `FERRO.require(name)` échoue explicitement si le module demandé n'est pas chargé. `FERRO.createRenderer`, `createPhysics`, `createAudio` et `compileRecipe` constituent les points d'entrée usuels. Les anciens noms `FRender`, `FPhysics`, etc. restent utilisables pour les jeux existants.

`FERRO.createPhysics()` active les profils géométrique et borné. Les appels historiques `FPhysics.create()` et les anciennes sauvegardes gardent leur comportement ; une migration de solveur nécessite une validation propre au jeu. La destruction expose les splices ordonnés d'EMPRISE et les deltas multi-lecteurs de METAL. `fragmentation:'source'` préserve les débris historiques de METAL ; le profil par défaut produit les fragments bornés d'EMPRISE.

La foule reçoit son style, ses shaders et ses règles. Point de rupture conserve ses figurines et animations ; EMPRISE conserve ses humanoïdes. Les maillages sont normalisés en indices 32 bits avant l'envoi au GPU. Le noyau de conduite reçoit les paramètres de la voiture ; la course, le trafic et les règles de collision restent dans les jeux.

| Fonction | WebGL2 | WebGPU |
|---|---|---|
| Géométrie procédurale, PBR, mer, ombres, lots, SSR | Oui | Oui |
| Foule générique et profil EMPRISE | Oui | Oui |
| Profil de foule personnalisé | Shaders GLSL injectés | Programmes WGSL correspondants requis |
| Résolution native FSurface et budget de pixels | Oui | Oui avec FRenderWebGPU.create |
| Ciel avancé FSky, captures locales et profilage METAL | Oui | Profil non porté |
| Ombres photo de véhicule, PCSS et carte lointaine | Oui | Oui |

La sélection automatique choisit WebGL2 lorsqu'un profil exige ces fonctions avancées. La perte de périphérique WebGPU réinstalle WebGL2 en conservant la session et les commandes. Le repli Canvas2D de METAL reste disponible. Cette version ne prétend pas offrir des fonctions absentes d'un backend.

### Hôte exclusivement WebGPU depuis 0.3.28

Charger `render-shared.js`, `webgpu-shaders.js` et `webgpu-renderer.js`. Le premier module fournit `FRender.forme`, `FRender.mesh`, les matériaux et les données de visibilité consommées par le moteur. Il se régénère hors ligne avec `python3 tools/build-render-shared.py`. Ajouter `surface.js` pour le calcul de résolution native, puis appeler `await FRenderWebGPU.create(canvas, options)`.

Pour un rétroviseur, passer `{sharedGpu: principal.gpu}` au second moteur. Chaque moteur possède ses tampons, son atlas et ses cibles. Détruire les vues puis le moteur propriétaire. `moteur.createPresentation(canvasDestination)` renvoie une surface qui copie la texture courante avec `present()` et se libère avec `dispose()`. En WebGPU, `surface.draw(camera, objets, effets)` compose directement dans la destination avec les mêmes dimensions et le même traitement couleur.

L’option `cameraRelativeOverlay` conserve la précision des pièces proches sur les longs parcours. Avec `ombresPhoto`, le moteur consomme `fx.contacts`, `fx.ombreProche` et `fx.penombre`. `precalculerOmbre(demande)` dessine les silhouettes statiques dans une carte de profondeur. Le reçu indique la résolution, les octets et les instances dessinées. Le soleil, la géométrie des lots et la préparation de session déterminent sa validité.

## Atelier

L'atelier 0.1 utilise le moteur 0.3.5 : objets, transformations, matériaux, répétitions, annuler/rétablir, visite libre, recettes JSON et export JavaScript déterministe. Sa cible de publication est `https://ferro.estrasse.fr/`, avec le paquet du moteur ; le déploiement du site est distinct de la livraison des sources. Le moteur constitue la référence commune des quatre jeux.

## Qualification et limites connues

Les preuves initiales sont conservées dans `docs/ferro-reference/`. Les contrôles de 0.3.1 sont dans `docs/performance-031/` ; ceux du correctif d’éclairage 0.3.2 dans `docs/lighting-032/`, avec ses limites et ses captures. Les essais natifs ont été faits sur le Mac ; ils ne représentent pas une mesure universelle de performances ni une validation de tous les appareils.

Un test physique historique reste marqué TODO : un cube incliné glisse après son basculement au-delà du seuil de déplacement attendu. Il est conservé et signalé ; ce comportement du solveur n'est pas présenté comme corrigé. Les tests de fonctionnement et de compatibilité exigés pour la propagation doivent passer sans échec hors de ce TODO explicite.

La qualification 0.3.3 inclut le vrai WASM sans `fetch` ni `XMLHttpRequest`, deux scènes indépendantes, impulsions et gravité, un projectile à 600 unités/s face à un mur de 0,02 unité, capsules verticales, filtres, cibles cinématiques et libération répétée des scènes. Les tests de METAL couvrent les rails des pièges, anciennes sauvegardes, 18 passages de campagne, vol/hover, absence de pas, commandes clavier/manette/tactiles et reprise en plein vol. Les preuves de livraison sont dans `docs/physics-033/`.

## Surfaces et détail projeté 0.3.4

Quatre recettes opt-in ajoutent asphalte réparé, béton patiné, roche stratifiée et peinture usée (`FRender.materials`, IDs 21 à 24). Les anciens IDs conservent leur chemin de rendu. Le masque humide règle ensemble la couleur, la rugosité et le relief de surface ; les zones abritées restent sèches. Les détails fins sont filtrés selon leur empreinte écran.

Les lots peuvent fournir `lodReferenceFov` et `lodReferenceHeight` avec leur distance `bascule` : le seuil de détail dépend alors du champ et de la hauteur de chaque caméra. Sans ces champs, le comportement historique est conservé. Les silhouettes doivent rester communes aux deux niveaux : cette API ne réalise pas de fondu géométrique.

Sources, procédure de validation, captures et limites : [procedural-034/README.md](procedural-034/README.md). Les recettes et les deux formes de végétation de BITUME sont des implémentations originales ; aucun fichier de cat-garden n’est incorporé.

## Surfaces naturelles 0.3.5

| API `FRender.materials` | ID | Famille historique | Usage |
|---|---|---|---|
| `organicSoil` | 25 | 8 | Sol végétal : humus, couverture verte, mottes et inclusions minérales filtrées |
| `fibrousBark` | 26 | 10 | Tronc : fibres dans le repère de l'objet, creux et variation au pied |
| `botanicalFoliage` | 27 | 11 | Feuilles : pigments, nervures filtrées, transmission solaire, vent ancré |

La teinte de chaque instance définit la palette du biome. Les recettes naturelles restent diélectriques sous la pluie : le sol et l'écorce gardent une forte rugosité, les feuilles deviennent satinées. Une surface `outdoor: false` ne reçoit pas l'humidité extérieure ni la transmission solaire. Les nervures et inclusions s'intègrent progressivement vers leur moyenne en devenant plus petites qu'un pixel.

Les instances utilisent le même format de 16 valeurs et le même lot par primitive. Le vent de l'ID 27 est inclus dans le vertex shader commun aux passes couleur/profondeur, puis compilé vers WebGPU. Son déplacement vaut zéro au pied et lorsque le vent est nul ; il combine flexion lente et vibration réduite des pointes. Le repli Canvas conserve la famille/couleur des nouveaux IDs, sans prétendre reproduire leurs shaders.

La météo est résolue avant toute passe de profondeur. Le soleil, les lampes, la torche et la couleur reçoivent le même vent de l'image courante, y compris sous la pluie ou lorsque plusieurs vues se succèdent. Les backends WebGL2 et WebGPU partagent ce contrat ; les tests de soumission des uniformes ne remplacent pas une vérification visuelle sur pilote.

Les IDs 21 à 27 sont acceptés par `FRecipes` et proposés par l'atelier. Ce lot réimplémente des techniques générales de rendu de végétation ; aucun source, modèle, texture ou son de Cat Garden n'est incorporé. Détails et qualification : [botanical-035/README.md](botanical-035/README.md).

## Prairies et soumission 0.3.9

Une instance `windResponsive: true` anime ses végétaux courts autour de racines locales `y = −0.5`. `fx.windStrength` règle le vent naturel ; `fx.windSources` décrit les émetteurs locaux. `groundCover: true` sur les instances et le lot active le contrat de densité : chaque brin reste entièrement dans une cellule locale de la grille 32 × 32, et le maillage lointain conserve les rangs `(cell.x * 13 + cell.y * 7) % 8` inférieurs au nombre retenu. `groundShear` fournit le cisaillement en mètres. `fx.groundCover = { density: [début, fin, fraction], distance: [début, fin] }` pilote des fondus de couverture, adaptés au FOV et à la hauteur de la vue, identiques en couleur et en ombre.

La version 0.3.9 prépare des sous-indices statiques et omet les rangs entièrement invisibles avant le vertex shader. Elle conserve exactement les niveaux proche/loin et la géométrie visible. Les commandes réutilisées sont partagées entre les passes d’une vue, sans allocation par brin ni nouvelle copie d’instances à chaque image. Une forme mutable ou un contrat non reconnu utilise le chemin antérieur. Le shader WebGL2 et sa génération WGSL restent identiques à 0.3.8. Canvas reste inchangé.

Le nombre de triangles soumis et la mémoire d’indices sont observables dans `stats`; une réduction de ces compteurs n’est pas une mesure de fréquence d’images sur le matériel du joueur. Les requêtes GPU existantes restent facultatives et asynchrones.

## Préchauffage et cibles retenues 0.3.10

`renderer.prewarm(camera, dynamic, fx, options)` rend une promesse. Il trace, sous un ciseau d’un pixel, chaque variante d’image d’un niveau : par défaut le produit MSAA × halo × ombres × reflets, borné aux capacités ouvertes à la création et à la qualité courante, sinon `options.variants`. Chaque nappe et chaque lot proche et lointain sont tracés sans test de champ, sous-ensembles des prairies compris, en couleur et dans l’ombre du soleil. `options.allShapes` ajoute une instance de chaque forme enregistrée ; `options.reserve = { dynamic, overlay, effects }` réserve des instances dans les flux de chaque image. L’attente pose une barrière interrogée à chaque `requestAnimationFrame` (minuterie si la page est cachée) et appelle `gl.finish()` après `options.timeoutMs` (4 000 par défaut). Le rapport rendu : `{ variants, draws, drawCalls, triangles, lots, nappes, subsets, creations, bytes, keys, ms, submitMs, waitMs, fallback }`, avec `fallback` à `false`, `'timeout'`, `'failed'`, `'unsupported'`, `'lost'` ou `'busy'`. L’état GL, les caches de vue et d’ombre et les statistiques sont rendus tels quels. Le gouverneur, le vent local, le chronomètre GPU et les captures de `FSceneReflections` n’avancent pas. Appeler `prewarm` après le dernier `resize` du niveau et juste avant une image du jeu : sinon le navigateur peut présenter une image vide.

`retain(valeur)` suspend (`true`) ou rétablit (`false`) la libération des cibles optionnelles après 120 rendus sans usage ; sans argument, il rend l’état. `prewarm` retient. Une taille ou une qualité nouvelle libère toujours les cibles. La mémoire tenue figure dans `rapport.bytes`. `stats.creations` cumule les objets GL et les agrandissements de flux créés pendant `draw`, remis à zéro par `resetStats()` et `prewarm`. Un lot `ombre: false` est exclu de la passe d’ombre du soleil. Un index spatial vide ne calcule ni clé ni tableau.

La compilation des programmes est groupée : tous les liens partent avant la lecture du premier statut, et un source de sommets identique n’est compilé qu’une fois. Les flux d’instances de chaque image gardent une capacité doublée au besoin, orphelinée puis remplie par `bufferSubData`. WebGPU offre les mêmes signatures : ses pipelines sont compilés à la création, ses cibles ne sont jamais libérées à l’inactivité, et son attente utilise `queue.onSubmittedWorkDone()` sans équivalent de `finish`. Canvas répond immédiatement. Les shaders, l’image et la simulation sont inchangés tant que l’hôte n’appelle pas ces fonctions. Contrat, comptages dans BITUME et limites : [prewarm-0310/README.md](prewarm-0310/README.md).

## Ombres photo 0.3.11

L’option de création `ombresPhoto: true` (ou `ombresPhoto: { tuile: 512 }`) ajoute quatre effets d’ombre, tous pilotés image par image par `fx` et coupés par uniforme. `fx.contacts = { nombre, boites, ambiance, soleil, exposant, marge }` : occlusion analytique de six voitures au plus (24 nombres par voiture : caisse et quatre roues en ellipsoïdes), qui retire une part de l’ambiance, du reflet d’environnement et du soleil autour d’elles. `renderer.precalculerOmbre({ taille, marge, dessous })`, appelé au chargement après `setLots`, trace une fois la profondeur de tous les lots qui projettent (version lointaine, au repos) sur une emprise calculée dans le repère du soleil ; `{ centre, etendue, taille, hauteur }` l’impose, `null` la libère. Cette carte prolonge les ombres hors du carré du soleil, fondue avec lui sur sa bande de bord ; `fx.ombreLoin: false` la coupe. Elle vaut pour les mêmes lots et la même direction du soleil, et n’est jamais recalculée en course. `fx.ombreProche = { centre, etendue, debut, fin, axe }` trace les objets `[debut, fin)` de la liste dynamique (la voiture filmée) et l’habitacle dans une tuile D16 de 1 024² (ou 512²) et 7 m de côté, par les faces arrière, grille liée à `axe`, au lieu de l’atlas du soleil. `fx.penombre: 'meteo'` éclaircit les ombres sous un ciel couvert ; `'pcss'` (ou `{ mode: 'pcss', k, rayonMax }`) élargit en plus la pénombre selon la distance au bloqueur, sans bruit, dans l’atlas plein, sur une grille accrochée au monde ; quand le carré du soleil avance, elle bouge encore un peu l’image (BITUME la laisse coupée). `stats.ombresPhoto` dit ce que l’image a utilisé.

Sans l’option, les sources des shaders, la suite des appels GL et donc l’image sont celles de 0.3.10, nouveaux champs de `fx` compris (empreintes SHA-256 dans `tests/ferro/renderer-ombres-photo.test.mjs`). Avec elle, tout est créé à `create` et à la restauration du contexte : `draw` ne crée rien. WebGPU et Canvas ignorent les champs et rendent `null` pour `precalculerOmbre`. Contrat détaillé, coûts mesurés dans BITUME et limites : [ombres-0311/README.md](ombres-0311/README.md).

## Corps de véhicules et sols 0.3.13

`FPhysX.createWorld` étend les scènes PhysX natives avec maillages triangulés statiques, primitives orientées, corps composés de boîtes/sphères/enveloppes convexes, centre de masse et inertie explicites, efforts en N/Nm et contacts avec impulsions. Les requêtes de suspension peuvent filtrer les seuls statiques du groupe sol ; `faceIndex` renvoie le triangle source même après réordonnancement du cooking. `setShapePose` déplace un collider local sans replacer le corps. Les poses et vitesses normales restent celles intégrées par PhysX. Les anciennes méthodes sont conservées ; les réglages et dimensions de véhicules appartiennent aux hôtes. Contrat et tests WASM réels : [physx-vehicles/API.md](physx-vehicles/API.md).

La recette de sol opt-in `organicSoil` (25) calcule un grain rugueux, des cavités fines et des brins irréguliers dans le shader, sans image, nouvelle texture ou géométrie. Elle préserve le pigment du biome et les teintes blanches de neige, filtre les détails sous-pixel et laisse inchangés les autres IDs. Les surfaces de collision ne sont pas déplacées. Le WGSL du monde est régénéré à partir du GLSL canonique. Les sources SSR, composition, ciel, sommets et profondeur restent celles de 0.3.12 ; les séquences d'appels GL restent celles déjà qualifiées. Comparatifs EGL synthétiques, coût logiciel et limites : [sols-proceduraux/README.md](sols-proceduraux/README.md).

## Cycle de vie PhysX 0.3.14

Les wrappers WebIDL sont retirés de leurs caches après libération native et les vues empruntées sont suivies par monde. Une vue commune reste en cache tant qu’un monde vivant l’utilise ; le dernier propriétaire retire uniquement sa référence JavaScript. Ce nettoyage n’appelle pas de destructeur natif sur les vues empruntées. Les shaders et recettes de la 0.3.13 publiée restent identiques. Voir `docs/physx-webidl-0314/` pour la provenance et les contrôles.

## Matières fines opt-in 0.3.15

`FRender.materials.fineLeather` (28, famille 7) et `wovenFabric` (29, famille 18) ajoutent un relief
de pores et de fils aux objets. Les fréquences sont exprimées en mètres locaux, orientées et déformées
pour éviter les taches carrées répétées ; une graine stable issue de la teinte différencie les surfaces.
Translation et rotation de l'objet emportent le grain. `fwidth` atténue couleur, rugosité et relief avant
que le détail devienne sous-pixel. Le microrelief affecte seulement les normales, sans changer les sommets,
les silhouettes ou les collisions. Les deux recettes restent diélectriques.

L'hôte choisit les recettes par le champ `mat` habituel, sans nouvelle texture, passe ni mise en page des
instances. Les IDs 0 à 27 sont conservés. WebGL2 utilise le GLSL canonique ; le fragment monde WebGPU est
généré et validé par Naga. Le repli Canvas conserve la teinte sur une surface mate sans microrelief.
Un hôte compatible avec un ancien moteur peut employer les IDs 7 et 18 quand ces noms sont absents.
Qualification, coût de la sonde logicielle et limites : `docs/upholstery-0315/README.md`.

## Teinte continue des nappes de terrain

Depuis la version 0.3.17, une nappe opaque passée à `setNappes` peut définir `vertexTint: "smooth"`. Le moteur interpole alors les trois canaux de teinte des sommets en perspective, sur WebGL2 et WebGPU. Le format reste de treize flottants par sommet. Le matériau et ses paramètres continuent à provenir de son canal existant. Une nappe sans option conserve la teinte uniforme de chaque triangle. La propriété peut varier entre nappes d’un même appel.

La mire de `tests/ferro/renderer-terrain-tint.py` compare le rendu WebGL2 avec une version de référence et inverse la diagonale d’un quad pour vérifier l’interpolation.

## Indexation des formes de jeu

Depuis la version 0.3.18, la création d’un moteur avec `indexRegisteredShapes: true` réutilise les sommets de formes enregistrées dont les six attributs float32 ont les mêmes bits. WebGL2 et WebGPU gardent l’ordre des triangles, des faces et des normales. La recherche se borne à la même forme et profite du cache de sommets des dessins indexés. Les formes mutables retrouvent leurs indices développés avant `updateShape`, y compris dans les sous-ensembles de prairie.

## Projection des lots et des nappes

Avec FERRO 0.3.19, chaque vue WebGL2 ou WebGPU calcule une fois les deux facteurs qui projettent le rayon des sphères sur les côtés du champ. Les vues couleur les réutilisent pour le décor statique, les lots et les nappes. Les passes d’ombre qui emploient une autre projection gardent leurs propres paramètres.

Depuis FERRO 0.3.20, `renderer.setLots(lots, { staticBounds: true })` indique que les sphères des lots
(`centre` et `rayon`) restent fixes jusqu’au prochain `setLots`. Sur WebGL2 et WebGPU, une hiérarchie
de sphères contenant les volumes complets permet de rejeter des groupes de lots avant le calcul des
distances et des niveaux de détail. Les vues couleur et les rétroviseurs utilisent leur propre champ.
Le soleil interroge son volume orthographique et conserve les projeteurs hors écran. Les lots retenus
sont dessinés dans l’ordre d’entrée. Les portées, bascules et réglages de prairie sont relus à chaque vue.

Avec `staticVisibility: true` en plus de `staticBounds`, les portées des lots, les indicateurs `groundCover` et `ombre`, et les positions de leurs instances restent fixes jusqu’au prochain `setLots`. Le moteur peut alors écarter des branches entières avec leur portée maximale avant de tester les lots. La portée de prairie fournie par la vue et les bascules de détail restent dynamiques. WebGPU peut aussi écourter les plages d’instances entièrement hors champ ou hors du volume solaire. `stats.lotTrianglesSkipped` compte ces triangles.

En WebGPU, `cullRigidEffects: true` écarte les effets rigides hors du champ avant le tri de transparence. Avec une unique lumière solaire et un volume `camera.sun`, `fx.sunShadowInterval` autorise la réutilisation de la carte solaire pendant un intervalle exprimé en secondes, plafonné à 0,05 s. Tout déplacement important de ce volume ou changement de soleil, de géométrie statique ou de cible impose un nouveau rendu. La tuile d’ombre de la voiture et les contacts continuent à suivre chaque image. `stats.sunShadowReused` indique si la carte a été réutilisée.

Après avoir déplacé un lot ou modifié son rayon, rappeler `setLots` avec la liste et la même option.
La forme `setLots(lots)` continue d’accepter les sphères modifiées entre deux images. Le
préchauffage des tampons et la carte d’ombre lointaine travaillent sur tous les lots concernés.
`stats.lotDistanceTests` compte les calculs de distance réalisés pour la vue, communs à ses passes.

La passe couleur WebGL2 regroupe également les sections visibles des nappes qui partagent le même mode de teinte
par sommet. Elle conserve leur ordre d’indices. Lorsqu’une plage suit immédiatement la précédente dans le même
tampon et à une frontière de triangle, un seul `drawElements` suffit. Si le contexte fournit
`WEBGL_multi_draw`, plusieurs plages disjointes du même groupe sont envoyées par un seul
`multiDrawElementsWEBGL`. Le chemin WebGL2 de base utilise `drawElements` par plage contiguë.
Un changement de teinte termine le groupe courant. Les offsets qui dépassent la plage signée de l’extension
restent soumis individuellement. La restauration du contexte relit la disponibilité de l’extension et recharge
les tampons. Le compteur `drawCalls` comptabilise les appels adressés à WebGL.

Les lots consécutifs qui partagent une focale ou une hauteur de référence réutilisent le facteur de projection correspondant. Le centre, le rayon et la distance de bascule restent propres à chaque lot. Les facteurs sont recalculés pour chaque caméra et chaque taille de vue.

## Lots progressifs et surfaces continues en 0.3.21

WebGL2 et WebGPU acceptent `setLots(lots, {progressif:true})`. Le moteur enregistre les limites spatiales et charge les instances au premier passage visible. Un hôte peut anticiper ce travail avec `preparerLot(index, loinSeul=false)`, en utilisant l'index du lot fourni à `setLots`. Les buffers inutilisés depuis plusieurs centaines de vues peuvent être libérés puis reconstruits.

Un lot peut différer ses listes d’instances via `preparerDetail()` et fournir séparément son niveau lointain via `preparerLoin()`. Pour la passe d’ombre lointaine WebGL2, `objetsOmbreLointaine()` peut fournir les seules silhouettes nécessaires. Les lots `detailProcheSeul` complètent la géométrie à proximité de la caméra.

Les surfaces de BITUME utilisent des teintes interpolées et des matériaux de sol dédiés pour les transitions entre herbe, sol nu et roche. Le shader WGSL du monde est généré à partir du GLSL canonique.

## Terrain, décor instancié et passes multisample en 0.3.22

Avec `setNappes(nappes, {staticBounds:true})`, WebGL2 et WebGPU construisent un index spatial pour les listes d’au moins 32 nappes à sphères fixes. Une vue écarte les branches hors champ, vérifie les sphères des feuilles et soumet les nappes visibles dans l’ordre fourni par le jeu. Rappeler `setNappes` après un déplacement ou un changement de rayon. La forme `setNappes(nappes)` convient aux bornes mobiles. Le préchauffage parcourt la liste indépendamment de la caméra.

Pour les lots déclarés à bornes fixes, WebGL2 garde en cache les configurations des attributs de sommet et d’instance. Les passes couleur et ombre peuvent réutiliser la même configuration. Le cache est propre à chaque contexte, plafonné à 768 objets VAO et alimenté à raison de douze configurations au maximum par vue. Les compteurs `stats.lotVertexArrays` donnent les résidences courantes, les réutilisations et les replis. Une éviction libère les configurations qui référencent le tampon.

WebGPU conserve l’image du monde avant l’habitacle lorsque les reflets en ont besoin. La dernière passe d’une cible multisample ne conserve que l’image résolue pour son prochain lecteur. WebGL2 peut également libérer le contenu des attachements multisample après leur dernière lecture.

Sur WebGL2, les reflets d’écran historiques et le halo partagent la couleur finale en vue sans superposition. Avec anticrénelage multisample, une seule résolution fournit la couleur et la profondeur. Avec un habitacle superposé, l’instantané des reflets est pris avant de dessiner celui-ci.

## Ombres du décor en 0.3.25

Avec `cullRigidSunCasters` et `setLots(lots, {staticBounds:true})`, la passe d’ombre solaire proche WebGL2 peut réduire la plage dessinée d’un lot à cheval sur le volume éclairé. Les instances sont bornées par groupes de huit. Chaque forme utilise les sommets du modèle et une marge pour le vent. Les groupes encore en préparation ou à déformation non bornée sont dessinés en entier. La préparation est répartie entre les vues. Le compteur `stats.sunLotInstancesCulled` donne le nombre d’instances écartées.

Avec l’option WebGL2 `ombresPhoto`, le calcul de l’ombre de contact projette une fois par voiture la position du point et sa normale. Il partage la normale transformée entre les deux pneus d’un essieu tout en évaluant chaque roue à sa propre position.

## Terrain et ombres en 0.3.24

Les nappes rigides compatibles utilisent 40 octets par sommet sur WebGL2 et WebGPU. Le choix du format se fait par nappe et conserve la géométrie, les matières et les déformations spécialisées. L’option WebGL2 `cullRigidSunCasters` réduit les plages d’instances rigides envoyées à la carte d’ombre du soleil en conservant les objets qui peuvent projeter dans son volume. La projection de la petite carte d’ombre du cockpit est limitée au voisinage du véhicule, avec la profondeur et le calage sur les texels de la projection réelle. Les filtres de pénombre restent applicables à toutes les surfaces concernées.

## Cockpit et reflets d’écran en 0.3.23

L’option de création `cullRigidOverlay: true` sélectionne les pièces rigides de l’habitacle qui peuvent entrer dans la vue. La sphère de chaque forme englobe ses sommets transformés. Une modification de géométrie invalide ses bornes. Le compteur `stats.overlayCulled` donne le nombre de pièces écartées de la couleur. La tuile d’ombre proche WebGL2 peut dessiner toutes les pièces depuis le même tampon d’instances.

Le halo mémorise dans son canal alpha les groupes de pixels qui peuvent recevoir un reflet après dessin du cockpit. Quand la largeur et la hauteur sont divisibles par quatre, le parcours SSR commence uniquement si un de ces groupes peut contribuer au résultat du filtrage. Les autres formats utilisent le parcours complet. WebGL2 et WebGPU reprennent la profondeur déjà lue lors du raffinement de l’intersection. Le parcours garde sa limite de 96 pas.

## Précision de l’habitacle en 0.3.26

L’option WebGL2 `cameraRelativeOverlay: true` conserve les positions JavaScript en double précision jusqu’à la soustraction de la position de la caméra. Le cockpit opaque et ses effets sont ensuite projetés en coordonnées locales. La tuile d’ombre réutilise le lot du cockpit avec une matrice exprimée dans le même repère. Les matériaux et l’éclairage échantillonnent toujours le monde.

## Compilation du repère caméra en 0.3.27

La hauteur de l’eau se convertit dans le repère du dessin avec une fonction GLSL typée. Le monde, la profondeur des ombres et les effets WebGL2 peuvent ainsi compiler le même sommet en coordonnées absolues ou relatives à la caméra, y compris lorsque la hauteur est une expression.

## Effets WGSL natifs et rebonds en 0.3.37

Le programme WebGPU des effets est écrit en WGSL (`src/ferro/wgsl/fx.wgsl`), validé par Naga en mode strict et embarqué dans `webgpu-shaders.js`. Sous WebGL2, `FX_VERT` se distingue enfin de `VERT` : les anneaux suivent `innerRatio` et le grain des grands effets suit une particule de 2,6 m au plus. Les effets acceptent `fog` (0 à 1, 1 par défaut), qui pondère leur brouillard sur les deux backends, et `lit: true`, qui les éclaire sous WebGPU comme une sphère de leur rayon. L’instance garde 16 flottants ; sans ces champs, ses octets sont inchangés. Le rebond d’un impact conserve son frottement : l’arête d’un cube tombé sur une pente glissait 1,7 fois plus loin à 120 Hz qu’avec le même solveur convergé, contre 1,3 fois désormais. Détails et contrôles : `docs/effets-wgsl-0337/README.md`.

## Monde opaque et monde masqué en 0.3.38

Sous WebGPU, le monde est tracé par deux pipelines. Le fragment du pipeline opaque n’a aucun `discard`, et la profondeur opaque n’a pas d’étage fragment : le GPU garde son test de profondeur anticipé et l’élimination des surfaces cachées. Un groupe d’instances passe au pipeline masqué dès que l’une d’elles peut rejeter des fragments : prairie (`groundCover`), fondu (`opacity` inférieure à 1), plan de mer troué (matières 11,5 à 12,1) ; dans les ombres, la mer animée (12,1 à 12,4) remplace les plans troués. Ces groupes sont tracés après les opaques de leur passe : couleur, cockpit, lampes, torche, soleil, précalcul du soleil et tuile du véhicule. Les prairies des lots, les sections de terrain trouées et l’océan de fond passent toujours par le pipeline masqué. Le classement est fait à l’envoi des instances, sans modifier les groupes de l’hôte ; `stats.maskedDrawCalls` compte les appels masqués de l’image. Sur Chrome Metal-3, une scène qui réunit tous ces cas donne les mêmes pixels qu’en 0.3.37, et 64 panneaux opaques tracés de l’arrière vers l’avant prennent environ 0,7 ms de GPU au lieu de 1,1 ms. Détails et contrôles : `docs/monde-masque-0338/README.md`.

## Scène HDR linéaire en 0.3.39

Sous WebGPU, la scène est une radiance linéaire. Le monde, le ciel, les effets et la foule n’appliquent plus de courbe d’affichage ni de vignettage. La scène est en `rgba16float` avec reflets d’écran, sinon en `rg11b10ufloat` quand le GPU sait y rendre. Le programme natif `src/ferro/wgsl/post.wgsl` fait tout le reste. Il préfiltre le halo au quart de résolution, avec les seuils historiques ramenés en radiance et la moyenne de Karis. Il le réduit puis l’élargit par Dual-Kawase jusqu’au 1/32. Il compose enfin une seule fois par pixel : exposition, halo, reflets, tonemap, vignettage, blessure, onde, luminosité et tramage.

Les réglages de création sont `tonemap` (`agx` par défaut, `aces` ou `ferro`, l’ancienne courbe), `exposure`, `bloomStrength` (1) et `dither` (vrai) ; `fx.tonemap` et `fx.exposure` valent pour une image. L’exposition est calibrée pour rendre au gris moyen sa valeur affichée de 0.3.38. Une surface d’hôte reçoit `lineaire: true` et doit écrire de la radiance. Sur Chrome Metal-3, avec `tonemap: 'ferro'`, l’image reste à un pas de 8 bits de la 0.3.38 en `rgba16float`, et à deux pas en `rg11b10ufloat`. AgX avec halo coûte environ 0,2 ms de GPU en plus à 1280×800. WebGL2 ne change pas. Détails, contrôles et limites : `docs/hdr-lineaire-0339/README.md`.

## Cuisson d’amorçage en 0.3.40

Sous WebGPU, une passe compute unique (`src/ferro/wgsl/boot_bake.wgsl`) cuit en VRAM, à la création du renderer, les seize motifs-mères 128 × 128 et leurs mips (`renderer.gpu.motifs`), la LUT de BRDF 64 × 64 (`renderer.gpu.brdfLut`) et les couches PBR `diff`, `nor_gl` et `rough` de la banque de `FMaterials`, mips compris. Ces couches ne passent plus par des canvas : la banque FERRO porte `procedural: 'ferro-pbr-1'`, `engine.createRenderer` ne la charge plus et `FRenderBackends` ne la charge que pour WebGL2. Une banque d’hôte garde ses images, et un périphérique sans compute retrouve le chemin de 0.3.39. `stats.bootBake` décrit la cuisson. Sur Chrome Metal-3 (Apple M5), elle prend 0,22 ms de GPU à chaud, là où l’ancien dessin coûtait 9 ms de CPU une fois chaud, et la création du renderer passe de 52 à 20 ms. Les couches cuites restent à un pas de 8 bits des canvas, et l’image à deux pas de celle de 0.3.39. Rien ne lit encore les motifs ni la LUT : les matériaux par réemploi et l’éclairage des lots suivants s’en serviront. WebGL2 ne change pas. Détails, contrôles et limites : `docs/cuisson-amorcage-0340/README.md`.

## Reconstruire la collection hors ligne

Les cinq dépôts de jeux sont placés sous un même dossier, dans `bitume`, `desert`, `emprise`, `metal` et `point-de-rupture` avec son sous-dossier `Jeu`. Chaque jeu dispose déjà des verrous de cette version. Depuis la révision FERRO choisie, sur des copies de travail propres, lancer la commande suivante.

```sh
python3 tools/build-collection.py --root "$PROJETS" --output "$LIVRAISON" --rebuild
```

La commande vérifie les sources avant la construction, exécute les cinq constructeurs locaux puis compare les pages autonomes aux révisions Git. Elle prépare un dossier et son archive ZIP à un nouvel emplacement. Sans `--rebuild`, elle qualifie directement les pages déjà construites. Les paramètres facultatifs `--notes` et `--webgpu` joignent le compte rendu et le rapport de compilation des programmes graphiques. Cette commande laisse les versions installées en place et fonctionne sans serveur.
