// Catalogue de matières FERRO : famille « urbains » (voir catalogue.wgsl). Recettes rédigées par le Spark,
// relues et réglées par Claude (planche docs/matieres/apercus/phase2.png).

// =============================================================================
//  urbains.wgsl — catalogue FERRO, matières urbaines.
//  k16 béton banché (tuile 2,40 m) · k17 dalles de calcaire (2,40 m)
//  k18 pavés de granit (1,60 m)     · k19 brique pleine (1,20 m)
//  Seuls des réseaux entiers repliés : rien ne dépend d'un fract non entier,
//  d'un sin/cos d'uv ou d'un hachage de flottant. Toutes les partitions sont
//  O(1) et continues à travers uv = 0/1.
// =============================================================================

struct urBand {
  idx : i32,   // indice de la bande (replié)
  ly : f32,    // 0..1 de haut en bas dans la bande
  h_m : f32,   // hauteur de la bande, en mètres
};

// Bandes horizontales à hauteurs tirées au sort, partition O(1), continue en uv.y.
fn urBands(uv : vec2f, n : i32, tileM : f32, jit : f32, seed : u32) -> urBand {
  let cell = tileM / f32(n);
  let q = uv.y * f32(n);
  let r = i32(floor(q));
  let bTop = f32(r) + (rnd(wrapi(r, n), 0, seed) - .5) * 2. * jit;
  let bBot = f32(r + 1) + (rnd(wrapi(r + 1, n), 0, seed) - .5) * 2. * jit;
  var idx = wrapi(r, n);
  var y0 = bTop;
  var y1 = bBot;
  if (q < bTop) {
    idx = wrapi(r - 1, n);
    y0 = f32(r - 1) + (rnd(wrapi(r - 1, n), 0, seed) - .5) * 2. * jit;
    y1 = bTop;
  }
  return urBand(idx, (q - y0) / (y1 - y0), (y1 - y0) * cell);
}

// Décalage constant par cellule : décale un réseau sans casser la périodicité en uv.
fn urShift(u : f32, v : f32, k : vec2i) -> vec2f {
  return vec2f(fract(u + f32(k.x) * .17313), fract(v + f32(k.y) * .29177));
}

