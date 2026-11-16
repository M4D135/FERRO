# Éclairage intermittent — FERRO 0.3.2

Le tri des lumières transitoires dépendait de leur puissance instantanée. Un gyrophare clignotant changeait ainsi le rang et parfois la présence de lampadaires constants. Le shader donne aussi un coefficient de 0,27 aux deux premiers rangs, contre 0,13 aux suivants : un changement de rang modifiait donc une autre source lumineuse.

Le champ facultatif `selectionPower` fixe une puissance nominale pour ce classement. La puissance réelle, la couleur, la portée et le clignotement restent transmis normalement, y compris pendant la phase éteinte. Sans ce champ, le comportement existant demeure inchangé. EMPRISE fournit `selectionPower:45` pour ses gyrophares. Le budget reste de huit lumières transitoires ; shaders, ombres, biais et résolution ne changent pas.

Le contrôle GPU utilise le vrai renderer WebGL2 canonique. Le témoin ne remplace que la fonction de sélection par sa version précédente. Huit lampadaires fixes éclairent un sol ; un gyrophare passe par onze puissances, de 0 à 45 puis à 0. Les 672 pixels mesurés sont sélectionnés par intersection analytique avec le sol et se trouvent à au moins 13,01 m du gyrophare, dont la portée est de 10 m.

- Avant : les 672 pixels varient, avec un écart maximal de 13 niveaux RGB.
- Après : aucun pixel ni canal ne varie entre ces phases.
- Aucune erreur WebGL.

Le rapport [light-render.json](light-render.json) conserve le navigateur, les empreintes de source, les rangs et chaque mesure. Les captures montrent les phases [ancienne éteinte](lights-before-0.png), [ancienne allumée](lights-before-45.png), [corrigée éteinte](lights-after-0.png) et [corrigée allumée](lights-after-45.png). Le script de scène [fixture.js](fixture.js) attend `OldRender` et `NewRender`, deux instances du module canonique ; le témoin utilise [previous-selection.js](previous-selection.js). [manifest.json](manifest.json) conserve le commit du témoin et les empreintes des preuves.

Les quatre tests Node du dépôt canonique, `tests/ferro/renderer-lights.test.mjs`, valident également 241 phases, les valeurs invalides, les plafonds, les égalités de score, les budgets et l’absence de mutation. Ils reproduisent dix changements de présence et dix changements de coefficient des lampadaires avec l’ancien tri ; ces changements disparaissent avec la puissance nominale.

Cette mesure isolée s’exécute dans Chromium sur Mac, pas dans Safari ou un iPhone physique. Elle désactive les ombres solaires, le bloom et le MSAA uniquement dans la fixture pour isoler le classement des sources. Elle ne prouve pas la disparition de tout scintillement : les déplacements réels des sources et les contours d’ombre restent des phénomènes distincts. WebGPU partage la même fonction de sélection ; ses pixels n’ont pas été remesurés pour ce correctif.
