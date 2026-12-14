# FERRO 0.3.85-matieres.1

Branche de travail issue de 240579bbaaefcb916b7ce1064293ae86bfc68c00, version 0.3.84 du moteur. Le profil officiel desert installe les mêmes 35 modules que les quatre autres profils. L’hôte sélectionne les modules utilisés et conserve la géométrie, les teintes et la simulation.

## Emploi

Passer `materialDetail: true` et, si la carte le permet, `materialAnisotropy: 16` à la création du rendu. Le filtre reste à 8 par défaut. Les variantes utilisent les identifiants de `FRender.materials`. Les distances, positions locales et dimensions sont en mètres. Utiliser une surface objet pour les pièces mobiles et des nappes `vertexTint: 'smooth'` pour le sol. La compilation WebGL2 garde le programme historique sans l’option. WebGPU utilise le programme commun avec un uniforme d’activation. Les recettes réservées restent adressées uniquement par leur identifiant.

| Recette | Source du motif | Paramètres |
| --- | --- | --- |
| coastalGround | Couche de terrain dominante, couche 4 du gravier, dépôts et grains analytiques | La teinte continue distingue les sables, la terre et la végétation. L’humidité est apportée par la teinte et la pluie |
| linenCanvas | Armure unie à relief croisé, irrégularités locales et fibres | 536 et 473 fils par mètre |
| weatheredBrass | Brossage, taches de corrosion et rugosité couplée | Le pigment fixe la couleur de fond |
| faceSkin, bodySkin | Pigmentation volumique et pores filtrés | Axe du visage vers −Z. Le masque du visage dépend des proportions du modèle |
| leftPalm, rightPalm | Couche cutanée, plis orientés, empreintes et extrémités | Doigts vers −Y, paume vers −Z. Le cadran 18.0625 reste distinct |

Le bois, les écorces, les pierres, les métaux, le cuir, les tissus et les feuilles reçoivent une finition de proximité selon le matériau choisi. Son poids s’annule à sept mètres au plus tard. La taille projetée du pixel atténue les fréquences non résolues. WebGL2 utilise les motifs analytiques et ne reproduit pas toutes les couches calculées sur le GPU.

## Qualification locale du 15 décembre 2026

Les programmes monde et photo, y compris les fragments masqués, sont produits par le générateur et le compilateur Naga du dépôt. Le verrou de référence est régénéré avant construction du paquet. Les 293 tests de la suite canonique passent, y compris les empreintes des programmes WebGL2 historiques, les appels GL, les cinq installations isolées et le contrôle des identifiants. Le test de projection avec SwiftShader a été relancé après expiration sous forte charge et passe dans la suite finale.

Une extraction isolée d’EMPRISE cc004826a506e6979eaaec217748fe85d5cd6ac5 a été reconstruite et lancée en WebGPU dans Chrome hors ligne, du titre à la première scène sans erreur de console. Sur les sept scripts historiques de tests/hosts/emprise, cinq passent. Le contrôle renderer-overlay recherche une ancienne séquence de source et webgpu-renderer attend trois passes de bloom contre sept observées. Les mêmes échecs existent sur 0.3.83 avant cette intervention. Ces fichiers restent intacts.

L’installateur est vérifié sur des répertoires temporaires. Aucun changement appliqué aux sources des autres jeux. La qualification ne couvre pas leurs parcours complets.
