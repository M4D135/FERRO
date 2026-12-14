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

  // 0.3.81 — gravillons et poussière ramassés par la gomme chaude (maquettes de BITUME, David, 14/12/2026 : « c'est la
  // matière pneu usé qu'on n'a pas »). Des grains clairs de 3 à 8 mm, clairsemés (maille 33 mm), et une semée plus fine
  // (maille 14 mm) : c'est ce qui se lit à trois mètres, quand le grain moulé et les boulettes ont disparu sous le pixel.
  let gp = matVoro(uv + wp * .012, 9, 9047u);
  let gRad = .045 + .075 * rnd(gp.id.x, gp.id.y, 9051u);
  let gravier = step(.42, rnd(gp.id.x, gp.id.y, 9049u)) * (1. - smoothstep(gRad * .55, gRad, gp.f1))
              * (.45 + .55 * rnd(gp.id.x, gp.id.y, 9053u));
  let gf = matVoro(uv, 21, 9055u);
  let semee = step(.62, rnd(gf.id.x, gf.id.y, 9057u)) * (1. - smoothstep(.05, .13, gf.f1))
            * (.40 + .60 * rnd(gf.id.x, gf.id.y, 9059u));

  // Albédo très sombre : 0,035 à 0,07, dépôts de frein jusqu'à 0,12.
  var col = mix(vec3f(.0352, .0342, .0372), vec3f(.0500, .0470, .0505), mold);
  col = mix(col, vec3f(.0645, .0600, .0578), bouleCoeur * .55);
  // Relu en jeu (Claude, 13/12/2026) : dépôts et voile plus discrets, le pneu restait poussiéreux de près.
  // 0.3.81 : dépôts et voile encore estompés ; de loin ils dessinaient de grandes taches sur le flanc et la bande.
  col = mix(col, vec3f(.128, .122, .115), depot * .20);
  col = mix(col, vec3f(.132, .128, .122), haze * .05);
  col = col * (1. + .055 * (moldFine - .5) + .030 * strie);
  col = mix(col, col * .70, coupure * .85);
  col = mix(col, vec3f(.058, .054, .051), eclip * .55);
  col = col + vec3f(.0045 * micro);
  col = mix(col, vec3f(.150, .112, .070), gravier * .85);
  col = mix(col, vec3f(.118, .094, .066), semee * .60);

  // Rugosité : gomme mate hors travers, nettement polie dans les bandes usées.
  var rough = mix(.88 - .06 * mold, .60 + .05 * (bd.grain - .5), bd.lustrage);
  rough = rough + .07 * depot + .03 * haze - .04 * boule + .02 * (tex - .5);
  g.rough = clamp(rough, .55, .90);

  // Relief presque plat ; boulettes, éclats et coupures en relief franc.
  let h = .50 + .020 * (moldFine - .5) + .014 * (mold - .5) + .018 * strie
        + .022 * (tex - .5) + .16 * bouleCoeur - .10 * coupure - .05 * eclip + .12 * gravier + .05 * semee;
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

// ============================================================================================
//  AJOUT en fin de vehicules.wgsl — k12  mCarbone : composite carbone sergé 2 × 2
//  (fond plat, ailerons, dérives, bras de suspension).
//  Tuile 0,12 m → 60 mèches de 2 mm par sens (entier), 8 fibres par mèche, résine lisse.
//  Graines réservées : 9503u … 9533u.
// ============================================================================================

// Bombé lissé d'une mèche sur sa largeur ; t = position traversante dans [0, 1[.
fn veC_crown(t : f32) -> f32 {
  let rise = smoothstep(0.02, 0.30, t);
  let fall = 1.0 - smoothstep(0.70, 0.98, t);
  return rise * fall * (0.82 + 0.18 * (1.0 - abs(2.0 * t - 1.0)));
}

// Sergé 2/2 lissé : 1 quand la mèche passe au-dessus. d = phase en mèches, période 4.
fn veC_twill(d : f32) -> f32 {
  let w = d - floor(d * 0.25) * 4.0;
  return smoothstep(1.80, 2.20, w) * (1.0 - smoothstep(3.60, 4.00, w));
}

// Stries de fibres parallèles à la mèche ; q = coordonnée traversante comptée en fibres.
fn veC_fibers(q : f32, seed : u32) -> f32 {
  let i = i32(floor(q));
  let t = q - f32(i);
  let iW = wrapi(i, 480);                       // 60 mèches × 8 fibres
  let rA = rnd(iW, 17, seed);
  let rB = rnd(iW, 41, seed + 5u);
  let core = 1.0 - abs(2.0 * t - 1.0);
  return mix(rB, rA, core) - 0.5;
}

