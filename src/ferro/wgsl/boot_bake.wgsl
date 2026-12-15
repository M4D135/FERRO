// boot_bake.wgsl : FERRO 0.4, LOT 0.4. Cuisson d'amorçage sur le GPU, en un seul passage compute.
// Sous WebGPU, remplace les <canvas> et putImageData de materials.js. Tout vient du code : aucune image, aucune donnée.
//
// Points d'entrée (groupe 0, liaisons propres à chacun, `layout: 'auto'`). La répartition se déduit du groupe de
// travail : (⌈largeur/x⌉, ⌈hauteur/y⌉, ⌈couches/z⌉).
//   motif_base     16 motifs-mères 128 × 128, niveau 0          groupe 16 × 16 × 1, répartition (8, 8, 16)
//   material_base  deux couches PBR de FMaterials, ferro-pbr-1  groupe 16 × 16 × 1, répartition (16, 16, 2)
//   brdf_lut       LUT de BRDF 64 × 64 (split-sum)              groupe 8 × 8 × 4, répartition (8, 8, 1)
//   ground_base    bibliothèque 512 × 512 : six sols puis le catalogue de matières (matieres/*.wgsl)
//                  groupe 16 × 16 × 1, répartition (32, 32, 6 + MATIERES_COUNT)
//   mip_average    un niveau de mip, moyenne 2 × 2              groupe 8 × 8 × 1, répartition (⌈s/8⌉, ⌈s/8⌉, couches)
//   mip_srgb       même chose pour une couleur sRGB, moyennée en linéaire
//   ground_group   0.3.91 : une couche du catalogue (groundLayer.x) dans des cibles d'une couche, pour les groupes de
//                  résolution ; groupe 16 × 16 × 1, répartition (⌈s/16⌉, ⌈s/16⌉, 1)
// motif_base et material_base évaluent une fois chaque texel d'une tuile partagée de 18 × 18 (16 × 16 et un texel de
// bord) au lieu de cinq fois (centre et quatre voisins des pentes) ; brdf_lut partage ses échantillons entre quatre
// fils par texel.
//
// Texel d'un motif-mère (convention figée). uv = centre du texel dans la tuile [0, 1)², h ∈ [-1, 1] :
//   R = 0,5 + 0,5·h
//   G = 0,5 + 0,5·clamp(4·sx, -1, 1), sx = (h(uv + Δx) - h(uv - Δx)) / 2, Δx = un texel du niveau 0
//   B = 0,5 + 0,5·clamp(4·sy, -1, 1), même chose en y (v croît vers le bas de la tuile)
//   A = valeur par cellule (M1, M4, M5, M9, M11, M14), masque propre (M3 chaîne ou trame, M10 feuille, M13 caustique),
//       variation lente sinon.
// Chaque hauteur est périodique de période 1 : bruits de périodes entières, cellules prises modulo leur grille, ondes de
// vecteurs d'onde entiers. Les pentes sont évaluées sans replier les coordonnées : une couture se lirait comme un écart
// entre la pente stockée au bord et les hauteurs de l'autre bord.

const TAU = 6.28318531;
const MOTIF_SIZE = 128u;
const SLOPE_GAIN = 4.;
const LUT_SIZE = 64u;
const LUT_SAMPLES = 256u;
const LUT_SPLIT = 4u;
const TILE = 16u;
const APRON = 18u;
// brdf_lut : un fil par échantillon (groupe 8 × 8 × 4) et quatre parts par texel, sommées à index + 64·z.
const_assert LUT_SPLIT == 4u && LUT_SAMPLES == 64u * LUT_SPLIT;
// Deux tours de 16 × 16 fils couvrent la tuile de 18 × 18 texels (324) de motif_base et material_base.
const_assert APRON == TILE + 2u && APRON * APRON == 324u && APRON * APRON <= 2u * TILE * TILE;

// i modulo n dans [0, n) : le reste tronqué de WGSL est dans (-n, n), un seul modulo suffit.
fn wrapi(i : i32, n : i32) -> i32 {
  let r = i % n;
  return select(r, r + n, r < 0);
}

fn pcg(v : u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

// Aléa uniforme dans [0, 1) d'une cellule entière, sur 24 bits exacts.
fn rnd(x : i32, y : i32, seed : u32) -> f32 {
  return f32(pcg(u32(x) ^ pcg(u32(y) ^ pcg(seed))) >> 8u) * (1. / 16777216.);
}

// Bruit de valeur périodique : p en cellules, période n.x × n.y cellules, interpolation cubique.
fn vnoise(p : vec2f, n : vec2i, seed : u32) -> f32 {
  let c = floor(p);
  let f = p - c;
  let s = f * f * (3. - 2. * f);
  let i = vec2i(c);
  let x0 = wrapi(i.x, n.x);
  let x1 = wrapi(i.x + 1, n.x);
  let y0 = wrapi(i.y, n.y);
  let y1 = wrapi(i.y + 1, n.y);
  return mix(mix(rnd(x0, y0, seed), rnd(x1, y0, seed), s.x), mix(rnd(x0, y1, seed), rnd(x1, y1, seed), s.x), s.y);
}

// Bruit fractal périodique ramené dans [0, 1] : `base` cellules, puis la fréquence double à chaque octave.
fn fbm(uv : vec2f, base : i32, octaves : i32, seed : u32) -> f32 {
  var sum = 0.;
  var norm = 0.;
  var amp = 1.;
  var n = base;
  for (var o = 0; o < octaves; o++) {
    sum += amp * vnoise(uv * f32(n), vec2i(n, n), seed + u32(o) * 1013u);
    norm += amp;
    amp *= .5;
    n *= 2;
  }
  return sum / norm;
}

// Moyenne exacte sur la tuile d'un bruit de valeur de période n × n : celle de ses n² valeurs de réseau, puisque
// l'interpolation cubique intègre chaque cellule à la moyenne de ses quatre coins.
fn latticeMean(n : i32, seed : u32) -> f32 {
  var s = 0.;
  for (var j = 0; j < n; j++) {
    for (var i = 0; i < n; i++) {
      s += rnd(i, j, seed);
    }
  }
  return s / f32(n * n);
}

// Écart à 1/2 de la moyenne exacte des `centred` premières octaves de fbm(·, base, octaves, seed), pondéré comme fbm.
fn fbmBias(base : i32, octaves : i32, centred : i32, seed : u32) -> f32 {
  var bias = 0.;
  var norm = 0.;
  var amp = 1.;
  var n = base;
  for (var o = 0; o < octaves; o++) {
    if (o < centred) {
      bias += amp * (latticeMean(n, seed + u32(o) * 1013u) - .5);
    }
    norm += amp;
    amp *= .5;
    n *= 2;
  }
  return bias / norm;
}

struct Cell {
  f1 : f32,
  f2 : f32,
  id : vec2i,
  offset : vec2f,
};

// Voronoï périodique : grille n × n, un point tiré dans [0,12 ; 0,88]² de chaque cellule, voisins 3 × 3.
// Distances et offset (position moins point le plus proche) en cellules ; id = cellule repliée du point le plus proche.
fn voronoi(uv : vec2f, n : i32, seed : u32) -> Cell {
  let q = uv * f32(n);
  let base = vec2i(floor(q));
  var c = Cell(9., 9., vec2i(0, 0), vec2f(0., 0.));
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let g = base + vec2i(i, j);
      let w = vec2i(wrapi(g.x, n), wrapi(g.y, n));
      let feature = vec2f(g) + .12 + .76 * vec2f(rnd(w.x, w.y, seed), rnd(w.x, w.y, seed ^ 0x9e3779b9u));
      let d = q - feature;
      let dist = length(d);
      if (dist < c.f1) {
        c.f2 = c.f1;
        c.f1 = dist;
        c.id = w;
        c.offset = d;
      } else if (dist < c.f2) {
        c.f2 = dist;
      }
    }
  }
  return c;
}

