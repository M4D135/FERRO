// Catalogue de matières FERRO : famille « ecorces » (voir catalogue.wgsl).
// Périodicité stricte de période 1 : grilles entières repliées par wrapi, aucun motif unique dominant.

struct EcCell {
  f1 : f32,
  f2 : f32,
  id : vec2i,
  d1 : vec2f,
  d2 : vec2f,
};

// Entier nul opaque au compilateur statique : évite que Metal/LLVM déroule quadratiquement 32 branches × Voronoï × fbm.
fn matZ(uv : vec2f) -> i32 {
  return min(i32(max(uv.x - 1e6, 0.)), 64);
}

fn matFbm(uv : vec2f, base : i32, octaves : i32, seed : u32) -> f32 {
  return fbm(uv, base, octaves + matZ(uv), seed);
}

fn matVoro(uv : vec2f, n : i32, seed : u32) -> Cell {
  let q = uv * f32(n);
  let base = vec2i(floor(q));
  var c = Cell(9., 9., vec2i(0, 0), vec2f(0., 0.));
  let hi = 1 + matZ(uv);
  for (var j = -1; j <= hi; j++) {
    for (var i = -1; i <= hi; i++) {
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

// Voronoï périodique anisotrope sur grille entière nx × ny, avec vecteurs vers les deux germes les plus proches.
fn ecVoronoi(uv : vec2f, nx : i32, ny : i32, jitter : f32, seed : u32) -> EcCell {
  let q = uv * vec2f(f32(nx), f32(ny));
  let base = vec2i(floor(q));
  var c = EcCell(9., 9., vec2i(0, 0), vec2f(0.), vec2f(0.));
  let pad = .5 * (1. - jitter);
  let hi = 1 + matZ(uv);
  for (var j = -1; j <= hi; j++) {
    for (var i = -1; i <= hi; i++) {
      let g = base + vec2i(i, j);
      let w = vec2i(wrapi(g.x, nx), wrapi(g.y, ny));
      let feat = vec2f(g) + pad + jitter * vec2f(rnd(w.x, w.y, seed), rnd(w.x, w.y, seed ^ 0x9e3779b9u));
      let d = q - feat;
      let dist = length(d);
      if (dist < c.f1) {
        c.f2 = c.f1;
        c.d2 = c.d1;
        c.f1 = dist;
        c.d1 = d;
        c.id = w;
      } else if (dist < c.f2) {
        c.f2 = dist;
        c.d2 = d;
      }
    }
  }
  return c;
}

// k0 : écorce de platane, tuile 0,90 m (v le long du tronc). Îlots et plaques arrondies exfoliées à deux échelles (×1,4 en v).
fn mEcorcePlaques(uv : vec2f) -> Ground {
  // Déformation organique (~9 octaves de fbm au total pour toute la matière, le reste en vnoise direct).
  let wMacro = (vec2f(matFbm(uv, 4, 3, 1001u), vnoise(uv * 5., vec2i(5, 5), 1002u)) - .5) * .045;
  let wMed   = (vec2f(vnoise(uv * 13., vec2i(13, 13), 1003u), vnoise(uv * 17., vec2i(17, 17), 1004u)) - .5) * .036;
  let uvw = uv + wMacro + wMed;
  let scallop = (matFbm(uv, 20, 2, 1006u) - .5) * .15;

  // Deux échelles de plaques allongées en hauteur (×1,4) : grandes plaques (7-15 cm) et écailles moyennes (3-7 cm).
  let c1 = ecVoronoi(uvw, 9, 6, .76, 1005u);
  let c2 = ecVoronoi(uvw + vec2f(.23, .41), 21, 15, .76, 1007u);

  // Arrondi des angles (f1 grand aux sommets triples) + festonnage organique des contours.
  let d1 = (c1.f2 - c1.f1) - .46 * max(0., c1.f1 - .34) + scallop;
  let d2 = (c2.f2 - c2.f1) - .44 * max(0., c2.f1 - .34) + scallop * .8;

  let r1 = rnd(c1.id.x, c1.id.y, 1009u);
  let r2 = rnd(c2.id.x, c2.id.y, 1011u);
  let r1b = rnd(c1.id.x, c1.id.y, 1013u);

  // Fond : écorce interne fraîchement mise à nu (crème jaune pâle à olive tendre).
  let cFresh = vec3f(.85, .82, .66);
  let cOlive = vec3f(.66, .68, .50);
  let cGreyG = vec3f(.58, .60, .52);
  let cOld   = vec3f(.50, .46, .38);

  let mottle = matFbm(uv, 7, 3, 1023u);
  let baseBlend = smoothstep(.30, .72, .55 * mottle + .45 * vnoise((uv + wMacro) * 3., vec2i(3, 3), 1014u));
  var col = mix(cFresh, cOlive, baseBlend * .75);
  var h = .18;
  var age = .12 + .22 * baseBlend;
  var rimShadow = 0.;
  var curlLift = 0.;

  // Strate intermédiaire (plaques olive et gris-vert, couvrant ~62 % des grandes cellules + îlots moyens).
  let hasMid1 = step(.36, r1);
  let mMid1 = hasMid1 * smoothstep(.02, .075, d1);
  let hasMid2 = step(.52, r2) * (1. - hasMid1 * .6);
  let mMid2 = hasMid2 * smoothstep(.03, .09, d2);
  let mMid = max(mMid1, mMid2);
  if (mMid > .005) {
    let midCol = mix(cOlive, cGreyG, fract(r1b * .7 + r2 * .5));
    let dMid = select(d2, d1, mMid1 >= mMid2);
    let midCurl = exp(-max(0., dMid - .04) * 14.) * mMid * .09;
    let midRim = exp(-abs(dMid - .025) * 36.) * select(hasMid2, hasMid1, mMid1 >= mMid2);
    col = mix(col, midCol, mMid);
    h = mix(h, .44, mMid) + midCurl;
    age = mix(age, .56, mMid);
    rimShadow = max(rimShadow, midRim * .85);
    curlLift += midCurl;
  }

  // Strate supérieure ancienne (plaques gris-brun en cours d'exfoliation, bord relevé et ombre portée nette).
  let hasTop1 = step(.64, r1);
  let dTop1 = d1 - .07;
  let mTop1 = hasTop1 * smoothstep(.02, .07, dTop1);
  let hasTop2 = step(.70, rnd(c2.id.x, c2.id.y, 1016u));
  let dTop2 = d2 - .04;
  let mTop2 = hasTop2 * smoothstep(.025, .08, dTop2);
  let mTop = max(mTop1, mTop2);
  if (mTop > .005) {
    let topCol = mix(cGreyG, cOld, .45 + .55 * fract(r1 * 1.7 + r2));
    let dTop = select(dTop2, dTop1, mTop1 >= mTop2);
    let topCurl = exp(-max(0., dTop - .035) * 16.) * mTop * .14;
    let topRim = exp(-abs(dTop - .02) * 40.) * select(hasTop2, hasTop1, mTop1 >= mTop2);
    col = mix(col, topCol, mTop);
    h = mix(h, .70, mTop) + topCurl;
    age = mix(age, .88, mTop);
    rimShadow = max(rimShadow, topRim);
    curlLift += topCurl;
  }

  // Fibres verticales très fines et lenticelles horizontales rares.
  let fib = .6 * vnoise(uv * vec2f(192., 24.), vec2i(192, 24), 1015u)
          + .4 * vnoise(uv * vec2f(320., 48.), vec2i(320, 48), 1017u);
  let lent = matVoro(uv, 34, 1019u);
  let lentMask = step(.91, rnd(lent.id.x, lent.id.y, 1021u))
               * (1. - smoothstep(.15, .26, abs(lent.offset.x)))
               * (1. - smoothstep(.028, .055, abs(lent.offset.y)));

  let fine = vnoise(uv * 256., vec2i(256, 256), 1025u);
  col *= (.93 + .14 * mottle) * (.95 + .10 * fib + .05 * (fine - .5));

  // Rares petites taches ocre.
  let ocreMask = smoothstep(.75, .88, vnoise((uv + vec2f(.41, .17)) * 18., vec2i(18, 18), 1027u) * .7 + .3 * fine)
               * smoothstep(.52, .70, vnoise(uv * 5., vec2i(5, 5), 1029u));
  col = mix(col, vec3f(.72, .56, .36) * (.9 + .2 * fine), ocreMask * .78);

  // Liseré sombre sous le rebord des plaques exfoliées et tirets des lenticelles.
  col *= 1. - .38 * rimShadow;
  col = mix(col, vec3f(.30, .26, .20), lentMask * .72);

  var g : Ground;
  g.h = clamp(h + .06 * (mottle - .5) + .045 * (fib - .5) + .03 * (fine - .5) - .06 * lentMask, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(mix(.70, .90, age) + .04 * rimShadow + .03 * (fine - .5), .70, .90);
  g.ao = clamp(1. - .48 * rimShadow - .16 * lentMask, .42, 1.);
  return g;
}

// k1 : écorce crevassée (pin d'Alep âgé ou chêne), tuile 0,80 m. Crevasses verticales anastomosées, plaques écaillées.
fn mEcorceCrevassee(uv : vec2f) -> Ground {
  let wx = (matFbm(vec2f(uv.x * 2., uv.y), 3, 3, 1101u) - .5) * .078
         + (vnoise(uv * vec2f(12., 16.), vec2i(12, 16), 1102u) - .5) * .024;
  let wy = (vnoise(uv * 5., vec2i(5, 5), 1103u) - .5) * .042;
  let uvw = uv + vec2f(wx, wy);

  // Grille 14 × 4 : réseau anastomosé de crevasses verticales espacées de 4 à 8 cm et crêtes de 3 à 7 cm.
  let cMain = ecVoronoi(uvw, 14, 4, .72, 1105u);
  let edgeDir = normalize(cMain.d2 - cMain.d1 + vec2f(1e-5, 0.));
  let vertness = abs(edgeDir.x);
  let gap = cMain.f2 - cMain.f1 + (vnoise(uv * 28., vec2i(28, 28), 1106u) - .5) * .045;

  // Fissures transversales coupant les crêtes en plaques de 8 à 20 cm.
  let cCross = ecVoronoi(uvw + vec2f(.0, .13), 14, 8, .66, 1107u);
  let crossDir = normalize(cCross.d2 - cCross.d1 + vec2f(1e-5, 0.));
  let transCrack = (1. - smoothstep(.01, .11, cCross.f2 - cCross.f1)) * smoothstep(.35, .75, abs(crossDir.y));

  let furrowWidth = mix(.12, .44, smoothstep(.25, .75, vertness)) * (.82 + .36 * vnoise(uv * 5., vec2i(5, 5), 1108u));
  let ridgeBody = smoothstep(.015, furrowWidth, gap);
  let deepGroove = 1. - smoothstep(.0, .13, gap);
  let plateMask = ridgeBody * (1. - .70 * transCrack);

  // Écailles feuilletées nettes en terrasses superposées à la surface des plaques.
  let scaleField = .58 * matFbm(uvw * vec2f(2., 1.), 14, 3, 1109u) + .42 * (1. - cMain.f1 * .52);
  let terraces = floor(scaleField * 7.) / 7.;
  let terraceStep = 1. - smoothstep(.0, .14, fract(scaleField * 7.));
  let scaleSmooth = mix(scaleField, terraces, .72);
  let cFlake = ecVoronoi(uvw, 30, 16, .70, 1111u);
  let flakeEdge = (1. - smoothstep(.0, .085, cFlake.f2 - cFlake.f1)) * plateMask;

  let fib = vnoise(uv * vec2f(220., 40.), vec2i(220, 40), 1113u);
  let fine = vnoise(uv * 256., vec2i(256, 256), 1115u);

  var h = plateMask * (.30 + .54 * scaleSmooth + .07 * (fib - .5) - .11 * flakeEdge - .04 * terraceStep)
        + (1. - plateMask) * (.03 + .11 * fib * (1. - deepGroove));
  h = clamp(h + .04 * (fine - .5), 0., 1.);

  let cDeep   = vec3f(.10, .07, .05);
  let cRust   = vec3f(.50, .28, .16);
  let cRidge  = vec3f(.45, .40, .36);
  let cSilver = vec3f(.55, .52, .48);

  let plateHue = rnd(cMain.id.x, cMain.id.y, 1117u);
  var topCol = mix(cRidge, cSilver, smoothstep(.44, .80, scaleSmooth + .22 * (plateHue - .5)));
  topCol *= .88 + .22 * fib;
  topCol *= 1. - .26 * flakeEdge - .14 * terraceStep * plateMask;

  let flankT = smoothstep(.04, .34, h);
  let crestT = smoothstep(.26, .54, h);
  var col = mix(cDeep, cRust * (.84 + .32 * fine), flankT);
  col = mix(col, topCol, crestT);
  col = mix(col, mix(cRust, cDeep, .52), transCrack * ridgeBody * .78);

  var g : Ground;
  g.h = h;
  g.col = clamp(col * (.94 + .12 * fine), vec3f(0.), vec3f(1.));
  g.rough = clamp(.96 - .06 * crestT + .02 * (fine - .5), .90, .97);
  g.ao = clamp(mix(.26, 1., smoothstep(.05, .62, h)) * (1. - .36 * transCrack * ridgeBody - .16 * flakeEdge), .25, 1.);
  return g;
}

// ================= ecorces.wgsl — ajouts : k33 palmier, k34 olivier =================

// ---- k33 : partition des cicatrices foliaires (10 rangs × 7 losanges) ----
struct ecBCicatrice { lx : f32, ly : f32, cx : f32, d : f32, ring : i32, scar : i32, };

fn ecBpalmierCellule(uv : vec2f) -> ecBCicatrice {
  // ligne de rang ondulée : 8 à 12 cicatrices par mètre, ici 10
  let rowJ = (vnoise(uv * vec2f(5., 2.), vec2i(5, 2), 21001u) - .5) * .42;
  let qy = uv.y * 10. + rowJ;
  let r0 = i32(floor(qy));
  var s : ecBCicatrice;
  s.ring = wrapi(r0, 10);
  s.ly = qy - f32(r0);

  // décalage hélicoïdal d'un rang à l'autre
  let ph = rnd(s.ring, 0, 21003u);
  let qx = (uv.x + ph) * 7.;
  let c0 = i32(floor(qx));
  s.scar = wrapi(c0, 7);
  s.lx = qx - f32(c0);
  s.cx = .5 + (rnd(s.scar, s.ring, 21005u) - .5) * .26;
  s.d = abs(s.lx - s.cx) / .44 + abs(s.ly - .5) / .40;  // 1 sur le contour du losange
  return s;
}

// k33 : stipe de palmier, tuile 1,00 m, v le long du tronc.
fn mEcorcePalmier(uv : vec2f) -> Ground {
  let sc = ecBpalmierCellule(uv);

  // contour irrégulier de la base foliaire
  let edgeN = vnoise(uv * vec2f(44., 20.), vec2i(44, 20), 21007u);
  let dEdge = sc.d + (edgeN - .5) * .34;
  let scar = 1. - smoothstep(.86, 1.18, dEdge);
  let dome = 1. - smoothstep(.0, 1.05, dEdge);
  let gorge = 1. - scar;

  // filasse : fibres parallèles au tronc, marquées dans les interstices
  let fib1 = vnoise(uv * vec2f(148., 9.), vec2i(148, 9), 21009u);
  let fib2 = vnoise(uv * vec2f(62., 5.), vec2i(62, 5), 21011u);
  let fib3 = vnoise(uv * vec2f(28., 14.), vec2i(28, 14), 21031u) - .5;
  let bark = matFbm(uv, 6, 3, 21015u);
  let weather = matFbm(uv, 13, 2, 21017u);
  let grain = texelRnd(uv, 21019u);

  let rr = rnd(sc.ring, 0, 21021u);
  let sr = rnd(sc.scar, sc.ring, 21023u);
  let rz = rnd(sc.scar, sc.ring, 21025u);

  var col = mix(vec3f(.328, .288, .244), vec3f(.432, .396, .346), .25 + .55 * rr + .20 * sr);
  col = mix(col, vec3f(.482, .462, .428), .48 * weather);            // gris weathered
  col = mix(col, vec3f(.272, .228, .184), .55 * fib2);               // bases de palmes brunes
  col *= .90 + .20 * fib1;
  col = mix(col, vec3f(.205, .176, .148), .58 * gorge);              // gorge sombre
  col = mix(col, col * 1.20 + vec3f(.010), .45 * dome * scar * rz);  // dos de losange éclairci
  col *= .96 + .08 * grain;

  var h = .420 - .170 * gorge + .215 * scar * (.32 + .68 * dome)
        + (.055 + .055 * gorge) * (fib1 - .5) + .035 * (fib2 - .5)
        + .020 * fib3 + .014 * (bark - .5) + .020 * (rr - .5) + .010 * (grain - .5);

  var g : Ground;
  g.h = clamp(h, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.895 + .045 * (fib1 - .5) + .050 * gorge + .030 * weather, .85, .98);
  g.ao = clamp(1. - .46 * gorge - .16 * (1. - dome) * scar - .10 * (1. - weather), .34, 1.);
  return g;
}

// ---- k34 : warp périodique du fil de l'olivier ----
fn ecBoliveWarp(uv : vec2f) -> vec2f {
  let w1 = matFbm(uv, 3, 2, 21101u) - .5;
  let w2 = matFbm(uv, 4, 2, 21103u) - .5;
  let w3 = matFbm(uv, 7, 2, 21105u) - .5;
  return uv + vec2f(w1 + .50 * w3, w2 - .50 * w3) * .17;
}

// k34 : écorce d'olivier âgé, tuile 0,80 m, v le long du tronc.
fn mEcorceOlivier(uv : vec2f) -> Ground {
  let p = ecBoliveWarp(uv);

  // plaques allongées + réseau oblique : applications entières de p, donc exactement périodiques
  let cA = matVoro(vec2f(p.x * 2., p.y), 6, 21107u);
  let cB = matVoro(vec2f(p.x * 3. + p.y, p.y * 5. - p.x * 2.), 4, 21109u);
  let cC = matVoro(p, 19, 21111u);

  // le fil tourne : les fissures obliques dominent par bandes périodiques
  let wr = vnoise(uv * vec2f(2., 1.), vec2i(2, 1), 21113u);
  let gA = 1. - smoothstep(.03, .21, cA.f2 - cA.f1);
  let gB = (1. - smoothstep(.02, .11, cB.f2 - cB.f1)) * (.28 + .72 * wr);
  let gC = (1. - smoothstep(.01, .06, cC.f2 - cC.f1)) * .55;
  let crack = clamp(max(max(gA, gB), gC * .85), 0., 1.);
  let plate = 1. - crack;

  // dôme de plaque et relèvement du bord
  let dome = 1. - smoothstep(.04, .60, cA.f1);
  let bourrelet = smoothstep(.28, .46, cA.f1) * (1. - smoothstep(.46, .62, cA.f1));

  let fib = vnoise(uv * vec2f(126., 6.), vec2i(126, 6), 21115u);
  let fib2 = vnoise(uv * vec2f(56., 3.), vec2i(56, 3), 21117u) - .5;
  let bark = matFbm(uv, 8, 3, 21119u);
  let grain = texelRnd(uv, 21121u);

  let cL = matVoro(p, 11, 21133u);
  let lMask = smoothstep(.40, .75, matFbm(uv, 5, 2, 21125u));
  let lich = step(.64, rnd(cL.id.x, cL.id.y, 21127u)) * (1. - smoothstep(.06, .27, cL.f1)) * lMask * plate;

  let pv = rnd(cA.id.x, cA.id.y, 21129u);
  let pg = rnd(cA.id.x, cA.id.y, 21131u);

  var col = mix(vec3f(.412, .408, .378), vec3f(.508, .502, .470), pv);
  col = mix(col, vec3f(.388, .426, .372), .48 * pg);              // gris-vert
  col *= .90 + .18 * bark + .08 * fib2;
  col = mix(col, vec3f(.258, .238, .208), .38 * crack);
  col = mix(col, vec3f(.142, .132, .124), .78 * crack * crack);   // fissure profonde
  col = mix(col, vec3f(.628, .646, .606), .58 * lich);            // lichens clairs
  col *= .965 + .070 * fib + .030 * grain;

  var h = .380 + .300 * dome * (.62 + .38 * pv) + .095 * bourrelet
        - .340 * crack + .050 * (bark - .5) + .030 * (fib - .5)
        + .022 * fib2 + .012 * (grain - .5) - .014 * lich;

  var g : Ground;
  g.h = clamp(h, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.885 + .050 * (bark - .5) + .060 * lich + .040 * fib2 + .020 * (grain - .5), .85, .98);
  g.ao = clamp(1. - .50 * crack - .12 * (1. - plate) - .10 * (1. - dome), .30, 1.);
  return g;
}
