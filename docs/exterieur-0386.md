# FERRO 0.3.86-exterieur.1

## Profil extérieur WebGPU

Activer `naturalLighting: true` uniquement pour un hôte de plein air qui utilise les matières du catalogue et les nappes naturelles. Le chemin standard et le profil `ombresPhoto` gardent leur priorité de compatibilité. Le profil de plein air utilise une seule lumière solaire, les sources ponctuelles, des ombres filtrées, une réflexion du ciel, un éclairage diffus enveloppant de la peau et la transmission du feuillage. Il ne couvre ni les finitions de carrosserie ni les intérieurs du programme général.

Le générateur compile deux fragments à partir des mêmes recettes. Les objets traitent la bibliothèque, les fibres et la peau. Les nappes opaques, y compris les nappes rigides colorées par sommet, traitent la stratification et le microrelief minéral. Les coordonnées du terrain se déforment à basse fréquence pour casser la répétition. Les lectures avec gradients explicites conservent le filtrage anisotrope demandé par l’hôte. Les parties masquées des objets conservent leur découpe. Le ciel occupe le plan lointain après les opaques, avant l’eau transparente, sauf présence d’un fond dessiné par l’hôte.

Les ombres de contact utilisent la moitié de la largeur et de la hauteur puis une reconstruction bilatérale avec la profondeur native. Leur échantillonnage se fait au centre des pixels de profondeur, pour éviter des bandes de quantification. Le film, les couleurs des objets et les normales restent à pleine définition. En l’absence de premier plan séparé, la composition lit directement le résultat du film. Le réglage facultatif `optique.contours` lisse les ruptures diagonales de profondeur en l’absence de MSAA.

Le lecteur des commandes indirectes ignore les octets d’alignement après la dernière commande. Pour le comptage des triangles avec `setProfiling(true)`, additionner `stats.triangles`, `stats.observation.triangles` et `stats.observation.ombre`. Les deux derniers compteurs arrivent de façon asynchrone.

## Reproduction

```sh
python3 tools/build-render-shared.py
python3 tools/webgpu-shaders.py --only exterior,landscape,cloudscape
python3 tools/install-ferro.py emprise .
python3 tools/build.py
node --test --test-concurrency=3 tests/ferro/*.test.mjs tests/recipes.test.cjs
```

Qualification locale du 15 décembre 2026 sur Mac M5. Les 296 tests passent. Dans une copie isolée d’EMPRISE, le jeu atteint sa première partie WebGPU sans erreur de console. L’hôte DESERT conserve 35 modules identiques, ses deux parcours de rendu sont contrôlés séparément. BITUME et METAL conservent leurs révisions installées.