// M0 grain minéral isotrope : sable, fonte, crépi, asphalte fin, peau d'orange.
fn m0(uv : vec2f) -> vec2f {
  let v = .7 * fbm(uv, 16, 3, 101u) + .3 * vnoise(uv * 64., vec2i(64, 64), 103u);
  return vec2f((v - .5) * 3.2, fbm(uv, 2, 2, 107u));
}

// M1 pores et galets ronds : cuir grainé, agrégats, travertin, mousse, écume. Plateau arrondi par cellule.
fn m1(uv : vec2f) -> vec2f {
  let c = voronoi(uv, 8, 211u);
  let s = clamp((c.f2 - c.f1) / .45, 0., 1.);
  let dome = sqrt(s * (2. - s));
  return vec2f(dome * 1.5 - 1. + .2 * (vnoise(uv * 32., vec2i(32, 32), 213u) - .5), rnd(c.id.x, c.id.y, 217u));
}

// M2 fibres le long de u : acier brossé, bois scié, carbone unidirectionnel, Alcantara.
fn m2(uv : vec2f) -> vec2f {
  let v = .45 * vnoise(uv * vec2f(4., 96.), vec2i(4, 96), 311u) + .25 * vnoise(uv * vec2f(8., 128.), vec2i(8, 128), 313u)
        + .3 * vnoise(uv * vec2f(2., 24.), vec2i(2, 24), 317u);
  return vec2f((v - .5) * 3.4, vnoise(uv * 3., vec2i(3, 3), 319u));
}

// M3 sergé 2/2 de 16 fils : carbone 2 × 2, Nomex, Kevlar, toile Dacron, sangle. Le fil du dessus flotte sur deux cases
// et décale d'une case par rangée. A : 0,8 sur la chaîne (fils le long de v), 0,2 sur la trame.
fn m3(uv : vec2f) -> vec2f {
  let q = uv * 16.;
  let cell = floor(q);
  let f = q - cell;
  let i = wrapi(i32(cell.x), 16);
  let j = wrapi(i32(cell.y), 16);
  let k = (i + j) % 4;
  let warp = k < 2;
  let across = select(f.y, f.x, warp);
  let along = select(f.x, f.y, warp);
  let t = 2. * across - 1.;
  let cyl = sqrt(max(0., 1. - t * t));
  let lift = sin(3.14159265 * (f32(k % 2) + along) * .5);
  return vec2f(cyl * (.6 + .4 * lift) * 1.8 - 1., select(.2, .8, warp) + .16 * (rnd(i, j, 331u) - .5));
}

// M4 appareil à joints décalés : 4 rangées de 2 briques, joint creux d'un texel, chanfrein, faces irrégulières.
// A : par brique.
fn m4(uv : vec2f) -> vec2f {
  let rows = uv.y * 4.;
  let r = floor(rows);
  let ri = wrapi(i32(r), 4);
  let bx = uv.x * 2. + select(0., .5, ri % 2 == 1);
  let c = floor(bx);
  let ci = wrapi(i32(c), 2);
  let fx = bx - c;
  let fy = rows - r;
  let d = min(min(fx, 1. - fx) * 64., min(fy, 1. - fy) * 32.);
  let wear = rnd(ci, ri, 411u);
  let face = .3 + .3 * (wear - .5) + .35 * (fbm(uv, 8, 2, 413u) - .5);
  return vec2f(mix(-.85, face, smoothstep(1., 3., d)), rnd(ci, ri, 417u));
}

// M5 fissures et cellules : boue craquelée, bitume fissuré, verre étoilé, basalte, écailles. Plaques bombées, fissures
// de 1,3 texel, fêlures fines. A : par plaque.
fn m5(uv : vec2f) -> vec2f {
  let c = voronoi(uv, 6, 511u);
  let fine = voronoi(uv, 17, 513u);
  let plate = .3 - .35 * c.f1 + .15 * (vnoise(uv * 24., vec2i(24, 24), 515u) - .5);
  let crack = 1. - smoothstep(0., .06, c.f2 - c.f1);
  let hair = 1. - smoothstep(0., .1, fine.f2 - fine.f1);
  return vec2f(mix(plate - .45 * hair, -1., crack), rnd(c.id.x, c.id.y, 517u));
}

// M6 strates et ondes : grès, cernes, marbre veiné, rides de sable, usinage. Six strates par tuile, ondulées.
// A : teinte lente des strates.
fn m6(uv : vec2f) -> vec2f {
  let warp = fbm(uv, 2, 3, 611u) - .5;
  let t = uv.y * 6. + warp * 1.6 + (vnoise(uv * vec2f(8., 2.), vec2i(8, 2), 613u) - .5) * .35;
  let band = sin(TAU * t);
  let strata = sign(band) * pow(abs(band), .6);
  let grain = vnoise(uv * vec2f(64., 16.), vec2i(64, 16), 617u) - .5;
  return vec2f(.75 * strata + .5 * grain, .5 + .5 * sin(TAU * (uv.y * 2. + warp)));
}

