# Qualification de FERRO 0.3.55 dans l’hôte EMPRISE — 12 décembre 2026

## Résultat

La propagation des **35 modules** de FERRO 0.3.55 est vérifiée depuis les sources et depuis le
package reconstruit. Les copies conservent leurs SHA-256 canoniques. Dans le snapshot exact du
`main` actuel d’EMPRISE, le cœur se charge dans l’ordre réel du build, les adaptateurs de géométrie
et navigation restent accessibles, une recette se reproduit à l’identique, la capsule rencontre
un mur et une sauvegarde physique reprend avec les mêmes empreintes pendant 60 pas.

Ce résultat est une qualification d’intégration ciblée. **La migration complète d’EMPRISE n’est
pas déclarée validée** : deux de ses sept anciens contrats de rendu échouent déjà avec son propre
moteur 0.3.3, et leur premier échec a changé depuis. La comparaison plus étroite de FERRO 0.3.52
à 0.3.55 ne montre aucun nouvel échec sur les contrats exercés. Aucun dépôt hôte ni site n’a été
modifié ou publié.

Un complément actuel de **six tests réussis** vérifie maintenant les intentions de ces anciens
contrats sur les renderers complets : projection proche, packing et mises à jour d’instances,
conservation des sources SSR, dépendances du bloom HDR et uploads statiques. Les anciennes
archives de tests restent intactes et leurs échecs restent visibles.

## Références réellement contrôlées

| Référence | Commit | Situation |
|---|---|---|
| FERRO candidat | `e90ded6` | Branche `claude/ferro-sols-20261210`, version 0.3.55 ; shaders déjà générés sur Mac en amont. |
| FERRO `main` | `6cb49bcab2a4da0fad4dd1058907da38dc7d6318` | Version 0.3.52, 35 modules ; témoin de la dernière évolution du moteur. |
| EMPRISE `main` | `cc004826a506e6979eaaec217748fe85d5cd6ac5` | Hôte 0.6.8, manifeste/verrou FERRO 0.3.3, 34 modules. |
| FERRO `v0.3.3` | `7ced617209c510810e284de6e93744674625ef74` | Les 34 modules correspondent exactement aux SHA-256 du verrou d’EMPRISE. |

Le `main` privé d’EMPRISE et ses fichiers ont été lus par le connecteur GitHub. Les huit blobs
déjà présents dans `tests/hosts/emprise/SOURCE.json` correspondent à son arbre actuel. La petite
fixture `BUILD-CONTRACT.json` conserve seulement l’ordre des 22 modules publics à charger et les
SHA des deux blobs privés contrôlés (`FERRO.json`, `build.py`). Aucune copie nouvelle de leur
implémentation privée n’est ajoutée au dépôt public. Les sources du jeu et les sept tests déjà
archivés restent inchangés.

Le clone HTTPS privé a été refusé faute d’authentification locale. La qualification utilise donc
ce snapshot identifié, pas un clone intégral ni une ville de remplacement.

## Défaut de propagation corrigé

L’ancien `install-ferro.py` copiait les modules un par un et ne lisait les suivants qu’au moment
de les copier. Une source manquante vers la fin laissait les premiers fichiers de l’hôte déjà
écrasés, avec son ancien verrou. Ce comportement a été reproduit dans un répertoire temporaire :
après l’erreur `FileNotFoundError`, le premier module contenait déjà la nouvelle version.

L’installateur prépare maintenant toutes les données avant la première écriture :

- Toutes les sources déclarées et le vérificateur de verrou doivent être lisibles.
- Dans un checkout canonique, la version, les identifiants, les chemins et les SHA-256 doivent
  correspondre au verrou de référence.
- Dans une distribution, les SHA-256 et tailles doivent correspondre au manifeste du package.
- Les octets vérifiés sont conservés pour la phase de copie ; le verrou de l’hôte est écrit en
  dernier, après les modules et les fichiers associés.

