# Suite Node complète — FERRO 0.3.4

La suite est terminée avec le code de sortie **0**, sous **Node v24.22.1**, en exécutant les fichiers de test successivement (`--test-concurrency=1`).

| Résultat | Nombre |
|---|---:|
| Tests comptés, sous-tests compris | 122 |
| Réussis | 121 |
| Échecs bloquants | 0 |
| Annulés | 0 |
| Ignorés | 0 |
| TODO | 1 |

Commande exacte :

```sh
node --test --test-concurrency=1 --test-reporter=tap tests/ferro/*.test.mjs tests/recipes.test.cjs
```

## TODO existant

Le sous-test `P08 Pentes / (d) déplacement depuis le premier contact < 0,1 m` reste en TODO. Il observe un déplacement de **1,5585 m au centre** et de **1,3885 m à l'arête**, au-delà du seuil demandé de 0,1 m. L'assertion échoue donc comme indiqué par le TODO ; ce résultat n'est pas présenté comme un test réussi.

Le fichier `tests/ferro/fphysics.test.mjs` est strictement identique à celui du commit `7ced617209c510810e284de6e93744674625ef74`. Le TODO était déjà déclaré dans cette référence et concerne le solveur physique du prototype. Aucune source ni assertion n'a été changée pour cette exécution.

## Intégrité

`git diff --check` termine avec le code **0**, sans diagnostic. Les SHA256 actuels de `renderer.js`, `webgpu-renderer.js` et `webgpu-shaders.js` correspondent tous au verrou **0.3.4** et aux rapports de qualification WebGL2/WebGPU applicables. Le bundle WGSL correspond aussi à l'empreinte enregistrée après sa régénération.

Le journal complet se trouve dans `node-suite.log`, la synthèse structurée dans `node-suite-summary.json` et le détail des empreintes dans `qualified-hashes.json`. Cette exécution ne lance aucun navigateur et ne constitue pas un benchmark de performances.