// -----------------------------------------------------------------------------
// k16 — béton banché (MuCEM, quais modernes, murs de soutènement). Tuile 2,40 m,
// 1 texel ≈ 4,7 mm. 18 planches de coffrage de 10 à 16 cm, fil du bois fantôme,
// joints de banches tous les 1,20 m avec bavure, bullage, trous d'entretoises
// bouchés tous les 60 cm, efflorescence blanchâtre et traînées grises.
// -----------------------------------------------------------------------------
fn mBetonBanche(uv : vec2f) -> Ground {
  let band = urBands(uv, 18, 2.40, .20, 15001u);
  let bIdx = band.idx;            // planche de coffrage
  let ly = band.ly;               // 0..1 du haut vers le bas de la planche
  let boardH = band.h_m;          // hauteur de la planche en mètres

  // Arête haute/basse de la planche : rainure fine puis petit rebord.
  let dEdge_m = min(ly, 1. - ly) * boardH;
  let grooveW = .0034 + .0022 * vnoise(uv * vec2f(22., 4.), vec2i(22, 4), 15003u);
  let groove = 1. - smoothstep(0., grooveW, dEdge_m);
  let lip = smoothstep(grooveW, grooveW + .006, dEdge_m)
          * (1. - smoothstep(grooveW + .006, grooveW + .026, dEdge_m));

  // Joints de banches verticaux : 2 par tuile (1,20 m), bavure tirée au sort.
  let qs = fract(uv.x * 2.);
  let sc = i32(floor(uv.x * 2.));
  let bL = f32(sc) + (rnd(wrapi(sc, 2), 0, 15005u) - .5) * .20;
  let bR = f32(sc + 1) + (rnd(wrapi(sc + 1, 2), 0, 15005u) - .5) * .20;
  let seamM = min(qs - bL, bR - qs) * 1.20;
  let seamVar = vnoise(uv * vec2f(26., 5.), vec2i(26, 5), 15007u);
  let seamW = .0020 + .0028 * seamVar;
  let seamLine = 1. - smoothstep(seamW, seamW + .0055, seamM);
  let sd = (seamM - .0080) * 175.;
  let burr = exp(-sd * sd) * (.30 + .70 * seamVar);

  // Fil du bois fantôme : lignes le long de u, différentes d'une planche à l'autre.
  let gs = urShift(uv.x, ly, vec2i(bIdx, 0));
  let grain = vnoise(gs * vec2f(22., 26.), vec2i(22, 26), 15009u);
  let grainF = vnoise(gs * vec2f(46., 42.), vec2i(46, 42), 15011u);
  let grainV = grain * .62 + grainF * .38;
  let grainLine = smoothstep(.46, .70, grainV);

  // Trous d'entretoises bouchés, grille régulière de 60 cm (4 × 4 par tuile).
  let qg = uv * 4.;
  let hg = vec2i(i32(floor(qg.x)), i32(floor(qg.y)));
  let gf = fract(qg);
  let hOn = step(.13, rnd(hg.x, hg.y, 15013u));
  let hx = .30 + .40 * rnd(hg.x, hg.y, 15015u);
  let hy = .30 + .40 * rnd(hg.x, hg.y, 15017u);
  let holeR = .019 + .010 * rnd(hg.x, hg.y, 15019u);
  let dHole_m = length((gf - vec2f(hx, hy)) * .60);
  let hole = hOn * (1. - smoothstep(holeR * .55, holeR, dHole_m));
  let holeRim = hOn * smoothstep(holeR * .90, holeR * 1.25, dHole_m)
                   * (1. - smoothstep(holeR * 1.25, holeR * 2.10, dHole_m));

  // Bullage : trous de 1 à 5 mm, par paques.
  let bub = matVoro(uv, 96, 15021u);
  let bubOn = step(.80, rnd(bub.id.x, bub.id.y, 15023u));
  let bubR = .040 + .070 * rnd(bub.id.x, bub.id.y, 15025u);
  let clump = smoothstep(.40, .80, matFbm(uv, 7, 3, 15027u));
  let pit = bubOn * clump * (1. - smoothstep(bubR * .50, bubR, bub.f1));

  // Grandes taches de coulée, grain moyen, coulures blanchâtres et traînées grises.
  let mottle = matFbm(uv, 6, 4, 15029u);
  let patchy = matFbm(uv, 17, 3, 15031u);
  let st1 = vnoise(uv * vec2f(58., 5.), vec2i(58, 5), 15033u);
  let st2 = vnoise(uv * vec2f(104., 9.), vec2i(104, 9), 15035u);
  let flow = smoothstep(.28, .82, matFbm(uv, 5, 2, 15037u));
  let effl = clamp((smoothstep(.56, .86, st1) * .90 + smoothstep(.70, .93, st2) * .55)
             * (.40 + .60 * flow), 0., 1.);
  let drip = clamp((smoothstep(.38, .70, st1) * .55 + smoothstep(.50, .78, st2) * .45)
             * (.35 + .65 * (1. - flow)), 0., 1.);
  let cg = texelRnd(uv, 15039u);
  let cg2 = texelRnd(uv, 15041u);

  // Couleur : gris 0,50 à 0,62 en variations relatives, planche par planche.
  let bTint = rnd(bIdx, 0, 15043u);
  let bShade = rnd(bIdx, 5, 15045u);
  var col = mix(vec3f(.498, .495, .490), vec3f(.612, .606, .594), bTint) * (.955 + .075 * bShade);
  col *= .93 + .14 * mottle;
  col *= .96 + .08 * patchy;
  col *= .97 + .06 * cg;
  col *= 1. + .045 * (grainLine - .5);
  col *= 1. - .16 * groove - .11 * seamLine;
  col = mix(col, vec3f(.700, .697, .688) * (.92 + .14 * mottle), effl * .70);
  col = mix(col, col * .66, drip * .55);
  col = mix(col, col * .74, pit * .80);
  col = mix(col, col * 1.06 + vec3f(.010), holeRim * .50);

  // Relief : ondulation de coulée, planches, bavure, bullage, grain de ciment.
  var h = .50 + .055 * (mottle - .5) + .030 * (patchy - .5) + .020 * (grainV - .5)
        - .090 * groove + .030 * lip + .055 * burr - .070 * pit - .045 * hole
        + .030 * holeRim + .016 * (cg - .5) + .008 * (cg2 - .5);

  var g : Ground;
  g.h = clamp(h, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.805 + .055 * (patchy - .5) + .055 * effl + .035 * pit
                + .030 * drip - .030 * lip, .75, .92);
  g.ao = clamp(1. - .32 * groove - .22 * seamLine - .26 * pit - .26 * hole
             - .07 * drip + .05 * lip, .45, 1.);
  return g;
}

