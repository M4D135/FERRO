// Catalogue de matières FERRO : famille « toitures » (voir catalogue.wgsl).
// v suit la pente et croît vers l'égout.

// k7 : tuiles canal en terre cuite d'un toit provençal, tuile 2,00 m (10 pas de 20 cm, 6 rangs au pureau de 33,3 cm).
fn mTuilesCanal(uv : vec2f) -> Ground {
  let fine = vnoise(uv * 256., vec2i(256, 256), 7001u);
  let clayTex = matFbm(uv, 20, 3, 7003u);

  // 10 colonnes au pas de 20 cm (courant en 0, couvert en 0,5) et 6 rangs au pureau de 33,3 cm.
  let qx = uv.x * 10.;
  let colCell = floor(qx);
  let colI = wrapi(i32(colCell), 10);
  let fxRaw = qx - colCell;

  // Profil de tranche arquée au nez du couvert : une tuile bombée vue de dessus a un nez légèrement arqué vers l'égout.
  let dxPrelim = abs(fxRaw - .5) / .35;
  let noseArch = .055 * sqrt(max(0., 1. - min(1., dxPrelim * dxPrelim)));
  let qy = uv.y * 6. - noseArch;
  let r0 = i32(floor(qy));

  let bPrev = f32(r0 - 1) + (rnd(colI, wrapi(r0 - 1, 6), 7005u) - .5) * .09;
  let bTop  = f32(r0)     + (rnd(colI, wrapi(r0, 6),     7005u) - .5) * .09;
  let bBot  = f32(r0 + 1) + (rnd(colI, wrapi(r0 + 1, 6), 7005u) - .5) * .09;
  let bNext = f32(r0 + 2) + (rnd(colI, wrapi(r0 + 2, 6), 7005u) - .5) * .09;
  var covRow = wrapi(r0, 6);
  var covFy = (qy - bTop) / (bBot - bTop);
  if (qy < bTop) {
    covRow = wrapi(r0 - 1, 6);
    covFy = (qy - bPrev) / (bTop - bPrev);
  } else if (qy >= bBot) {
    covRow = wrapi(r0 + 1, 6);
    covFy = (qy - bBot) / (bNext - bBot);
  }
  covFy = clamp(covFy, 0., 1.);

  // Tuiles de courant (canaux concaves) entre deux couverts.
  let qyPan = uv.y * 6.;
  let rp0 = i32(floor(qyPan));
  let panColI = wrapi(i32(floor(qx + .5)), 10);
  let panFx = fract(qx + .5) - .5;
  let pPrev = f32(rp0 - 1) + .12 + (rnd(panColI, wrapi(rp0 - 1, 6), 7007u) - .5) * .08;
  let pTop  = f32(rp0)     + .12 + (rnd(panColI, wrapi(rp0, 6),     7007u) - .5) * .08;
  let pBot  = f32(rp0 + 1) + .12 + (rnd(panColI, wrapi(rp0 + 1, 6), 7007u) - .5) * .08;
  let pNext = f32(rp0 + 2) + .12 + (rnd(panColI, wrapi(rp0 + 2, 6), 7007u) - .5) * .08;
  var panRow = wrapi(rp0, 6);
  var panFy = (qyPan - pTop) / (pBot - pTop);
  if (qyPan < pTop) {
    panRow = wrapi(rp0 - 1, 6);
    panFy = (qyPan - pPrev) / (pTop - pPrev);
  } else if (qyPan >= pBot) {
    panRow = wrapi(rp0 + 1, 6);
    panFy = (qyPan - pBot) / (pNext - pBot);
  }
  panFy = clamp(panFy, 0., 1.);

  // Conicité du couvert : s'évase vers le nez bas.
  let covShiftX = (rnd(colI, covRow, 7009u) - .5) * .045;
  let dxCov = (fxRaw - .5) - covShiftX;
  let covHalfW = mix(.295, .368, covFy);
  let uCov = dxCov / covHalfW;
  let onCov = 1. - smoothstep(.94, 1.04, abs(uCov));

  let cylCov = sqrt(max(0., 1. - min(1., uCov * uCov)));
  let noseLip = smoothstep(.955, .995, covFy);
  let hCov = .44 + .44 * cylCov + .10 * covFy - .04 * noseLip;

  let panHalfW = mix(.42, .36, panFy);
  let uPan = clamp(panFx / panHalfW, -1., 1.);
  let hPan = .07 + .24 * (uPan * uPan) + .06 * panFy;

  // Marche ombrée sous le nez de chaque tuile et ombre latérale du couvert dans le canal.
  let covUnderStep = exp(-covFy * 13.) * (1. - .22 * abs(uCov));
  let panUnderStep = exp(-panFy * 14.);
  let sideShadow = exp(-max(0., abs(dxCov) - covHalfW) * 20.) * (1. - onCov);

  let cOrange = vec3f(.72, .40, .24);
  let cRedBr  = vec3f(.60, .30, .20);
  let cSalmon = vec3f(.80, .56, .42);
  let cBurnt  = vec3f(.45, .24, .16);

  let idX = select(panColI, colI, onCov > .5);
  let idY = select(panRow + 16, covRow, onCov > .5);
  let rPal = rnd(idX, idY, 7011u);
  let rTone = rnd(idX, idY, 7013u);

  var tileCol = cOrange;
  if (rPal < .32) {
    tileCol = mix(cOrange, cSalmon, rTone * .65);
  } else if (rPal < .62) {
    tileCol = mix(cOrange, cRedBr, .35 + .65 * rTone);
  } else if (rPal < .84) {
    tileCol = mix(cSalmon, cOrange, .25 + .55 * rTone);
  } else {
    tileCol = mix(cRedBr, cBurnt, .40 + .60 * rTone);
  }

  let striae = vnoise(uv * vec2f(180., 18.), vec2i(180, 18), 7015u) - .5;
  tileCol *= (.90 + .20 * clayTex) * (.94 + .12 * fine) * (1. + .06 * striae);
  // Tranche de terre cuite légèrement éclaircie au rebord du nez.
  tileCol = mix(tileCol, tileCol * 1.14 + vec3f(.04, .02, .01), noseLip * onCov * .65);

  let activeFy = select(panFy, covFy, onCov > .5);
  let noseDirt = smoothstep(.62, .96, activeFy) * (.45 + .55 * clayTex) * (1. - noseLip);
  let canalGrime = (1. - onCov) * (1. - .6 * uPan * uPan);
  tileCol *= 1. - .22 * noseDirt - .24 * canalGrime;

  // Mousses et lichens sombres dans les canaux et au bas des tuiles.
  let mossNoise = matFbm(uv + vec2f(.13, .41), 16, 3, 7019u);
  let mossZone = (1. - onCov) * (1. - .7 * abs(uPan)) * .85 + smoothstep(.78, .98, activeFy) * .45;
  let moss = smoothstep(.54, .74, mossNoise * (.55 + .75 * mossZone));
  let mossCol = mix(vec3f(.16, .20, .09), vec3f(.26, .29, .13), fine);
  tileCol = mix(tileCol, mossCol, moss * .82);

  // Taches découpées de lichen crustacé gris-blanc (contours festonnés nets, non flous).
  let lichJag = (vnoise(uv * 64., vec2i(64, 64), 7025u) - .5) * .16 + (fine - .5) * .08;
  let cLich = matVoro(uv, 28, 7021u);
  let rLich = rnd(cLich.id.x, cLich.id.y, 7023u);
  let lichRad = select(.09, .16, rLich > .90);
  let lichMask = step(.80, rLich) * (1. - smoothstep(lichRad, lichRad + .035, cLich.f1 + lichJag));
  tileCol = mix(tileCol, vec3f(.75, .76, .71) * (.86 + .26 * fine), lichMask * .82);

  let stepShadow = mix(panUnderStep, covUnderStep, onCov);
  tileCol *= 1. - .35 * stepShadow - .22 * sideShadow;

  var g : Ground;
  let h = mix(hPan, hCov, onCov) + .025 * striae + .03 * (fine - .5) + .025 * moss + .015 * lichMask;
  g.h = clamp(h, 0., 1.);
  g.col = clamp(tileCol, vec3f(0.), vec3f(1.));
  g.rough = clamp(.82 + .08 * clayTex + .08 * moss + .05 * lichMask - .04 * onCov * cylCov + .03 * (fine - .5), .72, .95);
  let canalAo = mix(.42 + .22 * (uPan * uPan), .78 + .22 * cylCov, onCov);
  g.ao = clamp(canalAo * (1. - .48 * stepShadow - .32 * sideShadow), .26, 1.);
  return g;
}

