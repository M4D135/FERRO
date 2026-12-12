// FERRO — anticrénelage temporel (TAA) en WGSL natif, depuis 0.3.60. Opt-in : fx.taa === true, WebGPU seulement.
// tools/webgpu-shaders.py la valide par Naga et l'embarque avec son manifeste dans src/ferro/webgpu-shaders.js.
//
// La scène opaque est rendue avec une gigue sous-pixel (Halton 2,3 sur 8 images). Ce programme mélange l'image
// courante avec l'historique reprojeté par la caméra : profondeur la plus proche du voisinage 3×3, centre du pixel,
// matrice uReproject = vpPrécédente × inverse(vpCourante), toutes deux sans gigue. L'historique est lu en
// Catmull-Rom (5 lectures bilinéaires) puis écrêté sur la variance du voisinage courant en YCoCg, ce qui borne
// les traînées des objets mobiles ; la boîte contient toujours le pixel courant, sans quoi un objet de deux pixels
// (voiture au loin) pâlirait vers la couleur de son voisinage. L'historique n'est repris que si la profondeur de
// l'image précédente, à l'endroit reprojeté, est celle attendue (tolérance selon la pente locale) ; sinon on essaie
// le même pixel, pour les objets entraînés avec la caméra (voiture en poursuite) ; sinon l'image courante seule.
// Le mélange est linéaire, comme la résolution du MSAA. Entrée et sortie en radiance linéaire : aucune courbe
// d'affichage ici.
// Les échantillons utilisent un niveau de mip explicite : aucune dérivée, aucune contrainte d'uniformité.

struct TaaUniforms {
  texel : vec4f,       // @uniform uTexel vec2
  jitter : vec4f,      // @uniform uJitter vec2
  reset : vec4f,       // @uniform uReset vec4 (x historique invalide, y préchauffage, zw projection[10] et [14])
  resolution : vec4f,  // @uniform uResolution vec2
  reproject : mat4x4f, // @uniform uReproject mat4
};
@group(0) @binding(0) var<uniform> u : TaaUniforms;
@group(0) @binding(1) var uCurrent_texture : texture_2d<f32>; // @texture 2d float filtering target
@group(0) @binding(2) var uCurrent_sampler : sampler;
@group(0) @binding(3) var uHistory_texture : texture_2d<f32>; // @texture 2d float filtering target
@group(0) @binding(4) var uHistory_sampler : sampler;
@group(0) @binding(5) var uDepth_texture : texture_depth_2d; // @texture 2d depth non-filtering target
@group(0) @binding(6) var uDepth_sampler : sampler;
@group(0) @binding(7) var uPrevDepth_texture : texture_depth_2d; // @texture 2d depth non-filtering target
@group(0) @binding(8) var uPrevDepth_sampler : sampler;

struct Varyings {
  @builtin(position) position : vec4f,
  @location(0) uv : vec2f,
};

// Part de l'historique à l'équilibre (≈ 10 images moyennées) et part minimale quand l'image glisse beaucoup.
const HISTORY : f32 = .9;
const HISTORY_FAST : f32 = .75;
const MOTION_PIXELS : f32 = 8.;
const VARIANCE_GAMMA : f32 = 1.;
const BOX_SPAN : f32 = .5;
// Écart de profondeur accepté : 1,5 % de la distance plus deux fois la pente locale par pixel.
const DEPTH_RELATIVE : f32 = .015;
const DEPTH_SLOPE : f32 = 2.;

// Triangle plein écran ; uv suit l'origine en haut à gauche des textures WebGPU.
@vertex fn vs(@builtin(vertex_index) i : u32) -> Varyings {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var out : Varyings;
  out.position = vec4f(p * 2. - 1., 0., 1.);
  out.uv = vec2f(p.x, 1. - p.y);
  return out;
}

fn toYCoCg(c : vec3f) -> vec3f {
  return vec3f(dot(c, vec3f(.25, .5, .25)), dot(c, vec3f(.5, 0., -.5)), dot(c, vec3f(-.25, .5, -.25)));
}
fn fromYCoCg(c : vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }

fn current(p : vec2i) -> vec3f {
  let size = vec2i(u.resolution.xy);
  return textureLoad(uCurrent_texture, clamp(p, vec2i(0), size - 1), 0).rgb;
}
// Profondeur stockée (convention GL remappée sur [0,1]) vers distance le long de l'axe de vue.
fn linearDepth(raw : f32) -> f32 { return u.reset.w / (raw * 2. - 1. + u.reset.z); }
fn previousDepth(p : vec2i) -> f32 {
  let size = vec2i(u.resolution.xy);
  return linearDepth(textureLoad(uPrevDepth_texture, clamp(p, vec2i(0), size - 1), 0));
}
// Plus petit écart entre la distance attendue et celles de l'image précédente autour de p (3×3).
fn depthMismatch(p : vec2i, expected : f32) -> f32 {
  var best = 1e9;
  for (var y = -1; y <= 1; y += 1) {
    for (var x = -1; x <= 1; x += 1) { best = min(best, abs(previousDepth(p + vec2i(x, y)) - expected)); }
  }
  return best;
}
fn history(uv : vec2f) -> vec3f { return max(textureSampleLevel(uHistory_texture, uHistory_sampler, uv, 0.).rgb, vec3f(0.)); }

