// Catalogue de matières FERRO : famille « metaux » (voir catalogue.wgsl). Recettes rédigées par le Spark,
// relues et réglées par Claude (planche docs/matieres/apercus/phase2.png).

// =============================================================================
//  metaux.wgsl — FERRO, catalogue de matières (WebGPU / Naga 30)
//  k11 mAcierGalvanise : acier galvanisé à chaud des glissières et poteaux.
//      tuile 0,80 m — 1 texel ≈ 1,56 mm. u suit la glissière, v la hauteur.
//  Périodicité exacte de période 1 : réseaux entiers repliés uniquement.
//  Graines : 11000u … 11999u.
// =============================================================================

struct MeCristal {
  clarte   : f32, // 0 spangle terne, 1 spangle brillant
  rugosite : f32, // rugosité propre du grain de zinc
  barbe    : f32, // barbes dendritiques fines à l'intérieur du grain
  bord     : f32, // 0 au bord de grain, 1 au centre
};

// « Fleurs de zinc » : deux champs de Voronoï (mailles 23,5 mm et 9,1 mm)
// fondus par zones. L'identité du grain (clarté, rugosité, orientation des
// barbes) vient du grain le plus proche de chaque champ ; la carte de bord se
// fond doucement d'un champ à l'autre, donc aucune couture ni régularité à
// l'échelle de la tuile.
fn meSpangles(uv : vec2f, zone : f32) -> MeCristal {
  // Déformation douce et périodique (≤ 1,1 mm) : germes poussés, maille intacte.
  let wv = vec2f(vnoise(uv * vec2f(6., 5.), vec2i(6, 5), 11001u),
                 vnoise(uv * vec2f(7., 9.), vec2i(7, 9), 11003u)) - .5;
  let cG = matVoro(uv + wv * .0014, 34, 11005u); // 0,80/34 = 23,5 mm
  let cF = matVoro(uv + wv * .0006, 88, 11007u); // 0,80/88 = 9,1 mm
  let m = smoothstep(.38, .62, zone);            // 0 gros spangles, 1 fins
  let bord = mix(1. - smoothstep(.24, .46, cG.f1), 1. - smoothstep(.34, .60, cF.f1), m);
  let clarte = mix(rnd(cG.id.x, cG.id.y, 11009u), rnd(cF.id.x, cF.id.y, 11009u), m);
  let rugosite = .30 + .30 * mix(rnd(cG.id.x, cG.id.y, 11011u), rnd(cF.id.x, cF.id.y, 11011u), m);

  // Barbes dendritiques : lignes fines de pas 4,2 à 7,1 mm, orientées au hasard
  // dans chaque grain, limitées au centre du grain (bord) pour que le saut de
  // coordonnée locale ne soit jamais visible.
  let angG = rnd(cG.id.x, cG.id.y, 11013u) * 6.2831853;
  let dirG = vec2f(cos(angG), sin(angG));
  let pas = .18 + .12 * rnd(cG.id.x, cG.id.y, 11015u);
  let dline = abs(fract(dot(cG.offset, dirG) / pas) - .5);
  let barbe = (1. - smoothstep(.12, .44, dline)) * bord * step(.48, rnd(cG.id.x, cG.id.y, 11017u));

  return MeCristal(clarte, rugosite, barbe, bord);
}

