# FERRO

FERRO 0.3.102 du 16 décembre 2026 stabilise la pénombre proche par neuf comparaisons centrées sur le récepteur, sans grille à pas variable. Les contacts suivent les flancs des pneus et atténuent aussi le reflet du ciel sur l'eau. Dans chaque groupe de 24 flottants de `contacts.boites`, les indices 19 et 23 donnent en mètres la position avant de la lame depuis le centre et sa demi-envergure. Laisser ce dernier à zéro pour un véhicule sans aileron avant. Les constantes, le nombre de textures et les passes de dessin restent identiques.

La révision locale 0.3.101 du 16 décembre 2026 partage les deux faces des feuillages de BITUME. Le mode `doubleTrees` exige des triangles inversés dont les normales sont exactement opposées. Le mode `doubleLeaves` conserve les deux jeux de normales des feuilles découpées de la matière 27,125 et partage les instances entre profondeur et couleur. L’indexation d’origine reprend pour les formes modifiées, les drapeaux incompatibles et les groupes mélangés. Chaque caméra et le soleil peuvent écarter séparément les pièces rigides hors champ. Le filtre sur les acteurs de la vue est activé avec `cullRigidActors`. Ces choix n’impliquent aucune baisse de définition.

La révision locale 0.3.100 du 16 décembre 2026 spécialise le rendu WebGPU des groupes homogènes de feuillage et d’écorce. Les touffes entièrement hors de portée sont écartées des passes de couleur. Le vernis, les épaules des pneus et les flaques reflètent les trouées du sous-bois.

La révision locale 0.3.99 du 16 décembre 2026 réutilise les rotations de la spirale des ombres de contact. Le tampon à deux canaux conserve huit bits par portée. Le programme photo affine les matières du poste et le reflet des flaques.

La révision locale 0.3.98 du 16 décembre 2026 stabilise les raccords du bruit des nuages. Les variantes photo et extérieur emploient les mêmes sommets de grille en arithmétique entière. Les étoiles, le vent et les paramètres météo restent indépendants de ce changement. Elle est installée dans BITUME 0.2.518.

**FERRO 0.3.97** et **[World Library 0.4.0](world/README.md)** sont communs à DESERT, BITUME, EMPRISE, METAL et Point de rupture. Les 35 modules du moteur et les 10 modules de contenu sont distribués avec deux verrous SHA-256. [Guide d’installation et de qualification](docs/FERRO-UNIFIED.md).

Le rendu WebGPU réunit les profils extérieur et photo. La litière, l’argile ocre et le sable corallien utilisent les couches 43 à 45. La commande de granulat 46 relit la couche de gravier 4. En profil naturel, le lissage des silhouettes reste indépendant de l’alternance des échantillons de contact photo.

En 0.3.94 (15/12/2026), la prépasse photo WebGPU des découpes transmet sept attributs au fragment. Sur les feuilles doubles observées, elle réutilise les positions du recto pour le verso, en conservant les deux sens de parcours. La couleur et les ombres gardent les indices d’origine.

En 0.3.93 (15/12/2026), la passe photo WebGPU des surfaces opaques rigides à teinte lissée spécialise les entrées constantes du fragment. La route et le sol gardent leurs pigments, normales et reflets. Les lots mixtes utilisent le chemin générique.

En 0.3.92 (15/12/2026), WebGPU spécialise la passe de couleur après couverture pour les groupes et listes indirectes de feuilles découpées homogènes (`27.125`). Le matériau reste variable pour les lots mixtes, les nappes et les ombres. L’option de création `leafOnly: false` permet une comparaison avec le chemin général.

Géométrie, matériaux et audio calculés par le code. Aucun asset visuel ou sonore importé, aucune dépendance réseau au runtime, aucun plafond de taille du moteur ou des builds. Le moteur est prioritaire ; l'atelier de création reste un outil secondaire.

En 0.3.52, le programme de sommets anime conjointement l’écorce fibreuse (26) et le feuillage botanique (27) selon trois niveaux hiérarchiques : balancement du fût ancré au pied, battement des charpentières et rameaux proportionnel à leur porte-à-faux radial, puis frémissement haute fréquence réservé aux limbes. Les arbres nus d’hiver et leurs ombres suivent ainsi le vent sans décrochage entre branches et feuilles.

En 0.3.51, un hôte WebGPU peut préparer les tampons d’un prochain décor pendant que la scène courante reste affichée. Le rendu principal et ses rétroviseurs peuvent adopter des nappes immuables sur le même périphérique. Le moteur écrit aussi les formes procédurales directement dans les tableaux destinés au rendu, ce qui réduit le coût de création d’une seconde vue.

