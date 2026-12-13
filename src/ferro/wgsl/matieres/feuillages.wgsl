// Catalogue de matières FERRO : famille « feuillages » (voir catalogue.wgsl).
// Périodicité stricte de période 1. Aucune trigonométrie dans les boucles 3 × 3 : voronoi d'abord, géométrie fine ensuite.

struct FeLeaf {
  mask : f32,
  uAcross : f32,
  t : f32,
  wRef : f32,
  lx : f32,
  id : u32,
};

// Une strate de feuilles ovales-lancéolées à pointe marquée à partir d'un seul Voronoï (zéro trig dans la boucle 3 × 3).
fn feLeafVoro(uv : vec2f, n : i32, seed : u32) -> FeLeaf {
  let c = matVoro(uv, n, seed);
  let h0 = pcg(u32(c.id.x) ^ pcg(u32(c.id.y) ^ seed));
  let ang = rnd(c.id.x, c.id.y, seed + 1u) * TAU;
  let cs = vec2f(cos(ang), sin(ang));
  // Léger décentrage vers la base pour déployer la pointe de la feuille dans la cellule.
  let p = c.offset + cs * .06;
  let ly = dot(p, cs);
  let lxRaw = dot(p, vec2f(-cs.y, cs.x));
  let len = .42 + .16 * rnd(c.id.x, c.id.y, seed + 2u);
  let t = (ly / len + 1.) * .5;
  if (t <= 0. || t >= 1.) {
    return FeLeaf(0., 1., 0., .1, 0., h0);
  }
  let bend = (rnd(c.id.x, c.id.y, seed + 3u) - .5) * .15;
  let lx = lxRaw - bend * (4. * t * (1. - t) - .5) * len;
  let wid = len * (.46 + .16 * rnd(c.id.x, c.id.y, seed + 4u));
  // Silhouette ovale-lancéolée : base arrondie, plus grande largeur au tiers inférieur, pointe aiguë en t = 1.
  let prof = 2.60 * sqrt(t) * (1. - t) * (1. - .18 * t);
  let hw = max(wid * prof, .003);
  let edgeGuard = smoothstep(.0, .035, c.f2 - c.f1);
  let m = (1. - smoothstep(hw - .022, hw + .018, abs(lx))) * edgeGuard;
  return FeLeaf(m, clamp(abs(lx) / hw, 0., 1.), t, wid, lx, h0);
}

// k2 : feuillage de feuillus vu de près, tuile 0,70 m. 4 strates croisées (4 voronoi), 10-20 % d'interstices sombres.
fn mFeuilles(uv : vec2f) -> Ground {
  var win = FeLeaf(0., 1., 0., .1, 0., 0u);
  var stratum = 0;
  var shadow = 0.;
  let nLim = 4 + matZ(uv);
  for (var s = 0; s < nLim; s++) {
    let n = 9 - s;
    let off = vec2f(f32(s) * .41 + .13, f32(s) * .29 + .47) * select(1., 0., s == 3);
    let l = feLeafVoro(uv + off, n, 2001u + u32(s) * 20u);
    if (s == 0 && l.mask > .05) {
      win = l;
      stratum = 1;
    } else if (s > 0) {
      if (l.mask > .35) {
        win = l;
        stratum = s + 1;
        shadow *= .28;
      } else if (l.mask > .02 && stratum > 0) {
        shadow = max(shadow, l.mask * (1. + .1 * f32(s)));
      }
    }
  }

  let fine = vnoise(uv * 256., vec2i(256, 256), 2081u);
  let canopyBg = matFbm(uv, 8, 2, 2083u);

  if (stratum == 0) {
    // Interstices très sombres au fond du houppier (10 à 20 % de la surface, ao 0,20 à 0,35).
    var g : Ground;
    g.col = mix(vec3f(.04, .06, .025), vec3f(.09, .13, .05), canopyBg) * (.85 + .3 * fine);
    g.h = .02 + .04 * canopyBg;
    g.rough = .73;
    g.ao = .21 + .13 * canopyBg;
    return g;
  }

  // Nervure centrale, 4 à 6 nervures latérales arquées et bombé de la feuille gagnante.
  let midWidth = win.wRef * mix(.068, .020, win.t);
  let midrib = exp(-abs(win.lx) / max(midWidth, .002)) * (1. - .35 * win.t * win.t);

  let nLat = 5. + f32(win.id & 1u);
  let latPhase = fract(nLat * (win.t - .34 * win.uAcross - .14 * win.uAcross * win.uAcross) + f32((win.id >> 3u) & 3u) * .25);
  let latLine = 1. - smoothstep(.0, .14, min(latPhase, 1. - latPhase));
  let latVein = latLine * (1. - smoothstep(.72, .97, win.uAcross)) * smoothstep(.06, .18, win.t) * (1. - .5 * midrib);

  let dome = sqrt(max(0., 1. - win.uAcross * win.uAcross)) * sin(3.14159265 * sqrt(win.t));
  let fold = .13 * (1. - win.uAcross);

  let rA = f32((win.id >> 8u) & 255u) * (1. / 255.);
  let rB = f32((win.id >> 16u) & 255u) * (1. / 255.);
  var leafCol = mix(vec3f(.25, .38, .13), vec3f(.38, .50, .19), rA);
  leafCol = mix(leafCol, vec3f(.45, .49, .18), smoothstep(.74, .96, rB) * .70);
  leafCol = mix(leafCol, vec3f(.33, .44, .23), (1. - smoothstep(.04, .24, rB)) * .65);

  let cellTex = vnoise(uv * 160., vec2i(160, 160), 2085u);
  leafCol *= .92 + .16 * dome + .08 * (cellTex - .5) + .05 * (fine - .5);

  let veinStrength = clamp(midrib * .9 + latVein * .52, 0., 1.);
  leafCol = mix(leafCol, leafCol * 1.24 + vec3f(.07, .08, .02), veinStrength * .75);

  let layerShade = .62 + .13 * f32(stratum);
  leafCol *= layerShade * (1. - .32 * clamp(shadow, 0., 1.));

  let edgeFade = smoothstep(.0, .42, win.mask);
  let layerBase = .12 + .15 * f32(stratum);
  var g : Ground;
  g.h = clamp((layerBase + .18 * dome + .05 * fold + .06 * midrib + .035 * latVein + .03 * (fine - .5)) * edgeFade, 0., 1.);
  g.col = clamp(mix(vec3f(.05, .08, .03), leafCol, edgeFade), vec3f(0.), vec3f(1.));
  g.rough = clamp(mix(.56, .71, rA) + .06 * veinStrength - .04 * dome + .03 * (fine - .5), .55, .75);
  g.ao = clamp(mix(.35, 1., (layerShade - .5) * 1.8) * (.80 + .20 * dome) * (1. - .35 * clamp(shadow, 0., 1.)) * mix(.45, 1., edgeFade), .20, 1.);
  return g;
}