Les règles et fichiers propres à l’hôte ne sont pas réécrits. La préparation évite une
installation partielle due à une référence incomplète ou corrompue. Elle ne prétend pas rendre
atomique une écriture de plusieurs fichiers face à une panne de disque ou de permissions pendant
la copie.

Le workflow de release historique `python3 tools/install-ferro.py emprise "$PWD"` reste
possible dans le checkout canonique : cette opération locale régénère son verrou après une
modification voulue des sources. Elle ne propage rien dans un autre hôte. Toute destination
externe continue d’exiger le verrou canonique à jour ; les distributions exigent leur manifeste.

Huit nouveaux tests couvrent les fichiers manquants tardifs, une source corrompue, la mauvaise
version du verrou, le vérificateur absent, la correspondance des chemins Bitume, un package
valide, un vérificateur de package corrompu et la régénération du verrou canonique. **8/8 passent** ; dans les cas de refus, l’arbre
de destination reste identique octet pour octet.

## Qualification de l’hôte

`tools/qualification-opacity-emprise.py` utilise désormais l’installateur réel et le verrou
complet, au lieu de copier seulement quatre fichiers de rendu. Il vérifie l’identité de chaque
module et la conservation des fichiers du snapshot. Le contrôle complémentaire
`current-core.mjs` charge les **22 modules du cœur dans l’ordre vérifié du build d’EMPRISE**.
Les 13 modules optionnels supplémentaires sont installés et vérifiés ; leur seule présence
n’est pas présentée comme une utilisation par EMPRISE.

| Contrôle | FERRO 0.3.3 | FERRO 0.3.52 | FERRO 0.3.55 |
|---|---|---|---|
| Identité des modules installés | 34/34 | 35/35 | 35/35 |
| Cœur, adaptateurs, recette, collision, restauration | Réussi | Réussi | Réussi |
| Horodatage réel du jeu | Réussi | Réussi | Réussi |
| Transfert des incidents de backend | Réussi | Réussi | Réussi |
| Choix et repli des backends | Réussi | Réussi | Réussi |
| Cycle de récupération du renderer dans le vrai code du jeu | Réussi | Réussi | Réussi |
| Contrat des biais d’ombres | Réussi | Réussi | Réussi |
| Ancienne extraction du bloc overlay | Échec : `packOverlay` absent du harnais | Échec : délimiteur source introuvable | Même échec que 0.3.52 |
| Ancien contrat WebGPU | Échec : `128 !== 0` | Échec : `7 !== 3` passes de bloom | Même échec que 0.3.52 |

Les deux tests rouges sont conservés et leurs journaux sont archivés. Pour la comparaison
0.3.52 → 0.3.55, les signatures **et les journaux normalisés complets** doivent être identiques.
Le rapport distingue `allHostTestsPassed: false` de `noNewFailures: true`. Pour la comparaison
0.3.3 → 0.3.55, `noNewFailures` reste **false** : deux tests déjà rouges ne prouvent pas à eux
seuls une absence de régression quand leur échec diffère. Aucune assertion du test original
n’a été supprimée pour obtenir du vert.

### Compléments actuels : six tests verts

`current-overlay.mjs` appelle les vrais `create`, `setWorld` et `draw` des renderers WebGL2 et
WebGPU. Il vérifie les matrices effectivement envoyées, la visibilité mathématique de l’arme et
du flash à 8–9 cm, leur plan de coupe séparé, puis le retour à la projection du monde. Les octets
empaquetés doivent changer quand la position ou la couleur changent, réutiliser les buffers et
cesser d’être dessinés après retrait. Le chemin WebGPU vérifie que le SSR lit la couleur du monde
préservée avant l’arme et la profondeur du monde résolue avant l’effacement du plan proche.

