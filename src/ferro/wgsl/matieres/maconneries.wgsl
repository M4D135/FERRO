// Catalogue de matières FERRO : famille « maconneries » (voir catalogue.wgsl).
// Enduit taloché à la chaux, moellons calcaires avec cales, pierre de taille réglée et calcaire urgonien à lapiaz.

// Traces de taloche en arcs circulaires de 20 à 40 cm sans trigonométrie coûteuse : s'appuie sur Voronoï.
fn maTalocheArc(uv : vec2f, n : i32, seed : u32) -> f32 {
  let c = matVoro(uv, n, seed);
  let r = c.f1;
  let a = rnd(c.id.x, c.id.y, seed + 1u) * TAU;
  let dir = vec2f(cos(a), sin(a));
  let angCos = dot(c.offset, dir) / max(r, 1e-4);
  let rMid = .30 + .16 * rnd(c.id.x, c.id.y, seed + 2u);
  let env = (1. - smoothstep(.10, .24, abs(r - rMid))) * smoothstep(-.15, .55, angCos);
  let groove = sin((r - rMid) * 84. + rnd(c.id.x, c.id.y, seed + 3u) * TAU) * .65 + sin((r - rMid) * 172.) * .35;
  return groove * env;
}

// Coulures de façade : une traînée par colonne tirée au sort (n colonnes par tuile), nette en haut, éteinte vers le bas
// (v croît vers le bas), large de 4 à 14 cm pour une tuile de 4 m. Périodique de période 1 dans les deux sens.
fn maCoulures(uv : vec2f, n : i32, seed : u32) -> f32 {
  let x = uv.x * f32(n);
  let i = i32(floor(x));
  var s = 0.;
  for (var k = -1; k <= 1; k++) {
    let c = wrapi(i + k, n);
    let r0 = rnd(c, 0, seed);
    if (r0 < .45) { continue; }
    let cx = f32(i + k) + .5 + (rnd(c, 1, seed) - .5) * .6;
    let w = .12 + .30 * rnd(c, 2, seed);
    let across = 1. - smoothstep(w * .35, w, abs(x - cx));
    let len = .25 + .45 * rnd(c, 4, seed);
    let dv = fract(uv.y - rnd(c, 3, seed));
    let along = select(0., (1. - dv / len) * smoothstep(0., .03, dv), dv < len);
    s = max(s, across * along * (.55 + .45 * r0));
  }
  return s;
}