// -----------------------------------------------------------------------------
// k17 — dalles de trottoir en calcaire clair, 40 × 60 cm, rangs décalés.
// Tuile 2,40 m (6 × 4 dalles, entier par tuile), joints de 4 à 6 mm enfoncés,
// fossiles et veinules rares, taches d'eau et d'huile, chewing-gums, épaufrures.
// -----------------------------------------------------------------------------
fn mDallesCalcaire(uv : vec2f) -> Ground {
  // Rangs de 60 cm, joints horizontaux quasi rectilignes.
  let qy = uv.y * 4.;
  let r0 = i32(floor(qy));
  let rowI = wrapi(r0, 4);
  let rj = .07;
  let bTop = f32(r0) + (rnd(rowI, 0, 15051u) - .5) * 2. * rj;
  let bBot = f32(r0 + 1) + (rnd(wrapi(r0 + 1, 4), 0, 15051u) - .5) * 2. * rj;
  var rowK = rowI;
  var cy0 = bTop;
  var cy1 = bBot;
  if (qy < bTop) {
    rowK = wrapi(r0 - 1, 4);
    cy0 = f32(r0 - 1) + (rnd(rowK, 0, 15051u) - .5) * 2. * rj;
    cy1 = bTop;
  }
  let localY = (qy - cy0) * .60;
  let slabH = (cy1 - cy0) * .60;

  // Décalage d'une demi-dalle sur les rangs impairs (4 rangs : motif entier).
  let offU = .5 * f32(rowK % 2) * (1. / 6.);
  let qx = (uv.x + offU) * 6.;
  let c0 = i32(floor(qx));
  let cj = .055;
  let xP = f32(c0 - 1) + (rnd(wrapi(c0 - 1, 6), rowK, 15053u) - .5) * 2. * cj;
  let xL = f32(c0) + (rnd(wrapi(c0, 6), rowK, 15053u) - .5) * 2. * cj;
  let xR = f32(c0 + 1) + (rnd(wrapi(c0 + 1, 6), rowK, 15053u) - .5) * 2. * cj;
  var colI = wrapi(c0, 6);
  var cx0 = xL;
  var cx1 = xR;
  if (qx < xL) {
    colI = wrapi(c0 - 1, 6);
    cx0 = xP;
    cx1 = xL;
  }
  let localX = (qx - cx0) * .40;
  let slabW = (cx1 - cx0) * .40;

  // Joints de 4 à 6 mm, un peu enfoncés et sombres.
  let eX = min(localX, slabW - localX);
  let eY = min(localY, slabH - localY);
  let eM = min(eX, eY);
  let jw = .0022 + .0010 * vnoise(uv * vec2f(40., 40.), vec2i(40, 40), 15055u);
  let joint = 1. - smoothstep(jw, jw + .0035, eM);
  let shoulder = smoothstep(jw, jw + .004, eM) * (1. - smoothstep(jw + .004, jw + .028, eM));
  let center = smoothstep(.020, .200, min(localX / slabW, 1. - localX / slabW) * slabW)
             * smoothstep(.020, .260, min(localY / slabH, 1. - localY / slabH) * slabH);

  // Teinte et grain de chaque dalle.
  let tint = rnd(colI, rowK, 15057u);
  let shade = rnd(colI, rowK, 15059u);
  var col = mix(vec3f(.560, .545, .500), vec3f(.715, .700, .652), tint) * (.965 + .070 * shade);
  let grain = matFbm(uv + vec2f(f32(colI) * .113, f32(rowK) * .231), 26, 3, 15061u);
  col *= .95 + .10 * grain;

  // Veinules fines et fossiles rares.
  let veinN = abs(matFbm(uv + vec2f(f32(colI) * .071, f32(rowK) * .313), 12, 3, 15067u) - .5);
  let vein = 1. - smoothstep(.014, .048, veinN);
  col *= 1. - .11 * vein;
  let fo = matVoro(uv, 96, 15063u);
  let fossil = step(.955, rnd(fo.id.x, fo.id.y, 15065u)) * (1. - smoothstep(.10, .30, fo.f1));
  col = mix(col, col * .80 + vec3f(.03), fossil * .7);

  // Taches sombres : eau puis huile (légèrement plus luisante).
  let stain = smoothstep(.56, .84, matFbm(uv, 5, 4, 15069u));
  let oil = smoothstep(.72, .92, matFbm(uv, 9, 3, 15071u));
  col = mix(col, col * .58, stain * .72);
  col *= 1. - .10 * oil;

  // Chewing-gums noircis : disques de 1 à 2 cm.
  let gmm = matVoro(uv, 64, 15073u);
  // Environ deux par mètre carré, gris anthracite (Claude, 13/12 : 32/m² et noirs, des trous plus que des gommes).
  let gum = step(.997, rnd(gmm.id.x, gmm.id.y, 15075u)) * (1. - smoothstep(.16, .30, gmm.f1));
  col = mix(col, vec3f(.235, .225, .215), gum * .75);

  // Épaufrures aux angles des dalles.
  let nearX = 1. - smoothstep(0., .050, eX);
  let nearY = 1. - smoothstep(0., .050, eY);
  let chip = nearX * nearY * smoothstep(.60, .80, matFbm(uv, 44, 2, 15077u)) * (1. - joint);
  col *= 1. - .17 * chip;

  // Joint rempli de sable sombre.
  let jointCol = vec3f(.315, .300, .278) * (.88 + .22 * grain);
  col = mix(col, jointCol, joint * .92);

  let tg = texelRnd(uv, 15079u);
  let tg2 = texelRnd(uv, 15081u);
  let hSlab = .55 + .045 * center + .030 * (grain - .5) + .012 * (tg - .5) + .006 * (tg2 - .5);

  var g : Ground;
  g.h = clamp(mix(.20 + .05 * (grain - .5), hSlab, 1. - joint) - .055 * chip + .022 * shoulder, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.825 - .110 * center - .120 * oil + .040 * stain
                + .030 * (grain - .5) - .060 * gum, .60, .85);
  g.ao = clamp(1. - .32 * joint - .16 * chip - .10 * gum + .05 * center, .50, 1.);
  return g;
}