// M7 griffures et usure : métal frotté, rail, patine, glace rayée. Deux familles de traits en creux. A : usure lente.
fn m7(uv : vec2f) -> vec2f {
  // Famille A : traits x + 4y = constante (pente -1/4) ; trois traits repliés sur la tuile, ~10 texels entre traits.
  let ua = (uv.x + uv.y * 4.) * 3.;
  let ka = wrapi(i32(floor(ua)), 3);
  let ga = 1. - smoothstep(0., .1, abs(fract(ua) - .5));
  let sa = smoothstep(.58, .78, vnoise(vec2f(uv.x * 10., f32(ka)), vec2i(10, 3), 711u));
  // Famille B : traits y - 3x = constante (pente 3) ; douze traits à ~3,4 texels, un sur quatre environ visible.
  let ub = (uv.y - uv.x * 3.) * 12.;
  let kb = wrapi(i32(floor(ub)), 12);
  let gb = 1. - smoothstep(0., .3, abs(fract(ub) - .5));
  let sb = smoothstep(.6, .8, vnoise(vec2f(uv.y * 6., f32(kb)), vec2i(6, 12), 713u)) * step(.7, rnd(kb, 0, 715u));
  let patina = fbm(uv, 4, 2, 717u) - .5;
  return vec2f(.4 * patina + .25 - .95 * max(ga * sa, gb * sb), smoothstep(.3, .7, fbm(uv, 3, 3, 719u)));
}

// M8 nuages organiques doux : salissures, rouille diffuse, humus, camouflage. A : taches de lichen.
// Les 4 puis 16 valeurs de réseau des deux premières octaves fixent presque seules la moyenne de la tuile : leurs
// moyennes exactes sont retirées, la hauteur est centrée (0,50 sinon avec ces graines, saturée sur 15 % de la tuile).
fn m8(uv : vec2f) -> vec2f {
  return vec2f((fbm(uv, 2, 5, 811u) - .5 - fbmBias(2, 5, 2, 811u)) * 4.5, smoothstep(.45, .65, fbm(uv + vec2f(.37, .11), 4, 3, 813u)));
}

// M9 dômes 8 × 8 : rivets, tôle larmée, cuir perforé (inversé), grille de haut-parleur, LED. A : par dôme.
fn m9(uv : vec2f) -> vec2f {
  let q = uv * 8.;
  let cell = floor(q);
  let f = q - cell - .5;
  let r = length(f) / .36;
  let dome = sqrt(max(0., 1. - r * r));
  return vec2f(1.4 * dome - .55, rnd(wrapi(i32(cell.x), 8), wrapi(i32(cell.y), 8), 911u));
}

// M10 feuilles : nervure centrale et secondaires, une feuille tournée et décalée par cellule de 4 × 4, toujours
// à l'intérieur de sa cellule. Sol à -0,25 et feuilles 0,6 plus haut : les feuilles couvrent 18 % de la tuile, la
// moyenne reste proche de zéro. A : masque de la feuille.
fn m10(uv : vec2f) -> vec2f {
  let q = uv * 4.;
  let cell = floor(q);
  let ci = vec2i(wrapi(i32(cell.x), 4), wrapi(i32(cell.y), 4));
  let jitter = (vec2f(rnd(ci.x, ci.y, 1011u), rnd(ci.x, ci.y, 1013u)) - .5) * .12;
  let angle = (rnd(ci.x, ci.y, 1017u) - .5) * 1.2;
  let f = q - cell - .5 - jitter;
  let cs = vec2f(cos(angle), sin(angle));
  let l = vec2f(f.x * cs.x + f.y * cs.y, f.y * cs.x - f.x * cs.y);
  let shape = 1. - (l.x * l.x) / .0256 - (l.y * l.y) / .1764;
  let leaf = smoothstep(0., .25, shape);
  let mid = exp(-abs(l.x) * 70.);
  let w = fract(7. * (l.y - 1.2 * abs(l.x)));
  let vein = 1. - smoothstep(0., .12, min(w, 1. - w));
  let ground = -.25 + .3 * (vnoise(uv * 16., vec2i(16, 16), 1019u) - .5);
  return vec2f(mix(ground, .35 + .5 * mid + .25 * vein * (1. - mid), leaf), leaf);
}

// M11 paillettes et facettes : neige, peinture métallisée, zinc, mica, microbilles. Un plan incliné par cellule de
// ~5 texels. A : éclat de la paillette.
fn m11(uv : vec2f) -> vec2f {
  let c = voronoi(uv, 24, 1111u);
  let tilt = vec2f(rnd(c.id.x, c.id.y, 1113u), rnd(c.id.x, c.id.y, 1117u)) * 2. - 1.;
  return vec2f(dot(tilt, c.offset) * 1.6 + (rnd(c.id.x, c.id.y, 1119u) - .5) * .5, rnd(c.id.x, c.id.y, 1123u));
}

// M12 bandeau d'ornements, quatre bandes de 32 texels séparées par une gorge : couture sellier, moulure ronde,
// boulons, stries de vibreur. A : variation lente.
fn m12(uv : vec2f) -> vec2f {
  let rows = uv.y * 4.;
  let band = wrapi(i32(floor(rows)), 4);
  let fy = fract(rows);
  var v = .55 * sin(TAU * uv.x * 16.) + .1;
  if (band == 0) {
    let fx = fract(uv.x * 16.);
    let s = vec2f((fx - .5) / .32, (fy - .5) / .09);
    v = -.2 + .25 * (vnoise(uv * vec2f(32., 128.), vec2i(32, 128), 1211u) - .5) + .8 * sqrt(max(0., 1. - dot(s, s)));
  } else if (band == 1) {
    let t = 2. * fy - 1.;
    v = .9 * sqrt(max(0., 1. - t * t)) - .3 - .3 * (1. - smoothstep(0., .05, abs(abs(t) - .78)));
  } else if (band == 2) {
    let p = vec2f((fract(uv.x * 8.) - .5) * 16., (fy - .5) * 32.);
    let r = length(p) / 6.;
    let slot = (1. - smoothstep(.6, 1.4, abs(p.y))) * step(r, .8);
    v = -.45 + 1.25 * sqrt(max(0., 1. - r * r)) - .6 * slot;
  }
  let groove = 1. - smoothstep(0., .06, min(fy, 1. - fy));
  return vec2f(mix(v, -1., groove), vnoise(uv * 4., vec2i(4, 4), 1219u));
}

// M13 eau : quatre houles de vecteurs d'onde entiers et réseau de caustiques déformé. A : intensité des caustiques.
fn m13(uv : vec2f) -> vec2f {
  let w = .3 * sin(TAU * dot(uv, vec2f(4., 1.)) + .3) + .25 * sin(TAU * dot(uv, vec2f(-1., 3.)) + 1.7)
        + .18 * sin(TAU * dot(uv, vec2f(2., -5.)) + 4.1) + .12 * sin(TAU * dot(uv, vec2f(7., 2.)) + 2.9);
  let bend = .05 * vec2f(sin(TAU * uv.y * 2.), sin(TAU * uv.x * 3.));
  let c = voronoi(uv + bend, 5, 1311u);
  let caustic = 1. - smoothstep(0., .18, c.f2 - c.f1);
  return vec2f(w + .45 * caustic - .15, caustic);
}

