# Qualification des surfaces — 17 novembre 2026

## Résultat et périmètre

Les quatre recettes et les anciens identifiants ont été contrôlés dans le vrai renderer WebGL2. Le bundle WGSL complet a été régénéré, puis compilé par Chrome ; le renderer WebGPU a produit les huit images attendues avec les ombres, le bloom, les réflexions et MSAA 4 activés.

Ces essais utilisent Chrome Headless Shell 157.0.8103.78 sous Linux x86_64 et le pilote logiciel SwiftShader. Ils qualifient la compilation, les pipelines et le comportement observé des images. Ils ne constituent pas une mesure des performances de BITUME, ni une qualification d'un GPU matériel, d'une scène complète ou de toutes les orientations possibles des surfaces.

| Contrôle | Résultat | Preuve |
|---|---|---|
| Tests Node des surfaces et du LOD | 4 réussis, 0 échec | `tests/ferro/renderer-surfaces.test.mjs` |
| Nouvelles matières WebGL2 | 16 cas : sec/mouillé, exposé/abrité ; aucune erreur GL | `webgl2-swiftshader/report.json` |
| Conservation des anciennes matières | 8 empreintes de régions centrales de 128 × 128 pixels identiques au renderer d'origine | `webgl2-swiftshader/report.json` |
| Régénération WGSL | 9 programmes, 18 stages GLSL/WGSL validés par Naga | `wgsl-generation.json` |
| Compilation WebGPU Chrome | 18 modules, aucun message de compilation | `webgpu-texture-readback/report.json` |
| Rendu WebGPU | 8 cas, 15 pipelines, MSAA 4, ombres/bloom/SSR actifs, aucune erreur WebGPU remontée | `webgpu-texture-readback/report.json` |

La planche `webgl2-swiftshader/surface-contact-sheet.png` compare les quatre matières sèches et mouillées. Les images WebGPU sont dans `webgpu-texture-readback/`. Le banc vérifie que la météo change les surfaces exposées et que les surfaces abritées restent identiques. Il vérifie aussi que cette variation ne crée pas de géométrie ou de passe supplémentaire.

## Référence et empreintes

La comparaison WebGL2 emploie exactement `src/ferro/renderer.js` du commit `7ced617209c510810e284de6e93744674625ef74`. SHA256 de cette source de référence :

```text
074ad6d98542c7f1fff95625d0d49a748ba65f6f89cdae35ab694708bf157748
```

Le shader de monde est le seul programme modifié. Les huit autres programmes générés sont identiques à ceux de la référence. Les SHA256 des sources et du bundle qualifiés sont consignés dans les rapports JSON ; ils permettent de vérifier que les résultats correspondent aux fichiers intégrés.

## Compilation hors runtime

La chaîne Rust a été installée dans un répertoire de développement séparé, sans installation système ni modification des profils shell : profil `minimal`, option `--no-modify-path`, `RUSTUP_HOME` et `CARGO_HOME` dédiés. L'installeur officiel a été vérifié contre son fichier SHA256 avant exécution.

- Rust : `rustc 1.100.0 (0ef1bc386 2026-11-09)`.
- Cargo : `1.100.0 (3acc79c0c 2026-11-05)`.
- LLVM : `23.1.5`.
- Naga : `30.0.1`, dépendance du dépôt, compilation Cargo `--locked`.
- Générateur : `python3 tools/webgpu-shaders.py`, sans sélection partielle `--only`.

La première compilation a signalé une variable de masque d'eau hors de sa portée. Sa déclaration a été replacée au niveau commun du shader avant la régénération réussie et les essais navigateur. Le masque des anciennes matières conserve son calcul d'origine, ce que confirme la comparaison des huit régions de référence. Aucun compilateur ni binaire de développement n'est embarqué dans le runtime.

## Reproduction des essais navigateur

`CHROME` désigne un exécutable Chrome compatible. Les options `--no-sandbox` ci-dessous correspondent au conteneur de qualification isolé ; elles ne sont pas nécessaires pour une installation de bureau prenant en charge le sandbox Chromium.

```sh
python3 tests/ferro/materials-browser.py \
  --chrome "$CHROME" --headless --no-sandbox --angle swiftshader \
  --baseline-ref 7ced617209c510810e284de6e93744674625ef74 \
  --output work/materials-validation

python3 tests/ferro/materials-webgpu.py \
  --chrome "$CHROME" --headless --no-sandbox \
  --swiftshader --vulkan-compositor \
  --output work/materials-webgpu
```

Le script WebGPU active explicitement le pilote logiciel. Son rapport détaille tous les drapeaux et l'adaptateur réellement obtenu ; il ne les présente pas comme une configuration de production.

## Limites observées et contrôles restants

Le premier lancement WebGPU a compilé les 18 modules et initialisé le renderer, puis le shell n'a pas pu créer une image partagée de swapchain. Le journal reste dans `webgpu-swiftshader/browser.log`. Avec le compositeur Vulkan, la soumission GPU a fonctionné, mais la copie directe du canvas WebGPU dans Canvas2D a donné une image noire ; son journal et son résultat restent dans `webgpu-vulkan-swiftshader/`. Le banc final lit la texture via `copyTextureToBuffer` : les huit images sont non noires, distinctes entre sec et mouillé et sans erreur WebGPU remontée. Cette lecture reste dans le banc, hors boucle du jeu.

Les tests des lots vérifient les seuils selon le champ de vision et la résolution, leur indépendance entre caméras, et l'absence de changement pour les lots historiques. Le LOD est une sélection de variante, sans fondu. Les deux variantes doivent conserver une silhouette commune ; les essais de déplacement, de rétroviseurs et d'écran partagé dans BITUME relèvent de la qualification du jeu.

Les mesures CPU/GPU, les tests EMPRISE/BITUME, la distribution, le commit, le push et le déploiement sont suivis séparément par l'intégration principale.


## Hôtes qualifiés localement

EMPRISE a chargé le monde complet et démarré une vraie partie avec les 34 modules de FERRO 0.3.4 : WebGL2, 16 images observées, aucune erreur JavaScript/console/GL, pas de contexte perdu. Preuves dans `emprise/emprise-webgl2.json` et la capture voisine. Le manifeste historique d’EMPRISE reste à 0.3.3 ; son verrou et les modules chargés sont à 0.3.4. Ce checkout de qualification n’est pas publié.

BITUME 0.2.25 a passé ses 43 suites Node et son parcours fonctionnel réel : deux vues cockpit et quatre rétroviseurs, deux moteurs humains et trois rivaux après activation utilisateur, restauration des préférences, arrêt au stand et récupération après crash avec six corps PhysX. Ses preuves détaillées sont livrées dans le dépôt BITUME, `docs/reprise/rapports/LOT5-2026-11-17.md`. Ces qualifications utilisent SwiftShader et ne prouvent pas 60 FPS sur un appareil physique. METAL et Point de rupture ne sont pas propagés par cette livraison.
