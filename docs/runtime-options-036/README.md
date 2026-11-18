# FERRO 0.3.6 — anticrénelage et ombres indépendants

Base vérifiée : `7afe6d692f45892fc9fdf30ff46397a5ebe00498`, FERRO 0.3.5.

## Changements

Le MSAA WebGL2 possède une cible indépendante du bloom. `fx.msaa: true` le demande explicitement, même avec
`fx.bloom: false` ou `resize('low')`. Quand le bloom et la composition sont tous deux coupés, le resolve transfère
la couleur directement dans le framebuffer de l'écran. Si un post-traitement est actif, il reçoit la scène résolue
comme avant. `fx.msaa: false` coupe le MSAA ; l'option omise garde le comportement historique lié au bloom.

`fx.shadows` commande les ombres ; `fx.shadowMapScale: 1|2` change la taille de l'atlas dans les capacités ouvertes
à la création. L'atlas seul est remplacé quand sa taille change. Les programmes, la géométrie, le contexte et les
cibles couleur sont conservés. Les caches MSAA, SSR et ombres survivent à l'alternance de vues puis sont libérés
après 120 rendus sans usage. Les échecs d'allocation ne déclenchent pas de tentative coûteuse à chaque image.

`stats.msaa` donne le nombre d'échantillons effectif ; `stats.shadowMapSize` le côté de l'atlas complet ;
`stats.shadowTileSize` le côté de sa tuile. Les deux dimensions valent zéro lorsque les ombres ne sont pas utilisées.
Les capacités du GPU restent déterminantes. Les shaders, le backend WebGPU et la simulation ne changent pas.

## Contrôles exécutés

- `python3 tools/build.py` : succès, 34 modules conformes au verrou, runtime et atelier reconstruits.
- `node --test tests/ferro/renderer-targets.test.mjs` : 13 contrôles réussis. Les appels de production
  `create`, `resize`, `draw` et `dispose` sont exercés avec une frontière WebGL instrumentée : allocations,
  libérations, restauration du contexte, destination du resolve MSAA, ombres forcées en qualité basse,
  limites de texture, cache de capacité actualisé à la restauration du contexte et échecs partiels d'allocation.
- `node --test tests/ferro/*.test.mjs tests/recipes.test.cjs` : 137 contrôles, 136 réussis, zéro échec bloquant,
  un TODO préexistant sur la glissade d'un cube en pente dans le solveur physique.

## Portée

Le contrôle instrumenté vérifie les commandes et la durée de vie des ressources, pas la compilation réelle des
shaders ni le rendu d'un GPU. Aucun nouveau résultat visuel ou FPS matériel n'est revendiqué. La qualification
des hôtes EMPRISE et BITUME est consignée séparément lors de leur intégration. `qualification.json` garde l'état
exécuté et les validations encore à compléter.

## Qualification des hôtes, 18 novembre 2026

BITUME 0.2.29 : 46/46 suites Node, verrou 34/34, build reproductible. EMPRISE (base 767a867) : installation isolée, build et verrou 34/34 réussis ; huit suites de rendu sur douze passent. Les quatre échecs sont identiques avec FERRO 0.3.5 publié et ne sont pas attribués à 0.3.6. Deux sont déjà présents avec le renderer du HEAD EMPRISE, les deux autres concernent des attentes historiques de flags de buffers. Voir emprise-qualification.json. Aucun changement publié dans EMPRISE. Aucun nouveau rendu navigateur ou gain GPU revendiqué.