// ================= toitures.wgsl — ajouts : k30 zinc, k31 ardoise, k32 tuiles plates =================

// ---- k30 : partition du panneau (4 × 50 cm sur 2,00 m), joint debout 25 mm ----
struct toBPanneau { pu : f32, dEdge : f32, rib : f32, pied : f32, bombe : f32, idx : i32, };

fn toBzincPanneau(uv : vec2f) -> toBPanneau {
  let q = uv.x * 4.;
  let pi = i32(floor(q));
  let pu = q - f32(pi);
  let d = min(pu, 1. - pu) * .50;              // mètres jusqu'à la bordure du panneau
  var p : toBPanneau;
  p.pu = pu;
  p.dEdge = d;
  p.rib = 1. - smoothstep(.0105, .0255, d);    // relevé du joint debout
  p.pied = 1. - smoothstep(.0125, .0620, d);   // évasement au pied du joint
  p.bombe = 4. * pu * (1. - pu);               // bombé du panneauté
  p.idx = wrapi(pi, 4);
  return p;
}

// k30 : couverture en zinc à joints debout, tuile 2,00 m, v croissant vers l'égout.
fn mZinc(uv : vec2f) -> Ground {
  let pn = toBzincPanneau(uv);

  // ondulation de pose et ressaut d'un panneau à l'autre
  let bend = vnoise(uv * vec2f(4., 3.), vec2i(4, 3), 19001u) - .5;
  let bend2 = vnoise(uv * vec2f(11., 8.), vec2i(11, 8), 19003u) - .5;
  let dz = (rnd(pn.idx, 0, 19005u) - .5) * .030;

  // ruissellement : traînées longues selon v, contrastées par bandes périodiques
  let s0 = vnoise(uv * vec2f(54., 2.), vec2i(54, 2), 19007u);
  let s1 = vnoise(uv * vec2f(108., 5.), vec2i(108, 5), 19009u);
  let s2 = matFbm(uv, 6, 3, 19011u);
  let band = vnoise(uv * vec2f(9., 1.), vec2i(9, 1), 19013u);
  let streakK = .28 + .72 * smoothstep(.20, .80, band);
  let streak = s0 * .54 + s1 * .28 + s2 * .18;
  let wash = smoothstep(.56, .84, streak) * streakK;                // zinc lessivé, plus clair
  let grime = (1. - smoothstep(.14, .44, streak)) * streakK;        // traînées sombres

  // carbonate blanc et fientes rares
  let cS = matVoro(uv, 32, 19015u);
  let plaq = smoothstep(.34, .74, matFbm(uv, 10, 2, 19017u));
  let carbo = step(.78, rnd(cS.id.x, cS.id.y, 19019u)) * (1. - smoothstep(.04, .20, cS.f1)) * (.30 + .70 * plaq);
  let cD = matVoro(uv, 11, 19021u);
  let drop = step(.955, rnd(cD.id.x, cD.id.y, 19023u)) * (1. - smoothstep(.012, .048, cD.f1));

  let grain = texelRnd(uv, 19025u);
  let micro = vnoise(uv * vec2f(168., 168.), vec2i(168, 168), 19027u) - .5;

  // albédo : patine gris-bleu, traînées, carbonate, fientes
  var col = mix(vec3f(.450, .495, .540), vec3f(.520, .560, .590), rnd(pn.idx, 1, 19029u));
  col = mix(col, vec3f(.398, .448, .505), .40 * rnd(pn.idx, 2, 19031u) * (1. - wash));
  col *= .968 + .060 * bend2 + .040 * (s2 - .5);
  col = mix(col, vec3f(.665, .685, .690), .60 * wash);
  col = mix(col, vec3f(.295, .330, .375), .46 * grime);
  col = mix(col, vec3f(.740, .750, .742), .68 * carbo);
  col = mix(col, vec3f(.790, .785, .752), .80 * drop);
  col *= .985 + .030 * grain + .020 * micro;

  // relief : joint net, bombé, ressauts de pose
  let crev = 1. - smoothstep(.009, .052, pn.dEdge);
  var h = .400 + .340 * pn.rib + .075 * pn.pied + .085 * pn.bombe
        + .030 * bend + .012 * bend2 + dz + .012 * (s2 - .5)
        - .010 * grime + .010 * carbo + .020 * drop
        + .004 * (grain - .5) + .003 * micro;

  var g : Ground;
  g.h = clamp(h, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.415 + .100 * grime + .150 * carbo + .070 * wash + .050 * (1. - pn.bombe) + .030 * bend2, .40, .70);
  g.ao = clamp(1. - .44 * crev - .10 * grime - .07 * (1. - pn.bombe) - .05 * drop, .42, 1.);
  return g;
}