fn mAcierGalvanise(uv : vec2f) -> Ground {
  var g : Ground;

  // Plages de grain : plaques de ~16 cm où les spangles sont fins ou gros.
  let zone = matFbm(uv, 5, 3, 11019u);
  let cr = meSpangles(uv, zone);

  // Zones ternies (passivation inégale) : plaques de ~20 cm.
  let terne = smoothstep(.44, .80, matFbm(uv, 4, 2, 11021u));

  // Coulures grises plus sombres, traînées verticales (3,3 cm × 27 cm).
  let co1 = vnoise(uv * vec2f(24., 3.), vec2i(24, 3), 11023u);
  let co2 = vnoise(uv * vec2f(56., 5.), vec2i(56, 5), 11025u);
  let coule = smoothstep(.52, .86, co1 * .62 + co2 * .38);

  // Rouille blanche poudreuse (oxyde de zinc) : plaques + micro-grain.
  let rw = matFbm(uv, 8, 3, 11027u);
  let rwN = vnoise(uv * vec2f(64., 64.), vec2i(64, 64), 11029u);
  let rouilleB = smoothstep(.58, .84, rw) * (.45 + .55 * rwN);

  // Piqûres de rouille orange, très rares (maille 11 mm, ~1 germes sur 40).
  let rp = matVoro(uv, 72, 11031u);
  let pine = step(.976, rnd(rp.id.x, rp.id.y, 11033u)) * (1. - smoothstep(.07, .22, rp.f1));

  // Micro-grain de passivation, 3,6 mm, très léger.
  let micro = vnoise(uv * vec2f(220., 220.), vec2i(220, 220), 11035u);

  // Albédo gris 0,50 à 0,70, clarté propre à chaque spangle.
  var col = mix(vec3f(.530, .538, .556), vec3f(.700, .704, .716), cr.clarte);
  col = col * (1. + .050 * (micro - .5));
  col = mix(col, vec3f(.505, .510, .526), terne * .45);
  col = mix(col, vec3f(.478, .482, .496), coule * .34);
  col = mix(col, vec3f(.790, .788, .782), rouilleB * .55);
  col = mix(col, vec3f(.320, .180, .098), pine * .92);
  col = col * (1. - .055 * cr.barbe) * (1. - .020 * (1. - cr.bord));
  g.col = clamp(col, vec3f(0.), vec3f(1.));

  // Rugosité 0,30 à 0,65 selon le grain, ternie et blanchie au-delà.
  var rough = cr.rugosite * (1. + .10 * (micro - .5)) + .10 * terne
            + .14 * rouilleB + .06 * coule + .04 * cr.barbe;
  g.rough = clamp(rough, .30, .65);

  // Relief presque plat : bords de grains à peine marqués, piqûres en creux.
  let h = .50 + .030 * (cr.clarte - .5) + .026 * cr.bord + .022 * cr.barbe
        - .020 * terne - .015 * rouilleB - .060 * pine + .012 * (micro - .5);
  g.h = clamp(h, 0., 1.);

  g.ao = clamp(1. - .09 * (1. - cr.bord) - .20 * coule - .22 * pine - .05 * rouilleB, .58, 1.);
  return g;
}

// =============================================================================
//  k16 mInoxBrosse : inox brossé des carrosseries de luxe (fini satiné).
//      tuile 0,40 m — 1 texel ≈ 0,78 mm. u suit le brossage, v le travers.
//  k17 mInoxPoli : inox poli miroir des pièces d'apparat (échappements, arceau, jantes, joncs).
//      tuile 0,60 m — 1 texel ≈ 1,17 mm.
//  Demande de David du 13/12/2026 (« inox partout, deluxe »). Graines : 11100u … 11199u.
//  La rugosité cuite descend sous 0,30 : renderer.js laisse briller les familles métal 0 et 1 du catalogue.
// =============================================================================
fn mInoxBrosse(uv : vec2f) -> Ground {
  var g : Ground;
  // Traits de brossage le long de u : trois familles de stries longues (1,7 à 4 mm de pas), d'intensité irrégulière.
  let b1 = vnoise(uv * vec2f(3., 230.), vec2i(3, 230), 11101u);
  let b2 = vnoise(uv * vec2f(5., 157.), vec2i(5, 157), 11103u);
  let b3 = vnoise(uv * vec2f(9., 97.), vec2i(9, 97), 11105u);
  let brosse = b1 * .45 + b2 * .35 + b3 * .20;
  // Ondulation de tôle : zones de ~13 cm à peine plus claires ou plus sombres.
  let tole = matFbm(uv, 3, 2, 11107u);
  // Rares rayures plus profondes, toujours dans le sens du brossage, par tronçons.
  let r = vnoise(uv * vec2f(2., 61.), vec2i(2, 61), 11109u);
  let rayure = smoothstep(.86, .93, r) * smoothstep(.35, .75, vnoise(uv * vec2f(7., 61.), vec2i(7, 61), 11111u));
  var col = vec3f(.640, .652, .672) * (.965 + .07 * brosse) * (.975 + .05 * (tole - .5));
  col = mix(col, vec3f(.560, .570, .588), rayure * .35);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.15 + .09 * brosse + .03 * tole + .06 * rayure, .10, .32);
  g.h = clamp(.5 + .05 * (brosse - .5) - .05 * rayure, 0., 1.);
  g.ao = 1. - .04 * rayure;
  return g;
}

