# FERRO 0.3.9 — omettre les brins déjà invisibles

Qualification locale du 18 novembre 2026, sur la base publiée FERRO 0.3.8 `ef722c0c56e04a20574db53b057f339968d714c3`. Ce rapport ne constitue ni une publication Git, ni une installation dans un hôte, ni un déploiement.

## Problème traité

Le shader 0.3.8 éteint progressivement les rangs des prairies puis leur couverture à distance. Pourtant, un lot partiellement proche continue d’envoyer son maillage proche entier : beaucoup de sommets sont traités pour finir immédiatement hors du clip. Les ombres répètent ce travail. La version 0.3.9 retire cette géométrie déjà invisible de la soumission.

Une table d’indices immuable garde les triangles d’origine des préfixes de rangs, dans leur ordre original. Les instances restent dans leurs buffers statiques. Quatre lignes adjacentes partagent le sous-ensemble le plus détaillé encore nécessaire ; les groupes contigus de même niveau sont fusionnés. La sélection utilise les centres d’instances, comme le shader, avec une petite marge conservatrice. Un groupe n’est omis à la portée que lorsque toutes ses instances ont une couverture nulle.

Le choix proche/loin du lot, les positions, normales, racines, cisaillements, couleurs, vents, shaders et fondus sont inchangés. Les commandes sont préparées une seule fois par vue puis réutilisées en couleur et en ombre. Aucun parcours CPU par brin, aucune nouvelle allocation ou copie d’instances par image. Les différentes vues conservent leurs paramètres propres.

## Contrat et repli

Le mécanisme s’applique seulement à `lot.groundCover === true` avec des lignes d’instances proches/lointaines identiques, des groupes compatibles, et des formes qui respectent la grille locale 32 × 32. Chaque triangle doit appartenir à une seule cellule. Le masque des rangs du maillage lointain doit correspondre à la fraction demandée. Sinon, le moteur conserve le chemin antérieur, y compris pour la passe d’ombre.

`updateShape` invalide le sous-ensemble de la forme concernée ; la géométrie mutable reprend le chemin habituel. Une restauration de contexte WebGL recharge les indices complets, dont les sous-ensembles et les éventuelles primitives modifiées. Le chemin WebGPU partage les mêmes fonctions de préparation et ne modifie aucun WGSL. Canvas reste inchangé et ne reçoit pas ce mécanisme GPU.

## Résultat sur le décor final du lot 10

Même scène et mêmes paramètres pour chaque paire : circuit Forêt, graine 11, 4 200 m, prairie Extrême, vue 960 × 540 et FOV 60°, soleil et ombres. Profil nominal de densité `[20,52,1/8]`, portée `[95,150]`, adaptée à la résolution comme en 0.3.8. Les sources procédurales et leurs SHA256 figurent dans les JSON. Le décor final contient les clairières statiques du jeu ; l’essai isole ensuite le changement de moteur.

| Vue | Triangles couleur + ombre, 0.3.8 | Triangles couleur + ombre, 0.3.9 | Réduction | Appels avant → après |
|---|---:|---:|---:|---:|
| Cockpit | 8 018 336 | 3 283 372 | 59,1 % | 200 → 197 |
| Poursuite | 10 562 046 | 3 383 996 | 68,0 % | 271 → 235 |
| Bord du sol, clairière | 504 | 504 | 0 % | 3 → 3 |

Ces compteurs proviennent des appels réellement émis par `setLots` et `draw`, interceptés à une frontière WebGL inerte. Ils mesurent la géométrie soumise, pas les fragments exécutés ni les FPS. Le sous-cas `full-decor` dans les fichiers inclut aussi les autres lots et le terrain ; les voitures et les surimpressions météo ne sont pas présentes dans ce banc.

Le contrôle supplémentaire sur le précédent décor dense, avec les mêmes nouvelles portées, passe de 22,06 à 6,86 millions de triangles au cockpit, de 18,72 à 6,11 millions en poursuite et de 22,85 à 8,56 millions au bord du sol. Les nombres se répètent exactement sur les images successives d’une même vue.

## Coûts et limites

Les buffers d’instances du décor final restent à **5 309 952 octets**, avant comme après. Les sous-indices ajoutent **4 116 672 octets** à l’index buffer pour les formes enregistrées de cette scène. Les commandes et centres d’instances disposent aussi de tableaux CPU préparés lors de `setLots`. Ce coût de démarrage n’est pas gratuit : première paire mesurée, `setLots` herbe seule passe de 99,2 à 174,8 ms.

Le CPU du banc inerte ne montre pas un gain stable. Sur la seconde paire, médianes herbe seule : cockpit **3,15 → 4,74 ms**, poursuite **3,15 → 4,31 ms**, clairière **2,88 → 3,40 ms**. La première paire et les cas décor complet présentent d’autres valeurs ; la clairière ne prépare aucun centre d’instance, ce qui montre aussi la sensibilité au JIT, à l’instrumentation et à la charge de l’environnement. Les résultats bruts sont conservés, sans attribuer toute la différence au mécanisme ajouté. Le gain établi est la baisse des triangles soumis avec une image identique ; **aucun gain CPU, GPU matériel ou FPS n’est annoncé**.

## Qualification

- Suite moteur après build : **163 tests, 162 réussis, aucun échec, un TODO physique historique** concernant le glissement d’un cube après basculement.
- 34 modules conformes au verrou ; archive 0.3.9 et atelier reconstruits.
- Tests de contrat : ordre des triangles et indices ordinaires préservés, sélection conservatrice, repli cohérent des passes, mutation de forme, tableaux réutilisés, commandes WebGL2/WebGPU, restauration du contexte et aucune nouvelle copie d’instances.
- EGL surfaceless Mesa llvmpipe : **84 vues, 168 comparaisons de passes**, aux frontières de densité, portée et LOD, avec cisaillement, rotations, vent naturel et souffle local. **RGBA et profondeur bit à bit identiques** entre indices complets et sous-ensembles ; profondeur et nombre d’échantillons couleur/ombre identiques.
- GLSL extrait et WGSL généré : **identiques à 0.3.8**. Le test utilise les vrais shaders et des appels indexés instanciés. Il ne prouve pas l’exécution WebGPU ni la fréquence d’images sur matériel du joueur.

## Reproduire

```sh
python3 tools/build.py
node --test tests/ferro/*.test.mjs tests/recipes.test.cjs
python3 tests/ferro/renderer-ground-cover-egl.py --output /tmp/ground-cover-egl.json
node tests/ferro/renderer-ground-cover-cost.mjs /chemin/BITUME /chemin/renderer.js /tmp/submission.json ultra
```

Le banc de coût lit un dossier BITUME fourni explicitement et enregistre les empreintes des sept sources procédurales utilisées. Pour un A/B, fournir successivement le renderer 0.3.8 puis le renderer 0.3.9 avec **le même dossier de scène**. Un cinquième argument JSON peut imposer les profils ; `final-profiles.json` conserve ceux du contrôle. Le programme ne lit pas l’historique Git et n’édite pas le jeu. Le test EGL accepte `--baseline /chemin/renderer-038.js` pour vérifier aussi l’identité des shaders.

`summary.json` relie les paires et leurs deltas ; les JSON détaillés, journaux de tests et journal de build sont conservés à côté de ce document. Aucune capture de jeu ni session navigateur n’a été utilisée pour qualifier ce lot.
