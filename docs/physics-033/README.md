# FERRO 0.3.3 — qualification du 16 novembre 2026

PhysX 5.12.0, bindings 2.9.1 et WASM embarqués ; 34 modules identiques dans les quatre jeux. La provenance et les licences du SDK restent sous `third_party/physx/`. Les fichiers de cette page sont des preuves, pas des assets du jeu.

## Vérifications

- Noyau FERRO : 117 tests passés, aucun échec, un TODO historique du solveur FPhysics (glissement après basculement) conservé.
- Vrai PhysX : 9 tests passés, notamment démarrage sans API réseau, contacts, CCD contre un mur de 0,02 unité, capsules Y, filtres, corps cinématique et libération des scènes.
- METAL : suite complète de 1 244 tests, 1 243 réussis, aucun échec et le même TODO historique. Tests de vol, collisions des pièges, sauvegardes, clavier, manette et tactile. Le test des 18 passages de campagne passe avec pilotage du léger en vol.
- EMPRISE : 4 contrôles ciblés de physique, contact et sauvegarde passés. Point de rupture : 17 contrôles passés. BITUME : 28 contrôles passés en parallèle, le seul seuil de construction du décor dépassé (166 ms pour 150 ms) passe isolément ; aucun changement de seuil.
- Les échecs intermédiaires de METAL concernaient le HUD dans les faux DOM de test et les anciennes touches C/G des fixtures. La garde DOM et les fixtures ont été corrigées ; les tests concernés ont été rejoués. Le contrôle de paquet FERRO a été rejoué après sa reconstruction (premier lancement contre le paquet précédent).

## Navigateur

Chrome sur le Mac, préversions HTTPS servies sur le VPS existant. METAL 0.10.0 : lancement, léger en vol, Espace monte de 0 à 3,4 m, C redescend à 2,1 m, boost à 100 %, alternance lourd/léger sur la première préversion. EMPRISE : entrée dans la ville et démo ; BITUME : course de démo ; Point de rupture : partie à 20 000 unités ; atelier FERRO : scène affichée et version 0.3.3. Aucune erreur console observée lors de ces passages.

![Léger en vol, lourd en attente](metal-flight.jpg)

Les entrées Xbox/PlayStation sont simulées par les tests ; aucune manette physique n'a été branchée pour cette qualification. Aucune mesure universelle de FPS, ni validation de tous les navigateurs, n'est annoncée. Le nouveau solveur PhysX est accessible dans les quatre jeux ; leurs corps et sauvegardes historiques ne sont pas tous migrés vers ce solveur.

Les empreintes des préversions sont dans `https-preview-final.json`. Le reçu de déploiement est conservé séparément dans le dossier de travail, afin de référencer les commits effectivement publiés.
