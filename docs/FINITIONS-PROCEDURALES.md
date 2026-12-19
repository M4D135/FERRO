# Finitions procédurales portables

Module optionnel `finishes`, exposé par `ferro-render-extras.js` ou
`modules/finishes.js` (global `FFinishes`). Le moteur n’applique rien
automatiquement. Aucun objet, nom de scène, modèle, son ou texture
raster de Ricochey n’est incorporé.

- `inscription(u, v, options)` : gravure animée sur le repère local du
  matériau en mètres. Utiliser un temps en secondes ; régir `amount` par
  la visibilité choisie par l’hôte. `beat` et `beatAmount` n’affectent
  que la lumière et restent facultatifs. `footprint` est la taille
  projetée du pixel en cellules, `seed` un entier 32 bits non signé.
  Le résultat est une couverture et la pointe locale. Ceci est la
  recette de référence CPU, ou de précuisson, pas un fragment temps réel
  des moteurs WebGL/WebGPU.
- `finiInscrit({base,roughness},sample)` : albédo RGB linéaire,
  rugosité et RGB émissif. L’incidence, l’occultation, le tonemapping,
  les reflets et la projection restent à la charge de l’adaptateur.
- `atelier({width,height})` : carte lat-long RGBA32F linéaire, source
  procédurale pour éclairage d’un studio par boîte lumineuse. Défaut
  256×128, maximum 1024×512. Générer une fois, pas par image ;
  conversion half-float ou cubemap/mip selon l’hôte.

## Provenance et exclusions

Gravure : motifs originaux et équations de `Ricochey@6bf1d37`,
`source/ferro/moteur/Jeu.metal` ; aucun contenu de film.
Éclairage : reformatage portable du générateur original `Ricochey@e693e07`,
`source/ferro/moteur/environnement.py`. L’éclairage n’est ni une photo
ni un panorama tiers. Les PNG/GLB historiques ne sont pas redistribués
(licence non établie, dépôt FERRO procédural). Les vitrines, bonus,
règles, shaders de composition et niveaux restent hors périmètre.

La condensation n’est pas dupliquée : elle est déjà opt-in dans le FERRO
canonique depuis `635ccd1`. Écorce, feuilles et vent hiérarchique sont
aussi déjà présents (`6cb49bc`). Pas de modification des shaders, des
adaptateurs des jeux ni du checkout expérimental de matériaux.

## Recette et limites

`node --test tests/ferro/procedural-finishes.test.mjs`,
`python3 tools/check-ferro-lock.py` puis `python3 tools/build.py`.
Le paquet a été chargé localement à partir des extras construits.
Les 2 097 152 canaux du panorama 1024×512 actuel ont été comparés à
la référence Python native (demi-flottants) : erreur absolue maximale
0,000976563 ; 42 valeurs sur seuil de conversion divergent après
réarrondi half du Float32, soit moins de 0,003 %. Les témoins temporels,
l’atténuation à distance, l’invariance à dose nulle et les bornes PBR
sont testés. Aucun rendu du studio sur un GPU Web ni essai dans le jeu
EMPRISE réel n’est revendiqué par ce lot.
