// FERRO — post-traitement HDR linéaire en WGSL natif, source canonique depuis 0.3.39 (LOT 0.3 de FERRO 0.4).
// tools/webgpu-shaders.py la valide par Naga et l'embarque avec son manifeste dans src/ferro/webgpu-shaders.js.
//
// La scène WebGPU est rendue en radiance linéaire (rg11b10ufloat ou rgba16float) : aucun programme de la scène
// n'applique de courbe d'affichage. Ce programme fait, dans l'ordre et une seule fois par pixel affiché :
//   uPass 0 — préfiltre du halo : scène pleine résolution vers 1/4, exposition, seuil doux, moyenne de Karis ;
//             l'alpha porte l'occupation des tuiles de reflet (SSR), comme en 0.3.38 ;
//   uPass 1 — réduction Dual-Kawase (5 lectures) : 1/4 → 1/8 → 1/16 → 1/32 ;
//   uPass 2 — élargissement Dual-Kawase (tente de 8 lectures), ajouté au niveau supérieur par mélange additif ;
//   uPass 3 — composition vers le canvas : scène exposée + halo + reflets, tonemap (courbe historique FERRO, AgX
//             ou ACES), encodage d'affichage, vignettage, blessure, onde, luminosité et tramage.
// Les échantillons utilisent un niveau de mip explicite : aucune dérivée, aucune contrainte d'uniformité.

struct PostUniforms {
  stage : vec4f,       // @uniform uPass float
  texel : vec4f,       // @uniform uTexel vec2
  bloomTexel : vec4f,  // @uniform uBloomTexel vec2
  knee : vec4f,        // @uniform uBloomKnee vec2
  bloom : vec4f,       // @uniform uBloomStrength float
  exposure : vec4f,    // @uniform uExposure float
  tonemap : vec4f,     // @uniform uTonemap float
  reflections : vec4f, // @uniform uReflections float
  vignette : vec4f,    // @uniform uVignette float
  effects : vec4f,     // @uniform uScreenEffects vec4
  resolution : vec4f,  // @uniform uResolution vec2
};
@group(0) @binding(0) var<uniform> u : PostUniforms;
@group(0) @binding(1) var uScene_texture : texture_2d<f32>; // @texture 2d float filtering target
@group(0) @binding(2) var uScene_sampler : sampler;
@group(0) @binding(3) var uBloom_texture : texture_2d<f32>; // @texture 2d float filtering target
@group(0) @binding(4) var uBloom_sampler : sampler;
@group(0) @binding(5) var uReflection_texture : texture_2d<f32>; // @texture 2d float filtering target
@group(0) @binding(6) var uReflection_sampler : sampler;

struct Varyings {
  @builtin(position) position : vec4f,
  @location(0) uv : vec2f,
};

// Triangle plein écran ; uv suit l'origine en haut à gauche des textures WebGPU.
@vertex fn vs(@builtin(vertex_index) i : u32) -> Varyings {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var out : Varyings;
  out.position = vec4f(p * 2. - 1., 0., 1.);
  out.uv = vec2f(p.x, 1. - p.y);
  return out;
}

// Borne de la radiance qui entre dans le halo : un pixel isolé très chaud ne fait pas clignoter tout l'écran.
const BLOOM_CLAMP : f32 = 64.;

fn scene(uv : vec2f) -> vec4f { return textureSampleLevel(uScene_texture, uScene_sampler, uv, 0.); }
fn bloomTap(uv : vec2f) -> vec3f { return textureSampleLevel(uBloom_texture, uBloom_sampler, uv, 0.).rgb; }
fn luma(c : vec3f) -> f32 { return dot(c, vec3f(.2126, .7152, .0722)); }

// Seuil doux sur la composante maximale, en radiance exposée. Les seuils historiques (0,56 et 0,86 en valeurs
// affichées) sont convertis en linéaire par le moteur avec l'inverse exact de la courbe historique.
fn bright(uv : vec2f) -> vec4f {
  let s = scene(uv);
  let c = min(s.rgb * u.exposure.x, vec3f(BLOOM_CLAMP));
  return vec4f(c * smoothstep(u.knee.x, u.knee.y, max(max(c.r, c.g), c.b)), s.a);
}