// ---- k31 : partition ardoise (9 rangs × 6 ardoises, décalage d'une demi-ardoise) ----
struct toBArdoise { lx : f32, ly : f32, dJx : f32, col : i32, row : i32, };

fn toBardoiseCellule(uv : vec2f) -> toBArdoise {
  let qy = uv.y * 9.;                                  // pureau 22,2 cm
  let ry = i32(floor(qy));
  let row = wrapi(ry, 9);
  var c : toBArdoise;
  c.row = row;
  c.ly = qy - f32(ry);

  let off = .5 * f32(row % 2);                         // joints verticaux décalés
  let qx = (uv.x + off) * 6.;                          // largeur 33,3 cm
  let cx = i32(floor(qx));
  let bPrev = f32(cx - 1) + (rnd(wrapi(cx - 1, 6), row, 19101u) - .5) * .30;
  let bL = f32(cx) + (rnd(wrapi(cx, 6), row, 19101u) - .5) * .30;
  let bR = f32(cx + 1) + (rnd(wrapi(cx + 1, 6), row, 19101u) - .5) * .30;
  let bN = f32(cx + 2) + (rnd(wrapi(cx + 2, 6), row, 19101u) - .5) * .30;
  var ci = wrapi(cx, 6);
  var x0 = bL;
  var x1 = bR;
  if (qx < bL) { ci = wrapi(cx - 1, 6); x0 = bPrev; x1 = bL; }
  else if (qx >= bR) { ci = wrapi(cx + 1, 6); x0 = bR; x1 = bN; }
  c.col = ci;
  c.lx = clamp((qx - x0) / (x1 - x0), 0., 1.);
  c.dJx = min(c.lx, 1. - c.lx) * .333;                 // mètres au joint vertical
  return c;
}