En 0.3.50, le filtrage du grain WebGL2 renvoie directement la moyenne lorsque l’empreinte d’un pixel couvre au moins 0,90 période. Le calcul des quatre hachages reste réservé aux fréquences qui contribuent encore au matériau. WebGPU conserve le calcul continu mesuré sur Apple Metal.

En 0.3.49, le ciel procédural WebGL2 et sa version WebGPU évitent le calcul des quatre octaves de nuages sous leur horizon et celui des étoiles le jour ou sous leur hauteur de visibilité. La lune, les éclairs et les transitions du crépuscule gardent leurs contributions propres.

En 0.3.48, le rendu WebGL2 résout l’anticrénelage multisample dans une cible RGBA8 compatible avant la présentation sur un canvas opaque. Les changements de qualité peuvent ainsi conserver le MSAA lorsque le halo est désactivé. Avec l’option de création `occludeWorldByOverlay`, les pixels déjà couverts par un habitacle opaque peuvent aussi masquer le ciel et le décor. La passe de réflexion écran conserve le monde complet.

En 0.3.47, l’option de création WebGL2 `prepassOpaqueOverlay: true` permet d’activer la prépasse pour une vue avec `draw(..., {prepassOpaqueOverlay: true})`. Les habitacles composés de plusieurs surfaces qui se recouvrent préparent leur profondeur avant la couleur. Les effets transparents gardent leur passe dédiée. Les couches contenant de l’eau gardent leur propre découpe de profondeur. La statistique `overlayPrepassDrawCalls` compte les appels supplémentaires. Côté PhysX, `World.disposeStep(maxActors)` libère au plus ce nombre d’acteurs et retourne vrai dès que la scène et ses ressources sont entièrement libérées. `dispose()` peut terminer la libération en un seul appel.

En 0.3.46, WebGL2 peut préparer un décor pendant que le précédent est affiché. `preparerLotsEnAttente(liste, atmosphere)` et `preparerNappesEnAttente(liste)` renvoient une poignée. Appeler `preparer(i)` avec l’indice de la source, puis fournir cette poignée dans l’option `preparation` de `setLots` ou `setNappes` du même moteur avec la même liste. La géométrie préparée reste immuable jusqu’à l’activation. `liberer()` annule la préparation et rend les ressources. Les lots en mode progressif peuvent être activés partiellement. Un terrain partiel termine ses plages manquantes à l’activation.

En 0.3.45, WebGPU conserve le tampon d’instances entre les formes d’un même lot et entre les bandes de prairie qui partagent leurs instances. Chaque dessin indique son premier enregistrement dans le tampon.

La 0.3.44 accepte `compactTerrainIndices` sur WebGPU. Chaque nappe compatible conserve ses triangles dans un tampon d’indices GPU de 16 bits. Les grandes nappes gardent leurs indices de 32 bits.

La 0.3.43 ajoute l’option `skyIrradiance` sur WebGPU et WebGL2. Le monde extérieur reçoit la lumière diffuse du ciel et du sol selon l’orientation des surfaces. Les coefficients sont communs aux deux moteurs.

La 0.3.42 ajoute un vernis diélectrique aux matières automobiles 16.125 (métallisée) et 17.125 (unie). L’hôte WebGL2 active `vehiclePaint` à la création. En WebGPU, ces deux matières emploient le programme de monde existant. Le reflet du ciel et le lobe solaire réutilisent les données de la scène. Les paillettes disparaissent progressivement sous le seuil d’un pixel.

Le filtre périphérique des ombres photo de la 0.3.41 adoucit les ombres longues des voitures dans Bitume. [Rendu et vérifications dans Bitume et EMPRISE](docs/ombres-peripheriques-0341/README.md)

## Construire et vérifier

Python 3.10+ pour les builds ; Node.js avec son lanceur de tests intégré pour les vérifications. Aucune installation de paquet n'est nécessaire.

```sh
python3 tools/build.py
node --test tests/ferro/*.test.mjs tests/recipes.test.cjs
```

Ouvrir `dist/ferro-editor.html` pour utiliser l'atelier hors ligne. Le moteur distribuable est `dist/FERRO-0.3.44.zip` ; les modules et bundles se trouvent dans `dist/ferro-runtime/`. Les tests navigateur facultatifs utilisent Chrome sur Mac par un tube CDP, sans serveur ni port d'écoute :

