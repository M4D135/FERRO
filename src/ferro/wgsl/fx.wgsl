// FERRO — effets translucides en WGSL natif : fumées, flammes, étincelles, alertes au sol, vitres et anneaux.
// Source canonique depuis 0.3.37. tools/webgpu-shaders.py la valide par Naga et l'embarque avec son manifeste dans
// src/ferro/webgpu-shaders.js ; aucun compilateur n'est nécessaire au runtime.
//
// Instance (64 octets, packEffects) : iPosition = centre dans l'espace de dessin + code de matière
// (7 effet, 14 flamme, 15 fumée, 16 alerte, 17 étincelle, 18 vitre, 20 + rapport intérieur pour un anneau) ;
// iScale = échelle + émission ; iRotation = angles + drapeaux ; iColor = teinte + opacité.
// Drapeaux (entier exact dans un f32) : bits 0-6 surfaceFlags ; bits 7-14 réduction de brouillard q (poids
// 1 - q/255, 0 par défaut) ; bit 15 éclairé (`lit`). Les bits 7 à 15 ne sont jamais posés hors des effets.

struct FxUniforms {
  viewProjection : mat4x4f, // @uniform uViewProjection mat4
  eye : vec4f,              // @uniform uEye vec3
  ambient : vec4f,          // @uniform uAmbient vec3
  skyTop : vec4f,           // @uniform uSkyTop vec3
  skyBottom : vec4f,        // @uniform uSkyBottom vec3
  fogColor : vec4f,         // @uniform uFogColor vec3
  environment : vec4f,      // @uniform uEnvironment vec2
  time : vec4f,             // @uniform uTime float
  drawOrigin : vec4f,       // @uniform uDrawOrigin vec3
  sunDirection : vec4f,     // @uniform uSunDirection vec3
  sunColor : vec4f,         // @uniform uSunColor vec3
};
@group(0) @binding(0) var<uniform> u : FxUniforms;

struct VertexIn {
  @location(0) position : vec3f,
  @location(1) normal : vec3f,
  @location(2) iPosition : vec4f,
  @location(3) iScale : vec4f,
  @location(4) iRotation : vec4f,
  @location(5) iColor : vec4f,
};

struct Varyings {
  @builtin(position) clip : vec4f,
  @location(0) world : vec3f,
  @location(1) normal : vec3f,
  @location(2) surface : vec3f,
  @location(3) local : vec3f,
  @location(4) @interpolate(flat) material : f32,
  @location(5) @interpolate(flat) emission : f32,
  @location(6) @interpolate(flat) outdoor : f32,
  @location(7) @interpolate(flat) color : vec4f,
  @location(8) @interpolate(flat) fogWeight : f32,
  @location(9) @interpolate(flat) lit : f32,
  @location(10) @interpolate(flat) center : vec3f,
  @location(11) @interpolate(flat) radius : f32,
};

// Même rotation que le nuanceur du monde : rz * ry * rx, colonnes identiques au GLSL d'origine.
fn instanceRotation(angles : vec3f) -> mat3x3f {
  let c = cos(angles);
  let s = sin(angles);
  let rx = mat3x3f(vec3f(1., 0., 0.), vec3f(0., c.x, s.x), vec3f(0., -s.x, c.x));
  let ry = mat3x3f(vec3f(c.y, 0., -s.y), vec3f(0., 1., 0.), vec3f(s.y, 0., c.y));
  let rz = mat3x3f(vec3f(c.z, s.z, 0.), vec3f(-s.z, c.z, 0.), vec3f(0., 0., 1.));
  return rz * ry * rx;
}

@vertex fn vs(input : VertexIn) -> Varyings {
  var out : Varyings;
  let rotation = instanceRotation(input.iRotation.xyz);
  let code = input.iPosition.w;
  var shape = input.position;
  // Anneau : le tore de la forme (rayons 0,37 à 0,5) devient une couronne de rayon intérieur `innerRatio` × 0,5.
  if (code >= 20.) {
    let radial = length(shape.xz);
    let side = clamp((radial - .37) / .13, 0., 1.);
    let inner = clamp(code - 20., 0., .999);
    let k = mix(inner * .5, .5, side) / max(radial, .0001);
    shape = vec3f(shape.x * k, shape.y, shape.z * k);
  }
  let scale = input.iScale.xyz;
  let drawPosition = rotation * (shape * scale) + input.iPosition.xyz;
  var clip = u.viewProjection * vec4f(drawPosition, 1.);
  clip.z = (clip.z + clip.w) * .5;
  out.clip = clip;
  let world = drawPosition + u.drawOrigin.xyz;
  out.world = world;
  out.normal = normalize(rotation * (input.normal / max(abs(scale), vec3f(.0001))));
  let packed = u32(max(input.iRotation.w, 0.) + .5);
  let object = ((packed >> 2u) & 1u) == 1u;
  // Le grain suit une particule de 2,6 m au plus : les colonnes de fumée et les grains lointains ne tombent plus sous
  // le pixel en trame régulière.
  let grainScale = min(1., 2.6 / max(max(abs(scale.x), abs(scale.y)), max(abs(scale.z), .001)));
  out.surface = select(world, input.position * scale, object) * grainScale;
  out.local = input.position;
  out.material = code;
  out.emission = input.iScale.w;
  out.outdoor = f32((packed >> 1u) & 1u);
  out.color = vec4f(input.iColor.rgb, clamp(input.iColor.w, 0., 1.));
  out.fogWeight = 1. - f32((packed >> 7u) & 255u) / 255.;
  out.lit = f32((packed >> 15u) & 1u);
  out.center = input.iPosition.xyz + u.drawOrigin.xyz;
  out.radius = max(.5 * max(max(abs(scale.x), abs(scale.y)), abs(scale.z)), .001);
  return out;
}