// M14 façade : 4 × 4 fenêtres de 32 texels ; trumeau en relief, dormant, vitre en creux, store à lamelles de hauteur
// tirée par fenêtre. A : fenêtre allumée ou éteinte (support de l'interior mapping).
fn m14(uv : vec2f) -> vec2f {
  let q = uv * 4.;
  let cell = floor(q);
  let ci = vec2i(wrapi(i32(cell.x), 4), wrapi(i32(cell.y), 4));
  let f = q - cell;
  let d = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)) * 32.;
  let blind = .15 + .7 * rnd(ci.x, ci.y, 1411u);
  let slat = .5 + .5 * cos(TAU * f.y * 14.);
  let pane = select(-.6, -.3 + .2 * slat, f.y < blind);
  let frame = mix(.35, pane, smoothstep(5.5, 6.5, d));
  return vec2f(mix(.7, frame, smoothstep(3.5, 4.5, d)), rnd(ci.x, ci.y, 1413u));
}

// M15 bruit bleu à moyenne nulle : bruit blanc moins la moyenne de ses huit voisins, deux canaux indépendants.
fn m15(uv : vec2f) -> vec2f {
  let t = vec2i(floor(uv * f32(MOTIF_SIZE)));
  var h = 0.;
  var a = 0.;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let w = vec2i(wrapi(t.x + i, 128), wrapi(t.y + j, 128));
      let k = select(-.125, 1., i == 0 && j == 0);
      h += k * rnd(w.x, w.y, 1511u);
      a += k * rnd(w.x, w.y, 1513u);
    }
  }
  return vec2f(h * 2.6, .5 + a * 1.3);
}

// (hauteur, masque) du motif `layer` en uv ; le groupe de travail a une seule couche : aucune divergence.
fn motif(layer : u32, uv : vec2f) -> vec2f {
  if (layer == 0u) { return m0(uv); }
  if (layer == 1u) { return m1(uv); }
  if (layer == 2u) { return m2(uv); }
  if (layer == 3u) { return m3(uv); }
  if (layer == 4u) { return m4(uv); }
  if (layer == 5u) { return m5(uv); }
  if (layer == 6u) { return m6(uv); }
  if (layer == 7u) { return m7(uv); }
  if (layer == 8u) { return m8(uv); }
  if (layer == 9u) { return m9(uv); }
  if (layer == 10u) { return m10(uv); }
  if (layer == 11u) { return m11(uv); }
  if (layer == 12u) { return m12(uv); }
  if (layer == 13u) { return m13(uv); }
  if (layer == 14u) { return m14(uv); }
  return m15(uv);
}

@group(0) @binding(0) var motifTarget : texture_storage_2d_array<rgba8unorm, write>;

// (hauteur bornée, masque) des 18 × 18 texels du groupe et de son bord. Les centres des texels voisins sont exactement
// uv ± Δ : multiples de 1/256, exacts en f32.
var<workgroup> motifTile : array<vec2f, 324>;

@compute @workgroup_size(16, 16, 1)
fn motif_base(@builtin(workgroup_id) group : vec3u, @builtin(local_invocation_id) local : vec3u,
              @builtin(local_invocation_index) index : u32) {
  let texel = 1. / f32(MOTIF_SIZE);
  let origin = vec2i(group.xy * TILE) - 1;
  for (var round = 0u; round < 2u; round++) {
    let k = index + round * TILE * TILE;
    if (k < APRON * APRON) {
      let c = motif(group.z, (vec2f(origin + vec2i(i32(k % APRON), i32(k / APRON))) + .5) * texel);
      motifTile[k] = vec2f(clamp(c.x, -1., 1.), clamp(c.y, 0., 1.));
    }
  }
  workgroupBarrier();
  let at = (local.y + 1u) * APRON + local.x + 1u;
  let c = motifTile[at];
  let slope = vec2f(motifTile[at + 1u].x - motifTile[at - 1u].x, motifTile[at + APRON].x - motifTile[at - APRON].x) * .5;
  let encoded = .5 + .5 * clamp(slope * SLOPE_GAIN, vec2f(-1.), vec2f(1.));
  textureStore(motifTarget, group.xy * TILE + local.xy, group.z, vec4f(.5 + .5 * c.x, encoded, c.y));
}

// Recette ferro-pbr-1 : portage exact de FMaterials (materials.js). Entiers 32 bits comme Math.imul et >>>,
// coordonnées entières des texels, voisins repliés sur 256.
@group(0) @binding(1) var pbrAlbedo : texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(2) var pbrNormal : texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(3) var pbrRough : texture_storage_2d_array<rgba8unorm, write>;

fn legacyHash(x : i32, y : i32, seed : i32) -> f32 {
  var n = (u32(x + seed) * 374761393u) ^ (u32(y + seed) * 668265263u);
  n = (n ^ (n >> 13u)) * 1274126177u;
  return f32(n ^ (n >> 16u)) / 4294967295.;
}

fn legacyNoise(x : f32, y : f32, period : i32, seed : i32) -> f32 {
  let ix = i32(floor(x));
  let iy = i32(floor(y));
  let u = x - f32(ix);
  let v = y - f32(iy);
  let s = u * u * (3. - 2. * u);
  let t = v * v * (3. - 2. * v);
  let x0 = (ix + period) % period;
  let x1 = (ix + 1 + period) % period;
  let y0 = (iy + period) % period;
  let y1 = (iy + 1 + period) % period;
  return (legacyHash(x0, y0, seed) * (1. - s) + legacyHash(x1, y0, seed) * s) * (1. - t)
       + (legacyHash(x0, y1, seed) * (1. - s) + legacyHash(x1, y1, seed) * s) * t;
}

fn legacyHeight(kind : i32, x : i32, y : i32) -> f32 {
  let seed = select(135, 731, kind == 1);
  let fx = f32(x);
  let fy = f32(y);
  let broad = legacyNoise(fx / 32., fy / 32., 8, seed);
  let grain = legacyHash(x, y, seed);
  if (kind == 1) {
    return broad * .45 + legacyNoise(fx / 4., fy / 4., 64, seed + 2) * .35 + grain * .2;
  }
  return legacyNoise(fx / 2., fy / 2., 128, seed + 3) * .62 + grain * .25 + broad * .13;
}

// Hauteurs des 18 × 18 texels du groupe et de son bord, repliés sur 256 comme les voisins de materials.js.
var<workgroup> legacyTile : array<f32, 324>;

