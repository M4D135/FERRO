// Catalogue de matières FERRO : famille « textiles » (voir catalogue.wgsl). Recettes rédigées par le Spark,
// relues et réglées par Claude (planche docs/matieres/apercus/phase2.png).

// ============================================================================================
//  textiles.wgsl — catalogue matières FERRO (WebGPU / Naga 30).
//  k13 mAlcantara   tuile 0,20 m  (1 texel ≈ 0,39 mm)
//  k14 mSangle      tuile 0,10 m  (1 texel ≈ 0,20 mm)
//  k15 mCombiNomex  tuile 0,15 m  (1 texel ≈ 0,29 mm)
//  Préambule du catalogue déjà fourni : Ground, Cell, wrapi, rnd, vnoise, fbm, voronoi,
//  matFbm, matVoro, texelRnd. Graines de ce fichier : 13003u … 13613u.
// ============================================================================================

struct TxTisse {
  over  : f32,   // 1 = fil de chaîne (le long de u) au-dessus
  crown : f32,   // bombé du fil visible
  bend  : f32,   // cresture au passage-dessous
  tone  : f32,   // teinte propre du fil visible [0,1]
};

// Bombé lissé d'un fil sur sa largeur ; t = position traversante dans [0, 1[.
fn tx_crown(t : f32) -> f32 {
  let rise = smoothstep(0.04, 0.34, t);
  let fall = 1.0 - smoothstep(0.66, 0.96, t);
  return rise * fall;
}

// Tissage sergé 2/2 ; band > 0 inverse les diagonales tous les `band` fils (chevrons).
// qU, qV en fils, n = fils par tuile (repli), band en fils (0 = sergé droit).
fn tx_tisse(qU : f32, qV : f32, band : f32, n : i32, seed : u32) -> TxTisse {
  var ph = qV - qU;
  if (band > 0.0) {
    let k = floor(qU / band);
    let lu = qU - k * band;
    let par = k - floor(k * 0.5) * 2.0;
    let lm = select(lu, band - lu, par > 0.5);
    ph = qV - lm;
  }
  let w = ph - floor(ph * 0.25) * 4.0;
  let over = smoothstep(1.80, 2.20, w) * (1.0 - smoothstep(3.60, 4.00, w));
  let fu = qU - floor(qU);
  let fv = qV - floor(qV);
  let iu = wrapi(i32(floor(qU)), n);
  let iv = wrapi(i32(floor(qV)), n);
  var t : TxTisse;
  t.over = over;
  t.crown = mix(tx_crown(fv), tx_crown(fu), over);
  t.bend = 1.0 - abs(2.0 * over - 1.0);
  t.tone = mix(rnd(iv, 29, seed + 3u), rnd(iu, 23, seed), over);
  return t;
}

// Masque de plaques lissé (usure, appui, salissure) : 0 au-dehors, 1 au cœur.
fn tx_patch(uv : vec2f, base : i32, lo : f32, hi : f32, seed : u32) -> f32 {
  return smoothstep(lo, hi, matFbm(uv, base, 3, seed));
}

// Stries fines étirées (nu cellules en u, nv cellules en v) : sens de frottement.
fn tx_streak(uv : vec2f, nu : i32, nv : i32, seed : u32) -> f32 {
  let p = uv * vec2f(f32(nu), f32(nv));
  let a = vnoise(p, vec2i(nu, nv), seed);
  let b = vnoise(p * 2.0, vec2i(nu * 2, nv * 2), seed + 3u);
  return 0.65 * a + 0.35 * b;
}

