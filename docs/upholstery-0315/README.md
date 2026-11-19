# FERRO 0.3.15 — cuir et tissu procéduraux

## Contrat

Cette version part du canon 0.3.14, commit `85ba941709bb304cbc34f8beb7baab0639321919`.
Elle ajoute deux recettes optionnelles à `FRender.materials` :

| Recette | ID | Famille | Repli hôte ancien |
|---|---:|---:|---:|
| `fineLeather` | 28 | 7 | 7 |
| `wovenFabric` | 29 | 18 | 18 |

Le cuir possède des pores arrondis et de faibles plis irréguliers. Le tissu possède un fil fin et une trame
oblique déformée. Le domaine suit les coordonnées locales ; la graine issue de la teinte reste
indépendante de la position dans le monde et de la longueur variable des pièces animées. Les dérivées filtrent le détail avant
qu'il ne devienne sous-pixel. Les normales sont perturbées avec une pente maximale de 0,35 ; les sommets,
silhouettes, profondeurs et géométries de collision restent identiques.

Les deux recettes sont non métalliques et conservent la teinte fournie par l'hôte. Elles utilisent le
champ `mat` existant : aucun fichier de texture, chargement réseau, nouvel attribut d'instance ou passage
de rendu. Le repli Canvas garde la teinte mate et n'essaie pas de simuler le microrelief.

Les anciennes matières 0–27 restent sur leurs chemins existants. Les sources modifiées du moteur sont
`renderer.js`, le fragment monde généré dans `webgpu-shaders.js`, le catalogue autorisé de `recipes.js`
et le numéro de version de `engine.js`. Les nouvelles recettes sont aussi proposées dans l'atelier.
PhysX, son WASM et les autres modules restent identiques à 0.3.14.

## Qualification

La suite Node canonique couvre les familles, les instances, le repli Canvas et les contrats existants.
Les empreintes textuelles des programmes du test d'ombres ont été régénérées explicitement, car le
fragment commun contient désormais les deux recettes. Les huit empreintes de séquences d'appels GL,
avec et sans foule, restent celles de 0.3.10 ; aucune assertion de comportement ni seuil n'est relâché.

`tests/ferro/renderer-upholstery-egl.py` compile et exécute le véritable GLSL sous EGL/Mesa, sur des
plans procéduraux. Il vérifie l'identité des pixels pour chacun des anciens IDs 0–27 dans cette scène,
le relief proche, l'atténuation lointaine, les teintes et l'ancrage du grain après translation et rotation.
Les sorties de diagnostic remplacent seulement la sortie d'éclairage pour mesurer les normales et la
rugosité calculées par la production. La rugosité moyenne mesurée est environ 0,60 pour le cuir et
0,88 pour le tissu. Les sources des sommets et de profondeur sont inchangées.

Le fragment WGSL est régénéré et validé par Naga 30.0.1. Seuls le fragment monde et son empreinte de
source changent ; les autres programmes restent identiques. Ce contrôle ne constitue pas une capture
de pixels WebGPU.

EMPRISE est comparé dans une copie isolée, avec ses assertions de tests inchangées : **10/12 sur 0.3.14
et sur 0.3.15**. Les échecs `webgpu-renderer` et `renderer-overlay` ont des journaux identiques avant/après.
Les 79 fichiers hôtes contrôlés restent inchangés. Le build complet demeure bloqué par l'absence connue
de `src/city-data.js` ; aucune donnée de remplacement n'est créée et EMPRISE main n'est pas modifié.

L'adaptateur cockpit BITUME est qualifié séparément : 112 poses avec propriétés identiques hors matière,
empreintes de toutes les formes identiques, 33 contrôles voiture et 14 contrôles PhysX réel réussis.
Il ne modifie ni articulation ni maillage. La propagation du moteur passe par `tools/install-ferro.py`.

La sonde logicielle 512×512 mesure environ 0,23 ms par rendu de la surface historique et 0,30 ms pour
la recette enrichie, dans cette scène seulement. Ces nombres ne prédisent ni les FPS matériels ni le coût du jeu.
Le jeu complet dans un navigateur, les pixels WebGPU et les performances matérielles ne sont pas
qualifiés par cette livraison. Les comptes et empreintes de construction sont dans `qualification.json`.

## Vérification de reprise — 19 novembre 2026

La reprise conserve aussi la table d’empreintes historiques du sol et contrôle explicitement les huit profils
hôtes dans le test d’ombres. Les modules de production restent ceux du candidat qualifié ci-dessus.
Les 23 contrôles ciblés des ombres et du catalogue réussissent. Une reconstruction retrouve exactement les
47 fichiers distribués et l’archive déjà produite deux fois à l’identique. Le reçu compact complémentaire est
`qualification-reprise.json` ; les journaux bruts ne sont pas publiés.

## Reproduire

```sh
python3 tools/build.py
node --test tests/ferro/*.test.mjs tests/recipes.test.cjs
python3 tests/ferro/renderer-upholstery-egl.py --baseline /chemin/vers/0314/renderer.js --output /chemin/vers/resultats
```

Le test EGL demande Node, Python, NumPy, Pillow, EGL et OpenGL. Les journaux complets et images de
sonde ne sont pas des assets du moteur et ne sont pas inclus dans la distribution.
