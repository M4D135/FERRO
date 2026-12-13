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