// Catmull-Rom 2D en 5 lectures bilinéaires (les quatre coins de poids négligeable sont omis), poids renormalisés.
fn historyCatmullRom(uv : vec2f) -> vec3f {
  let size = u.resolution.xy;
  let position = uv * size;
  let center = floor(position - .5) + .5;
  let f = position - center;
  let w0 = f * (-.5 + f * (1. - .5 * f));
  let w1 = 1. + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (.5 + f * (2. - 1.5 * f));
  let w3 = f * f * (-.5 + .5 * f);
  let w12 = w1 + w2;
  let t0 = (center - 1.) / size;
  let t3 = (center + 2.) / size;
  let t12 = (center + w2 / w12) / size;
  var sum = history(vec2f(t12.x, t0.y)) * (w12.x * w0.y);
  sum += history(vec2f(t0.x, t12.y)) * (w0.x * w12.y);
  sum += history(vec2f(t12.x, t12.y)) * (w12.x * w12.y);
  sum += history(vec2f(t3.x, t12.y)) * (w3.x * w12.y);
  sum += history(vec2f(t12.x, t3.y)) * (w12.x * w3.y);
  let weight = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(sum / max(weight, 1e-4), vec3f(0.));
}

@fragment fn fs(in : Varyings) -> @location(0) vec4f {
  let uv = in.uv;
  let pixel = vec2i(floor(in.position.xy));
  let size = vec2i(u.resolution.xy);

  // Voisinage courant : moments en YCoCg et profondeur la plus proche (les bords d'objets suivent l'objet).
  var mean = vec3f(0.);
  var squared = vec3f(0.);
  var lowest = vec3f(1e9);
  var highest = vec3f(-1e9);
  var depth = 1.;
  var raw : array<f32, 9>;
  for (var y = -1; y <= 1; y += 1) {
    for (var x = -1; x <= 1; x += 1) {
      let p = clamp(pixel + vec2i(x, y), vec2i(0), size - 1);
      let c = toYCoCg(current(p));
      mean += c;
      squared += c * c;
      lowest = min(lowest, c);
      highest = max(highest, c);
      let d = textureLoad(uDepth_texture, p, 0);
      raw[(y + 1) * 3 + x + 1] = d;
      depth = min(depth, d);
    }
  }
  // Pente locale : écart au plus proche voisin de chaque axe (un seul côté suffit, la silhouette n'y entre pas).
  let center = linearDepth(raw[4]);
  let slopeX = min(abs(linearDepth(raw[3]) - center), abs(linearDepth(raw[5]) - center));
  let slopeY = min(abs(linearDepth(raw[1]) - center), abs(linearDepth(raw[7]) - center));
  let closest = linearDepth(depth);
  let tolerance = DEPTH_RELATIVE * closest + DEPTH_SLOPE * max(slopeX, slopeY);
  mean /= 9.;
  let deviation = sqrt(max(squared / 9. - mean * mean, vec3f(0.))) * VARIANCE_GAMMA;
  let now = current(pixel);
  let nowY = toYCoCg(now);
  // Boîte d'écrêtage : la variance borne les traînées ; elle est élargie jusqu'à mi-chemin des extrêmes du voisinage
  // pour garder le contraste des détails plus fins qu'un pixel, que la gigue fait apparaître un pixel à côté.
  let low = min(min(mean - deviation, mix(mean, lowest, BOX_SPAN)), nowY);
  let high = max(max(mean + deviation, mix(mean, highest, BOX_SPAN)), nowY);

  // Profondeur stockée en convention GL remappée sur [0,1] (comme distanceZ du SSR). L'historique est défini aux
  // centres des pixels, sans gigue : on reprojette le centre du pixel. Y retrancher la gigue courante ferait relire
  // l'historique à un demi-pixel près, différent à chaque image, et le rééchantillonnage répété le flouterait.
  let ndc = vec3f(uv.x * 2. - 1., 1. - uv.y * 2., depth * 2. - 1.);
  let previous = u.reproject * vec4f(ndc, 1.);
  var weight = 0.;
  var past = now;
  if (u.reset.x <= 0. && u.reset.y <= 0. && previous.w > 1e-6) {
    let previousUv = (previous.xy / previous.w) * vec2f(.5, -.5) + .5;
    let expected = linearDepth(previous.z / previous.w * .5 + .5);
    var source = vec2f(-1.);
    if (all(previousUv >= vec2f(0.)) && all(previousUv <= vec2f(1.))
        && depthMismatch(vec2i(floor(previousUv * u.resolution.xy)), expected) <= tolerance) {
      source = previousUv;
    } else if (abs(previousDepth(pixel) - center) <= tolerance) {
      // Même pixel, profondeur du seul centre : un petit objet qui traverse l'écran (oiseau, voiture qui double)
      // ne reprend pas le fond resté à sa place.
      source = uv;
    }
    if (source.x >= 0.) {
      let motion = length((source - uv) * u.resolution.xy);
      weight = mix(HISTORY, HISTORY_FAST, clamp(motion / MOTION_PIXELS, 0., 1.));
      past = fromYCoCg(clamp(toYCoCg(historyCatmullRom(source)), low, high));
    }
  }

  // Mélange linéaire en radiance, comme la résolution du MSAA : weight est la part de l'historique. Une pondération
  // 1/(1+luminance) (Karis) sur cette radiance HDR non exposée assombrissait les détails brillants plus fins qu'un pixel
  // (voitures au loin) ; l'écrêtage suffit à borner les scintillements.
  return vec4f(max(mix(now, past, weight), vec3f(0.)), 1.);
}