fn prefilter(uv : vec2f) -> vec4f {
  // Quatre lectures bilinéaires couvrent exactement les 4×4 pixels d'un texel au quart de résolution.
  let t = u.texel.xy;
  let a = bright(uv + t * vec2f(-1., -1.));
  let b = bright(uv + t * vec2f(1., -1.));
  let c = bright(uv + t * vec2f(-1., 1.));
  let d = bright(uv + t * vec2f(1., 1.));
  // Moyenne de Karis : chaque lecture pèse 1/(1+luminance), ce qui éteint les lucioles.
  let wa = 1. / (1. + luma(a.rgb));
  let wb = 1. / (1. + luma(b.rgb));
  let wc = 1. / (1. + luma(c.rgb));
  let wd = 1. / (1. + luma(d.rgb));
  let color = (a.rgb * wa + b.rgb * wb + c.rgb * wc + d.rgb * wd) / (wa + wb + wc + wd);
  // Comme en 0.3.38 : une surface réfléchissante à peine visible garde sa tuile de reflet.
  let occupied = step(.001, max(max(a.a, b.a), max(c.a, d.a)));
  return vec4f(color, occupied);
}

fn kawaseDown(uv : vec2f) -> vec4f {
  // Un texel de la source vaut un demi-texel de la destination.
  let h = u.texel.xy;
  var sum = bloomTap(uv) * 4.;
  sum += bloomTap(uv - h);
  sum += bloomTap(uv + h);
  sum += bloomTap(uv + vec2f(h.x, -h.y));
  sum += bloomTap(uv - vec2f(h.x, -h.y));
  return vec4f(sum * .125, 1.);
}

fn kawaseUp(uv : vec2f, texel : vec2f) -> vec3f {
  let h = texel * .5;
  var sum = bloomTap(uv + vec2f(-h.x * 2., 0.));
  sum += bloomTap(uv + vec2f(-h.x, h.y)) * 2.;
  sum += bloomTap(uv + vec2f(0., h.y * 2.));
  sum += bloomTap(uv + vec2f(h.x, h.y)) * 2.;
  sum += bloomTap(uv + vec2f(h.x * 2., 0.));
  sum += bloomTap(uv + vec2f(h.x, -h.y)) * 2.;
  sum += bloomTap(uv + vec2f(0., -h.y * 2.));
  sum += bloomTap(uv + vec2f(-h.x, -h.y)) * 2.;
  return sum / 12.;
}

// Courbe historique de FERRO (Reinhard décalé puis gamma 1/2,2) : celle que chaque nuanceur appliquait jusqu'en
// 0.3.38. Avec une exposition de 1, elle redonne les valeurs affichées de la 0.3.38.
fn tonemapFerro(c : vec3f) -> vec3f {
  return pow(max(c / (c + vec3f(.76)), vec3f(0.)), vec3f(.4545));
}

// AgX minimal (Benjamin Wrensch, d'après Troy Sobotka) : matrice d'entrée, encodage logarithmique sur 16,5 IL,
// sigmoïde polynomiale, matrice de sortie. La sortie est déjà encodée pour un affichage gamma 2,2 : elle va telle
// quelle dans le canvas, comme la courbe historique.
const AGX_IN = mat3x3f(
  vec3f(.842479062253094, .0423282422610123, .0423756549057051),
  vec3f(.0784335999999992, .878468636469772, .0784336),
  vec3f(.0792237451477643, .0791661274605434, .879142973793104));
const AGX_OUT = mat3x3f(
  vec3f(1.19687900512017, -.0528968517574562, -.0529716355144438),
  vec3f(-.0980208811401368, 1.15190312990417, -.0980434501171241),
  vec3f(-.0990297440797205, -.0989611768448433, 1.15107367264116));
const AGX_MIN_EV : f32 = -12.47393;
const AGX_MAX_EV : f32 = 4.026069;

