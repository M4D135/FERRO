// FERRO 0.3.87 — sols meubles. Les trois recettes partagent le même relief
// métrique que les six sols historiques, leurs mipmaps et leur filtrage.

// Humus. Deux générations de feuilles et fragments de rachis, jetés dans
// toutes les directions. Le voisinage torique conserve les limbes entiers
// même à cheval sur le bord de l'image. Le même profil donne pli et pigment.
fn litterLayer(uv : vec2f, n : i32, seed : u32, base : Ground, wear : f32) -> Ground {
  let p = uv * f32(n);
  let home = vec2i(floor(p));
  var g = base;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let cell = home + vec2i(x, y);
      let i = wrapi(cell.x, n);
      let j = wrapi(cell.y, n);
      let r = rnd(i, j, seed);
      let f = rnd(i, j, seed + 1u);
      let d = p - vec2f(cell) - vec2f(r, f);
      if (dot(d,d) > .53) { continue; }
      let kind = rnd(i, j, seed + 2u);
      let a = TAU * rnd(i, j, seed + 3u);
      let u = vec2f(cos(a), sin(a));
      let l = .23 + .41 * rnd(i, j, seed + 4u);
      let t = dot(d, u) / l;
      if (abs(t) > 1.12) { continue; }
      let curve = (r - .5) * .32 * (1.-t*t);
      let across = dot(d, vec2f(-u.y, u.x)) / l - curve;
      let v = abs(across);
      let mid = 1. - smoothstep(.003,.060,v);
      let rachis = kind < .28;
      let breadth = select(.156 + .31*f, .018 + .029*f, rachis);
      let profile = select(max(0.,1. - t*t)*(1. - .31*t), 1. - .3*t, rachis);
      let ribs = abs(fract(4.5*t - 3.9*v + .23*t*t + 1.12*wear + .18*sign(across)) - .5);
      let vein = 1. - smoothstep(.0,.17,ribs);
      let split = smoothstep(.07,.22,v) * smoothstep(.49,.70,wear) * .09;
      let edge = breadth * profile - v + .067 * (wear - .5) - split;
      let shape = min(edge + .026*mid, 1.-abs(t));
      let leaf = smoothstep(-.032,.024,shape);
      let rim = smoothstep(-.163,.015,shape) - leaf;
      let dry = rnd(i, j, seed + 5u);
      let lift = mid*.068 + vein*.021 + .073*max(0.,edge) + .11*across;
      var c = mix(vec3f(.246,.149,.085),vec3f(.671,.402,.138),dry);
      if (kind > .80) { c = mix(vec3f(.255,.29,.097),vec3f(.437,.373,.164),dry); }
      if (rachis) { c = vec3f(.329,.204,.123) * (.79 + .54*dry); }
      c *= .72 + .33*wear + .23*mid + .093*vein + .13*across - .26*split;
      g.col = mix(g.col * (1. - .21*rim),c,leaf);
      g.ao = mix(g.ao * (1. - .41*rim),.94,leaf);
      g.rough = mix(g.rough,.69 + .22*dry,leaf);
      g.h += leaf * (.096 + lift) - .036 * rim;
    }
  }
  return g;
}

fn mLeafLitter(uv : vec2f) -> Ground {
  let grain = texelRnd(uv, 9700u);
  let fold = fbm(uv,5,5,9701u);
  let mound = fbm(uv + vec2f(fold)*.06,22,4,9702u);
  let fibre = fbm(uv,71,3,9703u);
  let chips = fbm(uv,108,2,9704u);
  let shade = smoothstep(.31,.67,fold*.54 + mound*.46);
  var g : Ground;
  g.col = mix(vec3f(.19,.132,.093),vec3f(.435,.31,.173),shade) * (.58+.49*fibre+.37*grain);
  g.h = .10 + .19*fold + .28*mound + .14*fibre + .056*grain;
  g.rough = .90 - .17*fold + .04*grain;
  g.ao = .61 + .34*smoothstep(.24,.56,g.h);
  let first = litterLayer(uv,31,9711u,g,chips);
  return litterLayer(uv,13,9721u,first,fibre);
}

// Terre battue. Les fentes restent courtes dans les mottes sèches. Pas
// de réseau de cellules jointives et pas de gravier dans cette matière.
fn mOchreClay(uv : vec2f) -> Ground {
  let cloud = fbm(uv,3,5,9731u);
  let clod = fbm(uv + vec2f(cloud*.077),14,5,9732u);
  let fine = fbm(uv,77,3,9733u);
  let dust = texelRnd(uv,9734u);
  let ridge = fbm(uv + vec2f(.021*clod),9,4,9735u);
  let cracks = (1.-smoothstep(.0,.026,abs(ridge-.52))) * smoothstep(.56,.73,cloud);
  let pore = smoothstep(.65,.88,fine*.54+dust*.46);
  let red = smoothstep(.28,.64,cloud*.68 + clod*.32);
  var g : Ground;
  g.col = mix(vec3f(.357,.272,.18),vec3f(.584,.432,.271),red);
  g.col *= (.66+.25*clod+.24*fine+.21*dust) * (1.-.39*cracks-.38*pore);
  g.h = .15 + .22*cloud + .30*clod + .13*fine + .049*dust - .139*cracks - .067*pore;
  g.rough = .81 + .16*fine;
  g.ao = .85 + .15*clod - .28*cracks - .24*pore;
  return g;
}

// Sable bioclastique. Le grain calcaire clair retient des éclats de nacre
// et des débris ferrugineux. Rides érodées aux crêtes dissymétriques.
fn mCoralSand(uv : vec2f) -> Ground {
  let wash = fbm(uv,3,5,9740u);
  let drift = fbm(uv,6,3,9741u);
  let ridges = dot(uv,vec2f(4.,11.)) + 1.3*wash + .63*drift;
  let crest = fract(ridges);
  let ripple = smoothstep(0.,1.,min(crest/.69,(1.-crest)/.31))*smoothstep(.4,.63,wash);
  let fine = fbm(uv,96,3,9742u);
  let grain = texelRnd(uv,9743u);
  let fragments = voronoi(uv,54,9744u);
  let tint = rnd(fragments.id.x,fragments.id.y,9745u);
  let shard = (1.-smoothstep(.026,.193,fragments.f1+.047*(fine-.5))) * step(.67,tint);
  let oxide = smoothstep(.91,.995,grain);
  var g : Ground;
  g.col = mix(vec3f(.753,.624,.482),vec3f(.934,.856,.701),wash*.67+drift*.33);
  g.col *= .81 + .17*fine + .12*grain + .067*ripple - .24*oxide;
  g.col = mix(g.col,mix(vec3f(.62,.39,.255),vec3f(.998,.985,.961),smoothstep(.69,.85,tint)),shard);
  g.h = .17 + .14*wash + .24*ripple + .12*fine + .064*grain + .14*shard;
  g.ao = .83 + .12*wash + .049*grain;
  g.rough = .94 - .26*shard - .08*grain;
  return g;
}
