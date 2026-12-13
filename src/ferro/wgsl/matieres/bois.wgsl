// Catalogue de matières FERRO : famille « bois » (voir catalogue.wgsl). Recettes rédigées par le Spark,
// relues et réglées par Claude (planche docs/matieres/apercus/phase2.png).

// =====================================================================
// bois.wgsl — FERRO · k20 bois gris de ponton · k21 planches vernies
//             k22 bois peint écaillé
// v suit le fil ; les lames sont des bandes parallèles à v, séparées en u
// par des frontières jitterées (rnd sur index replié → strictement périodique).
// Tuiles : 1,20 m (k20, k21) · 1,00 m (k22). Graines 17000–17999.
// Aucune sin/cos d'uv, aucun fract d'uv non entier, aucun hachage de flottants.
// =====================================================================

struct BoLame { idx : i32, lx : f32, dEdge : f32, wM : f32, };
struct boFil  { wave : f32, ring : f32, cerne : f32, line : f32, fiber : f32, };

// Partition en lames parallèles à v : 3 frontières lues, O(1), périodique.
fn boLame(uv : vec2f, nb : i32, tileM : f32, seed : u32) -> BoLame {
  let nbf = f32(nb);
  let qu = uv.x * nbf;
  let c0 = i32(floor(qu));
  let jm = (rnd(wrapi(c0 - 1, nb), 0, seed) - .5) * .22;
  let jc = (rnd(wrapi(c0, nb), 0, seed) - .5) * .22;
  let jd = (rnd(wrapi(c0 + 1, nb), 0, seed) - .5) * .22;
  let jn = (rnd(wrapi(c0 + 2, nb), 0, seed) - .5) * .22;
  var idx = wrapi(c0, nb);
  var a = f32(c0) + jc;
  var z = f32(c0 + 1) + jd;
  if (qu < a) {
    idx = wrapi(c0 - 1, nb);
    a = f32(c0 - 1) + jm;
    z = f32(c0) + jc;
  } else if (qu >= z) {
    idx = wrapi(c0 + 1, nb);
    a = z;
    z = f32(c0 + 2) + jn;
  }
  let span = max(z - a, .3);
  var o : BoLame;
  o.idx = idx;
  o.lx = clamp((qu - a) / span, 0., 1.);
  o.wM = span * (tileM / nbf);
  o.dEdge = min(qu - a, z - qu) * (tileM / nbf);
  return o;
}

// Lignes fines suivant les isoclines d'un bruit (plusieurs par octave de g).
fn boAnneau(g : f32, k : f32, w : f32) -> f32 {
  return smoothstep(.5 - w, .5, abs(fract(g * k) - .5));
}

// Fil commun aux trois matières : bande tonale, cernes, lignes de fil, fibres.
// 7 évaluations de bruit. ph décorrèle les matières entre elles.
fn boFilBois(uv : vec2f, b : f32, ph : f32, sd : u32) -> boFil {
  let warp = fbm(uv, 3, 2, sd) - .5;
  let su = uv.x + warp * .013;
  let gA = vnoise(vec2f(su * 8. + b * 4.3 + ph, uv.y * 3. + b * 1.7), vec2i(8, 3), sd + 2u);
  let gB = vnoise(vec2f(su * 27. + b * 7.9 + ph, uv.y * 8. + b * 2.1), vec2i(27, 8), sd + 4u);
  let gC = vnoise(vec2f(su * 79. + b * 2.6 + ph, uv.y * 18. + b * .9), vec2i(79, 18), sd + 6u);
  let gD = vnoise(vec2f(su * 181. + b * 5.7 + ph, uv.y * 37. + b * 3.3), vec2i(181, 37), sd + 8u);
  let fade = vnoise(vec2f(su * 5. + b * 1.3 + ph, uv.y * 4. + b * 2.9), vec2i(5, 4), sd + 10u);
  var o : boFil;
  o.wave = warp;
  o.ring = 1. - smoothstep(0., .30, abs(gA - .47));
  o.cerne = boAnneau(gA, 5.5, .17) * (.45 + .55 * fade);
  o.line = max(boAnneau(gB, 3.4, .13), boAnneau(gC, 4.6, .11) * .85) * (.30 + .70 * fade);
  o.fiber = boAnneau(gD, 2.8, .10) * (.25 + .75 * fade);
  return o;
}

