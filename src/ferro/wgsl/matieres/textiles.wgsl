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