```sh
python3 tests/ferro-runtime-browser.py
python3 tests/ferro-editor-browser.py
python3 tests/ferro-extras-browser.py
```

L'atelier publié est disponible sur [ferro.estrasse.fr](https://ferro.estrasse.fr/).

## Installer dans les jeux

```sh
python3 tools/install-ferro.py emprise /chemin/vers/emprise
python3 tools/install-ferro.py desert /chemin/vers/desert
python3 tools/install-ferro.py metal /chemin/vers/METAL
python3 tools/install-ferro.py bitume /chemin/vers/bitume
python3 tools/install-ferro.py point-de-rupture /chemin/vers/point-de-rupture/Jeu
python3 tools/check-ferro-lock.py /chemin/vers/le/jeu
```

Les 35 modules de `src/ferro/` sont la référence. Chaque jeu sélectionne les modules nécessaires à son build et conserve ses règles, réglages et styles dans ses adaptateurs. `FERRO.lock.json` contrôle les empreintes des copies. Les corrections du moteur se font ici, puis se propagent après validation sur EMPRISE et les jeux concernés.

## Origine et validation

Extraction du commit EMPRISE `0a68dbe2b907e6795c3c8fe2f7701fa9d59d191c`, sans modification des 32 modules ni du comportement de l'éditeur. Les empreintes et l'origine sont conservées dans [docs/IMPORT.json](docs/IMPORT.json).

Les preuves de qualification de la version déployée restent dans [docs/ferro-reference/](docs/ferro-reference/). Elles décrivent cette livraison historique ; les documents, métadonnées et outils adaptés au nouveau dépôt changent l'empreinte de l'archive reconstruite, sans changer les sources du moteur. Les anciens verrous des jeux citent EMPRISE comme origine de la livraison ; les installations futures citent ce dépôt.

Un TODO physique historique subsiste : le glissement d'un cube après basculement. Les fonctions avancées de ciel, reflets locaux et surface native utilisent WebGL2 ; leur parité WebGPU n'est pas annoncée.

