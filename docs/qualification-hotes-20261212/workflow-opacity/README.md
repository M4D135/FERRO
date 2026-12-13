# Correction de l’appel opacity — 12 décembre 2026

Le nouvel outil EMPRISE installe l’ensemble du moteur et contrôle son verrou. Le workflow ne
lui fournissait encore que quatre fichiers renderer. La préparation utilise désormais un
checkout canonique complet au commit **inchangé** `7de089805ba04465d48684085a79a84fa6160b26`.
Seul ce bloc du workflow a changé ; une comparaison structurelle a vérifié que toutes les
autres étapes et leurs paramètres sont identiques.

| Commande exercée | Résultat observé |
|---|---|
| Bloc exact « Prepare exact baseline and provenance » | Exit 0 ; version 0.3.15 ; 502 fichiers suivis présents ; arbre `403c9c99102559ae2a15c9cba953b4f7ce0756a4`. |
| Bloc exact « Qualify pinned EMPRISE pilot renderer hooks » | Exit 1 ; installations 34/34 et 35/35, cœurs réussis, anciens échecs différents, six contrats actuels réussis. |
| `node --test --test-reporter=tap tests/ferro/emprise-current.test.mjs` | Exit 0 ; hôte temporaire réellement installé, cœur et six contrats de rendu réussis, zéro contrat ignoré. |

Les deux blocs ont été extraits de la version modifiée du YAML et exécutés avec Bash
`--noprofile --norc -e -o pipefail`. Le candidat identifié est `8042516cd10061814419191d22580445ccb0b721`.
La correction du workflow et le nouveau point d’entrée Node étaient alors des modifications
locales ; leurs SHA-256 sont conservés dans `execution.json`.

La comparaison doit rester rouge : l’overlay échoue sur `photoOverlay` absent avec 0.3.15,
sur son délimiteur source avec 0.3.55 ; WebGPU échoue sur `128 !== 0`, puis sur `7 !== 3`.
Des premiers échecs différents ne suffisent pas à établir l’absence de régression.
Le rapport maintient donc `noNewFailures: false`, même si les six contrats actuels passent.
Les snapshots historiques, le témoin, les signatures et les attentes n’ont pas changé.

`source.json` identifie les commits et arbres ; `execution.json` décrit les commandes,
codes de sortie et empreintes. `emprise-report.json` conserve les résultats et SHA des modules.
Les quatre journaux d’échec et les journaux de préparation, comparaison et enveloppe Node
sont joints. Le test enveloppant est découvert par `tests/ferro/*.test.mjs` ; il réexécute les
six contrats déjà comptés dans les 21 contrôles ciblés, sans ajouter un nouveau contrat.

Seules ces commandes ont été exercées pour cette correction. Aucune exécution complète de
GitHub Actions, nouvelle génération de shaders, validation de pixels EGL, exécution de
navigateur ni mesure de GPU matériel n’est revendiquée.