fn mInoxPoli(uv : vec2f) -> Ground {
  var g : Ground;
  // Voile de polissage très doux (zones de ~10 cm), micro-voile et passes de lustrage croisées à peine visibles.
  let voile = matFbm(uv, 6, 3, 11121u);
  let micro = vnoise(uv * vec2f(150., 150.), vec2i(150, 150), 11123u);
  let lustre = vnoise(uv * vec2f(4., 40.), vec2i(4, 40), 11125u) * .6 + vnoise(uv * vec2f(40., 4.), vec2i(40, 4), 11127u) * .4;
  let col = vec3f(.705, .715, .735) * (.985 + .03 * (voile - .5) + .012 * (micro - .5));
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.055 + .03 * voile + .012 * lustre, .04, .12);
  g.h = clamp(.5 + .008 * (micro - .5) + .01 * (voile - .5), 0., 1.);
  g.ao = 1.;
  return g;
}

// =====================================================================
// metaux.wgsl — AJOUTS EN FIN DE FICHIER (ne pas réécrire mAcierGalvanise)
// k23 aluminium brossé (0,40 m) · k24 acier rouillé (1,00 m)
// k25 tôle peinte écllatée (1,00 m). Graines 11500–11999.
// Stries : bruit anisotrope n entier (lent en u, rapide en v) ; oblique =
// cisaillage entier p.y = (uv.y + k*uv.x) * nv, k entier → périodicité tenue.
// =====================================================================

// Strie continue le long de u : lent en u (longueurs variées), rapide en v.
fn meBStrie(uv : vec2f, nu : i32, nv : i32, seed : u32) -> f32 {
  return vnoise(vec2f(uv.x * f32(nu), uv.y * f32(nv)), vec2i(nu, nv), seed) * 2. - 1.;
}

// Piqûre : petits trous ronds rares sur grille repliée.
fn meBPique(uv : vec2f, n : i32, seuil : f32, seed : u32) -> f32 {
  let C = matVoro(uv, n, seed);
  return step(seuil, rnd(C.id.x, C.id.y, seed + 1u)) * (1. - smoothstep(.05, .14, C.f1));
}

// Traînée verticale : bruit étiré le long de v, borné par des plaques.
fn meBTraie(uv : vec2f, nx : i32, ny : i32, plaques : f32, seed : u32) -> f32 {
  let s = vnoise(vec2f(uv.x * f32(nx), uv.y * f32(ny)), vec2i(nx, ny), seed);
  return smoothstep(.52, .82, s) * plaques;
}

// ---- k23 : aluminium brossé, tuile 0,40 m ----
fn mAluBrosse(uv : vec2f) -> Ground {
  // Trois gammes de stries : longues et molles, moyennes, très fines.
  let s1 = meBStrie(uv, 3, 88, 11511u);
  let s2 = meBStrie(uv, 7, 160, 11513u);
  let s3 = meBStrie(uv, 13, 240, 11515u);
  let s = .50 * s1 + .32 * s2 + .18 * s3;
  let clair = smoothstep(.22, .68, s);
  let sombre = smoothstep(.22, .68, -s);

  // Rayures rares obliques (cisaillage entier, donc périodique).
  let oblique = vnoise(vec2f(uv.x * 4., (uv.y + 2. * uv.x) * 210.), vec2i(4, 210), 11521u);
  let porte = smoothstep(.34, .62, vnoise(uv * vec2f(3., 6.), vec2i(3, 6), 11523u));
  let rayure = smoothstep(.63, .80, oblique) * porte;
  let oblique2 = vnoise(vec2f(uv.x * 6., (uv.y + 3. * uv.x) * 174.), vec2i(6, 174), 11527u);
  let rayure2 = smoothstep(.68, .84, oblique2) * (1. - porte) * .7;

  // Piqûre et grain de lime très lâche.
  let pique = meBPique(uv, 44, .93, 11531u);
  let large = matFbm(uv, 5, 3, 11541u);

  var col = vec3f(.82, .825, .835) * (.94 + .10 * large);
  col *= 1. + .055 * clair - .060 * sombre;
  col *= 1. - .16 * rayure - .12 * rayure2;
  col *= 1. - .30 * pique;
  col = clamp(col, vec3f(.75), vec3f(.90));

  // Presque pas de relief : les stries ne mordent que la rugosité.
  var h = .5 + .012 * s + .010 * clair - .010 * sombre - .06 * pique - .05 * rayure;
  h += .010 * (texelRnd(uv, 11551u) - .5);

  let rough = clamp(.240 + .070 * sombre - .050 * clair + .16 * pique + .10 * rayure + .06 * rayure2, .18, .40);
  let ao = clamp(1. - .22 * pique - .14 * rayure - .10 * rayure2, .55, 1.);

  var g : Ground;
  g.col = col;
  g.h = clamp(h, 0., 1.);
  g.rough = rough;
  g.ao = ao;
  return g;
}