// ============================================================================================
//  k13 — mAlcantara : microfibre suédée des sièges et du volant. Duvet très fin sans motif,
//  plaques écrasées plus sombres et plus lisses, frottements allongés, peluches rares.
// ============================================================================================
fn mAlcantara(uv : vec2f) -> Ground {
  // duvet : trois échelles fines, aucun motif lisible
  let napA = matFbm(uv, 96, 3, 13003u) - 0.5;                            // ~2 mm
  let napB = vnoise(uv * 256.0, vec2i(256, 256), 13007u) - 0.5;          // ~0,8 mm
  let napC = texelRnd(uv, 13009u) - 0.5;                                 // grain d'un texel
  let napD = tx_streak(uv + vec2f(0.21, 0.47), 18, 150, 13011u) - 0.5;   // sens du duvet

  // plaques écrasées par l'appui (dossier, coude, jante)
  let crush = tx_patch(uv + vec2f(0.31, 0.67), 5, 0.56, 0.88, 13013u)
            * (0.70 + 0.55 * matFbm(uv + vec2f(0.08, 0.19), 13, 2, 13015u));

  // traces de frottement allongées, localisées
  let rub = smoothstep(0.60, 0.86, tx_streak(uv + vec2f(0.13, 0.71), 14, 120, 13017u))
          * tx_patch(uv + vec2f(0.50, 0.25), 7, 0.58, 0.86, 13019u);

  // peluches rares
  let vp = matVoro(uv, 104, 13021u);
  let pill = step(0.9870, rnd(vp.id.x, vp.id.y, 13023u)) * (1.0 - smoothstep(0.06, 0.34, vp.f1));

  // salissures discrètes en plaques
  let soil = tx_patch(uv + vec2f(0.62, 0.44), 4, 0.60, 0.92, 13025u) * 0.55;

  // hauteur : duvet aplati là où la surface est usée
  let napAmp = (1.0 - 0.60 * crush) * (1.0 - 0.35 * rub);
  var h = 0.500 - 0.045 * crush - 0.020 * rub
        + napAmp * (0.055 * napA + 0.030 * napB + 0.016 * napC + 0.022 * napD)
        + 0.075 * pill;

  // albédo neutre
  var lum = 0.485 + 0.055 * napA + 0.032 * napB + 0.018 * napC + 0.024 * napD;
  lum -= 0.035 * crush + 0.025 * rub + 0.025 * soil;
  lum += 0.035 * pill;
  var col = vec3f(lum, lum * 0.997, lum * 0.986);

  var g : Ground;
  g.col = clamp(col, vec3f(0.395), vec3f(0.555));
  g.h = clamp(h, 0.0, 1.0);
  var rough = 0.955 + 0.030 * napA + 0.020 * napC;
  rough = mix(rough, 0.870, clamp(crush, 0.0, 1.0));     // écrasé : plus lisse
  rough = mix(rough, 0.895, clamp(rub, 0.0, 1.0));
  rough = mix(rough, 0.975, pill);
  rough += 0.012 * soil;
  g.rough = clamp(rough, 0.85, 0.98);
  g.ao = clamp(0.90 + 0.90 * (g.h - 0.500) - 0.12 * soil - 0.06 * crush, 0.62, 1.0);
  return g;
}

// ============================================================================================
//  k14 — mSangle : sangle de harnais en polyester tissé serré, chevrons réguliers.
//  200 fils de 0,5 mm par tuile de 0,10 m, chevrons de 25 fils (nombre pair par tuile),
//  lisière non mappée, fils légèrement brillants, quelques fils tirés.
// ============================================================================================
fn mSangle(uv : vec2f) -> Ground {
  let wob = matFbm(uv + vec2f(0.29, 0.73), 10, 2, 13401u) - 0.5;   // fils jamais parfaitement droits
  let qU = uv.x * 200.0 + 0.30 * wob;
  let qV = uv.y * 200.0 - 0.30 * wob;
  // Relu sur planche (Claude, 13/12/2026) : sergé droit, le chevron de 25 fils dessinait des coutures.
  let tw = tx_tisse(qU, qV, 0.0, 200, 13403u);

  let fib = matFbm(uv + vec2f(0.11, 0.47), 60, 3, 13405u) - 0.5;   // fibrille du polyester
  let fine = texelRnd(uv, 13407u) - 0.5;

  // fils tirés : un fil de chaîne ou de trame qui dépasse du tissage
  let iu = wrapi(i32(floor(qU)), 200);
  let iv = wrapi(i32(floor(qV)), 200);
  // Un fil tiré ne court que sur un tronçon de 40 fils (2 cm), pas sur toute la tuile : plus de grille.
  let su = wrapi(i32(floor(qV / 40.0)), 5);
  let sv = wrapi(i32(floor(qU / 40.0)), 5);
  let pull = max(step(0.9900, rnd(iu, 31 + su * 7, 13409u)) * (0.35 + 0.65 * tw.over),
                 step(0.9900, rnd(iv, 37 + sv * 7, 13411u)) * (0.35 + 0.65 * (1.0 - tw.over)));

  // poussière logée dans les creux du tissage
  let dust = smoothstep(0.42, 0.86, matFbm(uv + vec2f(0.55, 0.21), 8, 3, 13413u))
           * (1.0 - tw.crown);

  var h = 0.500 + 0.115 * tw.crown - 0.045 * tw.bend + 0.080 * pull;
  h += 0.022 * fib + 0.010 * fine;
  h += 0.030 * (matFbm(uv, 5, 2, 13415u) - 0.5);

  var lum = 0.530 * (0.90 + 0.18 * tw.tone);
  lum *= 0.90 + 0.10 * tw.crown;
  lum *= 1.0 + 0.070 * fib + 0.035 * fine;
  lum *= 1.0 + 0.090 * pull;
  lum = mix(lum, 0.45, dust * 0.45);
  var col = vec3f(lum, lum * 0.995, lum * 0.982);

  var g : Ground;
  g.col = clamp(col, vec3f(0.44), vec3f(0.61));
  g.h = clamp(h, 0.0, 1.0);
  var rough = 0.500 + 0.150 * (1.0 - tw.crown) + 0.060 * tw.bend
            + 0.110 * dust + 0.055 * fib - 0.055 * pull;
  g.rough = clamp(rough, 0.45, 0.70);
  g.ao = clamp(0.62 + 0.85 * tw.crown - 0.28 * dust, 0.42, 1.0);
  return g;
}