// -----------------------------------------------------------------------------
// k18 — pavés de granit gris, tuile 1,60 m. Rangs de hauteurs variables, longueurs
// tirées au sort dans le rang, têtes bombées et polies, arêtes arrondies, joints
// sableux de 1 à 1,5 cm, feldspath et mica.
// -----------------------------------------------------------------------------
fn mPaves(uv : vec2f) -> Ground {
  let band = urBands(uv, 12, 1.60, .28, 15101u);   // 12 rangs ≈ 9,5 à 17 cm
  let rIdx = band.idx;
  let ly = band.ly;
  let rowH = band.h_m;
  let cellM = 1.60 / 12.;

  // Longueurs tirées au sort dans chaque rang (joints verticaux décalés).
  let qc = uv.x * 12.;
  let c0 = i32(floor(qc));
  let cj = .26;
  let xP = f32(c0 - 1) + (rnd(wrapi(c0 - 1, 12), rIdx, 15103u) - .5) * 2. * cj;
  let xL = f32(c0) + (rnd(wrapi(c0, 12), rIdx, 15103u) - .5) * 2. * cj;
  let xR = f32(c0 + 1) + (rnd(wrapi(c0 + 1, 12), rIdx, 15103u) - .5) * 2. * cj;
  var colI = wrapi(c0, 12);
  var cx0 = xL;
  var cx1 = xR;
  if (qc < xL) {
    colI = wrapi(c0 - 1, 12);
    cx0 = xP;
    cx1 = xL;
  }
  let localX = (qc - cx0) * cellM;
  let stoneW = (cx1 - cx0) * cellM;
  let localY = ly * rowH;

  let eX = min(localX, stoneW - localX);
  let eY = min(localY, rowH - localY);
  let eM = min(eX, eY);
  let jw = .0050 + .0028 * vnoise(uv * vec2f(64., 64.), vec2i(64, 64), 15105u);
  let joint = 1. - smoothstep(jw, jw + .0045, eM);
  let roundE = smoothstep(jw * .35, jw * 1.60, eM);
  let crown = smoothstep(jw, jw + .048, eM);

  // Granit : grain moyen du pavé, sable des joints, feldspath, mica.
  let gmt = matFbm(uv + vec2f(f32(colI) * .19, f32(rIdx) * .23), 30, 3, 15111u);
  let sand = vnoise(uv * vec2f(140., 140.), vec2i(140, 140), 15113u);
  let mi = matVoro(uv, 128, 15115u);
  let mica = step(.968, rnd(mi.id.x, mi.id.y, 15117u)) * (1. - smoothstep(.10, .24, mi.f1));
  let spkA = texelRnd(uv, 15119u);
  let spkB = texelRnd(uv, 15121u);
  let feld = smoothstep(.80, .95, spkA) * (1. - joint);
  let darkG = (1. - smoothstep(.06, .24, spkB)) * (1. - joint);
  let polish = smoothstep(.35, .78, matFbm(uv, 12, 3, 15123u)) * crown;
  let wear = smoothstep(.50, .85, matFbm(uv, 8, 3, 15125u));

  // Gris 0,35 à 0,55 en variations relatives.
  let sTint = rnd(colI, rIdx, 15107u);
  let sShade = rnd(colI, rIdx, 15109u);
  var col = mix(vec3f(.352, .348, .344), vec3f(.548, .542, .532), sTint) * (.94 + .10 * sShade);
  col *= .90 + .18 * gmt;
  col *= .97 + .06 * spkA;
  col = mix(col, vec3f(.720, .715, .700), feld * .50);
  col *= 1. - .22 * darkG;
  col *= 1. - .07 * polish * (.4 + .6 * wear);
  col = mix(col, vec3f(.285, .275, .262) * (.86 + .28 * sand), joint);
  col = mix(col, vec3f(.740, .720, .660), mica * .55);

  // Tête bombée et polie, arêtes arrondies, joints plus bas.
  var h = .48 + .085 * crown - .215 * joint + .030 * (gmt - .5)
        + .018 * (sand - .5) * joint + .012 * (spkB - .5) + .016 * mica;

  var g : Ground;
  g.h = clamp(h, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.880 - .220 * crown - .080 * polish - .110 * mica
                + .030 * (sand - .5) * joint, .45, .90);
  g.ao = clamp(1. - .34 * joint - .10 * (1. - roundE) + .04 * crown, .45, 1.);
  return g;
}