`current-webgpu.mjs` vérifie les quatre niveaux du bloom (quart à trente-deuxième de la taille),
chaque dépendance de texture à la réduction et à la remontée, l’accumulation et la composition
unique. **Les uniformes sont lus à la soumission de la file, après toutes les écritures**, et non
pendant l’encodage : partager accidentellement un UBO entre passes serait détecté. Les valeurs
du préfiltre, des trois réductions, des trois remontées et de la composition restent distinctes.

Le contrat d’upload suit le vrai hôte, qui conserve `revisionedMeshes: true` lors de `setWorld`
et `updateWorld` : aucun renvoi sur contenu inchangé, une seule rangée modifiée par recoloration,
deux rangées pour un doublon, retour à une rangée après retrait, puis delta explicite et
libération du buffer supprimé. Les octets réellement associés aux commandes de dessin sont
contrôlés, pas seulement les compteurs. Un test distinct montre que quitter le mode révisionné
reconstruit une fois les empreintes de contenu ; les modifications ultérieures sans numéro de
révision sont alors détectées. Ce changement de mode explique un piège de l’ancien scénario ;
il n’est pas assimilé à une régression du chemin utilisé par EMPRISE.

Ces six contrôles utilisent des interfaces GPU instrumentées : les fonctions de production sont
exécutées, mais aucun shader ni pixel n’est simulé ou validé. Le rapport ajoute
`currentCandidateContractsPassed: true` sans modifier le verdict historique
`allHostTestsPassed: false`.

### Exécution dans la suite standard

`tests/ferro/emprise-current.test.mjs` crée un hôte temporaire, y copie seulement le contrat
public et les tests actuels, puis appelle le véritable installateur et le vérificateur de
verrou. Le cœur doit ensuite fonctionner et les six contrats de rendu réussir sans saut.
Le sous-processus Node est un lanceur distinct : il ne conserve pas `NODE_TEST_CONTEXT` du
test parent, qui supprimerait autrement son rapport TAP. La commande de la suite habituelle
`node --test tests/ferro/*.test.mjs tests/recipes.test.cjs` inclut ce point d’entrée sans
modification du workflow principal de qualification.

Le test enveloppant passe, avec **six contrats exécutés et zéro ignoré**. Il ne représente pas
un septième contrat de rendu : les six sont déjà compris dans le total ciblé de 21.

### Correction de l’appel du workflow opacity

La relecture a trouvé un appel devenu incomplet : `qualification-opacity.yml` ne reconstruisait
que quatre fichiers de rendu du témoin, alors que le nouvel outil installe et vérifie le moteur
complet. Seule sa préparation a été corrigée. Elle crée maintenant un worktree détaché complet
au **même `BASELINE_REF`**, vérifie le commit résolu et la présence de chaque fichier suivi,
puis conserve l’arbre Git dans la provenance. Les autres étapes, commandes, conditions,
attentes et seuils sont inchangés.

Les deux blocs exacts extraits du workflow ont été exécutés localement avec le comportement
Bash de CI (`--noprofile --norc -e -o pipefail`) :

- Préparation : **exit 0**, témoin `7de089805ba04465d48684085a79a84fa6160b26`, FERRO 0.3.15,
  **502/502 fichiers suivis présents**. Candidat identifié : `8042516cd10061814419191d22580445ccb0b721`.
- Qualification EMPRISE : installation vérifiée **34/34** sur le témoin et **35/35** sur le
  candidat 0.3.55 ; cœurs et cinq anciens contrats réussis sur les deux ; six contrats actuels
  réussis sur le candidat. **Exit 1 conservé**, `noNewFailures: false`.

| Ancien contrat | Témoin inchangé 0.3.15 | Candidat 0.3.55 |
|---|---|---|
| Overlay | `ReferenceError: photoOverlay is not defined` dans le harnais d’extraction | Délimiteur source introuvable : `assert(start>0&&end>start)` |
| WebGPU | Upload : `128 !== 0` | Nombre de passes de bloom : `7 !== 3` |

