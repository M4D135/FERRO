# VOILE → FERRO : la mer, et le grain des grands effets

VOILE (dépôt `M4D135/voile`) est un jeu de voile dont la mer est le décor principal. Il garde une copie du moteur
sous verrou (FERRO 0.3.9, `FERRO.lock.json`, aucune retouche locale) : ce qui suit est ce que le jeu ne peut pas
faire seul. Brouillon du Spark (mission 49), relu et corrigé par Claude le 18/11/2026 d'après les essais de la
branche `eau/qualite` de VOILE ; porté ici le 19/11/2026 avec l'accord de David, avec un septième point (un défaut
du moteur relevé le 19/11 et vérifié dans 0.3.11). Les constats des points 1 à 6 ont été faits sur 0.3.9 et ne sont
pas revus sur 0.3.11. Les chemins des lignes « Remplace dans VOILE » sont ceux du dépôt de VOILE.

## Ce que fait VOILE aujourd'hui

- La nappe de mer est une forme libre (`FRender.forme('voile-mer-<palier>', …)`, une par palier de qualité)
  d'anneaux emboîtés centrés sur la caméra : 7 ou 8 niveaux de 28 à 56 mailles, maille de base de 0,55 à 0,28 m,
  8 624 à 39 200 triangles. Chaque sommet est calculé sur le processeur à chaque image (vagues trochoïdales de
  Gerstner : 27 trains d'un spectre JONSWAP limité par le fetch, plus 4 à 8 vaguelettes visuelles) et renvoyé par
  `updateShape` : 0,62 à 2,82 Mo par image, 0,5 à 4,0 ms de calcul par image sur un Apple M5 (de Légère à Splendide).
- Elle est dessinée en matière 20 (satin lisse, diélectrique), une seule couleur par instance. Essais sur captures :
  la 17 (satinée) fait plastique, la 16 (laque) fait huileux. La mer lointaine est une boîte plate
  (`backgroundWater`).
- L'écume, le sillage et les embruns sont des objets `fx` translucides (une opacité par instance, triés) : plaques
  aux contours lobés, ruban de sillage en morceaux mis à jour par `updateShape`, gouttes étirées. De 184 objets
  (Légère) à 1 070 (Splendide). Leur couleur ne voit ni le soleil ni l'ombre des voiles (lumière ambiante seule).
- Les reflets d'écran (`reflections: 'screen'`, module `reflections.js`) ne touchent que les surfaces dont le métal
  dépasse 0,25 et la rugosité est sous 0,4 : aucune matière d'eau acceptable n'en reçoit ; la laque (16) en reçoit
  mais aucun reflet de coque ni de voile n'a été vu dans l'eau.
- L'ombre portée de la coque se dessine nette sur l'eau, comme sur un sol.
- Le jeu creuse la nappe sous le cockpit (sommets abaissés dans la coque) pour que l'eau n'y entre pas.
- Pas de couleur par sommet pour une forme libre, pas de transparence pour un objet ordinaire.

## Six demandes sur la mer

### 1. Matière d'eau marine

**Besoin** : Fresnel de l'eau (F0 ≈ 0,02), reflet du ciel en incidence rasante, scintillement du soleil dont la
rugosité suit le vent, teinte plus claire et verte dans les crêtes minces (lumière qui traverse), ombre portée
adoucie (l'eau n'est pas un sol), brume comme les autres matières.

**API souhaitée** : `mat: 'mer'` avec `color` (eau profonde) et `water: { shallow: [r, g, b], roughness, glitter }`.

**Remplace dans VOILE** : la matière 20 de la nappe et de la boîte `backgroundWater`, la teinte de nuit calculée
dans `majJour`.

### 2. Détail de surface dans le nuanceur

**Besoin** : normales des vaguelettes de 5 cm à 2 m calculées dans le fragment (somme de trains courts), atténuées
avec la distance pour ne pas scintiller.

**API souhaitée** : `water: { wind: [vx, vz], strength, time }` sur la matière d'eau.

**Remplace dans VOILE** : les mailles fines des gros paliers et les trains visuels (`src/vaguelettes.js`) ; la
nappe du processeur peut rester grossière.

### 3. Déplacement des vagues sur la carte graphique

**Besoin** : les trains (vecteur d'onde, pulsation, amplitude, phase, gain, jusqu'à 64) passés en uniformes, avec
la même formule de Gerstner que `V.mer.surface` (la physique reste dans le jeu) ; un masque de coques (jusqu'à
4 boîtes orientées) pour ne pas dessiner l'eau dans les cockpits.

**API souhaitée** : `rendu.setSea({ trains: Float32Array, cambrure, coques: [{ O, M, demi }] })`.

**Remplace dans VOILE** : le calcul par sommet de `src/surface.js`, l'envoi par `updateShape` et le creusement du
cockpit (dont les défauts connus : creux deviné à forte gîte, adversaire loin du centre non creusé).

### 4. Écume pilotée par le nuanceur

**Besoin** : une écume 0 à 1 calculée dans le nuanceur d'après le pli de la surface (crêtes qui déferlent), plus des
traces d'écume données par le jeu (segments du sillage, points des moutons) peintes sur l'eau et qui s'effacent.

**API souhaitée** : `water: { foam: { pli, intensite } }` et `rendu.foam(traces)` avec `{ x, z, rayon, force, age }`.

**Remplace dans VOILE** : les centaines d'objets `fx` des plaques et du ruban (`src/ecume.js`, `src/ruban.js`,
`src/ecume-formes.js`).