// ============================================================================================
//  k15 — mCombiNomex : combinaison ignifugée du pilote, tissu aramide.
//  Sergé fin sur 480 fils (~0,31 mm), plis doux et froissements de 2 à 4 cm, peluchage
//  léger, salissures en plaques, sans surpiqûre.
// ============================================================================================
fn mCombiNomex(uv : vec2f) -> Ground {
  let wob = matFbm(uv + vec2f(0.41, 0.19), 14, 2, 13601u) - 0.5;
  let qU = uv.x * 480.0 + 0.25 * wob;
  let qV = uv.y * 480.0 - 0.25 * wob;
  let tw = tx_tisse(qU, qV, 0.0, 480, 13603u);

  // plis doux et froissements : bombés larges + iso-lignes de froissement
  let foldN = matFbm(uv + vec2f(0.17, 0.29), 5, 3, 13605u);
  let foldUp = smoothstep(0.54, 0.82, foldN);
  // Relu sur planche : des iso-lignes fines lisaient comme des veines ; plis larges, doux, et seulement par zones.
  let zonePlis = smoothstep(0.35, 0.70, matFbm(uv + vec2f(0.12, 0.84), 3, 2, 13615u));
  let crease = (1.0 - smoothstep(0.04, 0.16, abs(foldN - 0.42))) * zonePlis;
  let foldB = matFbm(uv + vec2f(0.66, 0.53), 9, 2, 13607u);
  let crease2 = (1.0 - smoothstep(0.05, 0.18, abs(foldB - 0.55))) * zonePlis * 0.6;

  // peluchage léger et salissures en plaques
  let pill = matFbm(uv + vec2f(0.08, 0.91), 70, 3, 13609u) - 0.5;
  let soil = tx_patch(uv + vec2f(0.33, 0.62), 6, 0.58, 0.92, 13611u) * 0.60;

  var h = 0.500 + 0.055 * tw.crown - 0.030 * tw.bend;
  h += 0.150 * foldUp - 0.060 * crease - 0.030 * crease2;
  h += 0.022 * pill;
  h += 0.012 * (texelRnd(uv, 13613u) - 0.5);

  var lum = 0.520 * (0.90 + 0.18 * tw.tone);
  lum *= 0.92 + 0.08 * tw.crown;
  lum *= 1.0 + 0.090 * pill;
  lum = mix(lum, lum * 1.09, foldUp * 0.55);
  lum = mix(lum, lum * 0.94, clamp(crease * 0.45 + crease2 * 0.25, 0.0, 1.0));
  lum = mix(lum, lum * 0.90, soil * 0.70);
  var col = vec3f(lum, lum * 0.996, lum * 0.988);

  var g : Ground;
  g.col = clamp(col, vec3f(0.44), vec3f(0.61));
  g.h = clamp(h, 0.0, 1.0);
  var rough = 0.845 + 0.060 * (1.0 - tw.crown) + 0.045 * soil
            + 0.045 * pill + 0.030 * crease - 0.030 * foldUp;
  g.rough = clamp(rough, 0.75, 0.92);
  g.ao = clamp(0.86 + 0.55 * (g.h - 0.500) - 0.14 * crease - 0.10 * soil, 0.55, 1.0);
  return g;
}