L’appel n’est plus bloqué par une référence incomplète. Le résultat rouge indique que ces deux
vieux harnais ne fournissent pas une preuve d’absence de régression entre ces versions : leurs
échecs diffèrent. Aucune signature ni assertion n’a été ajoutée ou assouplie pour rendre cette
comparaison verte. Le workflow spécialisé conserve donc cette barrière. Ces exécutions ne
comprennent pas une nouvelle génération Naga, les pixels EGL, les autres étapes ni un run
GitHub Actions complet. Les preuves exactes sont dans `workflow-opacity/`.

## Autres vérifications et limite de l’environnement

- Le verrou FERRO 0.3.55 passe. Le build du runtime et de l’éditeur passe après récupération du
  dossier `editor/` initialement omis du checkout partiel.
- Suite normale initiale du **12 décembre 2026, avant les nouveaux tests d’outillage** :
  **265 tests réussis sur 266** avec Node 24.24.0 et Python 3.12.16.
  L’unique échec est le test WebGL2 qui lance `/usr/bin/chromium` : son script existe mais son
  binaire `/usr/lib/chromium/chromium` est absent. Ce test n’a donc pas exercé le renderer.
  L’orchestrateur a ensuite signalé que Chrome 159 extrait séparément reste bloqué au démarrage
  par l’environnement (socket Unix interne refusé avant CDP). La suite complète n’a pas été
  relancée pour reproduire inutilement ce blocage.
- Après modification de l’installateur et reconstruction du runtime : **15/15** contrôles
  ciblés passent (8 tests installateur et 7 tests du package/API commune).
- Compléments actuels EMPRISE : **6/6**, soit **8 + 7 + 6 = 21 contrôles ciblés réussis**.
- Une installation depuis le package réel reconstruit confirme à nouveau **35/35** identités.
- Les sources renderer, les shaders générés, `render-shared.js`, la version et le verrou moteur
  sont inchangés par ce lot. Le ZIP et le manifeste de distribution changent uniquement pour
  intégrer l’installateur corrigé.

Aucune mesure de GPU matériel, aucun chiffre de FPS et aucune validation visuelle en mouvement
ne sont produits ici. La ville complète d’EMPRISE, les entrées matérielles et les parcours de
jeu ne font pas partie de cette preuve. Les compléments actuels couvrent les intentions des deux
vieux harnais ; une exécution réelle du jeu et de ses shaders reste nécessaire avant une
propagation de production.

## Refaire les contrôles

Depuis un checkout FERRO complet, avec un checkout canonique 0.3.52 séparé :

```sh
python3 tools/build.py
node --test tests/ferro/*.test.mjs tests/recipes.test.cjs
python3 tools/qualification-opacity-emprise.py \
  --baseline /chemin/ferro-0.3.52 \
  --output /chemin/temporaire/qualification-emprise
```

La commande de comparaison sort à zéro seulement si le cœur chargé fonctionne et que les
contrats exercés ne présentent aucun échec nouveau ou différent de ceux explicitement connus.
Le JSON conserve toujours le résultat intégral des tests. Pour tester une migration depuis
l’hôte actuellement installé, utiliser aussi le tag 0.3.3 ; le résultat rouge documenté doit
rester visible.

L’option `--host-checkout /chemin/prive/emprise` vérifie en lecture seule les blobs du contrat
réel, son ordre de chargement et **tous** ses modules verrouillés. Aucun code privé n’est copié
dans les rapports. La fonction a été exercée sur un témoin reconstruit à partir des blobs
identifiés et des 34 modules exacts de 0.3.3 : le témoin passe et une modification du build privé
est rejetée. Ce témoin ne constitue pas un checkout complet ni un essai du jeu.

Preuves : `RESULTATS.json`, `emprise-0352-0355.json`, `emprise-033-0355.json`, journaux dans
`logs/`. Aucun commit, push, merge, déploiement ou déclenchement CI n’a été fait par ce lot.