struct FeTuft {
  mask : f32,
  profile : f32,
  along : f32,
  hue : f32,
  twig : f32,
};

// Touffe d'aiguilles en pinceau rayonnant depuis un point de rameau dans une cellule de Voronoï (zéro trig en boucle).
fn feTuftVoro(uv : vec2f, n : i32, seed : u32) -> FeTuft {
  let c = matVoro(uv, n, seed);
  var out = FeTuft(0., 0., 0., .5, 0.);
  let mainAng = rnd(c.id.x, c.id.y, seed + 1u) * TAU;
  let dir = vec2f(cos(mainAng), sin(mainAng));
  // Le point d'attache du rameau est reculé dans la cellule pour laisser les aiguilles rayonner sur 6 à 10 cm.
  let d = c.offset + dir * .30;
  let r = length(d);
  let edgeFade = smoothstep(.0, .055, c.f2 - c.f1);
  if (edgeFade <= .005) { return out; }

  // Court rameau brun derrière la base du pinceau.
  if (rnd(c.id.x, c.id.y, seed + 2u) > .50) {
    let tAlong = -dot(d, dir);
    let tAcross = abs(dot(d, vec2f(-dir.y, dir.x)));
    let twW = .0095 * f32(n);
    let twLen = .28;
    if (tAlong > -.03 && tAlong < twLen && tAcross < twW * 1.35) {
      out.twig = (1. - smoothstep(twW * .6, twW * 1.15, tAcross)) * (1. - smoothstep(twLen * .7, twLen, tAlong)) * edgeFade;
      out.profile = sqrt(max(0., 1. - (tAcross * tAcross) / max(twW * twW, 1e-6)));
    }
  }

  let cDot = dot(d, dir);
  let sDot = dot(d, vec2f(-dir.y, dir.x));
  let relAng = atan2(sDot, cDot);
  let fanSpan = 1.05 + .45 * rnd(c.id.x, c.id.y, seed + 3u);
  if (abs(relAng) > fanSpan || r > .88) { return out; }

  let halfThick = .0019 * f32(n);
  let bend = (rnd(c.id.x, c.id.y, seed + 4u) - .5) * .30;
  let curved = relAng + bend * r;
  let density = 16.;
  let s = i32(floor(curved * density));
  let sh = pcg(u32(s + 128) ^ pcg(u32(c.id.x * 31 + c.id.y) ^ seed));
  let sRnd1 = f32(sh & 1023u) * (1. / 1023.);
  let sRnd2 = f32((sh >> 10u) & 1023u) * (1. / 1023.);
  let sRnd3 = f32((sh >> 20u) & 1023u) * (1. / 1023.);
  let rayAng = (f32(s) + .5 + .24 * (sRnd1 - .5)) / density;
  let nLen = min(.84, (.108 + .072 * sRnd2) * f32(n));
  if (r <= nLen) {
    let perp = r * abs(curved - rayAng);
    let tipTaper = (1. - smoothstep(nLen - .09, nLen, r)) * edgeFade;
    let hw = halfThick * mix(1., .45, smoothstep(nLen * .75, nLen, r));
    let nm = (1. - smoothstep(hw * .45, hw * 1.35, perp)) * tipTaper;
    out.mask = nm;
    out.profile = clamp(1. - perp / max(hw * 1.2, 1e-4), 0., 1.);
    out.along = clamp(r / max(nLen, .01), 0., 1.);
    out.hue = fract(sRnd3 * .65 + .35 * rnd(c.id.x, c.id.y, seed + 5u));
  }
  return out;
}