// ===========================================================================
// Textiles personnages — k26 denim, k27 jersey, k28 côtes 2/2, k29 cuir grainé.
// Auxiliaires préfixés txB, graines 13500…13999. Tout est replié de période 1 :
// indices wrapi, bruits à base entière, déformations périodiques, aucun fract
// d'uv non entier, aucun sin/cos d'uv.
// ===========================================================================

struct txBLocal { ci : i32, cj : i32, l : vec2f };

// Cellule repliée à partir de coordonnées déjà mises à l'échelle (la déformation
// périodique est appliquée par l'appelant). Indices repliés : pas de couturaux.
fn txBCellQ(qx : f32, qy : f32, nx : i32, ny : i32) -> txBLocal {
  let fx = floor(qx);
  let fy = floor(qy);
  var o : txBLocal;
  o.ci = wrapi(i32(fx), nx);
  o.cj = wrapi(i32(fy), ny);
  o.l = vec2f(qx - fx, qy - fy);
  return o;
}

fn txBCell(uv : vec2f, nx : i32, ny : i32) -> txBLocal {
  return txBCellQ(uv.x * f32(nx), uv.y * f32(ny), nx, ny);
}

// Distance repliée dans [-.5, .5) : profils continus d'une maille à l'autre.
fn txBWrap1(d : f32) -> f32 { return d - floor(d + .5); }

// Section circulaire d'un fil : d en demi-espaces de fil, r rayon. r > .5 : les
// fils se refoulent, la rigole entre deux fils reste peu profonde.
fn txBYarn(d : f32, r : f32) -> f32 {
  let t = clamp(abs(d) / r, 0., 1.);
  return sqrt(max(0., 1. - t * t));
}

// Crête lisse (barre de maille, pore, bouloche).
fn txBCrest(d : f32, w : f32) -> f32 {
  let t = d / w;
  return exp(-t * t);
}

// Ligne fine là où le bruit traverse .5 (rides, plis, lignes de sergé).
fn txBRidgeLine(n : f32, lo : f32, hi : f32) -> f32 {
  return smoothstep(lo, hi, 1. - abs(2. * n - 1.));
}

struct TxBSerge {
  cov : f32,   // 0 : chaîne au-dessus — 1 : trame au-dessus
  h : f32,     // saillie des fils
  slW : f32,   // irrégularité d'épaisseur le long de la chaîne
  slF : f32,   // idem le long de la trame
  id : vec2i,
};

// Sergé 3/1 : la trame n'affleure qu'aux cellules où (rang - brin) % 4 == 3 ;
// ces cellules isolées forment la ligne de sergé, chaîne au-dessus ailleurs.
fn txBSerge(uv : vec2f, nx : i32, ny : i32, seed : u32) -> TxBSerge {
  let c = txBCell(uv, nx, ny);
  let slW = vnoise(vec2f(uv.x * f32(nx), uv.y * 7.), vec2i(nx, 7), seed);
  let slF = vnoise(vec2f(uv.x * 5., uv.y * f32(ny)), vec2i(5, ny), seed + 1u);
  let rW = .50 + .15 * rnd(c.ci, 17, seed + 2u) + .12 * (slW - .5);
  let rF = .50 + .15 * rnd(c.cj, 29, seed + 3u) + .12 * (slF - .5);
  let hW = txBYarn(c.l.x - .5, rW);
  let hF = txBYarn(c.l.y - .5, rF);
  var cov = 0.;
  if (wrapi(c.cj - c.ci, 4) == 3) {
    let e = min(min(c.l.x, 1. - c.l.x), min(c.l.y, 1. - c.l.y));
    cov = smoothstep(.02, .42, e);
  }
  var s : TxBSerge;
  s.cov = cov;
  s.h = mix(hW, hF, cov);
  s.slW = slW;
  s.slF = slF;
  s.id = vec2i(c.ci, c.cj);
  return s;
}

