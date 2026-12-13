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