// -----------------------------------------------------------------------------
// k19 — brique pleine rouge, appareil en panneresses. Tuile 1,20 m : 16 rangs de
// 7,5 cm (6,5 + 1 de joint) × 5 colonnes de 24 cm (23 + 1), demi-brique de décalage.
// Mortier clair creusé de 1 cm, teintes variées, arêtes usées, éclats, salpêtre.
// -----------------------------------------------------------------------------
fn mBrique(uv : vec2f) -> Ground {
  let qy = uv.y * 16.;
  let r0 = i32(floor(qy));
  let rowI = wrapi(r0, 16);
  let rj = .045;
  let bTop = f32(r0) + (rnd(rowI, 0, 15151u) - .5) * 2. * rj;
  let bBot = f32(r0 + 1) + (rnd(wrapi(r0 + 1, 16), 0, 15151u) - .5) * 2. * rj;
  var rowK = rowI;
  var cy0 = bTop;
  var cy1 = bBot;
  if (qy < bTop) {
    rowK = wrapi(r0 - 1, 16);
    cy0 = f32(r0 - 1) + (rnd(rowK, 0, 15151u) - .5) * 2. * rj;
    cy1 = bTop;
  }
  let localY = (qy - cy0) * .075;
  let brickH = (cy1 - cy0) * .075;

  // Demi-brique de décalage : 16 rangs, motif entier par tuile.
  let offX = .5 * f32(rowK % 2) * (1. / 5.);
  let qx = (uv.x + offX) * 5.;
  let c0 = i32(floor(qx));
  let cj = .05;
  let xP = f32(c0 - 1) + (rnd(wrapi(c0 - 1, 5), rowK, 15153u) - .5) * 2. * cj;
  let xL = f32(c0) + (rnd(wrapi(c0, 5), rowK, 15153u) - .5) * 2. * cj;
  let xR = f32(c0 + 1) + (rnd(wrapi(c0 + 1, 5), rowK, 15153u) - .5) * 2. * cj;
  var colI = wrapi(c0, 5);
  var cx0 = xL;
  var cx1 = xR;
  if (qx < xL) {
    colI = wrapi(c0 - 1, 5);
    cx0 = xP;
    cx1 = xL;
  }
  let localX = (qx - cx0) * .24;
  let brickW = (cx1 - cx0) * .24;

  let eX = min(localX, brickW - localX);
  let eY = min(localY, brickH - localY);
  let eM = min(eX, eY);
  let jw = .0044 + .0018 * vnoise(uv * vec2f(48., 48.), vec2i(48, 48), 15155u);
  let joint = 1. - smoothstep(jw, jw + .0034, eM);
  let face = smoothstep(jw, jw + .013, eM);   // 0 dans le joint, 1 sur la face
  let arris = 1. - face;

  // Argile : taches moyennes et filon fin, propres à chaque brique.
  let clay = matFbm(uv + vec2f(f32(colI) * .17, f32(rowK) * .29), 26, 3, 15163u);
  let uY = localY / brickH;
  let clayF = vnoise(urShift(uv.x, uY, vec2i(colI, rowK)) * vec2f(44., 16.), vec2i(44, 16), 15165u);
  let pk = matVoro(uv, 110, 15167u);
  let pit = step(.90, rnd(pk.id.x, pk.id.y, 15169u)) * (1. - smoothstep(.10, .26, pk.f1));
  let chipN = vnoise(uv * vec2f(64., 64.), vec2i(64, 64), 15171u);
  let chip = arris * smoothstep(.68, .86, chipN) * (1. - joint);
  let salt = smoothstep(.56, .86, matFbm(uv, 7, 3, 15173u))
           * smoothstep(.35, .78, matFbm(uv, 21, 2, 15175u));
  let sand = vnoise(uv * vec2f(96., 96.), vec2i(96, 96), 15177u);
  let tg = texelRnd(uv, 15179u);
  let tg2 = texelRnd(uv, 15181u);

  // Teintes : rouge, orangé, brun, quelques sombres surcuites.
  let bTint = rnd(colI, rowK, 15157u);
  let bShade = rnd(colI, rowK, 15159u);
  var brick = mix(vec3f(.430, .205, .155), vec3f(.545, .290, .180), smoothstep(.0, .72, bTint));
  brick = mix(brick, vec3f(.335, .180, .140), smoothstep(.72, 1., bTint));
  brick *= .93 + .12 * bShade;
  brick *= .90 + .18 * clay;
  brick *= .97 + .06 * clayF;
  brick = mix(brick, vec3f(.215, .150, .145), step(.94, rnd(colI, rowK, 15161u)) * .80);
  brick = mix(brick, vec3f(.620, .580, .550), salt * .55);
  brick *= 1. + .09 * arris * (.40 + .60 * chipN);   // arêtes usées, plus claires
  brick *= 1. - .22 * chip;
  brick *= 1. - .30 * pit;

  let mortar = vec3f(.640, .618, .578) * (.88 + .22 * sand) * (.95 + .10 * tg);
  var col = mix(mortar, brick, face);

  let hBrick = .57 + .045 * face + .035 * (clay - .5) + .018 * (clayF - .5)
             - .055 * pit - .040 * chip + .012 * (tg - .5) + .006 * (tg2 - .5);

  var g : Ground;
  g.h = clamp(mix(.22 + .05 * (sand - .5), hBrick, face), 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(mix(.905 + .045 * (sand - .5),
                      .820 + .060 * (clay - .5) + .090 * salt + .040 * pit, face), .75, .95);
  g.ao = clamp(1. - .32 * joint - .22 * pit - .16 * chip + .04 * face, .42, 1.);
  return g;
}