// k26 : sergé de jean 3/1, tuile 0,15 m. 72 chaînes (2,08 mm) × 56 trames
// (2,68 mm) : 17 lignes de sergé par tuile, pente ≈ 52°, chaîne bleue au-dessus.
fn mDenim(uv : vec2f) -> Ground {
  let S = txBSerge(uv, 72, 56, 13500u);

  // fils flammés : épaisseur, teinte et torsion inégales d'un fil à l'autre
  let dyeW = .80 + .34 * rnd(S.id.x, 41, 13505u) + .20 * (S.slW - .5);
  let dyeF = .88 + .22 * rnd(S.id.y, 53, 13507u);
  let twistW = vnoise(vec2f(uv.x * 21., uv.y * 168.), vec2i(21, 168), 13523u);
  let twistF = vnoise(vec2f(uv.x * 168., uv.y * 21.), vec2i(168, 21), 13525u);

  // délavage : plaques larges, plis, saillies frottées
  let plaque = matFbm(uv, 5, 3, 13511u);
  let crease = txBRidgeLine(vnoise(uv * vec2f(3., 8.), vec2i(3, 8), 13513u), .55, .95);
  let high = smoothstep(.50, .92, S.h);
  let fade = clamp(.70 * smoothstep(.30, .88, plaque) + .50 * crease + .40 * high, 0., 1.);

  // peluches, duvet de coton, bouloches rares
  let fuzz = texelRnd(uv, 13515u);
  let fuzz2 = vnoise(uv * vec2f(176., 176.), vec2i(176, 176), 13517u);
  let dv = matVoro(uv, 52, 13519u);
  let pill = step(.974, rnd(dv.id.x, dv.id.y, 13521u)) * txBCrest(dv.f1, .26);

  let dirt = 1. - smoothstep(.10, .72, S.h);
  let hWeave = clamp(S.h + .07 * smoothstep(.15, .90, S.cov), 0., 1.);

  let blue = vec3f(.100, .160, .320) * dyeW * (.93 + .14 * twistW);
  let weft = vec3f(.750, .740, .700) * dyeF * (.93 + .14 * twistF);
  var col = mix(blue, weft, S.cov);
  col = mix(col, vec3f(.430, .495, .620) * (.86 + .26 * plaque), fade * .82);
  col *= 1. - .30 * dirt;
  col *= .96 + .06 * fuzz + .05 * fuzz2 + .14 * pill;

  var g : Ground;
  g.h = clamp(.30 + .40 * hWeave + .06 * (plaque - .5) + .05 * (fuzz2 - .5) + .03 * (fuzz - .5)
            + .04 * ((twistW + twistF) * .5 - .5) + .12 * pill, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.885 + .055 * (fuzz2 - .5) + .05 * fade - .05 * dirt + .05 * pill, .80, .95);
  g.ao = clamp(mix(.40, 1., smoothstep(.02, .66, hWeave)) * (1. - .20 * crease) * (1. - .18 * dirt), .34, 1.);
  return g;
}

// k27 : maille jersey de t-shirt, tuile 0,10 m. 112 brins (0,89 mm) × 84 rangs
// (1,19 mm) : colonnes de V entières par tuile, torsion lente, bouloches rares.
fn mCotonJersey(uv : vec2f) -> Ground {
  let txw = matFbm(uv, 4, 2, 13600u);
  let tyw = matFbm(uv, 4, 2, 13601u);
  let c = txBCellQ(uv.x * 112. + (txw - .5) * 1.2, uv.y * 84. + (tyw - .5) * .9, 112, 84);

  let bend = .68 + .62 * rnd(c.ci, c.cj, 13603u);   // courbure des jambes
  let tilt = (rnd(c.ci, c.cj, 13605u) - .5) * .55;  // torsion locale de la maille
  let wid = .135 * (.82 + .36 * rnd(c.cj, 9, 13609u));
  let ampL = .84 + .32 * rnd(c.ci, c.cj, 13611u);

  let cy = clamp((c.l.y - .08) / .84, 0., 1.);
  let legOff = .44 * pow(cy, bend);
  let dv = abs(abs(c.l.x - .5) - legOff) + tilt * (c.l.y - .5);
  let legs = txBCrest(dv, wid) * ampL;

  // tête de boucle en haut de maille, passage du rang inférieur en bas
  let side = smoothstep(.04, .34, abs(c.l.x - .5));
  let head = txBCrest(c.l.y - .88, .14) * (.30 + .70 * side);
  let foot = txBCrest(c.l.y - .05, .11) * (.25 + .75 * side) * .55;
  let knit = clamp(legs + .55 * head + .40 * foot, 0., 1.);

  // plis doux : ondulation large + ligne de pli fine
  let foldN = matFbm(uv, 3, 3, 13620u);
  let drape = txBRidgeLine(vnoise(uv * vec2f(4., 2.), vec2i(4, 2), 13622u), .62, .95);
  let foldShade = smoothstep(.22, .82, foldN);

  let pv = matVoro(uv, 46, 13630u);
  let pill = step(.966, rnd(pv.id.x, pv.id.y, 13632u)) * txBCrest(pv.f1, .30);

  let fib = texelRnd(uv, 13640u);
  let fib2 = vnoise(uv * vec2f(192., 192.), vec2i(192, 192), 13642u);

  var col = vec3f(.560, .560, .560);
  col *= .90 + .20 * foldN;
  col *= .94 + .12 * drape;
  col *= .86 + .28 * knit;
  col *= 1. - .22 * (1. - smoothstep(.04, .52, knit));
  col = mix(col, vec3f(.690, .690, .680), pill * .80);
  col *= .97 + .05 * fib + .04 * fib2;

  var g : Ground;
  g.h = clamp(.26 + .46 * knit + .09 * (foldN - .5) + .04 * (drape - .5) + .05 * (fib2 - .5)
            + .03 * (fib - .5) + .15 * pill, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.930 + .04 * (fib2 - .5) + .03 * (1. - knit) - .05 * smoothstep(.30, .92, knit)
            + .04 * pill, .85, .97);
  g.ao = clamp(mix(.44, 1., smoothstep(.03, .58, knit)) * (1. - .16 * (1. - foldShade)), .38, 1.);
  return g;
}