@compute @workgroup_size(16, 16, 1)
fn material_base(@builtin(workgroup_id) group : vec3u, @builtin(local_invocation_id) local : vec3u,
                 @builtin(local_invocation_index) index : u32) {
  let kind = i32(group.z);
  let origin = vec2i(group.xy * TILE) - 1;
  for (var round = 0u; round < 2u; round++) {
    let k = index + round * TILE * TILE;
    if (k < APRON * APRON) {
      let p = origin + vec2i(i32(k % APRON), i32(k / APRON));
      legacyTile[k] = legacyHeight(kind, (p.x + 256) % 256, (p.y + 256) % 256);
    }
  }
  workgroupBarrier();
  let id = group.xy * TILE + local.xy;
  let at = (local.y + 1u) * APRON + local.x + 1u;
  let v = legacyTile[at];
  let gain = select(1.2, .65, kind == 1);
  let dx = (legacyTile[at - 1u] - legacyTile[at + 1u]) * gain;
  let dy = (legacyTile[at - APRON] - legacyTile[at + APRON]) * gain;
  let n = sqrt(dx * dx + dy * dy + 1.);
  let c = select(.105 + v * .14, .46 + v * .2, kind == 1);
  let albedo = select(vec3f(c * .94, c * .98, c), vec3f(c * 1.05, c * 1.015, c * .94), kind == 1);
  let rough = clamp(select(.88, .86, kind == 1) + (v - .5) * .12, 0., 1.);
  // Les octets de diff sont déjà en sRGB : la texture est lue par une vue rgba8unorm-srgb, comme l'image d'origine.
  textureStore(pbrAlbedo, id, group.z, vec4f(clamp(albedo, vec3f(0.), vec3f(1.)), 1.));
  textureStore(pbrNormal, id, group.z, vec4f(clamp(vec3f(dx / n, dy / n, 1. / n) * .5 + .5, vec3f(0.), vec3f(1.)), 1.));
  textureStore(pbrRough, id, group.z, vec4f(vec3f(rough), 1.));
}

// Un niveau de mip : la vue source est le seul niveau N-1, la cible le seul niveau N, une couche par z.
@group(0) @binding(4) var mipSource : texture_2d_array<f32>;
@group(0) @binding(5) var mipTarget : texture_storage_2d_array<rgba8unorm, write>;

fn mipTaps(id : vec3u) -> array<vec4f, 4> {
  let p = vec2i(id.xy) * 2;
  let l = i32(id.z);
  return array<vec4f, 4>(textureLoad(mipSource, p, l, 0), textureLoad(mipSource, p + vec2i(1, 0), l, 0),
                         textureLoad(mipSource, p + vec2i(0, 1), l, 0), textureLoad(mipSource, p + vec2i(1, 1), l, 0));
}

@compute @workgroup_size(8, 8, 1)
fn mip_average(@builtin(global_invocation_id) id : vec3u) {
  let size = textureDimensions(mipTarget);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let c = mipTaps(id);
  textureStore(mipTarget, id.xy, id.z, (c[0] + c[1] + c[2] + c[3]) * .25);
}

