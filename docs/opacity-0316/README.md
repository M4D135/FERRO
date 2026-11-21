# FERRO 0.3.16 — fondu sans changement d'éclairage

Le cerf de BITUME 0.2.87 changeait de matière dès le premier instant du fondu :
la passe FX remplaçait ses matériaux par le rendu simplifié des effets, sans
reprendre le soleil et les ombres du rendu opaque. Un alpha proche de 1 ne
pouvait pas conserver son aspect.

## Contrat du moteur

Une propriété facultative `opacity` réduit maintenant la couverture d'un objet
opaque, sans changer sa matière, son éclairage ou sa profondeur. Le masque est
attaché aux coordonnées locales de chaque pièce, indépendant du temps et du
point de vue. Il est partagé par les passes de couleur et de profondeur.
Le rejet de couleur se fait après les calculs de dérivées pour préserver le
modelé des fragments conservés. Les objets sans cette propriété gardent leur
encodage historique ; les particules conservent le contrat `fx` / `alpha`.

Le format reste à 16 flottants par instance. Le correctif n'ajoute ni tampon,
ni passe de rendu, ni tri. Les objets en cours de fondu exécutent leur rendu
habituel avant le rejet de couverture ; aucune amélioration de FPS n'est déduite
de cette modification. La couverture n'est pas une transparence physique.

## Qualification

- `tests/ferro/renderer-opacity.test.mjs` : encodage avec/sans teinte, pools,
  index statique, effets inchangés, empreintes GLSL des shaders WGSL générés.
- `tests/ferro/renderer-opacity-egl.py` : vrai GLSL de production sur Mesa,
  comparaison au moteur 0.3.15, continuité des couleurs, couverture, profondeur,
  ombres et occlusion.
- `.github/workflows/qualification-opacity.yml` : génération Naga verrouillée,
  construction, contrats canoniques complets, pixels EGL, reconstruction et
  conservation des fichiers exacts avec leurs empreintes.

Référence : `7de089805ba04465d48684085a79a84fa6160b26`, renderer SHA256
`4f1aec57d90908d3d8f7b827861c5962409fa22672800551e35634d1a1e272a8`.
Les anciens reçus demeurent historiques. Les images du cerf et la qualification
du jeu complet appartiennent à BITUME ; elles restent requises avant sa livraison.
Le présent jalon de préparation ne déploie aucun jeu.