// k28 : tricot en côtes 2/2, tuile 0,20 m. 96 brins (2,08 mm) × 72 rangs
// (2,78 mm) : 24 côtes par tuile, 2 brins d'endroit / 2 brins d'envers.
fn mLaineTricot(uv : vec2f) -> Ground {
  let wxw = matFbm(uv, 5, 2, 13700u);
  let wyw = matFbm(uv, 5, 2, 13701u);
  let c = txBCellQ(uv.x * 96. + (wxw - .5) * .8, uv.y * 72. + (wyw - .5) * .6, 96, 72);
  let rel = wrapi(c.ci, 4);              // 0,1 : endroit — 2,3 : envers
  let rx = (f32(rel) + c.l.x) * .25;     // position dans la côte, 0..1

  // section de la côte : crête d'endroit, creux d'envers, épaisseurs inégales
  let crest = txBCrest(txBWrap1(rx - .25) / (.84 + .32 * rnd(c.ci, 11, 13705u)), .180);
  let trough = txBCrest(txBWrap1(rx - .75) / (.86 + .28 * rnd(c.ci, 13, 13707u)), .210);
  let prof = clamp(.34 + .60 * crest - .24 * trough, 0., 1.);
  let faceMask = 1. - smoothstep(.34, .56, rx);
  let purlMask = smoothstep(.50, .68, rx) * (1. - smoothstep(.84, 1., rx));

  // mailles torsadées (crête hélicoïdale) à l'endroit, barres par rang à l'envers
  let slant = (rnd(c.ci, c.cj, 13703u) - .5) * 1.6 + select(-1., 1., rnd(c.ci, c.cj, 13711u) > .70);
  let twistC = txBCrest(txBWrap1(c.l.y - .5 + slant * (c.l.x - .5) * .55), .27);
  let barP = txBCrest(txBWrap1(c.l.y - .5), .30) * (.62 + .44 * rnd(c.ci, c.cj, 13709u));
  let stitch = mix(barP, twistC, faceMask);
  let hRib = clamp(prof + .18 * stitch, 0., 1.);

  // irrégularités de tricot, duvet de laine qui dépasse, bouloches
  let bulk = matFbm(uv, 7, 3, 13720u);
  let lumps = smoothstep(.40, .86, bulk);
  let haloA = vnoise(uv * vec2f(124., 124.), vec2i(124, 124), 13730u);
  let haloB = vnoise(uv * vec2f(40., 40.), vec2i(40, 40), 13732u);
  let fuzz = texelRnd(uv, 13734u);
  let plv = matVoro(uv, 58, 13740u);
  let pill = step(.975, rnd(plv.id.x, plv.id.y, 13742u)) * txBCrest(plv.f1, .28);

  var col = vec3f(.575, .570, .552);
  col *= .88 + .22 * bulk;
  col *= .92 + .16 * haloB;
  col *= .90 + .20 * smoothstep(.06, .88, hRib);
  col *= .92 + .16 * stitch;
  col *= 1. - .08 * purlMask;
  col *= 1. - .32 * (1. - smoothstep(.02, .48, hRib));
  col = mix(col, vec3f(.690, .685, .670), pill * .70);
  col *= .96 + .06 * fuzz + .05 * haloA;

  var g : Ground;
  g.h = clamp(.20 + .54 * hRib + .14 * stitch + .07 * (bulk - .5) + .05 * (haloA - .5)
            + .04 * (haloB - .5) + .04 * (fuzz - .5) + .13 * pill, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.960 + .035 * (haloA - .5) + .030 * (fuzz - .5)
            + .030 * (1. - smoothstep(.20, .90, hRib)) - .045 * smoothstep(.30, .95, hRib)
            + .03 * pill, .90, .99);
  g.ao = clamp(mix(.30, 1., smoothstep(.02, .68, hRib)) * (1. - .20 * (1. - lumps))
            * (1. - .12 * (1. - stitch)) * (1. - .10 * purlMask), .28, 1.);
  return g;
}

