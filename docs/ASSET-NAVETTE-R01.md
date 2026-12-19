# Navette R-01 (catalogue natif optionnel)

Le catalogue `FERRO.json` expose `navette-r01` et sa dépendance
`navette-r01-source`. Ce modèle original est généré par C++20, au
chargement choisi par l’hôte ; pas de bitmap, modèle importé, réseau,
caméra, scène, son, logique de jeu ni activation automatique. Le paquet
natif distribue les deux en-têtes dans `modules/` ; le JavaScript des
moteurs et de l’éditeur ne charge pas ces en-têtes.

```cpp
#include "FerroNavetteR01.hpp"
auto navette = ferro::assets::r01::creer();
```

Repère : droite +X, bas +Y, nez +Z, origine du générateur conservée.
Coordonnées livrées en mètres : seule la position est multipliée par
0,01, pas les normales. Si l'hôte change la chiralité, convertir les
normales et inverser l’enroulement des triangles. Les couleurs de
matière sont linéaires ; l’hôte fournit sa lumière et sa finition.

| Ordre | Groupe | Triangles |
|---:|---|---:|
| 0 | Émail | 940 |
| 1 | Métal | 730 |
| 2 | Sombre | 1084 |
| 3 | Ambre | 242 |
| 4 | Pilote | 960 |
| 5 | Visière | 440 |
| 6 | Verrière | 144 |

Total **4 540** triangles non dégénérés, dont 4 396 opaques, enveloppe
1,34 × 0,73 × 2,31 m. Dessiner 0 à 5 d’abord, en test/écriture
profondeur. Dessiner 6 ensuite, test profondeur sans écriture,
faces avant seulement, alpha de base 0,23 ; produire RGB prémultiplié
pour le mélange. La visière du casque (lot 5) reste opaque.

## Provenance et comptage

Archétype original `Ricochey@ccb19cd`, puis coque, casque et verrière
`ac7719a`. Le header de `07a2b3a` est identique octet pour octet aux
versions Mac 0.1.8 (`ebdb94b`), candidat Mac 0.1.9 (`b7a946b`) et
candidat Windows 0.1.9 (`b03be94`). SHA-256 du header source :
`e54ed93e036824e2155711f00623ebb8adaedd59cd61881e4bb3cc6fe7c93f10`.
Le chiffre de 4 468 était **le total de la révision antérieure**
`ac7719a`, pas un sous-ensemble des 4 540 actuels. Le diff ajoute deux
échangeurs symétriques (36 triangles chacun) sans altérer la verrière.

```sh
c++ -std=c++20 -O2 -Isrc/ferro/assets tests/ferro/navette-r01.cpp -o /tmp/navette-r01
/tmp/navette-r01 /tmp/navette-r01-metres.txt
python3 tools/check-ferro-lock.py
python3 tools/build-ferro-runtime.py --output /tmp/ferro-navette/runtime
```

Le test autonome valide chaque position/normale par rapport au générateur,
les triangles, les groupes et le contrat du vitrage. Le texte en mètres
est une preuve d’export, pas un actif chargé par le moteur. Aucun matériau
satin, logique Dub, élément de HUD ou actif tiers inclus. Aucun jeu
hôte modifié ou rendu réel revendiqué.
