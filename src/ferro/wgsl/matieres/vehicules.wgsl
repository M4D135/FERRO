// Catalogue de matières FERRO : famille « vehicules » (voir catalogue.wgsl). Recettes rédigées par le Spark,
// relues et réglées par Claude (planche docs/matieres/apercus/phase2.png).

// =============================================================================
//  vehicules.wgsl — FERRO, catalogue de matières (WebGPU / Naga 30)
//  k9  mGommePneu        tuile 0,30 m — 1 texel ≈ 0,59 mm
//  k10 mPlastiqueGraine  tuile 0,25 m — 1 texel ≈ 0,49 mm
//  u suit le sens de roulement / laLongueur de la carrosserie, v la largeur.
//  Périodicité exacte de période 1 : uniquement des réseaux entiers repliés
//  (n entier dans vnoise / matFbm / matVoro), rnd(wrapi(...)) par cellule,
//  texelRnd pour le grain du texel. Aucun sin/cos d'uv, aucun fract(uv*k).
//  Graines : 9000u … 9999u.
// =============================================================================

// ---------------------------------------------------------------------------
//  k9 — gomme de pneu de course slick
// ---------------------------------------------------------------------------

struct VeBande {
  lustrage : f32, // 0 gomme neuve mate, 1 bande usée polie par le roulement
  grain    : f32, // rugosité propre de la bande
};

// Travers d'usure parallèles à u : 12 travers de 0,30 m en v (≈ 2,5 cm).
// qv reste continu modulo 12 et la déformation est un champ de bruit à période
// entière, donc les valeurs en v = 0 et v = 1 coïncident exactement.
fn veBandes(uv : vec2f) -> VeBande {
  let nb : i32 = 12;
  let wob = (vnoise(uv * vec2f(3., 6.), vec2i(3, 6), 9001u) - .5) * .17
          + (vnoise(uv * vec2f(8., 19.), vec2i(8, 19), 9003u) - .5) * .055;
  let qv = (uv.y + wob) * f32(nb);
  let ri = i32(floor(qv));
  let bi = wrapi(ri, nb);
  let localY = qv - f32(ri); // 0..1 dans le traverse, périodique
  let coeur = 1. - smoothstep(.10, .48, abs(localY - .5));
  let longe = vnoise(uv * vec2f(2., 3.), vec2i(2, 3), 9007u);
  let vie = .28 + .72 * rnd(bi, 5, 9005u);
  let lustrage = clamp(vie * (.34 + .82 * longe) * (.30 + .70 * coeur) - .08, 0., 1.);
  return VeBande(lustrage, rnd(bi, 9, 9009u));
}

// Micro-stries dans le sens de roulement : réseaux entiers très allongés en u
// (motifs de 10 cm et 4,3 cm de long), 3,6 mm puis 1,4 mm en travers.
fn veStries(uv : vec2f) -> f32 {
  let a = vnoise(uv * vec2f(3., 84.), vec2i(3, 84), 9011u) - .5;
  let b = vnoise(uv * vec2f(7., 216.), vec2i(7, 216), 9013u) - .5;
  let amp = .30 + .70 * vnoise(uv * vec2f(2., 7.), vec2i(2, 7), 9015u);
  return (a * .95 + b * .50) * amp;
}

fn mGommePneu(uv : vec2f) -> Ground {
  var g : Ground;

  let bd = veBandes(uv);
  let strie = veStries(uv);

  // Grain moulé très fin : 3,6 mm, 1,5 mm, plus le grain du texel.
  let mold = vnoise(uv * vec2f(84., 84.), vec2i(84, 84), 9017u);
  let moldFine = vnoise(uv * vec2f(196., 196.), vec2i(196, 196), 9019u);
  let tex = texelRnd(uv, 9021u);

  // « Graining » : boulettes de gomme arrachée (rayon 0,8 à 1,7 mm) collées
  // çà et là. Voronoï de maille 8,8 mm déformé par un bruit lent (≤ 1,5 mm,
  // champ entier → périodique) pour casser toute régularité de maille.
  let wp = vec2f(vnoise(uv * vec2f(12., 12.), vec2i(12, 12), 9023u),
                 vnoise(uv * vec2f(14., 18.), vec2i(14, 18), 9025u)) - .5;
  let cg = matVoro(uv + wp * .006, 34, 9027u);
  let boule = step(.88, rnd(cg.id.x, cg.id.y, 9029u));
  let bRad = .09 + .13 * rnd(cg.id.x, cg.id.y, 9031u);
  let bouleCoeur = boule * (1. - smoothstep(0., bRad * .75, cg.f1));
  let bouleAnneau = boule * clamp(1. - smoothstep(bRad * .45, bRad, cg.f1) - bouleCoeur, 0., 1.);

  // Poussière grise et dépôts de frein en traînées le long de u.
  let pz1 = vnoise(uv * vec2f(3., 8.), vec2i(3, 8), 9033u);
  let pz2 = vnoise(uv * vec2f(8., 23.), vec2i(8, 23), 9035u);
  let pz3 = matFbm(uv, 13, 3, 9037u);
  let depot = smoothstep(.50, .84, pz1 * .58 + pz2 * .42) * (.45 + .55 * pz3);
  let haze = smoothstep(.34, .80, pz3);

  // Coupures rares sur les arêtes de maille, éclats et micro-accrocs de texel.
  let ck = matVoro(uv, 14, 9039u);
  let coupure = step(.93, rnd(ck.id.x, ck.id.y, 9041u))
              * (1. - smoothstep(.010, .045, ck.f2 - ck.f1))
              * (1. - smoothstep(.30, .58, ck.f1));
  let pit = matVoro(uv, 58, 9043u);
  let eclip = step(.972, rnd(pit.id.x, pit.id.y, 9045u)) * (1. - smoothstep(.06, .20, pit.f1));
  let micro = smoothstep(.988, 1., tex);

  // Albédo très sombre : 0,035 à 0,07, dépôts de frein jusqu'à 0,12.
  var col = mix(vec3f(.0352, .0342, .0372), vec3f(.0500, .0470, .0505), mold);
  col = mix(col, vec3f(.0645, .0600, .0578), bouleCoeur * .55);
  col = mix(col, vec3f(.128, .122, .115), depot * .78);
  col = mix(col, vec3f(.132, .128, .122), haze * .30);
  col = col * (1. + .055 * (moldFine - .5) + .030 * strie);
  col = mix(col, col * .70, coupure * .85);
  col = mix(col, vec3f(.058, .054, .051), eclip * .55);
  col = col + vec3f(.0045 * micro);

  // Rugosité : gomme mate hors travers, nettement polie dans les bandes usées.
  var rough = mix(.88 - .06 * mold, .60 + .05 * (bd.grain - .5), bd.lustrage);
  rough = rough + .07 * depot + .03 * haze - .04 * boule + .02 * (tex - .5);
  g.rough = clamp(rough, .55, .90);

  // Relief presque plat ; boulettes, éclats et coupures en relief franc.
  let h = .50 + .020 * (moldFine - .5) + .014 * (mold - .5) + .018 * strie
        + .022 * (tex - .5) + .16 * bouleCoeur - .10 * coupure - .05 * eclip;
  g.h = clamp(h, 0., 1.);

  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.ao = clamp(1. - .34 * coupure - .26 * eclip - .22 * bouleAnneau - .06 * depot, .45, 1.);
  return g;
}