// k31 : ardoises rectangulaires 22 × 32 cm, tuile 2,00 m.
fn mArdoise(uv : vec2f) -> Ground {
  let ac = toBardoiseCellule(uv);
  // bord bas ondulé (bord cassé), quasi constant dans le rang
  let yl = ac.ly + (vnoise(uv * vec2f(16., 3.), vec2i(16, 3), 19105u) - .5) * .13;

  let lip = smoothstep(.68, .985, yl);                 // bordExposed franc
  let under = 1. - smoothstep(.0, .14, yl);            // tête recouverte, à l'ombre
  let jointV = 1. - smoothstep(.004, .017, ac.dJx);    // fente latérale

  // clivage : stries fines parallèles au bord + brillance propre à l'ardoise
  let cliv = vnoise(uv * vec2f(7., 126.), vec2i(7, 126), 19107u);
  let cliv2 = vnoise(uv * vec2f(19., 44.), vec2i(19, 44), 19109u) - .5;
  let grain = texelRnd(uv, 19111u);
  let mottle = matFbm(uv, 9, 3, 19113u);
  let mossN = matFbm(uv, 22, 3, 19115u);
  let cN = matVoro(uv, 46, 19129u);
  let nick = step(.80, rnd(cN.id.x, cN.id.y, 19131u)) * (1. - smoothstep(.05, .16, cN.f1)) * lip;

  let hr = rnd(ac.col, ac.row, 19117u);
  let hs = rnd(ac.col, ac.row, 19119u);
  let hd = rnd(ac.col, ac.row, 19121u);
  let hb = rnd(ac.col, ac.row, 19123u);
  let ht = rnd(ac.col, ac.row, 19125u);
  let hz = rnd(ac.col, ac.row, 19127u);

  var col = mix(vec3f(.150, .160, .182), vec3f(.258, .274, .292), hr);
  col = mix(col, vec3f(.182, .214, .246), .42 * hb);   // variantes bleutées
  col = mix(col, vec3f(.236, .224, .204), .32 * ht);   // variantes brunes
  col *= .93 + .14 * mottle;
  col *= .955 + .085 * cliv;
  col *= .93 + .17 * hs;                               // brillance de clivage
  col = mix(col, col * 1.26 + vec3f(.012), lip * .50 * (.40 + .60 * hd));  // bord poli par la pluie
  col *= 1. - .32 * under;
  col *= 1. - .28 * jointV;
  col *= 1. - .16 * nick;
  let moss = smoothstep(.66, .86, mossN) * clamp(max(jointV, under * .75), 0., 1.);
  col = mix(col, vec3f(.212, .238, .168) * (.85 + .30 * cliv), moss);

  let twist = (hz - .5) * (ac.lx - .5) * .055;
  var h = .460 + .055 * yl + .030 * cliv2 + .200 * lip + twist
        - .170 * under - .120 * jointV - .090 * nick
        + .035 * (hr - .5) + .012 * (mottle - .5) + .010 * (grain - .5);

  var g : Ground;
  g.h = clamp(h, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(mix(.46 + .30 * hs, .86, moss) + .04 * (cliv - .5), .45, .84);
  g.ao = clamp(1. - .42 * jointV - .40 * under - .30 * moss - .10 * nick, .38, 1.);
  return g;
}

// ---- k32 : partition tuile mécanique (8 × 5 sur 2,00 m) ----
struct toBTuile { lx : f32, ly : f32, dJx : f32, col : i32, row : i32, };

fn toBtuileCellule(uv : vec2f) -> toBTuile {
  // nez ondulé : la ligne de rang se déforme, la partition reste continue
  let yJ = (vnoise(uv * vec2f(7., 3.), vec2i(7, 3), 19201u) - .5) * .10;
  let qy = uv.y * 5. + yJ;                             // pas 40 cm
  let r0 = i32(floor(qy));
  var c : toBTuile;
  c.row = wrapi(r0, 5);
  c.ly = qy - f32(r0);

  let qx = uv.x * 8.;                                  // largeur 25 cm
  let cx = i32(floor(qx));
  let bPrev = f32(cx - 1) + (rnd(wrapi(cx - 1, 8), c.row, 19203u) - .5) * .10;
  let bL = f32(cx) + (rnd(wrapi(cx, 8), c.row, 19203u) - .5) * .10;
  let bR = f32(cx + 1) + (rnd(wrapi(cx + 1, 8), c.row, 19203u) - .5) * .10;
  let bN = f32(cx + 2) + (rnd(wrapi(cx + 2, 8), c.row, 19203u) - .5) * .10;
  var ci = wrapi(cx, 8);
  var x0 = bL;
  var x1 = bR;
  if (qx < bL) { ci = wrapi(cx - 1, 8); x0 = bPrev; x1 = bL; }
  else if (qx >= bR) { ci = wrapi(cx + 1, 8); x0 = bR; x1 = bN; }
  c.col = ci;
  c.lx = clamp((qx - x0) / (x1 - x0), 0., 1.);
  c.dJx = min(c.lx, 1. - c.lx) * .25;                  // mètres au joint latéral
  return c;
}

// k32 : tuiles mécaniques à emboîtement (Tuiles de Marseille), tuile 2,00 m.
fn mTuilesPlates(uv : vec2f) -> Ground {
  let tc = toBtuileCellule(uv);
  let lx = tc.lx;
  let ly = tc.ly;

  // deux côtes longitudinales, creux central, emboîtement latéral
  let cote1 = 1. - smoothstep(.020, .115, abs(lx - .30));
  let cote2 = 1. - smoothstep(.020, .105, abs(lx - .72));
  let creux = 1. - smoothstep(.0, .20, abs(lx - .51));
  let emboyt = 1. - smoothstep(.003, .019, tc.dJx);

  // nez arrondi à l'aval et ombre portée sur la tête de la rangée suivante
  let crown = smoothstep(.78, .995, ly);
  let sousNez = 1. - smoothstep(.0, .17, ly);

  let hr = rnd(tc.col, tc.row, 19211u);
  let hv = rnd(tc.col, tc.row, 19213u);
  let hs = rnd(tc.col, tc.row, 19215u);
  let hd = rnd(tc.col, tc.row, 19217u);

  var col = mix(vec3f(.520, .285, .175), vec3f(.638, .372, .222), hr);
  col = mix(col, vec3f(.428, .218, .138), smoothstep(.70, .95, hv));   // tuiles plus cuites
  col = mix(col, vec3f(.662, .432, .258), 1. - smoothstep(.02, .22, hv)); // ocres claires
  col *= .93 + .14 * matFbm(uv, 14, 3, 19219u);

  // lichens blancs et orangés sur les faces dégagées
  let cL = matVoro(uv, 26, 19221u);
  let lPatch = smoothstep(.42, .78, matFbm(uv, 8, 3, 19223u));
  let lich = step(.70, rnd(cL.id.x, cL.id.y, 19225u)) * (1. - smoothstep(.05, .19, cL.f1)) * lPatch;
  let lBlanc = step(.50, rnd(cL.id.x, cL.id.y, 19227u));
  col = mix(col, mix(vec3f(.642, .640, .588), vec3f(.618, .398, .202), lBlanc), .70 * lich);

  // salissures reportées vers l'égout
  let bandD = vnoise(uv * vec2f(6., 1.), vec2i(6, 1), 19229u);
  let dirt = clamp(.55 * smoothstep(.42, .96, ly) * (.35 + .65 * bandD)
                 + .20 * (1. - smoothstep(.35, .72, bandD)), 0., 1.);
  col = mix(col, vec3f(.298, .228, .178), .44 * dirt);
  col *= 1. - .26 * sousNez - .20 * emboyt - .10 * creux;
  col *= .94 + .12 * hs;

  let grain = texelRnd(uv, 19231u);
  let sable = vnoise(uv * vec2f(140., 140.), vec2i(140, 140), 19233u) - .5;

  var h = .440 + .200 * crown + .155 * cote1 + .145 * cote2 + .030 * (4. * lx * (1. - lx))
        + .022 * (hr - .5) + .014 * (hs - .5)
        - .150 * sousNez - .085 * emboyt - .045 * creux
        + .012 * sable + .006 * (grain - .5);

  var g : Ground;
  g.h = clamp(h, 0., 1.);
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.rough = clamp(.725 + .100 * dirt + .120 * lich - .035 * hr + .030 * (grain - .5), .70, .90);
  g.ao = clamp(1. - .34 * sousNez - .22 * emboyt - .16 * creux - .10 * dirt - .08 * lich, .42, 1.);
  return g;
}