// ---- k20 : bois gris argenté de ponton, tuile 1,20 m, lames 11,3 à 15,3 cm ----
fn mBoisGris(uv : vec2f) -> Ground {
  let L = boLame(uv, 9, 1.2, 17011u);
  let b = f32(L.idx);
  let F = boFilBois(uv, b, 0., 17000u);

  // Deluvage soleil + sel : plaques larges (~30 cm) et crasse fine (~9 cm).
  let weather = matFbm(uv, 4, 3, 17081u);
  let grime = matFbm(uv + vec2f(.37, .11), 13, 3, 17087u);
  let tone = rnd(L.idx, 3, 17101u);
  var wood = mix(vec3f(.50, .49, .46), vec3f(.62, .61, .58), tone);
  wood = mix(wood, vec3f(.45, .45, .44), smoothstep(.44, .80, weather) * .55);
  wood *= .93 + .14 * weather;

  // Fil en creux, fibres relevées entre les lignes.
  wood *= 1. - .40 * F.line - .12 * F.fiber;
  wood = mix(wood, vec3f(.39, .38, .36), F.ring * .34);
  wood *= .95 + .10 * grime;

  // Fentes longitudinales : une à deux par lame, position fixe + ondulation.
  let hasF = step(.42, rnd(L.idx, 5, 17111u));
  let fx = .17 + .66 * rnd(L.idx, 7, 17113u);
  let fw = (vnoise(vec2f(b * 3.1 + .5, uv.y * 7.), vec2i(1, 7), 17121u) - .5) * .05;
  let fLen = smoothstep(.08, .42, vnoise(vec2f(b * 1.9 + 2., uv.y * 2.), vec2i(1, 2), 17131u));
  let df = abs(L.lx - (fx + fw)) * L.wM;
  let fente = hasF * fLen * (1. - smoothstep(.0018, .0080, df));

  // Nœuds rares, ovales allongés dans le fil.
  let K = matVoro(uv, 7, 17141u);
  let rk = length(vec2f(K.offset.x, K.offset.y * .50));
  let knot = step(.88, rnd(K.id.x, K.id.y, 17151u)) * (1. - smoothstep(.050, .130, rk));
  let knotRing = knot * boAnneau(rk, 11., .30);
  wood = mix(wood, vec3f(.36, .33, .30), knot * .85);
  wood = mix(wood, wood * .62, knotRing * .55);

  // Clous : 3 lignes de traverses par tuile, deux têtes par lame, halo rouillé.
  let nr = i32(floor(uv.y * 3.));
  let rowV = (f32(nr) + .5 + (rnd(wrapi(nr, 3), 0, 17161u) - .5) * .34) / 3.;
  let dvM = (uv.y - rowV) * 1.2;
  let dn = min(abs(L.lx - .26), abs(L.lx - .74)) * L.wM;
  let dNail = length(vec2f(dn, dvM));
  let nail = 1. - smoothstep(.0042, .0062, dNail);
  let rust = (1. - smoothstep(.0055, .024, dNail)) * (1. - nail) *
             (.45 + .55 * vnoise(uv * vec2f(88., 88.), vec2i(88, 88), 17171u));

  // Interstices de 6 à 10 mm.
  let gapW = .0030 + .0020 * rnd(L.idx, 9, 17181u);
  let gap = 1. - smoothstep(gapW, gapW + .0035, L.dEdge);

  var col = wood;
  col = mix(col, col * .40, fente);
  col = mix(col, vec3f(.30, .29, .28), nail);
  col = mix(col, vec3f(.36, .20, .11), rust * .78);
  col = mix(col, vec3f(.10, .10, .10), gap * .93);
  col *= 1. - .12 * grime * gap;

  var h = .5 + .07 * F.wave + .05 * F.ring - .17 * F.line - .05 * F.fiber;
  h -= .32 * fente + .60 * gap;
  h += .05 * knot + .03 * knotRing + .04 * nail;
  h += .018 * (texelRnd(uv, 17191u) - .5);

  let rough = clamp(.81 + .11 * F.line + .06 * gap + .05 * fente + .07 * rust - .05 * nail, .80, .95);
  let ao = clamp(1. - .32 * F.line - .55 * gap - .30 * fente - .25 * knot - .20 * rust, .28, 1.);

  var g : Ground;
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.h = clamp(h, 0., 1.);
  g.rough = rough;
  g.ao = ao;
  return g;
}

// ---- k21 : planches neuves vernies, tuile 1,20 m, bois miel ----
fn mBoisPlanches(uv : vec2f) -> Ground {
  let L = boLame(uv, 9, 1.2, 17211u);
  let b = f32(L.idx);
  let F = boFilBois(uv, b, 13.7, 17200u);

  let tone = rnd(L.idx, 2, 17251u);
  var wood = mix(vec3f(.46, .33, .19), vec3f(.60, .47, .30), tone);
  wood = mix(wood, wood * vec3f(.68, .60, .50), F.cerne * .80);
  wood = mix(wood, wood * vec3f(.80, .74, .66), F.ring * .35);
  wood *= 1. - .26 * F.line;
  wood *= .97 + .06 * F.fiber;

  // Nœuds sombres, le fil les contourne (anneaux concentriques).
  let K = matVoro(uv, 6, 17261u);
  let rk = length(vec2f(K.offset.x, K.offset.y * .55));
  let knot = step(.90, rnd(K.id.x, K.id.y, 17271u)) * (1. - smoothstep(.045, .115, rk));
  let near = 1. - smoothstep(.030, .090, rk);
  let swirl = near * boAnneau(rk, 12., .30);
  let ligne = max(F.line, swirl * .9);
  wood = mix(wood, vec3f(.23, .15, .09), knot * .90);
  wood = mix(wood, wood * .60, swirl * .50);
  wood *= 1. - .22 * ligne;

  // Vernis : fond légèrement plus soutenu, fil un peu plus mat.
  wood *= .96 + .08 * rnd(L.idx, 4, 17281u);

  let gapW = .0028 + .0018 * rnd(L.idx, 6, 17291u);
  let gap = 1. - smoothstep(gapW, gapW + .0032, L.dEdge);
  let bout = 1. - smoothstep(gapW * .8, gapW * .8 + .0030, L.dEdge);

  var col = wood;
  col = mix(col, vec3f(.12, .10, .08), bout * .92);
  col *= 1. - .10 * knot;

  var h = .5 + .08 * F.wave + .04 * F.cerne - .11 * ligne - .03 * F.fiber;
  h += .05 * knot - .58 * bout;
  h += .016 * (texelRnd(uv, 17301u) - .5);

  let rough = clamp(.52 + .20 * ligne + .10 * bout + .06 * F.cerne + .05 * knot, .50, .80);
  let ao = clamp(1. - .22 * ligne - .52 * bout - .18 * knot - .10 * F.cerne, .30, 1.);

  var g : Ground;
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.h = clamp(h, 0., 1.);
  g.rough = rough;
  g.ao = ao;
  return g;
}

