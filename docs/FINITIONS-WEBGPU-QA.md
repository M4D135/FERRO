# Vérification visuelle de l’export des finitions

Banc isolé, sans installation dans les jeux. Parent testé :
`M4D135/FERRO main` à `635ccd17df0f940048e99a2cfe07268de4ae36c8`.
Activer le paquet construit, pas un fragment réécrit pour la mire :

```sh
python3 tools/build.py
python3 tests/ferro/finishes-webgpu.py --chrome "/chemin/Chrome" --software --output /tmp/finis
python3 tests/ferro/materials-webgpu.py --chrome "/chemin/Chrome" --headless --swiftshader --output /tmp/surfaces
```

Dans la mire, le renderer commun WebGPU tire son albédo, sa rugosité
et sa normale plate d’un atlas PBR créé à partir de `FFinishes` dans
les unités locales du panneau. L’atlas suit la perspective et est
occulté par un pilier en avant : aucun quad de post-traitement. Le bake
sRGB prévisualise l’émission dans l’albédo ; il ne valide pas une vraie
émission indépendante du shader. Pour l’atelier, le Float32 HDR (radiance
maximale 3,970) est utilisé pour dériver un éclairage diffus, pas pour
ajouter des réflexions d’environnement ou un nouveau système IBL.

| Paire, caméra et exposition fixes | Pixels modifiés (écart RVB ≥12) |
| --- | ---: |
| 2,10 à 2,55 s, dose nulle | 0 |
| Sec → gravure | 9 506 |
| Gravure seule, 2,10 → 2,55 s | 14 503 |
| Éclairage neutre → moyenne diffuse atelier | 127 675 |

640 × 400, 36 triangles, 3 appels, 15 pipelines dans tous les cas.
Le cœur du paquet a été chargé avant les extras, sans activation
automatique des finitions. Pas de shaders ni d’options hôtes modifiés.
Le test historique des surfaces vérifie aussi la compilation de 23
programmes/étapes WGSL et le rendu de 14 surfaces sèches/mouillées.
Les 23 étapes (dont messages et empreintes), les SHA de renderer/shaders
et les 14 PNG sont identiques à la copie exacte d’origin/main rendue
avec le même exécutable. Les 1 512 pixels témoins de la face avant du
pilier restent également identiques entre phases de la gravure.

Les preuves sont faites via Chrome headless, adaptateur logiciel
SwiftShader (Google), Mac ; aucune fenêtre utilisateur ni GPU matériel.
Ce ne sont pas des mesures de cadence ni une validation dans EMPRISE
ou Ricochey sur des appareils de jeu.
