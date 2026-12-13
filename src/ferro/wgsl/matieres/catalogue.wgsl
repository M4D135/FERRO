// ---------------------------------------------------------------------------------------------------------------------
// FERRO 0.3.61 : catalogue de matières. Couches 6 + k de la bibliothèque cuite par ground_base (boot_bake.wgsl), après
// les six sols, au même format : 512 × 512, périodiques de période 1, groundAlbedoT = couleur sRGB et hauteur en alpha,
// groundDetailT = normale xy codée, rugosité, occlusion. Chaque matière est une fonction pure de uv ∈ [0, 1)² rendant
// Ground { col, h, rough, ao } ; les fonctions vivent dans les autres fichiers de ce dossier, un par famille, et
// n'utilisent que les outils de boot_bake.wgsl (rnd, vnoise, fbm, voronoi, texelRnd…). Aucune image, aucune donnée.
//
// L'indice k est figé : c'est l'ordre de MATERIAL_LIBRARY dans renderer.js (identifiant d'hôte, projection, taille de
// tuile en mètres, relief). Une nouvelle matière s'ajoute en fin de liste, ici et là-bas ; MATIERES_COUNT et
// BAKE.groundLayers (webgpu-renderer.js, 6 + MATIERES_COUNT) suivent. tests/ferro/materials-library.test.mjs vérifie
// l'accord des trois.
const MATIERES_COUNT = 18u;

fn matiereTexel(k : u32, uv : vec2f) -> Ground {
  switch k {
    case 0u: { return mEcorcePlaques(uv); }
    case 1u: { return mEcorceCrevassee(uv); }
    case 2u: { return mFeuilles(uv); }
    case 3u: { return mAiguilles(uv); }
    case 4u: { return mEnduit(uv); }
    case 5u: { return mMoellons(uv); }
    case 6u: { return mPierreTaille(uv); }
    case 7u: { return mTuilesCanal(uv); }
    case 8u: { return mRocheCalcaire(uv); }
    case 9u: { return mGommePneu(uv); }
    case 10u: { return mPlastiqueGraine(uv); }
    case 11u: { return mAcierGalvanise(uv); }
    case 12u: { return mCarbone(uv); }
    case 13u: { return mAlcantara(uv); }
    case 14u: { return mSangle(uv); }
    case 15u: { return mCombiNomex(uv); }
    case 16u: { return mInoxBrosse(uv); }
    case 17u: { return mInoxPoli(uv); }
    default: { return mNeutre(uv); }
  }
}

// Relief en pente par texel : hauteur réelle de la matière (0..1 de h) rapportée à la taille d'un texel de sa tuile.
fn matiereGain(k : u32) -> f32 {
  switch k {
    case 0u: { return 5.; }
    case 1u: { return 13.; }
    case 2u: { return 7.; }
    case 3u: { return 6.; }
    case 4u: { return 4.5; }
    case 5u: { return 10.; }
    case 6u: { return 6.5; }
    case 7u: { return 13.; }
    case 8u: { return 13.; }
    case 9u: { return 5.; }
    case 10u: { return 9.; }
    case 11u: { return 3.; }
    case 12u: { return 5.; }
    case 13u: { return 4.; }
    case 14u: { return 12.; }
    case 15u: { return 8.; }
    case 16u: { return 3.; }
    case 17u: { return 2.; }
    default: { return 4.; }
  }
}

// Matière neutre : gris mat à peine granuleux. Sert de remplaçant tant qu'une matière du catalogue n'est pas écrite.
fn mNeutre(uv : vec2f) -> Ground {
  let f = fbm(uv, 8, 5, 9001u);
  var g : Ground;
  g.col = vec3f(.5) * (.9 + .2 * f);
  g.h = f;
  g.rough = .9;
  g.ao = 1.;
  return g;
}