fn toLinear(c : vec3f) -> vec3f {
  return select(pow((c + .055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(.04045));
}

fn toSrgb(c : vec3f) -> vec3f {
  return select(1.055 * pow(max(c, vec3f(.0031308)), vec3f(1. / 2.4)) - .055, c * 12.92, c <= vec3f(.0031308));
}

@compute @workgroup_size(8, 8, 1)
fn mip_srgb(@builtin(global_invocation_id) id : vec3u) {
  let size = textureDimensions(mipTarget);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let c = mipTaps(id);
  let rgb = (toLinear(c[0].rgb) + toLinear(c[1].rgb) + toLinear(c[2].rgb) + toLinear(c[3].rgb)) * .25;
  textureStore(mipTarget, id.xy, id.z, vec4f(toSrgb(rgb), (c[0].a + c[1].a + c[2].a + c[3].a) * .25));
}

// LUT de BRDF « split-sum » : x = N·V, y = rugosité perceptuelle r (centres des texels), α = r².
//   R = A, G = B : F0·A + B intègre la BRDF GGX spéculaire (Smith-Schlick, k = α/2) ; A + B est son albédo pour F0 = 1.
//   B = albédo directionnel du diffus de Burley (F90 = 0,5 + 2α(L·H)²), directions tirées selon le cosinus.
// 256 échantillons de Hammersley, les mêmes pour les deux intégrales ; le fil z du groupe prend les échantillons
// z, z + 4, z + 8… et le fil 0 somme les quatre parts. Ce qui ne dépend que de l'échantillon (φ, directions du diffus)
// est calculé une fois par groupe, un fil par échantillon : le groupe compte autant de fils que d'échantillons.
@group(0) @binding(6) var brdfTarget : texture_storage_2d<rgba16float, write>;

var<workgroup> lutRing : array<vec4f, 256>;
var<workgroup> lutStep : array<vec2f, 256>;
var<workgroup> lutPartial : array<vec3f, 256>;

fn pow5(x : f32) -> f32 {
  let x2 = x * x;
  return x2 * x2 * x;
}

@compute @workgroup_size(8, 8, 4)
fn brdf_lut(@builtin(global_invocation_id) id : vec3u, @builtin(local_invocation_id) local : vec3u,
            @builtin(local_invocation_index) index : u32) {
  // (cos φ, sin φ, xy du diffus) et (ξ₁, z du diffus) de l'échantillon `index`.
  let e = vec2f((f32(index) + .5) / f32(LUT_SAMPLES), f32(reverseBits(index)) * 2.3283064365386963e-10);
  let phi = TAU * e.y;
  let ring = vec2f(cos(phi), sin(phi));
  lutRing[index] = vec4f(ring, sqrt(e.x) * ring);
  lutStep[index] = vec2f(e.x, sqrt(1. - e.x));
  workgroupBarrier();
  let nv = (f32(id.x) + .5) / f32(LUT_SIZE);
  let rough = (f32(id.y) + .5) / f32(LUT_SIZE);
  let a = rough * rough;
  let a2 = a * a;
  let k = a * .5;
  let v = vec3f(sqrt(1. - nv * nv), 0., nv);
  let gv = nv / (nv * (1. - k) + k);
  let fv = pow5(1. - nv);
  var sa = 0.;
  var sb = 0.;
  var sd = 0.;
  for (var step = 0u; step < LUT_SAMPLES / LUT_SPLIT; step++) {
    let i = step * LUT_SPLIT + local.z;
    let r = lutRing[i];
    let s = lutStep[i];
    let cosT = sqrt((1. - s.x) / (1. + (a2 - 1.) * s.x));
    let h = vec3f(sqrt(max(0., 1. - cosT * cosT)) * r.xy, cosT);
    let vh = dot(v, h);
    let l = 2. * vh * h - v;
    if (l.z > 0. && vh > 0.) {
      let weight = gv * (l.z / (l.z * (1. - k) + k)) * vh / (h.z * nv);
      let fc = pow5(max(1. - vh, 0.));
      sa += (1. - fc) * weight;
      sb += fc * weight;
    }
    let ld = vec3f(r.zw, s.y);
    let lh = dot(ld, normalize(v + ld));
    let f90 = .5 + 2. * a * lh * lh;
    sd += (1. + (f90 - 1.) * pow5(max(1. - ld.z, 0.))) * (1. + (f90 - 1.) * fv);
  }
  lutPartial[index] = vec3f(sa, sb, sd);
  workgroupBarrier();
  if (local.z == 0u) {
    let s = lutPartial[index] + lutPartial[index + 64u] + lutPartial[index + 128u] + lutPartial[index + 192u];
    textureStore(brdfTarget, id.xy, vec4f(s / f32(LUT_SAMPLES), 1.));
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// FERRO 0.3.53 : bibliothèque de sols (ground_base). Six matières naturelles cuites une fois, 512 × 512, périodiques de
// période 1 comme les motifs-mères : 0 sable (rides éoliennes dissymétriques, grains sombres et coquilles), 1 terre
// sèche (mottes, fentes de retrait, cailloux et graviers), 2 roche (blocs à facettes, fractures, strates, oxydes,
// coulures, lichens), 3 prairie rase (brins orientés, trèfle, terre nue), 4 gravier (galets jointifs de cinq roches),
// 5 neige (sastrugi). groundAlbedoT : couleur sRGB, hauteur en alpha. groundDetailT : normale xy codée, rugosité,
// occlusion. La normale vient des hauteurs voisines de la tuile partagée de 18 × 18, comme motif_base.
// Groupe 16 × 16 × 1, répartition (32, 32, 6 + MATIERES_COUNT).
const GROUND_SIZE = 512u;
@group(0) @binding(7) var groundAlbedoT : texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(8) var groundDetailT : texture_storage_2d_array<rgba8unorm, write>;

struct Ground {
  col : vec3f,
  h : f32,
  rough : f32,
  ao : f32,
};

// Aléa d'un texel du niveau 0, indices repliés : grain fin et périodique.
fn texelRnd(uv : vec2f, seed : u32) -> f32 {
  let i = vec2i(floor(uv * f32(GROUND_SIZE)));
  return rnd(wrapi(i.x, i32(GROUND_SIZE)), wrapi(i.y, i32(GROUND_SIZE)), seed);
}

fn gSand(uv : vec2f) -> Ground {
  let warp = vec2f(fbm(uv, 3, 4, 701u), fbm(uv, 3, 4, 702u)) - .5;
  let field = fbm(uv, 2, 3, 703u);
  let s1 = fract(dot(uv, vec2f(14., 5.)) + warp.x * 1.6 + warp.y * .7);
  let s2 = fract(dot(uv, vec2f(-9., 29.)) + warp.y * 2.3);
  // Longue pente au vent, front raide sous le vent.
  let r1 = smoothstep(0., 1., select(1. - (s1 - .72) / .28, s1 / .72, s1 < .72));
  let r2 = sin(3.14159265 * s2);
  let amp = smoothstep(.30, .68, field);
  let grain = texelRnd(uv, 704u);
  let fine = vnoise(uv * 128., vec2i(128, 128), 705u);
  var g : Ground;
  g.h = clamp(.18 + .50 * amp * r1 + .10 * r2 * (1. - amp) + .14 * fbm(uv, 8, 4, 706u) + .06 * (fine - .5) + .03 * (grain - .5), 0., 1.);
  var c = mix(vec3f(.70, .60, .44), vec3f(.84, .75, .58), fbm(uv, 4, 4, 707u));
  c *= mix(.90, 1.04, r1 * amp + (1. - amp) * .6);
  c *= .93 + .14 * fine;
  c = mix(c, vec3f(.30, .27, .24), step(.955, grain) * .7);
  c = mix(c, vec3f(.96, .94, .90), step(.985, texelRnd(uv, 708u)) * .6);
  g.col = c;
  g.rough = .92 + .06 * grain;
  g.ao = .80 + .20 * smoothstep(.15, .75, g.h);
  return g;
}

fn gEarth(uv : vec2f) -> Ground {
  let w = vec2f(fbm(uv, 4, 3, 711u), fbm(uv, 4, 3, 712u)) - .5;
  let clod = fbm(uv + w * .10, 8, 5, 713u);
  let dry = smoothstep(.42, .66, fbm(uv, 2, 3, 714u));
  let cell = voronoi(uv + w * .04, 11, 715u);
  let crack = (1. - smoothstep(.015, .075, cell.f2 - cell.f1)) * dry;
  let p = voronoi(uv, 36, 716u);
  let pebble = step(.70, rnd(p.id.x, p.id.y, 717u)) * sqrt(max(0., 1. - pow(p.f1 / (.22 + .22 * rnd(p.id.x, p.id.y, 718u)), 2.)));
  let q = voronoi(uv, 90, 719u);
  let gravel = step(.62, rnd(q.id.x, q.id.y, 720u)) * sqrt(max(0., 1. - pow(q.f1 / .30, 2.)));
  let grain = texelRnd(uv, 721u);
  let fine = vnoise(uv * 160., vec2i(160, 160), 722u);
  var g : Ground;
  g.h = clamp(.30 + .38 * clod + .26 * pebble + .12 * gravel - .30 * crack + .05 * (fine - .5), 0., 1.);
  var c = mix(vec3f(.33, .25, .18), vec3f(.50, .40, .30), clod * .7 + dry * .3);
  c *= mix(.80, 1.06, fbm(uv, 3, 4, 723u));
  c *= .92 + .16 * fine;
  c = mix(c, c * .55, crack);
  let pc = mix(mix(vec3f(.58, .55, .50), vec3f(.66, .58, .47), rnd(p.id.x, p.id.y, 724u)), vec3f(.40, .38, .36), step(.8, rnd(p.id.x, p.id.y, 725u)));
  c = mix(c, pc * (.85 + .3 * fine), smoothstep(0., .25, pebble));
  c = mix(c, mix(vec3f(.52, .47, .40), vec3f(.38, .34, .30), rnd(q.id.x, q.id.y, 726u)), smoothstep(0., .3, gravel) * .8);
  c = mix(c, vec3f(.15, .11, .08), step(.975, grain) * .8);
  g.col = c;
  g.rough = mix(.95, .80, smoothstep(0., .3, pebble)) + .03 * (grain - .5);
  g.ao = clamp(1. - .55 * crack - .20 * (1. - smoothstep(0., .4, g.h)), 0., 1.);
  return g;
}

fn gRock(uv : vec2f) -> Ground {
  let w = vec2f(fbm(uv, 3, 4, 731u), fbm(uv, 3, 4, 732u)) - .5;
  let big = voronoi(uv + w * .12, 5, 733u);
  let small = voronoi(uv + w * .05, 14, 734u);
  // Chaque bloc porte sa facette inclinée : la roche casse en plans, pas en bosses molles.
  let facet = dot(big.offset, vec2f(rnd(big.id.x, big.id.y, 735u), rnd(big.id.x, big.id.y, 736u)) - .5) * .9 + .5;
  let facet2 = dot(small.offset, vec2f(rnd(small.id.x, small.id.y, 737u), rnd(small.id.x, small.id.y, 738u)) - .5) * .6;
  let fracture = 1. - smoothstep(0., .07, big.f2 - big.f1);
  let fissure = (1. - smoothstep(0., .05, small.f2 - small.f1)) * .6;
  // 0.3.54 : strates plus rares, ondulées et par plaques : plus de stries régulières à l'angle rasant.
  let strata = fract(uv.y * 7. + uv.x + w.x * 2.4 + w.y * 1.3);
  let ledge = (smoothstep(0., .10, strata) * .06 + strata * .04) * smoothstep(.35, .65, fbm(uv, 2, 3, 746u));
  let weather = fbm(uv, 16, 5, 739u);
  let fine = vnoise(uv * 256., vec2i(256, 256), 740u);
  var g : Ground;
  g.h = clamp(.25 + .32 * facet + .16 * facet2 + ledge + .20 * (weather - .5) + .05 * (fine - .5) - .42 * fracture - .22 * fissure, 0., 1.);
  var c = mix(vec3f(.40, .39, .37), vec3f(.58, .56, .52), fbm(uv, 3, 4, 741u));
  c = mix(c, vec3f(.56, .45, .35), smoothstep(.58, .80, fbm(uv, 2, 3, 742u)) * .55);
  c *= .88 + .24 * weather;
  c *= .94 + .12 * fine;
  // Coulures sombres le long de v : verticales sur les parois projetées de côté.
  c *= 1. - .22 * smoothstep(.55, .85, vnoise(vec2f(uv.x * 48., uv.y * 3.), vec2i(48, 3), 743u));
  let lichen = smoothstep(.60, .74, fbm(uv, 10, 4, 744u));
  c = mix(c, vec3f(.62, .64, .46) * (.85 + .3 * fine), lichen * .70);
  c = mix(c, vec3f(.14, .14, .13), smoothstep(.78, .90, fbm(uv, 24, 3, 745u)) * .7);
  c *= 1. - .45 * fracture - .2 * fissure;
  g.col = c;
  g.rough = .80 + .14 * weather - .06 * lichen;
  g.ao = clamp(1. - .65 * fracture - .30 * fissure, 0., 1.);
  return g;
}

// Un brin court par cellule de Voronoï, orienté au hasard et coupé à sa cellule : (hauteur, teinte, présence).
fn bladeLayer(uv : vec2f, n : i32, seed : u32) -> vec3f {
  let c = voronoi(uv, n, seed);
  let a = rnd(c.id.x, c.id.y, seed + 1u) * TAU;
  let d = vec2f(cos(a), sin(a));
  let along = dot(c.offset, d);
  let across = dot(c.offset, vec2f(-d.y, d.x));
  let len = .55 + .35 * rnd(c.id.x, c.id.y, seed + 2u);
  let blade = (1. - smoothstep(.05, .16, abs(across))) * (1. - smoothstep(len * .6, len, abs(along)));
  return vec3f(blade * (.55 + .45 * (1. - abs(along) / len)), rnd(c.id.x, c.id.y, seed + 3u), blade);
}

fn gMeadow(uv : vec2f) -> Ground {
  let cover = smoothstep(.28, .62, fbm(uv, 3, 4, 751u));
  let b1 = bladeLayer(uv, 54, 752u);
  let b2 = bladeLayer(uv + .37, 83, 756u);
  let b3 = bladeLayer(uv + .71, 121, 760u);
  let clover = voronoi(uv, 26, 764u);
  let leaf = step(.55, rnd(clover.id.x, clover.id.y, 765u)) * (1. - smoothstep(.22, .34, clover.f1)) * cover;
  let dirt = fbm(uv, 12, 4, 766u);
  let fine = vnoise(uv * 200., vec2i(200, 200), 767u);
  let h2 = b2.x * .85;
  let h3 = b3.x * .7;
  let hb = max(b1.x, max(h2, h3)) * cover;
  let hue = select(select(b2.y, b3.y, h3 > h2), b1.y, b1.x >= max(h2, h3));
  var g : Ground;
  g.h = clamp(.22 + .18 * dirt + .55 * hb + .20 * leaf, 0., 1.);
  let soil = mix(vec3f(.26, .21, .15), vec3f(.38, .31, .22), dirt) * (.9 + .2 * fine);
  let blade = mix(mix(vec3f(.23, .33, .10), vec3f(.36, .45, .16), hue), vec3f(.56, .52, .30), smoothstep(.72, .95, hue) * .8);
  var c = mix(soil, blade * (.8 + .4 * hb), smoothstep(.02, .25, hb));
  c = mix(c, vec3f(.20, .32, .11) * (.9 + .2 * fine), leaf * .8);
  g.col = c;
  g.rough = .93 - .05 * leaf;
  g.ao = clamp(.55 + .45 * smoothstep(.15, .75, g.h), 0., 1.);
  return g;
}

fn gGravel(uv : vec2f) -> Ground {
  let a = voronoi(uv, 34, 771u);
  let b = voronoi(uv + .5, 71, 772u);
  let ea = clamp((a.f2 - a.f1) / .55, 0., 1.);
  let eb = clamp((b.f2 - b.f1) / .55, 0., 1.);
  let ra = rnd(a.id.x, a.id.y, 773u);
  let rb = rnd(b.id.x, b.id.y, 774u);
  let domeA = sqrt(1. - (1. - ea) * (1. - ea)) * (.70 + .30 * ra);
  let domeB = sqrt(1. - (1. - eb) * (1. - eb)) * (.45 + .25 * rb) * step(.35, rnd(b.id.x, b.id.y, 775u));
  let top = domeA >= domeB;
  let dome = max(domeA, domeB);
  let fine = vnoise(uv * 256., vec2i(256, 256), 776u);
  let pick = select(rb, ra, top);
  let shade = select(rnd(b.id.x, b.id.y, 777u), rnd(a.id.x, a.id.y, 778u), top);
  var pc = vec3f(.62, .60, .56);
  if (pick < .30) { pc = vec3f(.72, .70, .65); }
  else if (pick < .50) { pc = vec3f(.52, .51, .50); }
  else if (pick < .68) { pc = vec3f(.66, .56, .42); }
  else if (pick < .82) { pc = vec3f(.33, .32, .31); }
  else if (pick < .92) { pc = vec3f(.58, .44, .35); }
  pc *= (.86 + .28 * shade) * (.90 + .20 * fine);
  let gap = 1. - smoothstep(.02, .22, dome);
  var g : Ground;
  g.h = clamp(dome * .85 + .06 * (fine - .5), 0., 1.);
  g.col = mix(pc, vec3f(.16, .14, .12), gap);
  g.rough = mix(.72, .90, shade) + gap * .08;
  g.ao = mix(.30, 1., smoothstep(0., .5, dome));
  return g;
}

fn gSnow(uv : vec2f) -> Ground {
  let w = vec2f(fbm(uv, 2, 4, 781u), fbm(uv, 2, 4, 782u)) - .5;
  let ridge = 1. - abs(2. * fbm(uv + w * .25, 4, 5, 783u) - 1.);
  let dunes = fbm(uv + w * .15, 3, 4, 784u);
  let fine = vnoise(uv * 128., vec2i(128, 128), 785u);
  var g : Ground;
  g.h = clamp(.15 + .45 * ridge * ridge + .30 * dunes + .04 * (fine - .5), 0., 1.);
  g.col = mix(vec3f(.88, .91, .96), vec3f(.97, .98, .99), smoothstep(.25, .8, g.h)) * (.98 + .03 * texelRnd(uv, 786u));
  g.rough = .62 + .22 * fine;
  g.ao = .94 + .06 * smoothstep(.2, .8, g.h);
  return g;
}

// FERRO 0.3.61 : après les six sols viennent les matières du catalogue (couche 6 + k), cuites par le même passage.
fn groundTexel(layer : u32, uv : vec2f) -> Ground {
  if (layer >= 6u) { return matiereTexel(layer - 6u, uv); }
  switch layer {
    case 0u: { return gSand(uv); }
    case 1u: { return gEarth(uv); }
    case 2u: { return gRock(uv); }
    case 3u: { return gMeadow(uv); }
    case 4u: { return gGravel(uv); }
    default: { return gSnow(uv); }
  }
}

// Relief de chaque couche en pente par texel : hauteur réelle de la matière sur la taille d'un texel de sa tuile.
fn groundGain(layer : u32) -> f32 {
  if (layer >= 6u) { return matiereGain(layer - 6u); }
  switch layer {
    case 0u: { return 4.; }
    case 1u: { return 6.; }
    case 2u: { return 14.; }
    case 3u: { return 7.; }
    case 4u: { return 9.; }
    default: { return 5.; }
  }
}

var<workgroup> groundTile : array<vec4f, 324>;
var<workgroup> groundAux : array<vec2f, 324>;

@compute @workgroup_size(16, 16, 1)
fn ground_base(@builtin(workgroup_id) group : vec3u, @builtin(local_invocation_id) local : vec3u,
               @builtin(local_invocation_index) index : u32) {
  // La période du grain reste en unités de matière, indépendante de la
  // définition de cuisson. Le pas de la normale suit la taille du texel.
  let resolution = f32(textureDimensions(groundAlbedoT).x);
  let texel = 1. / resolution;
  let origin = vec2i(group.xy * TILE) - 1;
  for (var round = 0u; round < 2u; round++) {
    let k = index + round * TILE * TILE;
    if (k < APRON * APRON) {
      let g = groundTexel(group.z, (vec2f(origin + vec2i(i32(k % APRON), i32(k / APRON))) + .5) * texel);
      groundTile[k] = vec4f(clamp(g.col, vec3f(0.), vec3f(1.)), clamp(g.h, 0., 1.));
      groundAux[k] = vec2f(clamp(g.rough, 0., 1.), clamp(g.ao, 0., 1.));
    }
  }
  workgroupBarrier();
  let at = (local.y + 1u) * APRON + local.x + 1u;
  let c = groundTile[at];
  let slope = vec2f(groundTile[at + 1u].w - groundTile[at - 1u].w, groundTile[at + APRON].w - groundTile[at - APRON].w) * .5 * groundGain(group.z);
  let n = normalize(vec3f(-slope * (resolution / f32(GROUND_SIZE)), 1.));
  let id = group.xy * TILE + local.xy;
  textureStore(groundAlbedoT, id, group.z, c);
  textureStore(groundDetailT, id, group.z, vec4f(n.xy * .5 + .5, groundAux[at].x, groundAux[at].y));
}

// FERRO 0.3.91 (15/12/2026) : groupes de résolution du catalogue. Une couche par répartition (z = 1) : groundLayer.x
// désigne la couche du catalogue, les cibles sont des vues d'une seule couche (textures temporaires d'une couche,
// recopiées ensuite dans le tableau de son groupe). Même calcul que ground_base, texel pour texel ; ground_base reste
// la cuisson d'amorçage, inchangée.
@group(0) @binding(9) var<uniform> groundLayer : vec4u;

@compute @workgroup_size(16, 16, 1)
fn ground_group(@builtin(workgroup_id) group : vec3u, @builtin(local_invocation_id) local : vec3u,
                @builtin(local_invocation_index) index : u32) {
  let layer = groundLayer.x;
  let resolution = f32(textureDimensions(groundAlbedoT).x);
  let texel = 1. / resolution;
  let origin = vec2i(group.xy * TILE) - 1;
  for (var round = 0u; round < 2u; round++) {
    let k = index + round * TILE * TILE;
    if (k < APRON * APRON) {
      let g = groundTexel(layer, (vec2f(origin + vec2i(i32(k % APRON), i32(k / APRON))) + .5) * texel);
      groundTile[k] = vec4f(clamp(g.col, vec3f(0.), vec3f(1.)), clamp(g.h, 0., 1.));
      groundAux[k] = vec2f(clamp(g.rough, 0., 1.), clamp(g.ao, 0., 1.));
    }
  }
  workgroupBarrier();
  let at = (local.y + 1u) * APRON + local.x + 1u;
  let c = groundTile[at];
  let slope = vec2f(groundTile[at + 1u].w - groundTile[at - 1u].w, groundTile[at + APRON].w - groundTile[at - APRON].w) * .5 * groundGain(layer);
  let n = normalize(vec3f(-slope * (resolution / f32(GROUND_SIZE)), 1.));
  let id = group.xy * TILE + local.xy;
  textureStore(groundAlbedoT, id, group.z, c);
  textureStore(groundDetailT, id, group.z, vec4f(n.xy * .5 + .5, groundAux[at].x, groundAux[at].y));
}