// k3 : aiguilles de pin d'Alep, tuile 0,55 m. 4 strates croisées de touffes rayonnantes (4 voronoi), rameaux bruns.
fn mAiguilles(uv : vec2f) -> Ground {
  let bgC = matVoro(uv + vec2f(.17, .53), 24, 2101u);
  let bgA = rnd(bgC.id.x, bgC.id.y, 2102u) * TAU;
  let bgD = vec2f(cos(bgA), sin(bgA));
  let bgAlong = dot(bgC.offset, bgD);
  let bgAcross = dot(bgC.offset, vec2f(-bgD.y, bgD.x));
  let bgLen = .55 + .35 * rnd(bgC.id.x, bgC.id.y, 2103u);
  let bgX = (1. - smoothstep(.05, .16, abs(bgAcross))) * (1. - smoothstep(bgLen * .6, bgLen, abs(bgAlong))) * (.55 + .45 * (1. - abs(bgAlong) / bgLen));

  let fine = vnoise(uv * 256., vec2i(256, 256), 2181u);
  let twigScale = vnoise(uv * 128., vec2i(128, 128), 2183u);

  var col = mix(vec3f(.035, .055, .025), vec3f(.12, .20, .085), smoothstep(.05, .55, bgX)) * (.85 + .3 * fine);
  var h = .04 + .12 * bgX;
  var rough = .72;
  var ao = .22 + .16 * bgX;

  let nLim = 4 + matZ(uv);
  for (var layer = 0; layer < nLim; layer++) {
    let n = select(7 - layer, 5, layer == 3);
    let off = vec2f(f32(layer) * .33 + .19, f32(layer) * .39 + .13) * select(1., 0., layer == 3);
    let t = feTuftVoro(uv + off, n, 2121u + u32(layer) * 20u);
    let shade = .58 + .14 * f32(layer);
    let hBase = .18 + .18 * f32(layer);

    if (t.twig > .05) {
      let twigCol = mix(vec3f(.30, .21, .14), vec3f(.45, .33, .23), twigScale) * shade;
      col = mix(col, twigCol * (.75 + .35 * t.profile), t.twig);
      h = mix(h, hBase + .12 * t.profile, t.twig);
      rough = mix(rough, .84, t.twig);
      ao = mix(ao, .42 + .38 * shade, t.twig);
    }

    if (t.mask > .04) {
      let cYellowG = vec3f(.37, .48, .16);
      let cMidG    = vec3f(.26, .40, .18);
      let cBlueG   = vec3f(.19, .36, .24);
      var nCol = mix(cBlueG, cMidG, smoothstep(.0, .55, t.hue));
      nCol = mix(nCol, cYellowG, smoothstep(.50, 1., t.hue));
      nCol = mix(vec3f(.34, .27, .18), nCol * (.88 + .25 * t.along), smoothstep(.0, .12, t.along));
      nCol *= shade * (.80 + .34 * t.profile) * (.93 + .14 * fine);

      let w = smoothstep(.02, .72, t.mask);
      col = mix(col, nCol, w);
      h = mix(h, hBase + .16 * t.profile + .05 * t.along, w);
      rough = mix(rough, mix(.60, .74, 1. - t.profile * .5), w);
      ao = mix(ao, clamp(.38 + .15 * f32(layer) + .22 * t.profile, .24, 1.), w);
    }
  }

  var g : Ground;
  g.col = clamp(col, vec3f(0.), vec3f(1.));
  g.h = clamp(h + .02 * (fine - .5), 0., 1.);
  g.rough = clamp(rough + .02 * (fine - .5), .60, .75);
  g.ao = clamp(ao, .22, 1.);
  return g;
}