fn fxNoise(p : vec3f) -> f32 {
  let t = u.time.x;
  return .5 + .18 * sin(p.x * 3.7 + p.y * 2.1 + t * .65) + .16 * sin(p.y * 4.9 - p.z * 3.1 - t * .41)
    + .12 * sin(p.z * 7.1 + p.x * 4.3);
}

// Sortie de la scène : depuis 0.3.39, radiance linéaire, mélangée à la scène HDR avant le tonemap unique de post.wgsl.
fn sceneOutput(c : vec3f) -> vec3f {
  return max(c, vec3f(0.));
}

@fragment fn fs(v : Varyings) -> @location(0) vec4f {
  let toEye = u.eye.xyz - v.world;
  let distanceToEye = max(length(toEye), .001);
  let view = toEye / distanceToEye;
  let n = normalize(v.normal);
  let m = v.material;
  let t = u.time.x;
  // Les alertes au sol restent lisibles en vue rasante ; seuls les volumes cosmétiques s'adoucissent au bord.
  let edge = select(pow(max(dot(n, view), 0.), .65), 1., m >= 15.5);
  let grain = clamp(fxNoise(v.surface), .1, 1.);
  let fire = m > 13.5 && m < 14.5;
  let smoke = m > 14.5 && m < 15.5;
  let spark = m > 16.5 && m < 17.5;
  let glass = m > 17.5 && m < 18.5;
  var heat = 0.;
  if (fire) {
    heat = smoothstep(.22, .83, fxNoise(v.surface * vec3f(1.65, .72, 1.65) - vec3f(0., t * 2.7, 0.)));
  }
  var alpha = clamp(v.color.a * edge * (.58 + grain * .42) * select(1., mix(.28, 1., heat), fire), 0., .94);
  let ribSpan = 25. * fwidth(v.local.z);
  if (m == 16.25) {
    let tread = abs(v.local.z * 2.);
    let shoulder = 1. - smoothstep(.60, 1., tread);
    let tip = 1. - smoothstep(.96, 1., abs(v.local.x * 2.));
    let rib = v.local.z * 25.;
    let groove = .5 + .5 * cos(rib) * (1. - smoothstep(.5, 2.4, ribSpan));
    alpha = v.color.a * shoulder * tip * (.58 + .28 * groove);
  }
  if (smoke) {
    let flow = v.surface * vec3f(.91, .65, .91) - vec3f(0., t * .30, 0.);
    let billow = fxNoise(flow) * .66 + fxNoise(flow * 2.1 + vec3f(7., 3., 11.)) * .34;
    alpha *= smoothstep(.16, .76, billow);
  }
  if (spark) {
    alpha *= .30 + .70 * smoothstep(-.5, .18, v.local.y);
  }
  if (glass) {
    alpha = mix(v.color.a, .70, pow(1. - abs(dot(n, view)), 3.));
  }
  if (alpha < .004) {
    discard;
  }
  var light = u.ambient.xyz * .65 + vec3f(.34);
  if (v.lit > .5 && !fire && !spark && !glass) {
    // Normale bombée implicite : chaque effet éclairé se lit comme une sphère de son rayon, quelle que soit sa forme
    // (deux triangles suffisent), avec un soleil enveloppant et la diffusion avant du contre-jour.
    let offset = v.world - v.center;
    let across = (offset - view * dot(offset, view)) / v.radius;
    let bulge = normalize(across + view * sqrt(max(0., 1. - dot(across, across))));
    let sun = normalize(u.sunDirection.xyz);
    let wrap = clamp((dot(bulge, sun) + .35) / 1.35, 0., 1.);
    let sky = mix(u.skyBottom.xyz, u.skyTop.xyz, bulge.y * .5 + .5);
    let forward = pow(max(dot(-view, sun), 0.), 6.) * (1. - alpha);
    light = u.ambient.xyz * .45 + sky * .16 + u.sunColor.xyz * (wrap * .46 + forward * .55);
  }
  var color = v.color.rgb * (light + max(v.emission, 0.) * 1.25);
  if (glass) {
    let r = reflect(-view, n);
    color = mix(color, mix(u.skyBottom.xyz, u.skyTop.xyz, smoothstep(0., 1., r.y)), .68);
  }
  if (fire) {
    var temperature = mix(vec3f(.72, .025, .002), vec3f(1.8, .23, .008), smoothstep(.10, .65, heat));
    temperature = mix(temperature, vec3f(2.7, 1.45, .23), smoothstep(.60, 1., heat));
    color = temperature * (.55 + max(v.emission, 0.) * .45) * (.7 + grain * .3);
  }
  if (smoke) {
    color *= .74 + .40 * grain;
  }
  if (spark) {
    color = mix(vec3f(1.3, .10, .005), vec3f(2.6, 1.7, .52), smoothstep(-.25, .42, v.local.y)) * (.5 + v.emission * .45);
  }
  // Brouillard pondéré par instance : un nuage lointain garde sa forme au lieu de se fondre dans l'horizon.
  let fog = (1. - exp(-distanceToEye * mix(.018, u.environment.y, clamp(v.outdoor, 0., 1.)))) * v.fogWeight;
  color = mix(color, u.fogColor.xyz, min(.86, fog));
  return vec4f(sceneOutput(color), alpha);
}