// ---- k24 : acier rouillé, tuile 1,00 m ----
fn mAcierRouille(uv : vec2f) -> Ground {
  // Plaques de rouille à trois échelles (33 cm / 12 cm / 6 cm).
  let plA = matFbm(uv, 3, 4, 11601u);
  let plB = matFbm(uv + vec2f(.29, .53), 8, 4, 11603u);
  let plC = matFbm(uv + vec2f(.71, .13), 17, 3, 11605u);
  let rouille = smoothstep(.32, .66, plA * .60 + plB * .40);

  // Écailles feuilletées : cloques gonflées, failles sombres, lèvres soulevées.
  let V = matVoro(uv, 15, 11611u);
  let eg = V.f2 - V.f1;
  let flake = step(.28, rnd(V.id.x, V.id.y, 11613u));
  let dome = (1. - smoothstep(0., .42, V.f1)) * flake;
  let creux = (1. - smoothstep(0., .090, eg)) * flake;
  let leve = (1. - smoothstep(.020, .110, eg)) * flake * (1. - creux);
  let detruit = max(creux, dome * .5);

  let pique = meBPique(uv, 46, .88, 11621u);
  let pique2 = meBPique(uv, 88, .94, 11627u);

  // Coulures orangées vers le bas, là où la rouille est épaisse.
  let source = smoothstep(.30, .68, plC) * rouille;
  let coule = meBTraie(uv, 34, 4, source, 11631u) * (.55 + .45 * rouille);
  let coule2 = meBTraie(uv, 71, 6, source * source, 11637u) * .7;

  // Rampe de rouille : brun foncé → brun → orange vif.
  let rTone = clamp(plB * .72 + plC * .28, 0., 1.);
  var rustCol = mix(vec3f(.28, .14, .075), vec3f(.45, .22, .10), rTone);
  rustCol = mix(rustCol, vec3f(.50, .27, .12), smoothstep(.60, .88, plC) * .55);
  rustCol = mix(rustCol, vec3f(.17, .10, .07), smoothstep(.55, .90, plA * plB * 2.) * .5);

  // Calamine grise résiduelle (haut de gamme d'albédo).
  let cal = smoothstep(.56, .78, matFbm(uv + vec2f(.41, .87), 6, 3, 11641u));
  var col = mix(vec3f(.42, .42, .435) * (.86 + .22 * plC), rustCol, rouille);
  col *= .93 + .14 * plC;
  col = mix(col, vec3f(.53, .28, .12), (coule + coule2) * .55);
  col *= 1. - .45 * creux - .22 * pique - .16 * pique2;
  col *= 1. + .12 * leve;
  col = clamp(col, vec3f(.15), vec3f(.45));

  var h = .46 + .30 * dome - .30 * creux + .12 * leve;
  h -= .24 * pique + .14 * pique2;
  h += .10 * coule + .07 * coule2 - .12 * cal;
  h += .02 * (plC - .5) + .014 * (texelRnd(uv, 11651u) - .5);

  let rough = clamp(.780 + .150 * rouille + .060 * pique + .040 * creux - .06 * leve, .75, .98);
  let ao = clamp(1. - .55 * creux - .35 * pique - .20 * pique2 - .22 * dome, .25, 1.);

  var g : Ground;
  g.col = col;
  g.h = clamp(h, 0., 1.);
  g.rough = rough;
  g.ao = ao;
  return g;
}

