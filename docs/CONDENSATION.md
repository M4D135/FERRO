# Vitre à condensation (option FERRO)

Option de la véritable passe d'effets transparents WebGL2 et WebGPU.
Aucun autre matériau, fichier de texture, maillage ou passe.

```js
const vitre = {
  shape: 'box', p: [0, 0, -4], s: [4, 2.4, .06], r: [0, .38, 0],
  color: [.42, .51, .59], alpha: .26, fx: true, window: true,
  condensation: true
};
renderer.draw(camera, [vitre], options);
```

Placer la face de la vitre dans le plan **XY local**, avec son épaisseur
en Z. La translation, la rotation et l'échelle sont celles de la vitre.
La face opposée reçoit le même motif ; la tranche n'en reçoit pas.
Utiliser une vitre `window: true` avec une opacité ordinaire :
sans la valeur booléenne `condensation: true`, la vitre demeure inchangée.
Cette option n'agit ni sur les autres effets ni sur les surfaces opaques.

Provenance : [Ricochey FERRO, b4732ff](https://github.com/M4D135/ricochey-pack/commit/b4732ffeee322d0cf707b7df60d9945d05e92cb8),
`source/ferro/moteur/Jeu.metal` (`eauCellule`, `eauVitre`). Adaptation
aux mètres, au plan tangent XY et au lobe de verre du moteur commun.
Deux grilles déterministes (37 et 16 cm), calottes elliptiques, liseré
et extinction progressive quand leur diamètre devient sous-pixel.
Pas de bruit temporel, de dépendance au cockpit ni de carte de normales.

La clé est sur l'instance de vitre et non dans le catalogue World de
finitions opaques : elle réutilise le canal matériau du packer partagé
(18 pour la vitre sèche, 18.25 avec condensation), le tri, la profondeur
et la composition translucide existants. Ce port local ne requiert ni la branche World ni ses outils.
La version Ricochey Metal n'est pas modifiée par ce portage.

Qualification : `node --test tests/ferro/renderer-fx.test.mjs`,
`python3 tests/ferro/window-dew.py` (Chrome Mac, WebGL2 et WebGPU réels).
Le test lit le canevas : vitre de face et inclinée visibles, répétition
exacte, masque stable malgré l'horloge du reste de la scène, disparition
sous-pixel avec la vitre encore dessinée. Pour comparer à l'ancien moteur,
copier la fixture HTML dans son dossier de test puis produire
`--fixture-root <ancien-checkout> --witness` ; passer le rapport JSON à
`--compare-witness` avec le nouveau moteur. Pas de mesure de cadence,
qualification EMPRISE complète ni diffusion incluses dans ce lot.