// k4 : enduit de façade à la chaux, taloché fin (Marseille), tuile 4,00 m (1 texel ≈ 7,8 mm ; le détail rapproché relit
// la tuile 4,7 fois plus fine). Coulures et reprises marquées : ce qui reste lisible d'une façade vue de la route.
fn mEnduit(uv : vec2f) -> Ground {
  let mottleRaw = matFbm(uv, 4, 4, 4051u);
  let w = (vec2f(mottleRaw, vnoise(uv * 5., vec2i(5, 5), 4002u)) - .5) * .085
        + (vec2f(vnoise(uv * 15., vec2i(15, 15), 4008u), vnoise(uv * 17., vec2i(17, 17), 4009u)) - .5) * .042;

  // Quelques reprises d'enduit de 10 à 40 cm aux contours organiques fondus : ton légèrement différent et grain plus lisse.
  let cRep = matVoro(uv + w, 6, 4003u);
  let hasRep = step(.78, rnd(cRep.id.x, cRep.id.y, 4005u));
  let dRep = (cRep.f2 - cRep.f1) - .35 * max(0., cRep.f1 - .38);
  let repMask = hasRep * smoothstep(.05, .20, dRep);
  let repEdge = hasRep * exp(-abs(dRep - .07) * 26.) * step(.02, dRep);
  let repTone = (rnd(cRep.id.x, cRep.id.y, 4007u) - .5) * 2.;

  // Traces de taloche en arcs de 20 à 40 cm et légère ondulation de la maçonnerie.
  let arcs = .62 * maTalocheArc(uv, 7, 4011u) + .38 * maTalocheArc(uv + vec2f(.37, .23), 9, 4021u);
  let ondul = matFbm(uv, 3, 2, 4031u) - .5;

  // Grain de sable minéral de 1 à 2 mm net en pleine résolution (sans flou de bruit).
  let tRnd = texelRnd(uv, 4033u);
  let tRnd2 = texelRnd(uv + vec2f(1. / 512., 0.), 4035u);
  let gritFine = vnoise(uv * 256., vec2i(256, 256), 4037u) - .5;
  let sandGrain = (.52 * (tRnd - .5) + .22 * (tRnd - tRnd2) + .42 * gritFine) * mix(1., .42, repMask);
  let sandPip = step(.965, tRnd) * mix(1., .3, repMask);

  // Petits pores sombres (par hachage haute fréquence sans Voronoï) et faïençage rare très fin.
  let poreField = vnoise(uv * 192., vec2i(192, 192), 4041u) * vnoise(uv * 96., vec2i(96, 96), 4043u);
  let pore = smoothstep(.76, .88, poreField);

  let crazeZone = smoothstep(.66, .79, vnoise((uv + vec2f(.21, .53)) * 4., vec2i(4, 4), 4045u)) * (1. - repMask);
  var craze = 0.;
  if (crazeZone > .01) {
    let cCraze = matVoro(uv + w * .35, 17, 4047u);
    craze = (1. - smoothstep(.0, .022, cCraze.f2 - cCraze.f1)) * crazeZone;
  }

  // Couleur blanc cassé chaud (0,80 0,76 0,68), marbrures de chaux ±4 %, reprises fondues et rares points de salissure.
  let mottle = (mottleRaw - .5) * .08;
  var col = vec3f(.80, .76, .68) * (1. + mottle);
  col = mix(col, col * (1. + .022 * repTone) + vec3f(-.005, -.002, .004) * repTone, repMask);
  col *= 1. + .055 * sandGrain + .024 * arcs * mix(1., .35, repMask);
  col = mix(col, vec3f(.66, .61, .52), sandPip * .45);

  let dirtSpot = smoothstep(.76, .90, vnoise(uv * 36., vec2i(36, 36), 4053u) * vnoise(uv * 128., vec2i(128, 128), 4055u));
  col *= 1. - .13 * dirtSpot - .22 * craze - .32 * pore;

  // Vu de la route, une façade se lit par ses coulures (bandes verticales de 10 à 30 cm sur 1 à 2 m, v vers le bas)
  // et par ses grandes reprises de ton (± 6 %), pas par son grain.
  let coulure = maCoulures(uv, 24, 4061u) * (.7 + .3 * vnoise(uv * vec2f(24., 40.), vec2i(24, 40), 4063u));
  let ton = vnoise(uv * 3., vec2i(3, 3), 4065u) - .5;
  col *= (1. + .10 * ton) * (1. - .22 * coulure);
  col = mix(col, col * vec3f(.92, .95, .90), .6 * coulure);

  var g : Ground;
  let h = .50 + .16 * ondul + .09 * arcs * mix(1., .35, repMask) + .14 * sandGrain + .06 * sandPip
        + .038 * repMask + .025 * repEdge - .18 * pore - .14 * craze;
  g.h = clamp(h, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(mix(.91, .85, repMask) + .06 * (tRnd - .5) + .03 * pore, .85, .95);
  g.ao = clamp(1. - .38 * pore - .28 * craze - .05 * (1. - smoothstep(.35, .60, g.h)), .55, 1.);
  return g;
}

struct MaMoellon {
  f1 : f32,
  f2 : f32,
  f3 : f32,
  id : vec2i,
  off : vec2f,
};

// Voronoï pondéré vaguement assisé (nx × ny) : polygones de tailles variées et poches aux jonctions triples.
fn maMoellonsGrid(uv : vec2f, nx : i32, ny : i32, seed : u32) -> MaMoellon {
  let q = uv * vec2f(f32(nx), f32(ny));
  let base = vec2i(floor(q));
  var m = MaMoellon(9., 9., 9., vec2i(0, 0), vec2f(0.));
  let hi = 1 + matZ(uv);
  for (var j = -1; j <= hi; j++) {
    for (var i = -1; i <= hi; i++) {
      let g = base + vec2i(i, j);
      let w = vec2i(wrapi(g.x, nx), wrapi(g.y, ny));
      let fx = .10 + .80 * rnd(w.x, w.y, seed);
      let fy = .24 + .52 * rnd(w.x, w.y, seed + 1u);
      let feat = vec2f(g) + vec2f(fx, fy);
      let d = (q - feat) * vec2f(1.12, .90);
      let weight = (rnd(w.x, w.y, seed + 2u) - .5) * .26;
      let dist = length(d) - weight;
      if (dist < m.f1) {
        m.f3 = m.f2;
        m.f2 = m.f1;
        m.f1 = dist;
        m.id = w;
        m.off = d;
      } else if (dist < m.f2) {
        m.f3 = m.f2;
        m.f2 = dist;
      } else if (dist < m.f3) {
        m.f3 = dist;
      }
    }
  }
  return m;
}

// k5 : murs de moellons calcaires de la Corniche, tuile 3,20 m (1 texel = 6,25 mm).
fn mMoellons(uv : vec2f) -> Ground {
  let surf = matFbm(uv, 16, 3, 5027u);
  let courseWave = (vnoise(uv * 3., vec2i(3, 3), 5001u) - .5) * .030;
  let edgeChip = (vec2f(surf, vnoise(uv * 18., vec2i(18, 18), 5003u)) - .5) * .022;
  let m = maMoellonsGrid(uv + vec2f(0., courseWave) + edgeChip, 11, 18, 5005u);

  let corner = max(0., m.f1 - .36) * .58;
  let dStone = (m.f2 - m.f1) - corner;
  let jointHalf = .042 + .020 * vnoise(uv * 10., vec2i(10, 10), 5011u);

  let inStone = smoothstep(jointHalf, jointHalf + .085, dStone);
  let hasCale = step(.30, rnd(m.id.x, m.id.y, 5013u));
  let dCale = -jointHalf * 1.35 - dStone;
  let inCale = hasCale * smoothstep(.015, .075, dCale) * (1. - inStone);

  let stoneMask = max(inStone, inCale * .92);
  let pickId = select(m.id, m.id + vec2i(37, 19), inCale > inStone);
  let rHue = rnd(pickId.x, pickId.y, 5015u);
  let rDark = rnd(pickId.x, pickId.y, 5017u);

  var stoneCol = vec3f(.78, .74, .64);
  if (rHue >= .36 && rHue < .68) {
    stoneCol = mix(vec3f(.78, .74, .64), vec3f(.70, .68, .62), (rHue - .36) / .32);
  } else if (rHue >= .68) {
    stoneCol = mix(vec3f(.70, .68, .62), vec3f(.66, .58, .46), (rHue - .68) / .32);
  }
  if (rDark > .86) {
    stoneCol *= .72 + .10 * rnd(pickId.x, pickId.y, 5019u);
  }

  let cPit = matVoro(uv, 112, 5021u);
  let piquete = (1. - smoothstep(.06, .24, cPit.f1)) * step(.45, rnd(cPit.id.x, cPit.id.y, 5023u));
  let fine = vnoise(uv * 256., vec2i(256, 256), 5025u);
  let boss = smoothstep(jointHalf, jointHalf + .28, dStone);
  let caleBoss = smoothstep(.015, .11, dCale) * hasCale;

  stoneCol *= (.90 + .20 * surf) * (.94 + .12 * fine) * (1. - .10 * piquete);

  // Mortier de chaux gris-beige clair (0,70 0,67 0,60), granuleux, assombri seulement au fin sillon de contact.
  let mortarGrain = .55 * (texelRnd(uv, 5029u) - .5) + .45 * (fine - .5);
  let lichField = matFbm(uv + vec2f(.29, .61), 11, 3, 5037u);
  let mortarCol = vec3f(.70, .67, .60) * (1. + .22 * mortarGrain + .10 * (lichField - .5));
  let contactCrease = stoneMask * (1. - stoneMask) * 4.;

  var col = mix(mortarCol, stoneCol, smoothstep(.05, .65, stoneMask));
  col *= 1. - .14 * contactCrease;

  let streak = smoothstep(.58, .86, vnoise(uv * vec2f(32., 3.), vec2i(32, 3), 5033u))
             * smoothstep(.35, .75, vnoise(uv * 4., vec2i(4, 4), 5035u));
  col *= 1. - .28 * streak;

  let lichType = vnoise(uv * 5., vec2i(5, 5), 5039u);
  let lichOrange = smoothstep(.72, .83, lichField) * step(.52, lichType) * stoneMask;
  let lichGreen  = smoothstep(.70, .82, lichField) * (1. - step(.52, lichType)) * stoneMask;
  col = mix(col, vec3f(.80, .55, .20) * (.85 + .3 * fine), lichOrange * .82);
  col = mix(col, vec3f(.56, .60, .48) * (.85 + .3 * fine), lichGreen * .72);

  var g : Ground;
  let stoneH = .42 + .36 * max(boss, caleBoss * .68) + .12 * (surf - .5) - .07 * piquete + .04 * (fine - .5);
  let mortarH = .11 + .08 * mortarGrain + .04 * (surf - .5);
  g.h = clamp(mix(mortarH, stoneH, stoneMask), 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(mix(.94, .84 + .08 * piquete, stoneMask) + .03 * (fine - .5), .80, .96);
  g.ao = clamp(mix(.40 + .08 * surf, 1., smoothstep(.0, .80, stoneMask)) * (1. - .10 * piquete), .35, 1.);
  return g;
}

// k6 : pierre de taille calcaire en appareil réglé (quais, parapets, églises), tuile 3,00 m. Partition O(1) sans boucle.
fn mPierreTaille(uv : vec2f) -> Ground {
  // 9 assises sur 3,00 m (~29 à ~39 cm) par frontières perturbées O(1), continues à travers uv.y = 0/1.
  let qy = uv.y * 9.;
  let r0 = i32(floor(qy));
  let yPrev = f32(r0 - 1) + (rnd(wrapi(r0 - 1, 9), 0, 6001u) - .5) * .28;
  let yTop  = f32(r0)     + (rnd(wrapi(r0, 9),     0, 6001u) - .5) * .28;
  let yBot  = f32(r0 + 1) + (rnd(wrapi(r0 + 1, 9), 0, 6001u) - .5) * .28;
  let yNext = f32(r0 + 2) + (rnd(wrapi(r0 + 2, 9), 0, 6001u) - .5) * .28;
  var course = wrapi(r0, 9);
  var cy0 = yTop;
  var cy1 = yBot;
  if (qy < yTop) {
    course = wrapi(r0 - 1, 9);
    cy0 = yPrev;
    cy1 = yTop;
  } else if (qy >= yBot) {
    course = wrapi(r0 + 1, 9);
    cy0 = yBot;
    cy1 = yNext;
  }
  let localY = (qy - cy0) * (3. / 9.);
  let blockH_m = (cy1 - cy0) * (3. / 9.);

  // 4 blocs par assise sur 3,00 m (~52 à ~102 cm), joints verticaux décalés, partition O(1) sans boucle.
  let shift = .5 * f32(course % 2) + .25 * f32((course / 2) % 2) + .08 * (rnd(course, 1, 6003u) - .5);
  let qx = (uv.x + shift) * 4.;
  let c0 = i32(floor(qx));
  let xPrev = f32(c0 - 1) + (rnd(wrapi(c0 - 1, 4), course, 6005u) - .5) * .34;
  let xLeft = f32(c0)     + (rnd(wrapi(c0, 4),     course, 6005u) - .5) * .34;
  let xRght = f32(c0 + 1) + (rnd(wrapi(c0 + 1, 4), course, 6005u) - .5) * .34;
  let xNext = f32(c0 + 2) + (rnd(wrapi(c0 + 2, 4), course, 6005u) - .5) * .34;
  var colIdx = wrapi(c0, 4);
  var cx0 = xLeft;
  var cx1 = xRght;
  if (qx < xLeft) {
    colIdx = wrapi(c0 - 1, 4);
    cx0 = xPrev;
    cx1 = xLeft;
  } else if (qx >= xRght) {
    colIdx = wrapi(c0 + 1, 4);
    cx0 = xRght;
    cx1 = xNext;
  }
  let localX = (qx - cx0) * (3. / 4.);
  let blockW_m = (cx1 - cx0) * (3. / 4.);

  // Joints fins de 6 à 10 mm et arêtes légèrement épaufrées.
  let dEdgeM = min(min(localX, blockW_m - localX), min(localY, blockH_m - localY));
  let spallNoise = matFbm(uv, 36, 3, 6007u);
  let spall = smoothstep(.62, .82, spallNoise) * .010;
  let halfJoint = .0042 + .0012 * (vnoise(uv * 48., vec2i(48, 48), 6009u) - .5);
  let blockMask = smoothstep(halfJoint, halfJoint + .0045 + spall, dEdgeM);
  let bevel = smoothstep(halfJoint, halfJoint + .020 + spall * 2.2, dEdgeM);

  // Fines stries de taille parallèles en biais, différentes d'un bloc à l'autre.
  let bSeed = pcg(u32(colIdx + 11) ^ pcg(u32(course + 37) ^ 6011u));
  let angSign = select(-1., 1., (bSeed & 1u) == 0u);
  let striaAng = angSign * (.62 + .42 * rnd(colIdx, course, 6013u));
  let dir = vec2f(cos(striaAng), sin(striaAng));
  let pitch = .013 + .005 * rnd(colIdx, course, 6015u);
  let stria = sin(TAU * dot(vec2f(localX, localY), dir) / pitch) * (.45 + .55 * vnoise(uv * 24., vec2i(24, 24), 6017u)) * bevel;

  // Petits trous de fossiles et grain calcaire fin.
  let cFoss = matVoro(uv, 86, 6019u);
  let foss = step(.925, rnd(cFoss.id.x, cFoss.id.y, 6021u)) * (1. - smoothstep(.04, .14, cFoss.f1)) * blockMask;
  let fine = vnoise(uv * 256., vec2i(256, 256), 6023u);
  let vein = matFbm(uv + vec2f(f32(colIdx) * .17, f32(course) * .29), 8, 3, 6025u);

  let hue = rnd(colIdx, course, 6027u);
  let shade = .94 + .11 * rnd(colIdx, course, 6029u);
  var stoneCol = mix(vec3f(.82, .78, .68), vec3f(.72, .70, .65), hue) * shade;
  stoneCol *= (.95 + .10 * vein) * (.96 + .08 * fine) * (1. + .028 * stria);
  stoneCol = mix(stoneCol, stoneCol * .52, foss * .80);

  let sootNoise = smoothstep(.52, .85, vnoise(uv * vec2f(28., 4.), vec2i(28, 4), 6031u));
  let underJoint = exp(-localY * 11.) * sootNoise;
  stoneCol *= 1. - .16 * underJoint - .08 * sootNoise * (1. - bevel);

  let mortarCol = vec3f(.63, .61, .57) * (.88 + .24 * fine);
  let col = mix(mortarCol, stoneCol, blockMask);

  var g : Ground;
  let hStone = .58 + .16 * bevel + .048 * stria + .05 * (vein - .5) + .035 * (fine - .5) - .26 * foss;
  g.h = clamp(mix(.18 + .06 * fine, hStone, blockMask), 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(mix(.90, .82 + .06 * (1. - vein), blockMask) + .03 * (fine - .5) + .04 * foss, .80, .90);
  g.ao = clamp(mix(.46, 1., smoothstep(0., .75, blockMask * (.65 + .35 * bevel))) * (1. - .42 * foss), .42, 1.);
  return g;
}

// k8 : calcaire urgonien blanc des calanques et de la Corniche, tuile 4,00 m (1 texel = 7,81 mm, triplanaire).
fn mRocheCalcaire(uv : vec2f) -> Ground {
  let patina = matFbm(uv, 7, 4, 8033u);
  let w = vec2f(matFbm(uv, 3, 3, 8001u), patina) - .5;
  let wFine = vec2f(vnoise(uv * 18., vec2i(18, 18), 8003u), vnoise(uv * 22., vec2i(22, 22), 8004u)) - .5;

  // Blocs anguleux à facettes vives et cassures interrompues (évite l'aspect grillage Voronoï fermé).
  let cBig = matVoro(uv + w * .11 + wFine * .022, 6, 8005u);
  let cMed = matVoro(uv + w * .06 + wFine * .018, 15, 8007u);
  let tilt1 = vec2f(rnd(cBig.id.x, cBig.id.y, 8009u), rnd(cBig.id.x, cBig.id.y, 8011u)) - .5;
  let tilt2 = vec2f(rnd(cMed.id.x, cMed.id.y, 8013u), rnd(cMed.id.x, cMed.id.y, 8015u)) - .5;
  let facet1 = clamp(.5 + dot(cBig.offset, tilt1) * 1.25, 0., 1.);
  let facet2 = dot(cMed.offset, tilt2) * .62;

  // Trois familles de plans de fracture obliques anguleux + joints de strates discrets.
  let pA = fract(dot(uv, vec2f(5., 2.)) + w.x * 1.15 + wFine.x * .28);
  let pB = fract(dot(uv, vec2f(-4., 3.)) + w.y * 1.05 + wFine.y * .28);
  let pC = fract(dot(uv, vec2f(2., -6.)) + (w.x - w.y) * .85);
  let ridgeA = 1. - abs(2. * pA - 1.);
  let stepB  = smoothstep(.0, .09, pB) * (1. - .55 * pB);
  let stepC  = smoothstep(.0, .08, pC) * (1. - .50 * pC);

  let strata = fract(uv.y * 4. + uv.x * 1. + w.x * .9 + w.y * .45);
  let strataMask = smoothstep(.42, .72, vnoise(uv * 3., vec2i(3, 3), 8017u));
  let strataJoint = (1. - smoothstep(.0, .032, min(strata, 1. - strata))) * strataMask;

  // Diaclases pincées qui s'ouvrent et se referment naturellement au lieu d'encercler chaque bloc.
  let pinch1 = smoothstep(.28, .66, matFbm(uv + vec2f(.31, .19), 5, 3, 8018u));
  let pinch2 = smoothstep(.36, .74, vnoise((uv + vec2f(.67, .53)) * 10., vec2i(10, 10), 8020u));
  let dCrk1 = (cBig.f2 - cBig.f1) + .02 * (wFine.x + wFine.y);
  let dCrk2 = (cMed.f2 - cMed.f1) + .02 * (wFine.x - wFine.y);
  let frac1 = (1. - smoothstep(.0, .045, dCrk1)) * (.25 + .75 * pinch1);
  let frac2 = (1. - smoothstep(.0, .038, dCrk2)) * .70 * pinch2;
  let diagCrack = (1. - smoothstep(.0, .035, min(pB, 1. - pB))) * smoothstep(.58, .80, pinch1) * .55;

  // Lapiaz : petites rigoles parallèles de 1 à 3 cm le long de v (~156 cannelures sur 4 m) + cupules et vacuoles.
  let lapZone = smoothstep(.30, .66, .55 * patina + .45 * vnoise((uv + vec2f(.17, .43)) * 4., vec2i(4, 4), 8019u));
  let runnelRaw = vnoise(vec2f(uv.x * 156. + w.x * 9. + wFine.x * 3., uv.y * 7.), vec2i(156, 7), 8021u);
  let runnel = (1. - pow(abs(2. * runnelRaw - 1.), .60)) * lapZone;

  let cCup = matVoro(uv + wFine * .012, 56, 8023u);
  let cupule = step(.70, rnd(cCup.id.x, cCup.id.y, 8025u)) * (1. - smoothstep(.08, .32, cCup.f1)) * lapZone;
  let vacField = vnoise(uv * 160., vec2i(160, 160), 8027u) * vnoise(uv * 112., vec2i(112, 112), 8029u);
  let vacuole = smoothstep(.74, .86, vacField);

  let fine = vnoise(uv * 256., vec2i(256, 256), 8031u);

  var h = .28 + .26 * facet1 + .15 * facet2 + .13 * ridgeA + .11 * stepB + .08 * stepC
        - .12 * runnel - .13 * cupule - .26 * vacuole
        - .36 * frac1 - .20 * frac2 - .22 * diagCrack - .16 * strataJoint + .04 * (fine - .5);
  h = clamp(h, 0., 1.);

  var col = mix(vec3f(.84, .82, .76), vec3f(.72, .72, .70), smoothstep(.28, .72, patina));
  col = mix(col, vec3f(.63, .64, .63), smoothstep(.62, .88, patina) * .45);
  col *= (.92 + .15 * (facet1 * .7 + ridgeA * .3)) * (.95 + .10 * fine);
  col *= 1. - .11 * runnel - .14 * cupule;

  let terra = smoothstep(.74, .88, vnoise((uv + vec2f(.51, .23)) * 9., vec2i(9, 9), 8035u)) * (.35 + .65 * cupule + .5 * frac2);
  col = mix(col, vec3f(.74, .50, .28) * (.88 + .24 * fine), clamp(terra, 0., 1.) * .68);

  let cyano = smoothstep(.56, .84, vnoise(vec2f(uv.x * 44. + w.x * 3., uv.y * 2.), vec2i(44, 2), 8037u))
            * smoothstep(.36, .68, vnoise(uv * 3., vec2i(3, 3), 8039u));
  col = mix(col, vec3f(.21, .21, .20) * (.85 + .3 * fine), cyano * .72);

  let creviceDark = clamp(.50 * frac1 + .28 * frac2 + .32 * diagCrack + .26 * strataJoint + .68 * vacuole, 0., .82);
  col *= 1. - creviceDark;

  var g : Ground;
  g.h = h;
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.77 + .11 * patina + .04 * runnel - .03 * facet1 + .02 * (fine - .5), .75, .90);
  g.ao = clamp(1. - .60 * frac1 - .32 * frac2 - .35 * diagCrack - .30 * strataJoint - .65 * vacuole - .22 * cupule - .14 * runnel, .22, 1.);
  return g;
}