fn mCarbone(uv : vec2f) -> Ground {
  // --- réseau : 60 mèches de 2 mm par sens --------------------------------------------
  let qU = uv.x * 60.0;
  let qV = uv.y * 60.0;
  let iu = wrapi(i32(floor(qU)), 60);
  let iv = wrapi(i32(floor(qV)), 60);
  let fu = qU - f32(iu);
  let fv = qV - f32(iv);

  // --- sergé 2/2 : bande diagonale de deux mèches, décalée d'un rang par rang ---------
  let over = veC_twill(qV - qU);               // 1 = mèche de chaîne (le long de u) dessus
  let bend = 1.0 - abs(2.0 * over - 1.0);      // cresture là où la mèche passe dessous

  // --- pose : mèches jamais parfaitement droites, alignement léger--------------------
  let poseW = matFbm(uv + vec2f(0.37, 0.11), 15, 2, 9503u) - 0.5;
  let poseT = matFbm(uv + vec2f(0.71, 0.83),  9, 2, 9505u) - 0.5;

  // --- bombé des mèches, presque noyé sous la résine ----------------------------------
  let crownW = veC_crown(fv + 0.11 * poseW);
  let crownT = veC_crown(fu + 0.11 * poseT);

  // --- fibres : stries fines dans le sens de chaque mèche -----------------------------
  let driftW = matFbm(uv + vec2f(0.19, 0.63), 30, 2, 9507u) - 0.5;
  let driftT = matFbm(uv + vec2f(0.53, 0.29), 30, 2, 9509u) - 0.5;
  let fibW = veC_fibers(qV * 8.0 + 0.55 * driftW, 9511u);
  let fibT = veC_fibers(qU * 8.0 + 0.55 * driftT, 9513u);
  let fib = mix(fibT, fibW, over);

  // --- résine : bulles rares et poussières --------------------------------------------
  let vc = matVoro(uv, 150, 9515u);
  let bub = step(0.9930, rnd(vc.id.x, vc.id.y, 9517u)) * (1.0 - smoothstep(0.05, 0.24, vc.f1));
  let dust = smoothstep(0.58, 0.84, matFbm(uv + vec2f(0.44, 0.07), 10, 3, 9519u))
           * (0.55 + 0.45 * texelRnd(uv, 9521u));

  // --- albédo (0,03 … 0,09) -----------------------------------------------------------
  let tone = mix(0.86 + 0.26 * rnd(iv, 5, 9523u), 0.86 + 0.26 * rnd(iu, 3, 9525u), over);
  var col = vec3f(0.0500, 0.0520, 0.0570) * tone;
  col *= 1.0 + 0.30 * fib;                                                       // stries fibres
  col *= 1.0 + 0.08 * (matFbm(uv + vec2f(0.23, 0.41), 6, 3, 9527u) - 0.5);      // marbrure résine
  col *= 1.0 - 0.10 * bend;                                                      // résine qui coule
  // Relu en jeu (Claude, 13/12/2026) : sur une matière aussi sombre, la couleur relative grossit tout écart ;
  // poussières et bulles à 0,55 et 0,60 faisaient un camouflage gris sur les dérives. Elles restent dans le reflet.
  col = mix(col, vec3f(0.080, 0.079, 0.077), bub * 0.30);
  col = mix(col, vec3f(0.070, 0.069, 0.066) * (0.90 + 0.20 * texelRnd(uv, 9529u)), dust * 0.12);

  // --- hauteur : très peu marquée, la résine lisse tout -------------------------------
  var h = 0.500 + 0.050 * mix(crownT, crownW, over) - 0.026 * bend;
  h += 0.014 * poseW;
  h += 0.010 * fib;
  h += 0.012 * bub;
  h += 0.004 * dust;
  h += 0.020 * (matFbm(uv, 4, 2, 9531u) - 0.5);                                  // bombardé du panneau

  var g : Ground;
  g.col = clamp(col, vec3f(0.022), vec3f(0.150));
  g.h = clamp(h, 0.0, 1.0);
  var rough = mix(0.355, 0.245, over);          // la chaîne est plus luisante que la trame
  rough += 0.055 * fib + 0.045 * bend + 0.060 * dust + 0.070 * bub;
  rough += 0.030 * (matFbm(uv + vec2f(0.66, 0.52), 24, 2, 9533u) - 0.5);
  g.rough = clamp(rough, 0.21, 0.47);
  g.ao = clamp(0.80 + 1.20 * (g.h - 0.500) - 0.14 * dust - 0.10 * bend, 0.60, 1.0);
  return g;
}