### 5. Couleur par sommet des formes libres

**Besoin** : une couleur par sommet, mise à jour avec la forme.

**API souhaitée** : `FRender.forme(nom, triangles, { couleurs: true })`, et `updateShape` avec la couleur (rgb ou
rgba) après la normale.

**Remplace dans VOILE** : la teinte unique de la nappe ; sert aussi aux voiles et au pont mouillé.

### 6. Transparence, reflets, écume éclairée

**Besoin** : eau translucide au bord (la coque et la quille se devinent sous la surface, la côte a un bord doux),
d'après la profondeur de la scène derrière l'eau ; reflets d'écran sur la matière d'eau (seuil de métal levé pour
elle, fondu vers le ciel hors de l'écran) ; objets `fx` éclairés par le soleil et l'ombre.

**API souhaitée** : `water: { clarity, edge }`, `reflections: 'screen'` actif sur `mat: 'mer'`, `fx.lit: true`.

**Remplace dans VOILE** : rien aujourd'hui : la coque coupe l'eau net, la mer ne reflète que la couleur du ciel, et
l'écume reste grise à contre-jour.

## Un défaut des effets

### 7. Défaut : le grain des grands effets n'est plus mis à l'échelle

**Constat** (vérifié dans la copie 0.3.9 de VOILE et dans FERRO 0.3.11, commit `d65a0f1`) : dans
`src/ferro/renderer.js`, `FX_VERT` est tiré de `VERT` par `.replace('vSurface=vObject>.5?aPosition*iScale.xyz:vWorld;', …)`
pour multiplier `vSurface` par `min(1., 2.6/max(|iScale|))` (le correctif « PDR (grain) » des colonnes de fumée et
des nuages de gaz vus de 300 à 900 m). Mais `VERT` écrit désormais `vSurface=vObject>.5?localPosition:vWorld;`
(avec `localPosition=aPosition*iScale.xyz;`) : le `.replace` ne trouve rien, le facteur n'est jamais appliqué.
Le bruit des effets (`noise(vSurface)`, des sinus de pas voisin de 1,7 m) tombe alors sous le pixel et crénèle en
trame régulière sur tout grand effet vu de loin : dans VOILE, les nuages des grains (1 à 2 km, vus de 1 à 4 km).

**Correction proposée** : viser `vSurface=vObject>.5?localPosition:vWorld;` dans le `.replace`, et un essai qui
vérifie que `FX_VERT` contient bien le facteur, pour qu'un prochain changement de `VERT` ne le perde plus en silence.

**Contournement dans VOILE** : les bouffées des grains sont rapprochées de la caméra à l'échelle (180 m).

**Limite voisine** : le brouillard des effets (`1 − exp(−d · fogDensity)`, borné à 0,86) ramène tout grand effet
lointain à la couleur de l'horizon. Pour des nuages, un réglage par instance (par exemple `fog: 0.3`) éviterait de
les rapprocher.

## Ordre proposé

7 d'abord (une ligne, sans changer l'image des effets petits ou proches). Puis 1 et 2 (le plus grand gain visuel,
sans toucher à la physique), 3 (libère le processeur et l'envoi de 2,8 Mo par image), 4, 5 et 6.