// ---- k25 : tôle peinte écllatée, tuile 1,00 m ----
fn mToleEcaillee(uv : vec2f) -> Ground {
  // Peinture claire (l'objet est teinté), peau d'orange + salissures larges.
  let peau = vnoise(uv * vec2f(64., 64.), vec2i(64, 64), 11711u);
  var paint = vec3f(.83, .835, .84) * (.96 + .06 * peau);
  paint *= .93 + .11 * matFbm(uv + vec2f(.13, .47), 5, 3, 11713u);
  paint *= 1. - .18 * smoothstep(.44, .84, matFbm(uv, 7, 3, 11717u));

  // Éclats : îlots irréguliers d'un bruit fractal seuillé (pas de disques), bord déchiqueté, lèvre de peinture
  // soulevée éclairée d'un côté selon la pente du champ (Claude, 13/12 : les disques Voronoï donnaient des pois).
  let n1 = matFbm(uv + vec2f(.11, .44), 9, 4, 11723u);
  let n2 = matFbm(uv + vec2f(.29, .83), 37, 3, 11725u);
  let dChip = .66 - n1 - .16 * (n2 - .5);
  let chipOut = 1. - smoothstep(-.030, -.004, dChip - .022);
  let chipIn = 1. - smoothstep(-.012, .010, dChip);
  let lisiere = max(chipOut - chipIn, 0.);
  let pas = 1. / 512.;
  let grad = vec2f(matFbm(uv + vec2f(.11 + pas, .44), 9, 4, 11723u) - n1, matFbm(uv + vec2f(.11, .44 + pas), 9, 4, 11723u) - n1);
  let dir = -grad / max(length(grad), 1e-6);
  let side = .5 + .5 * dir.y;

  // Fond d'éclat : rouille pour la plupart, métal nu par-ci par-là.
  let nu = smoothstep(.60, .66, matFbm(uv + vec2f(.71, .19), 5, 2, 11731u));
  let rugIn = matFbm(uv + vec2f(.53, .07), 26, 3, 11741u);
  var expose = mix(vec3f(.38, .19, .095) * (.78 + .48 * rugIn), vec3f(.44, .44, .45), nu);
  expose *= 1. - .20 * smoothstep(.55, .85, matFbm(uv + vec2f(.67, .29), 40, 2, 11743u));

  // Bulles de corrosion sous la peinture, avec halo.
  let B = matVoro(uv, 27, 11751u);
  let bulleOn = step(.955, rnd(B.id.x, B.id.y, 11753u)) * smoothstep(.40, .60, n1);
  let dB = B.f1 + .30 * (n2 - .5);
  let bulle = bulleOn * (1. - smoothstep(.04, .14, dB));
  let halo = bulleOn * (1. - smoothstep(.04, .36, dB)) * (1. - bulle);

  // Traînées de rouille vers le bas.
  let source = smoothstep(.42, .70, matFbm(uv, 6, 3, 11763u));
  let train = meBTraie(uv, 26, 3, source, 11761u) * (1. - chipIn);
  let train2 = meBTraie(uv, 57, 5, source * source, 11767u) * .65 * (1. - chipIn);

  var col = paint;
  col *= 1. - .10 * halo;
  col = mix(col, col * vec3f(.70, .52, .38), clamp(.85 * train + .60 * train2, 0., 1.));
  col = mix(col, expose, chipIn);
  col = mix(col, col * .52, lisiere * (1. - side) * .9);
  col = mix(col, vec3f(.88, .88, .87), lisiere * side * .40);
  col = mix(col, vec3f(.46, .27, .15), halo * .35);
  col = clamp(col, vec3f(0.), vec3f(1.));

  var h = .5 + .10 * bulle + .10 * lisiere * side - .05 * lisiere * (1. - side);
  h -= .22 * chipIn + .10 * bulle * nu;
  h += .04 * train * .5;
  h += .012 * (peau - .5) + .012 * (texelRnd(uv, 11771u) - .5);

  let rough = clamp(.40 + .08 * peau + .10 * halo + .38 * chipIn + .10 * train + .06 * train2 - .08 * side * lisiere, .35, .85);
  let ao = clamp(1. - .30 * lisiere * (1. - side) - .24 * chipIn - .18 * halo - .16 * train, .32, 1.);

  var g : Ground;
  g.col = col;
  g.h = clamp(h, 0., 1.);
  g.rough = rough;
  g.ao = ao;
  return g;
}