// ---------------------------------------------------------------------------
//  k10 — plastique noir grainé façon cuir fin (planche de bord, carénages)
// ---------------------------------------------------------------------------

struct VeGrain {
  dome   : f32, // 0 dans les creux, 1 au sommet bombé de la maille
  creux  : f32, // occlusion entre deux cellules bombées
  teinte : f32, // variation de teinte propre à la cellule
};

// Voronoï dense déformé : maille 0,25/150 = 1,67 mm, cellules bombées de
// 0,6 à 2,3 mm. La déformation (champ de bruit entier, ≤ 1,5 mm, gradient très
// inférieur à la maille) ne replie rien et reste strictement périodique.
fn veGrainPlastique(uv : vec2f) -> VeGrain {
  let wv = vec2f(vnoise(uv * vec2f(9., 9.), vec2i(9, 9), 9201u),
                 vnoise(uv * vec2f(11., 15.), vec2i(11, 15), 9203u)) - .5;
  let g = matVoro(uv + wv * .006, 150, 9205u);
  let dome = 1. - smoothstep(.07, .40, g.f1);
  let creux = smoothstep(.28, .56, g.f1);
  return VeGrain(dome, creux, rnd(g.id.x, g.id.y, 9207u));
}

fn mPlastiqueGraine(uv : vec2f) -> Ground {
  var g : Ground;
  let gr = veGrainPlastique(uv);

  // Profondeur du grain par plaques : zones plus ou moins moulées (~8 cm).
  let zone = matFbm(uv, 13, 2, 9209u);
  let creuxProfond = gr.creux * (.62 + .38 * zone);

  // Poussière claire qui s'accroche dans les creux.
  let dn = matFbm(uv, 19, 3, 9211u);
  let dust = clamp(smoothstep(.40, .78, dn * .70 + creuxProfond * .42), 0., 1.);

  // Légère décoloration grise par plaques d'UV (~17 cm).
  let disq = smoothstep(.46, .86, matFbm(uv, 6, 3, 9213u));

  // Rayures fines rares, directions variées : disque d'une maille rare de
  // 12,5 mm, largeur 0,4 à 1,6 mm, longueur 5 à 12 mm.
  let cs = matVoro(uv, 20, 9215u);
  let sAng = rnd(cs.id.x, cs.id.y, 9219u) * 6.2831853;
  let sDir = vec2f(cos(sAng), sin(sAng));
  let lat = dot(cs.offset, vec2f(-sDir.y, sDir.x));
  let lon = dot(cs.offset, sDir);
  let rayure = step(.92, rnd(cs.id.x, cs.id.y, 9217u))
             * (1. - smoothstep(.018, .062, abs(lat)))
             * (1. - smoothstep(.22, .48, abs(lon)));

  // Albédo 0,05 à 0,10 : noir grainé, poussière claire, plaques grises.
  var col = mix(vec3f(.0500, .0500, .0535), vec3f(.0640, .0635, .0670), gr.teinte);
  col = mix(col, vec3f(.0790, .0780, .0762), dust * .58);
  col = mix(col, vec3f(.0985, .0965, .0930), disq * .42);
  col = mix(col, vec3f(.0625, .0615, .0600), rayure * .45);

  // Sommets polis, creux mats et poussiéreux.
  var rough = mix(.85 + .05 * (gr.teinte - .5), .47 - .05 * (gr.teinte - .5), gr.dome);
  rough = rough + .07 * dust + .04 * rayure + .03 * disq;
  g.rough = clamp(rough, .45, .85);

  // Grain franc : dômes de ~1 mm, rayures en creux.
  let h = .52 + .11 * gr.dome - .05 * creuxProfond + .02 * (zone - .5)
        + .018 * (vnoise(uv * vec2f(120., 120.), vec2i(120, 120), 9221u) - .5)
        - .07 * rayure;
  g.h = clamp(h, 0., 1.);

  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.ao = clamp(1. - .42 * creuxProfond - .10 * dust - .22 * rayure - .05 * disq, .40, 1.);
  return g;
}