// k29 : cuir grainé (blousons, sièges, gants), tuile 0,30 m. Grain de 1 à 3 mm
// (Voronoï 128 déformé par plaques), pores ~0,4 mm, rides larges, usure claire.
fn mCuirGraine(uv : vec2f) -> Ground {
  let wA = matFbm(uv, 6, 2, 13900u);
  let wB = matFbm(uv, 6, 2, 13901u);
  let amp = .0022 + .0024 * smoothstep(.28, .80, matFbm(uv, 5, 3, 13903u));
  let g1 = matVoro(uv + (vec2f(wA, wB) - .5) * amp, 128, 13904u);
  let g2 = matVoro(uv + (vec2f(wB, wA) - .5) * .0015, 160, 13906u);

  let gap = g1.f2 - g1.f1;
  let dome = 1. - smoothstep(.05, .50, g1.f1);
  let crack = 1. - smoothstep(.016, .110, gap * (.70 + .60 * rnd(g1.id.x, g1.id.y, 13908u)));
  let pore = smoothstep(.50, .72, rnd(g2.id.x, g2.id.y, 13910u)) * (1. - smoothstep(.02, .22, g2.f1));

  // rides plus larges : deux réseaux de lignes, orientations différentes
  let wrA = txBRidgeLine(matFbm(uv, 5, 3, 13912u), .70, .96);
  let wrB = txBRidgeLine(vnoise(uv * vec2f(8., 12.), vec2i(8, 12), 13914u), .76, .97);
  let wrinkle = clamp(wrA + .55 * wrB, 0., 1.);

  // usure par plaques : plus claire, plus lisse, grain aplati, lisière encrassée
  let wearN = matFbm(uv, 4, 3, 13920u);
  let wearM = smoothstep(.50, .80, wearN);
  let wearRim = smoothstep(.42, .52, wearN) * (1. - smoothstep(.54, .64, wearN));
  let foldN = matFbm(uv, 3, 2, 13930u);
  let tone = rnd(g1.id.x, g1.id.y, 13940u);

  var col = vec3f(.520, .505, .492);
  col *= .86 + .26 * tone;
  col *= .90 + .16 * dome;
  col *= .92 + .14 * foldN;
  col = mix(col, vec3f(.640, .625, .605) * (.93 + .14 * dome), wearM * .85);
  col *= 1. - .34 * crack;
  col *= 1. - .20 * pore;
  col *= 1. - .16 * wearRim;
  col *= 1. + .06 * wrinkle;

  let hGrain = .52 + .20 * dome - .28 * crack - .12 * pore + .13 * wrinkle;
  let hWorn = .50 + .06 * dome - .10 * crack + .09 * wrinkle;

  var g : Ground;
  g.h = clamp(mix(hGrain, hWorn, wearM), 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(mix(.60 + .17 * crack + .10 * (1. - dome), .48 + .09 * crack, wearM)
            + .05 * wrinkle - .04 * pore, .45, .80);
  g.ao = clamp(mix(.50, 1., smoothstep(.02, .42, gap)) * (1. - .26 * pore)
            * (1. - .16 * crack) * (1. - .12 * wearRim), .42, 1.);
  return g;
}

// gains : k26=10, k27=11, k28=12, k29=9