fn tonemapAgx(c : vec3f) -> vec3f {
  var v = AGX_IN * max(c, vec3f(0.));
  v = clamp(log2(max(v, vec3f(1e-10))), vec3f(AGX_MIN_EV), vec3f(AGX_MAX_EV));
  v = (v - AGX_MIN_EV) / (AGX_MAX_EV - AGX_MIN_EV);
  let v2 = v * v;
  let v4 = v2 * v2;
  v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + .4298 * v2 + .1191 * v - .00232;
  return clamp(AGX_OUT * v, vec3f(0.), vec3f(1.));
}

// ACES ajusté par Stephen Hill (RRT + ODT sRGB 100 nits) ; sortie linéaire encodée en gamma 1/2,2.
const ACES_IN = mat3x3f(
  vec3f(.59719, .07600, .02840),
  vec3f(.35458, .90834, .13383),
  vec3f(.04823, .01566, .83777));
const ACES_OUT = mat3x3f(
  vec3f(1.60475, -.10208, -.00327),
  vec3f(-.53108, 1.10813, -.07276),
  vec3f(-.07367, -.00605, 1.07602));

fn tonemapAces(c : vec3f) -> vec3f {
  let v = ACES_IN * max(c, vec3f(0.));
  let a = v * (v + .0245786) - .000090537;
  let b = v * (.983729 * v + .4329510) + .238081;
  let mapped = clamp(ACES_OUT * (a / b), vec3f(0.), vec3f(1.));
  return pow(mapped, vec3f(1. / 2.2));
}

fn tonemap(c : vec3f) -> vec3f {
  if (u.tonemap.x > 1.5) { return tonemapAces(c); }
  if (u.tonemap.x > .5) { return tonemapAgx(c); }
  return tonemapFerro(c);
}

fn hash(p : vec2f) -> f32 {
  var p3 = fract(vec3f(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

fn composite(v : Varyings) -> vec4f {
  let s = scene(v.uv);
  var c = s.rgb * u.exposure.x;
  if (u.bloom.x > 0.) { c += kawaseUp(v.uv, u.bloomTexel.xy) * u.bloom.x; }
  if (u.reflections.x > .5) {
    // Reflets d'écran prémultipliés au demi de résolution, même règle qu'en 0.3.38, en radiance exposée.
    let r = textureSampleLevel(uReflection_texture, uReflection_sampler, v.uv, 0.);
    c = mix(c, r.rgb / max(r.a, 1e-5) * u.exposure.x, min(.7, r.a) * step(.025, s.a));
  }
  var d = tonemap(c);
  // Effets d'écran de 0.3.38, appliqués une fois à l'image entière au lieu de chaque nuanceur de la scène.
  let screen = v.position.xy / max(u.resolution.xy, vec2f(1.));
  let vignette = pow(max(0., 16. * screen.x * screen.y * (1. - screen.x) * (1. - screen.y)), .13);
  d *= mix(u.vignette.x, 1., vignette);
  let hurt = u.effects.x * (1. - vignette * .65);
  d = mix(d, vec3f(.64, .035, .015), clamp(hurt * .68, 0., .6));
  let waveRadius = (1. - clamp(u.effects.y, 0., 1.)) * .8;
  let aspect = u.resolution.x / max(u.resolution.y, 1.);
  let wave = exp(-abs(length((screen - .5) * vec2f(aspect, 1.)) - waveRadius) * 85.) * u.effects.y;
  d += vec3f(.03, .27, .23) * wave;
  d *= u.effects.z;
  // Tramage triangulaire de ±1 pas de 8 bits : casse les bandes des dégradés sans bruit visible.
  if (u.effects.w > 0.) {
    let n = hash(v.position.xy) + hash(v.position.xy + vec2f(17.31, 41.17)) - 1.;
    d += vec3f(n * u.effects.w / 255.);
  }
  return vec4f(d, 1.);
}

@fragment fn fs(v : Varyings) -> @location(0) vec4f {
  if (u.stage.x < .5) { return prefilter(v.uv); }
  if (u.stage.x < 1.5) { return kawaseDown(v.uv); }
  if (u.stage.x < 2.5) { return vec4f(kawaseUp(v.uv, u.texel.xy), 0.); }
  return composite(v);
}