// ---- k22 : volets en bois peint écaillé, tuile 1,00 m, lames de 9 cm ----
fn mBoisPeintEcaille(uv : vec2f) -> Ground {
  let L = boLame(uv, 11, 1.0, 17411u);
  let b = f32(L.idx);
  let F = boFilBois(uv, b, 29.1, 17400u);

  // Peinture claire (l'objet est teinté), peau de rouleau + ton par lame.
  let peau = vnoise(uv * vec2f(58., 26.), vec2i(58, 26), 17451u);
  var paint = vec3f(.84, .84, .83) * (.95 + .07 * peau);
  paint *= .93 + .11 * rnd(L.idx, 1, 17453u);
  paint *= .94 + .12 * matFbm(uv + vec2f(.23, .61), 6, 3, 17457u);
  paint *= 1. - .16 * smoothstep(.45, .85, matFbm(uv, 5, 3, 17459u));

  // Craquelure : réseau de cellules 4,5 cm, fissures au bord, écailles soulevées.
  let K = matVoro(uv, 22, 17461u);
  let eg = K.f2 - K.f1;
  let crackW = .050 + .040 * vnoise(uv * vec2f(26., 26.), vec2i(26, 26), 17471u);
  let crack = 1. - smoothstep(0., crackW, eg);
  let lift = step(.42, rnd(K.id.x, K.id.y, 17481u));
  let dir = K.offset / max(length(K.offset), .001);
  let side = .5 + .5 * dir.y;
  let leve = crack * lift * side;          // lèvre éclairée
  let ombre = crack * lift * (1. - side);   // ombre sous la lèvre

  // Manques : cellules entières perdues + grandes plaques décollées.
  let goneCell = step(.86, rnd(K.id.x, K.id.y, 17491u));
  let gonePatch = smoothstep(.60, .72, matFbm(uv + vec2f(.57, .19), 5, 3, 17501u));
  let cellIn = 1. - smoothstep(0., crackW, eg);
  let gone = max(goneCell * cellIn, gonePatch);

  // Bois gris apparent sous la peinture.
  var wood = mix(vec3f(.46, .45, .43), vec3f(.54, .53, .51), rnd(L.idx, 3, 17511u));
  wood *= 1. - .30 * F.line - .12 * F.fiber;
  wood = mix(wood, vec3f(.38, .37, .35), F.cerne * .35);

  // Salissures et coulures le long des joints.
  let str = vnoise(vec2f(uv.x * 42. + b * 2., uv.y * 4.), vec2i(42, 4), 17521u);
  let drip = smoothstep(.52, .82, str) * exp(-L.dEdge * 42.) * (.55 + .45 * F.wave + .5);
  let sal = smoothstep(.40, .78, matFbm(uv + vec2f(.07, .33), 9, 3, 17531u));

  var col = paint;
  col *= 1. - .22 * sal - .30 * drip * (1. - gone);
  col = mix(col, wood, gone);
  col = mix(col, wood * .55, ombre * .85);
  col = mix(col, vec3f(.90, .90, .89), leve * .45);
  col = mix(col, col * .40, crack * (1. - lift) * .55);

  var h = .5 + .09 * lift * cellIn + .05 * leve - .26 * crack;
  h -= .30 * gone;
  h += .05 * F.line * gone - .03 * F.cerne * gone;
  h += .014 * (texelRnd(uv, 17541u) - .5);

  let rough = clamp(.62 + .12 * sal + .14 * gone + .10 * crack + .06 * drip - .08 * leve, .60, .90);
  let ao = clamp(1. - .45 * ombre - .30 * gone - .35 * crack * (1. - lift) - .12 * drip, .30, 1.);

  var g : Ground;
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.h = clamp(h, 0., 1.);
  g.rough = rough;
  g.ao = ao;
  return g;
}