Voir [l'architecture et les API](docs/FERRO-UNIFIED.md) et [la génération des shaders](tools/webgpu-compiler/README.md).

## Cuir et tissu procéduraux 0.3.15

Deux recettes opt-in enrichissent les petits objets : `fineLeather` (28) et `wovenFabric` (29).
Pores irréguliers, fil fin, rugosité et microrelief sont calculés dans le repère de chaque objet, avec
filtrage du détail sous-pixel. Aucun fichier de texture, nouvelle passe ou changement de géométrie.
Les anciens IDs conservent leurs chemins de rendu ; le fragment WGSL est régénéré depuis le GLSL canonique.

La qualification comprend les contrats du moteur, des sondes EGL réelles, la comparaison ciblée
d'EMPRISE et l'adaptateur cockpit BITUME. Les limites de scène navigateur et de mesure matérielle restent
explicites dans [la notice 0.3.15](docs/upholstery-0315/README.md). La CI vérifie désormais le verrou,
la distribution reproductible et la suite Node canonique pour chaque PR.

## Vues PhysX et scènes successives 0.3.14

Le wrapper libère les références JavaScript WebIDL des objets natifs détruits et des vues empruntées lorsque leur dernier monde propriétaire est libéré. Les vues natives empruntées ne sont jamais détruites par ce nettoyage. Deux scènes simultanées restent indépendantes, y compris lorsque leurs getters partagent une adresse native temporaire.

Cette version conserve exactement les shaders de sol et de reflets publiés en 0.3.13, notamment le filtrage du grain, la suppression de l’effet de pavage et le calcul réduit des brins. La modification fonctionnelle concerne uniquement le cycle de vie du wrapper PhysX ; le runtime WASM et les règles des jeux ne changent pas. Provenance, tests et limites : [qualification 0.3.14](docs/physx-webidl-0314/README.md).

## Contacts PhysX et sols procéduraux 0.3.13

Le wrapper du runtime PhysX WASM expose les maillages statiques, les corps composés de boîtes, sphères et enveloppes convexes, les poses locales des formes, la masse et l'inertie autour du centre de masse. Les forces en un point, couples, vitesses angulaires et contacts sont ceux du solveur natif. Les raycasts filtrent les groupes et rendent l'indice du triangle d'origine malgré le réordonnancement du cooking. Les anciennes API restent disponibles ; les dimensions des voitures, suspensions, pneus et règles de conduite appartiennent aux hôtes. Le runtime PhysX embarqué ne change pas. Contrat et 23 tests sur le vrai WASM : [API PhysX](docs/physx-vehicles/API.md).

La recette explicite `organicSoil` (25) ajoute grain rugueux, petites cavités et brins courts irréguliers, calculés dans le shader sans image ni texture ajoutée. La teinte de l'hôte conserve les biomes et le blanc hivernal ; les détails sont filtrés selon leur taille à l'écran. La grande variation reste lisse pour éviter un aspect de pavage. Les autres matières, l'asphalte et les shaders de reflets gardent leurs chemins existants. Les comparatifs du shader réel sous EGL sont des sondes synthétiques, pas des captures du jeu : [sols procéduraux](docs/sols-proceduraux/README.md).

La suite canonique compte 208 tests réussis, aucun échec et un TODO physique hérité. Le programme WGSL `world` est régénéré et validé avec Naga 30.0.1 verrouillé. EMPRISE est qualifié sur 11 contrôles ciblés : 9 passent et 2 retrouvent leurs échecs déjà présents, avec 88 fichiers JavaScript valides et 34 modules identiques au canon. Son build complet reste bloqué par le blob `city-data.js` indisponible. L'installation BITUME est vérifiée séparément ; aucune performance GPU matérielle n'est déduite du banc logiciel. Provenance, journaux, périmètre et limites : [qualification 0.3.13](docs/physx-sols-0313/README.md).

## Reflets de flaques 0.3.12

Le SSR historique lit désormais sa profondeur avec un échantillonneur `highp`. Sans ce qualificatif, le probe
GLSL ES reproduit des bandes parallèles sur une route plane, jusque dans une scène sans objet. Le calcul de la
normale choisit des voisins de la même surface et travaille au centre des texels de profondeur.

Le rayon avance en pixels, avec un pas adapté à la résolution (1 à 4 pixels source), au plus 96 pas et trois
raffinements de six subdivisions : 122 lectures de profondeur au maximum. Les impacts sont revalidés après
raffinement ; les zones inconnues gardent le reflet d'environnement existant. La couleur prémultipliée évite les
liserés noirs pendant l'agrandissement du reflet. Le MSAA, les masques météo et les options de création restent
identiques ; `sceneReflections` n'est pas activé à la place du SSR historique.

Le shader réel et sa composition sont vérifiés avec EGL sur logiciel : surfaces continues, pièce fine, route
vide, déplacement de caméra, trois résolutions et mélange d'alpha. Ce contrôle ne constitue pas une validation
du jeu complet ni une mesure sur Mac/GPU matériel. Le coût logiciel et les limites du reflet des surfaces cachées
sont conservés dans [docs/reflets-0312/](docs/reflets-0312/README.md).

## Ombres photo 0.3.11

`FRender.create(canvas, { …, ombresPhoto: true })` (tuile de 1 024²) ou `ombresPhoto: { tuile: 512 }` ajoute quatre effets d’ombre que l’hôte règle image par image dans `fx` : contact des voitures (`fx.contacts`, ellipsoïdes de la caisse et des roues, six voitures au plus), carte lointaine du décor calculée une fois au chargement (`precalculerOmbre`, puis `fx.ombreLoin`), tuile de profondeur de la voiture filmée et de son habitacle (`fx.ombreProche`, 7 m de côté) et pénombre selon la météo ou selon la distance au bloqueur (`fx.penombre`). Tout est créé à `create` et à la restauration du contexte : `draw` ne crée rien.

Sans l’option, les sources des shaders et la suite des appels GL sont celles de 0.3.10 (empreintes SHA-256 dans `tests/ferro/renderer-ombres-photo.test.mjs`) : l’image ne change pas. WebGPU et Canvas ignorent les nouveaux champs et `precalculerOmbre` y rend `null`. `ombresPhoto: { pcss: false }` compile le shader sans le bloc de pénombre PCSS. Dans BITUME (Apple M5, Chrome sans fenêtre, séances alternées, médianes), les quatre effets coûtent 0,9 ms par image en Fine (2 880 × 1 514), de 0,5 à 1,1 ms en Moyenne selon la campagne et 0,2 ms en Légère (le contact seul), mesurés dans une même séance. Contre 0.3.10 : sans l’option, 0.3.11 coûte autant (témoin) ; avec l’option, effets coupés, rien de mesurable en Fine, un fixe probable de 0,3 à 0,65 ms en Légère, côté GPU et de cause non trouvée, rien qui se sépare du bruit en Moyenne (jusqu’à 84 tours, ordre en carré latin). La carte lointaine coûte 0,9 ms au chargement. Le contact (jusqu’à 1 ms en poursuite) et la tuile coûtent plus que le plan ne l’estimait. BITUME demande la tuile de 512² et ni PCSS ni son bloc : la tuile de 1 024² fait ramper des dents sous les pièces minces de l’habitacle, et PCSS bouge encore un peu l’image quand le carré du soleil avance. Correction du 19/11 : la foule de l’hôte (`fx.foule`) retrouve ses unités de texture pendant ses appels ; avant, le public de BITUME disparaissait et effaçait l’habitacle. Contrat, mesures et limites : [docs/ombres-0311/](docs/ombres-0311/).

## Préchauffage des niveaux 0.3.10

`renderer.prewarm(camera, dynamic, fx, options)` prépare un niveau pendant son chargement. Il rend chaque variante d’image (MSAA × halo × ombres × reflets, bornée aux capacités de création, ou `options.variants`), chaque nappe et chaque lot proche et lointain, sous-ensembles des prairies compris, en couleur et dans l’ombre du soleil, sous un ciseau d’un pixel. Les cibles créées sont retenues. L’attente du GPU ne bloque pas : une barrière interrogée à chaque image, puis `gl.finish()` après `options.timeoutMs` (4 000 ms). La promesse rend `{ variants, draws, drawCalls, ms, waitMs, fallback, … }`. L’état GL, les caches et les statistiques sont rendus tels quels : l’image suivante est identique. Appeler `prewarm` après le dernier `resize` du niveau, juste avant une image du jeu.

`retain(true | false)` suspend ou rétablit la libération des cibles optionnelles après 120 rendus sans usage ; `prewarm` retient. Un changement de taille ou de qualité libère toujours. `stats.creations` compte les objets GL et les agrandissements de flux créés pendant `draw` ; `resetStats()` et `prewarm` le remettent à zéro. `options.reserve` réserve des instances dans les flux de chaque image. Un lot `ombre: false` ne projette pas d’ombre du soleil. Un index spatial vide ne construit ni clé ni tableau. L’initialisation lance toutes ses compilations avant de lire un statut. Les flux d’instances gardent leur capacité, doublée au besoin. WebGPU et Canvas exposent les mêmes signatures.

Sans appel à `prewarm` ou `retain`, l’image ne change pas : dans BITUME, 60 images par scène sont identiques bit à bit entre 0.3.9 et 0.3.10, avec ou sans préchauffage. Les cibles retenues coûtent de la mémoire : 273 385 216 octets pour une toile de 2 880 × 1 800 avec toutes les variantes. Contrat, comptages, limites et reproduction : [docs/prewarm-0310/](docs/prewarm-0310/). Aucun gain de FPS n’est annoncé.

## Soumission des prairies 0.3.9

Les lots `groundCover` dont les maillages respectent la grille 32 × 32 et les rangs de densité utilisent des sous-ensembles d’indices préparés une seule fois. Le moteur omet les rangs dont le fondu a déjà atteint zéro et les groupes d’instances entièrement éteints par la portée. Le choix proche/loin, les sommets, les normales, le vent, les shaders et le fondu restent identiques.

Les petites commandes réutilisables regroupent quatre instances et sont préparées une fois par vue pour les passes couleur et ombre. Aucun parcours par brin, aucun nouvel envoi de buffer d’instances par image. Les autres lots, les formes modifiées par `updateShape` et les contrats incompatibles gardent le chemin habituel. WebGL2 et WebGPU partagent la sélection ; Canvas conserve son rendu simplifié.

`stats.groundCoverIndex` décrit les indices préparés et `stats.lotInstanceTests` les centres vérifiés pendant la vue. Les preuves de réduction des triangles, l’identité des pixels/depth sur EGL et les coûts mémoire/CPU sont consignés dans [docs/ground-cover-039/](docs/ground-cover-039/). Ces mesures de soumission et de CPU instrumenté ne sont pas des FPS matériels.

## Prairies vivantes et nuit 0.3.8

Les végétaux `windResponsive: true` reçoivent un vent naturel permanent, des rafales spatiales et un froissement des pointes, même sans source locale. `fx.windStrength` règle son amplitude entre 0 et 2 (défaut 1) ; le souffle des véhicules reste indépendant. Les racines `y = −0.5` demeurent ancrées et les autres objets conservent leur animation historique.

Un tapis procédural peut choisir `mesh.groundCover: true` et `lot.groundCover: true`, puis recevoir `fx.groundCover = { density: [25, 90, 1/8], distance: [250, 420] }`. Le nombre de brins visibles décroît par fondu de couverture, puis le maillage distant conserve exactement un huitième des rangs. Le fondu de portée termine avant l'arrêt de la soumission du lot. Ces mètres sont adaptés au champ de vision et à la résolution, et partagés entre couleur et ombre. Le contrat de cellule, le cisaillement `groundShear`, les marges et les limites sont détaillés dans [docs/local-wind-038/](docs/local-wind-038/).

`setEnvironment({ ...atmosphère, night: 0..1 })` active les étoiles et une lune douce dans la passe du ciel standard, avec masquage par les nuages. Les couleurs du ciel et de l'éclairage restent pilotées par l'hôte. Le rendu Canvas actualise aussi l'éclairage de ses faces déjà en cache lors d'un changement d'ambiance ; il utilise son ciel simplifié.

## Souffle local et lots 0.3.7

`draw(camera, objets, { time, windSources })` accepte jusqu’à 32 émetteurs stables, dont quatre proches sont retenus pour les shaders. Un émetteur décrit `{ id, p: [x,y,z], velocity: [vx,vy,vz], radius: 8, wake: 30, strength: 1 }` en mètres et secondes. Seuls les objets portant `windResponsive: true` réagissent ; leurs racines locales `y = −0.5` restent ancrées. Les tableaux d’instances restent statiques.

La montée et le relâchement sont intégrés une seule fois par `time`, puis chaque caméra sélectionne les sources sans avancer leur état. Couleur et profondeur utilisent le même shader, en WebGL2 et dans le WGSL régénéré. Sans source ni opt-in, les jeux conservent leur déformation historique. Le choix de détail et la distance des lots sont partagés entre couleur et ombres, avec des bornes réutilisées.

Les preuves locales et les limites de qualification sont dans [docs/local-wind-037/](docs/local-wind-037/). Le test EGL exécute les vrais sommets GLSL sur Mesa llvmpipe ; il ne constitue pas une mesure de FPS sur GPU matériel ni une qualification navigateur des jeux.

## Réglages WebGL2 indépendants 0.3.6

Les capacités s'ouvrent avec `FRender.create(canvas, { msaa: 4, shadowMapScale: 2 })`.
Chaque `draw(camera, objets, effets)` peut ensuite recevoir :

- `msaa: true` ou `false` : anticrénelage activé ou coupé sans recréer le contexte, y compris sans bloom et en qualité basse ;
- `shadows: true` ou `false` : ombres activées ou coupées indépendamment du profil global ;
- `shadowMapScale: 1` ou `2` : taille d'atlas dans la capacité ouverte à la création, sans réallouer les cibles couleur.

Sans choix explicite de MSAA, le lien historique au bloom est conservé. `stats.msaa` indique les échantillons
effectifs ; `stats.shadowMapSize` donne le côté de l'atlas complet, `stats.shadowTileSize` celui d'une tuile.
Les compteurs d'ombre valent zéro quand elles sont coupées. Le cache est conservé entre les vues puis libéré
après 120 rendus sans utilisation. Qualification et portée des contrôles : `docs/runtime-options-036/`.

## Surfaces naturelles 0.3.5

Trois recettes ajoutent sol organique, écorce fibreuse et feuillage botanique. Le feuillage reçoit un contre-jour coloré dépendant des ombres et un vent ancré au pied, commun aux passes couleur et profondeur. Les recettes restent dans les lots existants ; elles n'ajoutent ni texture importée ni passe de rendu. Les identifiants historiques conservent leur chemin de calcul. Les choix sont aussi disponibles dans l'atelier et les recettes JSON.

La compilation GLSL/WGSL et les tests de contrat sont consignés dans [docs/botanical-035/](docs/botanical-035/). La qualification visuelle du nouveau rendu et les performances GPU réelles doivent être distinguées de ces contrôles statiques ; les preuves 0.3.4 ci-dessous restent historiques.

## Qualification 0.3.4

Les preuves de cette version sont dans [docs/procedural-034/](docs/procedural-034/). Les recettes passent les bancs WebGL2 et WebGPU, et les hôtes EMPRISE puis BITUME ont été vérifiés avec leurs vraies scènes. La suite moteur compte 121 tests réussis et un TODO physique historique. Ces essais utilisent SwiftShader ; ils ne qualifient pas les performances sur GPU matériel. METAL et Point de rupture conservent leur version précédente jusqu’à une qualification dédiée.
