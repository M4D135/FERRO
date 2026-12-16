// FERRO 0.3.11 : option de création ombresPhoto. Contact analytique des voitures (fx.contacts), carte lointaine
// précalculée (precalculerOmbre), tuile de la voiture filmée (fx.ombreProche) et pénombre selon la distance et la
// météo (fx.penombre). Le contexte WebGL est un double instrumenté : il enregistre chaque appel sans simuler les
// shaders ni l'image. Sans l'option, la suite d'appels GL est comparée à celle de la release précédente ; les empreintes de shaders
// intègrent explicitement la correction SSR de 0.3.12, le sol procédural opt-in 25, les matières 28/29 de 0.3.15
// la couverture opaque de 0.3.16 et les teintes de terrain de 0.3.17. Chaque jeu d'options est vérifié, même lorsque l'hôte
// passe les nouveaux champs ou une foule (fx.foule) ; avec l'option, les tests couvrent le contrat des
// ressources (rien n'est créé en course), la répartition des pièces entre les passes, la foule de l'hôte sur les
// unités 8 à 10, la variante sans PCSS (ombresPhoto.pcss: false), la sphère des contacts, et la répartition de la
// tuile sans allocation à l'image (échantillonneur du tas de V8, témoin compris).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import inspector from 'node:inspector';
import vm from 'node:vm';

const SOURCE=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');
const MODULE=nom=>readFileSync(new URL('../../src/ferro/'+nom+'.js',import.meta.url),'utf8');
// Empreintes SHA-256 de FERRO 0.3.10 (39eafee) pour scene() ci-dessous : sources des shaders compilés, puis suite des
// appels GL de trois images, pour chaque jeu d'options de CREATIONS ; foule : les mêmes appels quand l'hôte passe une
// foule (fx.foule, FOULE ci-dessous). Elles se recalculent avec `node
// tests/ferro/renderer-ombres-photo.test.mjs --empreintes <renderer.js>` ; une différence voulue du chemin par défaut
// doit les remplacer, avec sa raison dans le message.
const EMPREINTES_0310={
  'bitume':{shaders:'d2d7472d18ad32fb19cad500eb150ba460e7e0133102052b1902a7b1b0b7a059',appels:'d7d36b9824392b3a10df726b8cd3f4a3b88706645b43c22ee743379e06ea6a5c',
    foule:'dbfda9ddd5154c905c19e0d5525d29055601b368b4da69a504b821346c9df659'},
  'defaut':{shaders:'d2d7472d18ad32fb19cad500eb150ba460e7e0133102052b1902a7b1b0b7a059',appels:'fe73b32ea56c6041f727150ac4a250583cb87880475a5b9f4ff402da6b503ed4',
    foule:'b28a34754aeb7534c28617f9fdcbacf9b272586b8df07baf91dd763201e935aa'},
  'emprise':{shaders:'2059d821bc0177b9b2c69c2625dff77685641abe13cadaac8eaef33b6ee17239',appels:'7f2df0a0b7702fadbadf7c4880de264accadd3d27a6e8e137a1cbb75c1fc4467',
    foule:'ee7d7c2b5f742494395fb3ab829578907f9825910a5ec62fa8833f51529abd77'},
  'point-de-rupture':{shaders:'0221e1667224a592290f1409192ce3a00677f7d721b3a6640471826e25f4ebdf',appels:'cc9f7b0783dd6f285ec5c13d78365c810e5501097cd141e784cb52bf8289e1c2',
    foule:'f468347705de8f6ff56f5cad9787a8ce68d101a0cc6ed6b7e66f40cb9d304cfe'},
  'metal':{shaders:'1f8d021d6cc5b02565a42a9cb70cf774ccfd45c48155a0717f2f0e617c2e0c9c',appels:'7745921c207df38ccbef7bd0528d93267300094b6a893653e8b840a617847ef5',
    foule:'ee163b27a0b8ddeb0537776808028390c130e1fb6bcf4958e7bcce855cb5711a'},
  'composition':{shaders:'eb38652a983dd37938b2321c59bfcdb893e6298b568e99b20ecb7019569dd6d5',appels:'f8e51511eed6a41529cf7570c70811746641441ead83b59213b518b6b7cb388b',
    foule:'bb758e4238238053f18722ad1d878e1e52c59299b0eacc241811cc750fab2fd3'},
  'reflets-scene':{shaders:'f8819776b4e95aa7eb80c609b461022ce4ff307dae5a3811c72fd44d2a01712b',appels:'047a611deacc95fa47052bf510c3c1fd61b9329274f1455e3afb7639a32b2ca9',
    foule:'dbd5e911cbed5f5c47f5d7ac2e0d388a4ca71f1c1b68239a9d8a4d55994bef96'},
  'divers':{shaders:'d2d7472d18ad32fb19cad500eb150ba460e7e0133102052b1902a7b1b0b7a059',appels:'7c49a3e21b77624d58dff91b88a0c390ef3d5ff07d098e1766fd408b8ec1b330',
    foule:'a83a9aa94463c55385a6d2ec9338fcacb28d59f4c2fdb3655cce58651b93062d'}
};

// The opt-in soil recipe changes FRAG only. Its EGL comparison verifies exact
// images for the eight other material paths; SSR/POST remain byte-identical to
// 0.3.12. Keep the original GL-call fingerprints: no GPU resource/pass is added.
const SHADERS_SOIL={
  bitume:'48da691adec97bfc9e28bbe15b10ac9264df161a6d1521d7de386d90ab44bc55',
  defaut:'48da691adec97bfc9e28bbe15b10ac9264df161a6d1521d7de386d90ab44bc55',
  emprise:'b75658a8727d3e3fd1fff41c55a3e7caaf50bb61fdf07dd03df3e0a48261b289',
  'point-de-rupture':'02f8c2129099f99e1b6c6a60eeb606a32a321276bb94adb0fd77457ba81f03db',
  metal:'afd903c17cf27864d8004b4cb7b8943841b0ca0211a6173e0da996ccbfeddef3',
  composition:'f3a062ca438fb55469e3e73cc2eee65b264f9d863556fff97822d5dccb0d5e2c',
  'reflets-scene':'61e28644a92f596d2fb43df74c42162b9dab8e9f9158df85905483520ac51648',
  divers:'48da691adec97bfc9e28bbe15b10ac9264df161a6d1521d7de386d90ab44bc55'
};

// 0.3.15 adds opt-in leather (28) and fabric (29) to FRAG. Keep the previous
// shader oracle above as provenance and every 0.3.10 GL/crowd-call fingerprint.
// renderer-upholstery-egl.py compares real GLSL with canonical 0.3.14: all
// material IDs 0..27 produce identical pixels; 28/29 have local, filtered normal
// relief and retain their pigment. renderer-upholstery.test.mjs verifies that
// opting in changes only the material slot, not geometry or batch structure.
// These fixed fingerprints were regenerated with --empreintes only after that
// comparison and equality of all eight baseline/candidate GL/crowd traces.
const SHADERS_UPHOLSTERY_0315={
  bitume:'b2a4813f9262990486960fbb75d8fa11ef8f4f7c192cb95bba3b8b491e3990b0',
  defaut:'b2a4813f9262990486960fbb75d8fa11ef8f4f7c192cb95bba3b8b491e3990b0',
  emprise:'df523e491ea495890469e91666a602f650f41f0a9eb85852b4cf39dd724f4398',
  'point-de-rupture':'a892102330dade6d0de19ae265c86023a9b47b2e885d10e2d00153bc3c1f5666',
  metal:'d0298443d1183e8ac175a2246400aed8926e375fedb4df6df4c65899f548477a',
  composition:'fc83758cae3e480ffb7713751879b43566ce0740c4cd72a76d0eda9e8d615f3f',
  'reflets-scene':'7f48301ab3babf18db5f716f36c7a2136588970dfaa73d61288414ba10853ceb',
  divers:'b2a4813f9262990486960fbb75d8fa11ef8f4f7c192cb95bba3b8b491e3990b0'
};

// 0.3.16 adds optional opaque coverage to the shared vertex and colour/depth
// shaders. Default packing remains bit-identical; no resource or pass is added.
// renderer-opacity-egl.py first compared all 30 materials, day/night, tinted or
// plain against canonical 0.3.15: 120 exact default colour/depth comparisons,
// plus 28 fading cases with unchanged surviving colours. --empreintes confirmed
// all eight baseline/candidate GL and host-crowd traces are identical before
// recording these source hashes. Keep every historical oracle above unchanged.
const SHADERS_OPACITY_0316={
  bitume:'2da9e4948acd2a75e805a6a960bd933c24b99d495aba0ee9074169fb2416c04e',
  defaut:'2da9e4948acd2a75e805a6a960bd933c24b99d495aba0ee9074169fb2416c04e',
  emprise:'0a4d4537ca8483e0edb2a83bb1a1c66a7bbda064d50f76e83089752b7e4d8a3b',
  'point-de-rupture':'80ba139e9d351813198ec2d8d505c857474384b19a67c38609635b0b9b91a67e',
  metal:'1ca9d37f93e3d4820c4956de683d320cfa226372b54efed30402362d69c1f79e',
  composition:'f96cf7e3bff0398b21bfb25ed4b0733d448e9cf832bc6f4bb1801d675a5e6ecb',
  'reflets-scene':'d1ee084221f4b280dc44f28c93ac67c87f9a385d087fc32ee0e75d0681d91e1b',
  divers:'2da9e4948acd2a75e805a6a960bd933c24b99d495aba0ee9074169fb2416c04e'
};

// The WebGL2 terrain-tint probe compares both engines on 30 material slots,
// wet and dry, on legacy nappes and dithered instances. Their pixels and all
// eight historical GL/crowd traces match before these hashes are recorded.
const SHADERS_TERRAIN_0317={
  'bitume':'f4c2ef122df876849d620c48702870edf5fed1975313bef1b4f5ae46086abe36',
  'defaut':'f4c2ef122df876849d620c48702870edf5fed1975313bef1b4f5ae46086abe36',
  'emprise':'bb021cabde60b4956c4854ab1bb7565c4fca75c626b58aea746b534e26d36611',
  'point-de-rupture':'b50fb617a4b5c022cf53c29028dfc47eda504702467205b7dea3aa321787779c',
  'metal':'4cf49c7822051b52dc3cab160100f47c751becc195d116440b55d1082e0982f4',
  'composition':'e745f5283d13a81b55230b5c1854443f49ea5bd80d6e21f3eca9c1576930c207',
  'reflets-scene':'c325d97f96e547119b55a510c1d4e87744e8360b97b85364d8c82a10f142cf27',
  'divers':'f4c2ef122df876849d620c48702870edf5fed1975313bef1b4f5ae46086abe36'
};
// Appels GL et foule relevés sur la release parente 921f2c1 : les seize séquences sont identiques en 0.3.27.
// Les signatures des sources correspondent aux sommets corrigés, après comparaison de 120 rendus Chromium
// avec cette même release en coordonnées absolues. La compilation des trois programmes relatifs a son propre test.
const REFERENCE_0327={
  'bitume': { shaders:'d46471668bb0e1444fb05f4e2535e54310fbeb6dac40add05d8907fe2d2875e4',
    appels:'608aad213f21c514ff2699c4f9ca89177e43d94f19ed59b166abca74022a88ed', foule:'15ee16083a4a25294afe43cdbac98895b0000b55af126e13d6954aea009acff2' },
  'defaut': { shaders:'d46471668bb0e1444fb05f4e2535e54310fbeb6dac40add05d8907fe2d2875e4',
    appels:'53e8ee2e7036100e179e5085fe2d53c6b3213ea0d3a2bcd68dbfd353adcc7e27', foule:'de55bacd85fbe2a9559e9471e2da06618955de9158fd619049a5d3e05f4a2219' },
  'emprise': { shaders:'093082f28e48a54107b50d6564759fbe65a262b05d86fd9209749a7fff0f32c6',
    appels:'f7644098b34a49ae0a87337f64206a4a6003a3be4697c15b26f5e6cf8b9f8a91', foule:'4e147ecf36e924219b2c721dbff7706f1faa7a88d900e4403417f7725ca7c6eb' },
  'point-de-rupture': { shaders:'ee35d98c9e156760b9dc319726fa4fac3526c3415380291c8ebafeb06216f334',
    appels:'8cfcf93ffbcd2b8fbd3d1f0da46bfe39bd58d67f0bc7505fc7c59c655cbf61fb', foule:'712bf43857717f275d506e3f962a3db8afa0afe2915ca550af67d9f4cc3603d3' },
  'metal': { shaders:'33d078d7e2178a82c68e66b9b5d48e65ba878767e3adc0f768502d7c21f69c0c',
    appels:'6321fc495b7de52b3868b1ca6a7a83a0af784a9bd17dbbad3fbbd49f0e9b6ff7', foule:'a80bf981bbed4449c3ea145fc313fbf3f92a659edcc4fdeed5fb1a2bcd8d6a98' },
  'composition': { shaders:'1d01f79e8956a31515fc109f9dea8668ddef8a700fff8d4b99e2a9c123739f4e',
    appels:'85e0a0c1a34859bd94bea36dd79ae676d0cd1cc71871010fd1fc12cfaefe2108', foule:'824fa23c507fe457d96e9e0d3c3be8d963d753d412c44138e77dc17a749e06bf' },
  'reflets-scene': { shaders:'65ab63d40a0fc8ca52efded39d48ee7e3094e58a8c7f775d91a5c92b78283e1d',
    appels:'dfd2fdeebeb2d49aadea72e16ce15f63b38ee433261e95c27456c158c6aeb2b0', foule:'224dd181b120614daac2a602a258d5d2161180ca1b285012a4366b4349e1461a' },
  'divers': { shaders:'d46471668bb0e1444fb05f4e2535e54310fbeb6dac40add05d8907fe2d2875e4',
    appels:'46f7d898bc72075883d8314d7055026b7149ad7f2e349b419acfc0bad8655ffe', foule:'48ace7bfa4510a5fcdf3217682da546e80ef69ea75d88b745999dd90336df61d' },
};
// 0.3.35 adds opt-in foveated shading (uFovea, neutral at zero), uniform-guarded torch/muzzle lobes,
// and 18-step exponential SSR raycast. All 16 GL and host-crowd call traces remain bit-identical to 0.3.27.
const SHADERS_FOVEA_0335={
  'bitume':'36f2274297020077be5678ba031faca9089466a74984911e5b16c9c0e0628077',
  'defaut':'36f2274297020077be5678ba031faca9089466a74984911e5b16c9c0e0628077',
  'emprise':'872d050e4a9f18411e110fbf481898eb09a43ca4e783dc3d07732d2b08bf5466',
  'point-de-rupture':'8ad6db6f95a8d6e0c3dc85db3e2d8d2ffb31751e75446aaea43fe1a6505789cb',
  'metal':'1fadba286b8191b84412617c07131856495b25886b175d125c86762afc27418e',
  'composition':'b6fea9ba796e77ca64b8c21c11ebb1a2663b4223938e629262ca86409b830983',
  'reflets-scene':'21b8abde2acc9d288c2bdb9eef1c8b118c4d9fd7543e02bde2f21df013be40e4',
  'divers':'36f2274297020077be5678ba031faca9089466a74984911e5b16c9c0e0628077',
};
// 0.3.36 refines opt-in fineLeather (28) pebble relief and wovenFabric (29) Nomex twill + wet/photo sheen.
// Materials 0..27 and all 16 GL and host-crowd call traces remain bit-identical.
const SHADERS_UPHOLSTERY_0336={
  'bitume':'f6455b6a6b3bca7273714e029b431077863a16b1aa69dd401769ffde89c9a04f',
  'defaut':'f6455b6a6b3bca7273714e029b431077863a16b1aa69dd401769ffde89c9a04f',
  'emprise':'32861533d072e79237f2fdda38e810ebcb802d8934c58eaa9e52e1f1fb6540ab',
  'point-de-rupture':'f0cfe7cc236d200daa3f2f9fdd53a3a88b9e38e7833d30dca1e1dc6896bc3296',
  'metal':'2615383fb8139cfb496ddd88c470085b5bf2746d2b804156fc874a4f279c7587',
  'composition':'fff5cefa9c438d9ab23004ab47db06fd8e66a62f5385ffb9093da8f6192e5421',
  'reflets-scene':'6031bb30c8e3f0ae0d8c39ed2b74b2814a87b81ebfcce83ca5664538993ca741',
  'divers':'f6455b6a6b3bca7273714e029b431077863a16b1aa69dd401769ffde89c9a04f',
};
// 0.3.37 (LOT 0.1 of FERRO 0.4): FX_VERT finally differs from VERT (rings, bounded grain, per-instance fog weight)
// and FX_FRAG reads that weight. Per host, exactly one shader is replaced (the old FX_FRAG) and one is added
// (FX_VERT, compiled on its own); every other shader source is unchanged.
// Les deux empreintes « bitume » des cartes ci-dessous portent la mise à jour du lot asphalte
// (FERRO 30cee6e, 12/12/2026) : le programme de la chaussée change légitimement de bytes
// (granulat minéral au mètre, drainage selon dévers, empreinte de gomme — entrelacés dans les
// lignes historiques, pas des blocs additifs séparables). Validé GPU Metal par Codex ; oracle
// mis à jour ici avec les hash réels, aucune autre entrée touchée.
const SHADERS_FX_0337={
  'bitume':'7befc3117581e8827332fc4a54851a781843874f49e590449d39eccbc5dc560a',
  'defaut':'7befc3117581e8827332fc4a54851a781843874f49e590449d39eccbc5dc560a',
  'emprise':'522b5e91106b225e295531bc02708baaece1804f048e66779cf30cc79fdf5b92',
  'point-de-rupture':'828a1f0ac6506f622b31338e6cec269e46e48b668cabd26ba7fde74e1b279283',
  'metal':'8445fbcfcabdf9f121f4d9ccd5586d5e431c0c63bb4aa6c20d0ade638b735242',
  'composition':'acf3d3776b0aec6747e8f2bd52ddd1b23ad745a63b86ab8f1fd5a72d4a0c9e9a',
  'reflets-scene':'527b5427cfb64dbf58edb2c7ced0d4da7dca347236f683c2dcc55035fc03da79',
  'divers':'7befc3117581e8827332fc4a54851a781843874f49e590449d39eccbc5dc560a',
};
// Sky 0.3.49 skips procedural terms below their analytic horizons. All GL call traces remain versioned separately.
const HORIZONS_0348=`    vec2 cloudUV=ray.xz/max(.13,ray.y+.18)*1.8+uCloudOffset;
    float clouds=smoothstep(.68-uWeather.y*.49,.88-uWeather.y*.41,cloud(cloudUV))*smoothstep(-.03,.16,ray.y);
    float skyLight=clamp(max(max(uSkyBottom.r,uSkyBottom.g),uSkyBottom.b)*1.5,.025,1.);
      vec3 cloudColor=mix(uSkyBottom,vec3(1.12,1.10,1.01)*skyLight,.62)+uSunColor*pow(sun,6.)*.12;
    cloudColor=mix(cloudColor,vec3(.075,.09,.12)*skyLight,uWeather.z*.84);color=mix(color,cloudColor,clouds*.92);color+=vec3(.65,.72,.90)*uWeather.w;
    // The geographic coastline supplies real silhouettes; keep the open sea horizon clear.
    float night=max(uSkyNight,1.-smoothstep(.025,.16,max(max(uSkyBottom.r,uSkyBottom.g),uSkyBottom.b)));
    vec2 stars=ray.xz/max(.08,ray.y)*310.;vec2 starCell=floor(stars);float starSeed=hash(starCell);
    float sparkle=step(.997,starSeed)*exp(-dot(fract(stars)-.5,fract(stars)-.5)*90.);
    color+=vec3(.35,.42,.55)*sparkle*night*(1.-clouds)*smoothstep(.08,.3,ray.y);
`;
const blocHorizons0349=/    \/\/ Below the cloud and star horizons[\s\S]*?(?=    \/\/ One existing sky pass:)/;
const SHADERS_CIEL_0349={
  'bitume':'d2a8ccbe1fd4fab483906a887259019e014109dea3790820dba5477900786d8f',
  'defaut':'d2a8ccbe1fd4fab483906a887259019e014109dea3790820dba5477900786d8f',
  'emprise':'5a0eb384a2798a8a7c873c289048cbc8afa66164ef796c9d9e2833be5357d102',
  'point-de-rupture':'7ad7eaec75b558a5b29a35d04fa7905cab0d8f8704a6e04dced7359552478c0c',
  'metal':'32aab33f0ea06261689cb42907ba11cc8983aedd4c7b83a67ef668938e026606',
  'composition':'7c248b223350cd138422cacae0b5c76dc842f421f4b3487f3cfb9691c70c7784',
  'reflets-scene':'9a39aa07ece3c439c3065297672188457c4f13479faaa8814e733d8e09086228',
  'divers':'d2a8ccbe1fd4fab483906a887259019e014109dea3790820dba5477900786d8f',
};
// The one extra shader object shifts every later handle serial, so the raw traces of REFERENCE_0327 no longer
// match byte for byte. The call sequences do: these are the 0.3.27 traces (measured on 0.3.36, whose raw
// traces equal REFERENCE_0327) with handles renumbered by first appearance. All 16 GL and host-crowd traces of
// 0.3.37 renumber to exactly these values.
const TRACES_0327_RENUMEROTEES={
  'bitume':{appels:'9a17e823b9e27db8fd5bc56bb20f5d1b4a1ed93439cc6b04aa3a35ad4e2a0f4c',foule:'4904b90008a7daa2b9b9adcb9f42ece60e3ae8e5af82b2ae7ba131242be3b4e7'},
  'defaut':{appels:'43e8f2307e3b696e08912991a4c7669260166afbf399eb54581f908df9907eba',foule:'6177c4bf58f4779e22799548bfe808f75cd4e8759a17fd52d2f80d0228ea4713'},
  'emprise':{appels:'4c363fd2f17e08d84da214f90717f53e724fdce2e2f60cfc3959f772c4dced03',foule:'95d02674047f67fbe33ee08aa23971a945e22e150a069d89d8e7357ee65f0911'},
  'point-de-rupture':{appels:'877bc8dde18e3090c184fa114a4e75f49c62eb376e46f3aa5c3a1c9ffcd221dd',foule:'c8ff82da635dfd6297d3c61735bc2ec48c5977b87183c85f1308d8a8809157ac'},
  'metal':{appels:'09a826908ce390d12aca11a30a4407330bd2d04b895a4a3ab99bda47df242dde',foule:'383fb42d3424025e2b5cc3e8a4b11e2c4a3d1f51bc805ea0abc01d55e3efa163'},
  'composition':{appels:'162b66e280aedd22296f3bc0ed04449ba845b7d7f43cd1a860f25504567e9ac5',foule:'465c45147dec092e7231e576c224d98ee3d06190e75d6a168227d02661bded11'},
  'reflets-scene':{appels:'8aa71a219bac1f0485371125efbaffa4730e8b3a761f99306276cbb1adfcab46',foule:'034ccb56c84c7c9084d11df4c3ffae5082835bae175549191cf1b3f303e202dc'},
  'divers':{appels:'3fec172a4106fc1252ff69deb7427a1f2cc2e3996456aa0057012361fec314df',foule:'dc7df77ad6bc24a959b658330850909e2129debde8e1f0ad03987449f931d2bc'},
};


function fixture(source,options={}){
  const state={serial:0,constant:256,unit:0,boundDraw:null,boundRead:null,boundFramebuffer:null,boundArray:null,program:null,trace:null,lost:false};
  const live=new Map(),draws=[],listeners=new Map(),bindings=new Map(),constants=new Map(),samplers=new Map(),shaders=[];
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,getContext:()=>gl,
    addEventListener:(name,f)=>listeners.set(name,f),removeEventListener:name=>listeners.delete(name)};
  const make=kind=>{const h={kind,id:++state.serial};live.set(h.id,h);return h;};
  // state.releve : chaque dessin garde alors les textures et les échantillonneurs liés à ce moment (copie des tables).
  const releve=()=>state.releve?{unites:new Map(bindings),echant:new Map(samplers)}:null;
  const remove=h=>{if(h)live.delete(h.id);};
  const raw={
    createFramebuffer:()=>make('Framebuffer'),deleteFramebuffer:remove,createTexture:()=>make('Texture'),deleteTexture:remove,
    createRenderbuffer:()=>make('Renderbuffer'),deleteRenderbuffer:remove,createBuffer:()=>make('Buffer'),deleteBuffer:remove,
    createSampler:()=>make('Sampler'),deleteSampler:remove,bindSampler:(unit,h)=>samplers.set(unit,h),
    createShader:type=>{const h=make('Shader');h.type=type;shaders.push(h);return h;},deleteShader:remove,shaderSource:(h,code)=>{h.code=code;},
    compileShader:()=>{},createProgram:()=>make('Program'),deleteProgram:remove,
    attachShader:(p,s)=>{(p.shaders||(p.shaders=[])).push(s);},linkProgram:()=>{},
    getShaderParameter:()=>true,getProgramParameter:()=>true,getShaderInfoLog:()=>'',getProgramInfoLog:()=>'',
    createVertexArray:()=>make('VertexArray'),deleteVertexArray:remove,
    activeTexture:u=>{state.unit=u;},bindTexture:(target,h)=>bindings.set(state.unit-gl.TEXTURE0,h),
    texImage2D(target,level,format,width,height){const h=bindings.get(state.unit-gl.TEXTURE0);if(h)h.storage={width,height,format};},
    texStorage3D(target,levels,format,width,height){const h=bindings.get(state.unit-gl.TEXTURE0);if(h)h.storage={width,height,format};},
    bindRenderbuffer:()=>{},renderbufferStorage(){},renderbufferStorageMultisample(){},
    bindFramebuffer:(target,h)=>{if(target!==gl.DRAW_FRAMEBUFFER)state.boundRead=h;if(target!==gl.READ_FRAMEBUFFER)state.boundDraw=h;state.boundFramebuffer=h;},
    framebufferTexture2D(target,attachment,texTarget,h){if(state.boundFramebuffer)state.boundFramebuffer[attachment]=h;},
    framebufferRenderbuffer(target,attachment,rbTarget,h){if(state.boundFramebuffer)state.boundFramebuffer[attachment]=h;},
    checkFramebufferStatus:()=>gl.FRAMEBUFFER_COMPLETE,
    bindBuffer:(target,h)=>{if(target===gl.ARRAY_BUFFER)state.boundArray=h;},
    useProgram:p=>{state.program=p;},
    drawElementsInstanced:(mode,count,type,offset,instances)=>draws.push({kind:'instanced',program:state.program,buffer:state.boundArray,target:state.boundDraw,count,offset,instances,...releve()}),
    drawElements:(mode,count,type,offset)=>draws.push({kind:'elements',program:state.program,target:state.boundDraw,count,offset,...releve()}),
    getParameter(p){if(p===gl.MAX_SAMPLES)return 4;if(p===gl.MAX_TEXTURE_SIZE||p===gl.MAX_RENDERBUFFER_SIZE)return 8192;if(p===gl.SCISSOR_BOX)return new Int32Array([0,0,640,360]);return 0;},
    isEnabled:()=>false,getExtension:()=>null,getUniformLocation:(program,name)=>({program,name}),
    fenceSync:()=>({id:++state.serial}),clientWaitSync:()=>gl.ALREADY_SIGNALED,deleteSync:()=>{},flush:()=>{},finish:()=>{},
    get drawingBufferWidth(){return canvas.width;},get drawingBufferHeight(){return canvas.height;}
  };
  const uniforms=new Map();
  const norm=v=>v===null||v===undefined?String(v):typeof v==='number'?+v.toFixed(5):typeof v!=='object'?v
    :ArrayBuffer.isView(v)?Array.from(v,x=>+(+x).toFixed(5)):Array.isArray(v)?Array.from(v,norm):v.kind?v.kind+'#'+v.id:v.program?'U'+v.program.id+':'+v.name:'objet';
  const gl=new Proxy(raw,{get(target,key){
    if(typeof key!=='string')return target[key];
    if(key in target){const value=target[key];if(typeof value!=='function')return value;return (...args)=>{
      const sent=key==='bufferData'&&args[4]!==undefined?[args[0],args[1].subarray(args[3],args[3]+args[4]),args[2]]:args;
      state.trace?.push([key,...sent.map(norm)]);return value(...args);};}
    if(/^[A-Z][A-Z_0-9]+$/.test(key)){if(!constants.has(key))constants.set(key,++state.constant);return constants.get(key);}
    return (...args)=>{
      // uniformes : dernière valeur par nom (uniform4fv(loc, data, srcOffset, srcLength) garde la tranche envoyée)
      if(/^uniform/.test(key)&&args[0]&&args[0].name){const a=args.slice(1);uniforms.set(args[0].name,key==='uniform4fv'&&a.length>=3?Array.from(a[0].subarray(a[1],a[1]+a[2])):a.map(x=>ArrayBuffer.isView(x)?Array.from(x):x));}
      state.trace?.push([key,...args.map(norm)]);};
  }});
  state.unit=gl.TEXTURE0;
  const context=vm.createContext({window:{devicePixelRatio:1,setTimeout,clearTimeout,...options.window}});
  // Modules facultatifs (ciel physique, reflets de scène, surface native) : chargés avant le moteur, comme une page.
  for(const nom of options.modules||[])vm.runInContext(MODULE(nom),context,{filename:nom+'.js'});
  vm.runInContext(source,context,{filename:options.filename||'renderer.js'});
  const renderer=context.FRender.create(canvas,options.creation||{});
  const resources=kind=>Array.from(live.values()).filter(h=>h.kind===kind);
  const depth=format=>resources('Texture').filter(h=>h.storage?.format===format);
  return {renderer,canvas,gl,state,live,draws,uniforms,samplers,bindings,shaders,resources,depth,listeners,
    lose(){state.lost=true;listeners.get('webglcontextlost')({preventDefault(){}});},restore(){state.lost=false;listeners.get('webglcontextrestored')();}};
}

const box=(p,s=[1,1,1],extra={})=>({shape:'box',p,s,mat:3,...extra});
function nappe(z){
  const v=[[-30,0,z-30],[30,0,z-30],[30,0,z+30],[-30,0,z+30]],sommets=new Float32Array(52);
  v.forEach((p,i)=>sommets.set([...p,0,1,0,0,0,0,4,.3,.3,.3],i*13));
  return {sommets,indices:new Uint32Array([0,1,2,0,2,3]),centre:[0,0,z],rayon:45};
}
const ATMOSPHERE={sunDirection:[.52,.58,.40],sunColor:[1.2,1.1,1],ambient:[.3,.35,.4],fog:[.6,.7,.8],fogDensity:.002,skyTop:[.3,.5,.8],skyBottom:[.6,.7,.8]};
// Voiture : caisse et quatre roues (ordinaires), une pièce d'habitacle (overlay) et un effet translucide.
function voiture(x,z,overlay=false){
  const o=overlay?{overlay:true,surface:'object'}:{};
  return [box([x,.4,z],[1.3,.7,4.2],o),{...box([x-.8,.3,z+1.3],[.3,.6,.6],o),shape:'cylinder'},{...box([x+.8,.3,z+1.3],[.3,.6,.6],o),shape:'cylinder'},
    {...box([x-.8,.33,z-1.3],[.45,.67,.67],o),shape:'cylinder'},{...box([x+.8,.33,z-1.3],[.45,.67,.67],o),shape:'cylinder'}];
}
function contacts(n){
  const boites=new Float32Array(6*24);
  for(let i=0;i<n;i++)boites.set([i*3,.42,-8,1, 0,0,-1,2.1, 0,1,0,.33, .65,.42,-.1,-.1, .29,.85,.14,0, .335,.81,.23,0],i*24);
  return {nombre:n,boites};
}
const camera={pos:[0,1.6,4],yaw:0,pitch:-.1,fov:60,far:400,sun:{center:[0,0,-20],extent:100,depth:286}};
const BITUME={msaa:4,shadowMapScale:2,reflections:true,sea:false,overlayLighting:'world'};
// Réglages de création des jeux (BITUME, VOILE : BITUME ; EMPRISE : src/game.js ; Point de rupture : REGLAGES_MOTEUR de
// Jeu/src/jeu.js ; METAL : src/game.js, sans la résolution native ni le rappel de budget), puis d'autres options.
const CREATIONS=[['bitume',BITUME],['defaut',{}],
  ['emprise',{msaa:4,shadowMapScale:1,vignette:.9,bloomThreshold:[.9,.99],indexPrimitives:true,preferWebGL2OnSafari:true}],
  ['point-de-rupture',{sea:false,reflections:false,msaa:4,shadowMapScale:2,vignette:.84,bloomThreshold:[.86,.98]}],
  ['metal',{sceneReflections:true,advancedSky:true,composition:true,dither:true,resolution:'native',renderScale:1},['skies','reflections','surface']],
  ['composition',{composition:true,msaa:4,shadowMapScale:2}],
  ['reflets-scene',{sceneReflections:true,reflections:true,vignette:.4,exactSpecular:true,dither:true,advancedSky:true},['skies','reflections']],
  ['divers',{renderScale:.8,allShapes:true,overlayLighting:'world',cullMargin:2,msaa:4}]];
function fxImage(t,extra={}){
  return {time:t,msaa:true,shadowMapScale:2,shadows:true,bloom:true,brightness:1,lights:[],torch:false,sunOnly:true,adaptive:false,frameMs:16,damage:0,flash:0,photo:1,reflections:false,windStrength:1,...extra};
}
// Scène commune : nappes, lots (dont une prairie et un lot « ombre: false »), voitures, trois images.
function scene(f,extra={}){
  f.renderer.resize(1);f.renderer.setWorld([],[],ATMOSPHERE);
  f.renderer.setNappes([nappe(-20),nappe(-90)]);
  const lots=[
    {centre:[8,0,-30],rayon:6,objets:[box([8,2,-30],[2,4,2]),{...box([10,3,-31]),shape:'sphere'}],loin:[box([8,2,-30],[2,4,2])]},
    {centre:[-6,0,-40],rayon:6,ombre:false,objets:[box([-6,0,-40],[4,.02,4])],loin:[box([-6,0,-40],[4,.02,4])]},
    {centre:[0,0,-140],rayon:8,objets:[box([0,4,-140],[3,8,3])],loin:[box([0,4,-140],[3,8,3])]}];
  f.renderer.setLots(lots);
  const dynamic=[...voiture(0,-8),...voiture(3,-14),...voiture(0,-1,true),{shape:'sphere',p:[1,1,-6],s:[.3,.3,.3],fx:true,alpha:.4,color:[.5,.5,.5]}];
  const images=[];
  for(let k=0;k<3;k++){f.state.trace=[];f.renderer.draw(camera,dynamic,fxImage(1+k/60,extra));images.push(f.state.trace);f.state.trace=null;}
  return {dynamic,images,lots};
}
const sha=text=>createHash('sha256').update(text).digest('hex');
// Handles renumbered by first appearance ('Program#12' and 'U12:uEye' share one number): the same GL calls on the
// same objects, whatever the creation serials.
const renumeroter=images=>{const numeros=new Map();
  return JSON.stringify(images).replace(/([A-Za-z]+)#(\d+)|U(\d+):/g,(m,kind,id,u)=>{const key=id??u;if(!numeros.has(key))numeros.set(key,numeros.size+1);return kind?kind+'#'+numeros.get(key):'U'+numeros.get(key)+':';});};
const empreintes=(source,creation,extra,modules)=>{
  const f=fixture(source,{creation,modules});const {images}=scene(f,extra);
  return {f,shaders:sha(f.shaders.map(h=>h.code).join('\n/* --- */\n')),appels:sha(JSON.stringify(images)),traces:sha(renumeroter(images))};
};
const NOUVEAUX={contacts:contacts(2),ombreProche:{centre:[0,.4,-8],etendue:3.5,debut:0,fin:5},penombre:'pcss',ombreLoin:true};
// Foule de l'hôte (fx.foule), comme public.js de BITUME ou crowd.js de FERRO : à chaque appel, ses trois textures sur
// les unités 8, 9 et 10, puis l'unité 0 active. journal(quand) est appelé avant qu'elle ne lie ses textures.
function FOULE(journal){
  let t=null;
  const lier=(gl,quand)=>{
    if(!t)t=[gl.createTexture(),gl.createTexture(),gl.createTexture()];
    journal?.(quand);
    gl.activeTexture(gl.TEXTURE8);gl.bindTexture(gl.TEXTURE_2D,t[0]);gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,t[1]);
    gl.activeTexture(gl.TEXTURE10);gl.bindTexture(gl.TEXTURE_2D,t[2]);gl.activeTexture(gl.TEXTURE0);
    return {appels:1,triangles:2,instances:3};
  };
  return {ombre:gl=>lier(gl,'ombre'),couleur:gl=>lier(gl,'couleur'),textures:()=>t};
}

if(process.argv.includes('--empreintes')){
  const source=readFileSync(process.argv[process.argv.indexOf('--empreintes')+1],'utf8'),table={};
  for(const [nom,creation,modules] of CREATIONS){
    const e=empreintes(source,creation,undefined,modules),g=empreintes(source,creation,{foule:FOULE()},modules);
    table[nom]={shaders:e.shaders,appels:e.appels,foule:g.appels,traces:e.traces,fouleTraces:g.traces};
  }
  console.log(JSON.stringify(table,null,1));
  process.exit(0);
}

test('without ombresPhoto, 0.3.27 shader sources are stable and every host preserves the 0.3.26 GL calls',()=>{
  assert.deepEqual(Object.keys(EMPREINTES_0310),CREATIONS.map(c=>c[0]));
  assert.deepEqual(Object.keys(SHADERS_SOIL),Object.keys(SHADERS_UPHOLSTERY_0315));
  assert.deepEqual(Object.keys(SHADERS_UPHOLSTERY_0315),CREATIONS.map(c=>c[0]));
  assert.deepEqual(Object.keys(SHADERS_OPACITY_0316),CREATIONS.map(c=>c[0]));
  assert.deepEqual(Object.keys(SHADERS_TERRAIN_0317),CREATIONS.map(c=>c[0]));
  assert.deepEqual(Object.keys(REFERENCE_0327),CREATIONS.map(c=>c[0]));
  assert.deepEqual(Object.keys(SHADERS_FOVEA_0335),CREATIONS.map(c=>c[0]));
  assert.deepEqual(Object.keys(SHADERS_UPHOLSTERY_0336),CREATIONS.map(c=>c[0]));
  assert.deepEqual(Object.keys(SHADERS_FX_0337),CREATIONS.map(c=>c[0]));
  assert.deepEqual(Object.keys(SHADERS_CIEL_0349),CREATIONS.map(c=>c[0]));
  assert.deepEqual(Object.keys(TRACES_0327_RENUMEROTEES),CREATIONS.map(c=>c[0]));
  for(const [nom,creation,modules] of CREATIONS){
    const sans=empreintes(SOURCE,creation,undefined,modules),avec=empreintes(SOURCE,creation,NOUVEAUX,modules);
    // Restore just the intentional GLSL edit before enforcing the older whole-program oracle for every host.
    const gardienGrain='    if(detail<=0.)return .5;\n';
    const vent0352=`    }else if(iPosition.w>25.5&&iPosition.w<27.5){
      // Hierarchical tree wind: fibrousBark (26) and botanicalFoliage (27) share trunk
      // sway and radial branch oscillation in colour and shadow passes; leaves add flutter.
      float root=clamp(aPosition.y+.5,0.,1.),reach=clamp(length(aPosition.xz)*2.,0.,1.);
      vec2 phasePosition=windResponsive?windPosition.xz:anchor.xz;
      float windAmp=clamp(uWindTime.x,0.,2.)*uWindStrength;
      float phase=uWindTime.y*.85+phasePosition.x*.37+phasePosition.y*.21;
      float trunk=root*root*windAmp*.062*clamp(abs(iScale.y),.25,4.);
      float branchPhase=uWindTime.y*1.95+dot(aPosition.xz,vec2(3.7,-2.9))+phasePosition.x*1.31+phasePosition.y*.89+root*2.1;
      float branch=root*reach*(.35+.65*reach)*windAmp*.038*clamp(min(abs(iScale.x),abs(iScale.y)),.25,3.5);
      vWorld.x+=sin(phase)*trunk+sin(branchPhase)*branch*.82;
      vWorld.z+=cos(phase*.73)*trunk*.65-cos(branchPhase*.83)*branch*.58;
      vWorld.y+=sin(branchPhase*1.15+.6)*branch*.30;
      if(iPosition.w>26.5){
        float flutter=sin(uWindTime.y*5.2+anchor.x*1.9+anchor.z*.43+dot(aPosition,vec3(9.1,6.4,-7.7)))
          *root*(.25+.75*reach)*windAmp*.013*min(abs(iScale.y),2.2);
        vWorld.x+=flutter;vWorld.z-=flutter*.6;vWorld.y+=flutter*.25;
      }
    }`;
    const vent0351=`    }else if(iPosition.w>26.5&&iPosition.w<27.5){
      // The same vertex program drives colour and shadow depth. Roots stay fixed,
      // broad gusts move the stem and a smaller phase moves its free tip.
      float root=clamp(aPosition.y+.5,0.,1.);
      vec2 phasePosition=windResponsive?windPosition.xz:anchor.xz;
      float phase=uWindTime.y*.85+phasePosition.x*.37+phasePosition.y*.21;
      float bend=root*root*uWindTime.x*.075*clamp(abs(iScale.y),.25,4.);
      float tip=sin(uWindTime.y*2.1+anchor.x*1.9+anchor.z*.43+root*4.5)
        *root*root*root*uWindTime.x*.015*min(abs(iScale.y),2.);
      vWorld.x+=sin(phase)*bend+tip;vWorld.z+=cos(phase*.73)*bend*.65-tip*.4;
    }`;
    const compiles=sans.f.shaders.map(h=>h.code);
    assert.equal(compiles.filter(code=>code.includes(gardienGrain)).length,1,nom+' : seul le matériau WebGL2 écarte le grain filtré');
    // FERRO 0.3.53 : la bibliothèque de sols est cuite pour WebGPU seulement (#ifdef FERRO_GROUND_LIBRARY défini
    // par tools/webgpu-shaders.py pour world et worldPhoto) ; WebGL2 garde ses appels GL historiques. On retire
    // des sources compilées exactement les ajouts 0.3.53 pour retrouver les empreintes historiques sans les
    // changer — même discipline que vent0352 → vent0351. Les traces GL ne bougent pas.
    // FERRO 0.3.59 : la couverture complémentaire est vérifiée par les tests de lots.
    // Isoler exactement ses trois ajouts pour continuer de contrôler tous les autres octets.
    const sol0353=code=>code
      .replace('  uniform float uLotBlend;\n','')
      .replace("    // 0.3.71 : au-delà de 3,5, la silhouette complémentaire (un élément observé change de niveau).\n    float blend=vOpacity>3.5?4.-vOpacity:","    float blend=")
      .replace("    // External instanced geometry may share a complementary screen fade with its host.\n    float blend=vOpacity>1.?vOpacity-2.:uLotBlend;\n    if(blend!=0.){\n      // Both silhouettes sample the same pixel, independent of geometry, eye, or time.\n      float cell=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));\n      if(blend>0.?cell>=blend:cell< -blend)discard;\n    }\n",'')
      .replace('abs(iColor.w)>=4.?abs(iColor.w)-2.:','')
      .replace(/#ifdef FERRO_GROUND_LIBRARY\n[\s\S]*?\n#endif\n/g,'')
      .replace(/    \/\/ FERRO 0\.3\.53 : sols naturels du terrain[^\n]*\n    \/\/ teinte de l'hôte[^\n]*\n/g,'')
      .replace(/    \/\/ FERRO 0\.3\.53 : terre, sable[^\n]*\n    \/\/ ajouté[^\n]*\n    bool naturalGround=[^\n]*\n/g,'')
      .replace(/    if\(groundLibrary&&recipe<4\.5\)light\*=cavity;\n/g,'')
      .replace(/      if\(naturalGround\)glint\*=[.]04;\n/g,'')
      .replace(/\*\(naturalGround\?[.]45:1[.]\)/g,'')
      .replace(/\*\(naturalGround\?[.]25:1[.]\)/g,'')
      .replace(/\*\(naturalGround\?[.]2:1[.]\)/g,'')
      .replace(/\|\|emission>[.]5\|\|naturalGround&&puddle<[.]01\)\?0[.]/g,'||emission>.5)?0.')
      .replace(/    \/\/ FERRO 0\.3\.53 : perspective aérienne[^\n]*\n    \/\/ davantage[^\n]*\n    \/\/ les reliefs[^\n]*\n    if\(vOverlay<\.5&&outdoors>\.5\)\{\n[\s\S]*?\n    \}\n/g,'');
    // FERRO 0.3.60 : décalage d'image du fondu (uFrameNoise, nul sans TAA), retiré lui aussi à l'identique.
    const taa0360=code=>code
      .replace("  // TAA (0.3.60) : décalage d'image commun aux deux silhouettes ; l'historique moyenne le tramage en vraie\n  // transparence. Vaut 0 sans TAA (et toujours pour les ombres) : le motif reste alors fixe dans le temps.\n  uniform float uFrameNoise;\n",'')
      .replace('vec2(.06711056,.00583715)))+uFrameNoise);','vec2(.06711056,.00583715))));');
    // FERRO 0.3.61 : catalogue de matières (variantes fractionnaires des recettes), WebGPU seulement. Hors des blocs
    // #ifdef déjà retirés, il ne laisse que ses déclarations neutres, les effets d'ensemble des recettes et deux
    // lignes d'éclairage : on les retire à l'identique.
    const matieres0361=code=>code
      .replace("    // FERRO 0.3.61 : catalogue de matières sur les maillages qui le demandent (variantes fractionnaires). Les dérivées\n    // sont prises ici, hors de toute branche ; les lectures se font ensuite avec des gradients explicites.\n    vec4 libEntry=vec4(-1.,1.,0.,1.);float libNear=0.;vec3 libNormal=geometricNormal;\n",'')
      .replace("    // Effets d'ensemble de la recette (coulures, pied de mur, lichen, mousse, ombre interne du houppier), repris\n    // par les variantes du catalogue par-dessus la couche cuite.\n    vec3 macro=vec3(1.);float macroOcclusion=1.;\n",'')
      .replace(/\n        macro=[^\n]*/g,'')
      .replace('    if(library)n=libNormal;\n    else if(recipe>7.5)n=','    if(recipe>7.5)n=')
      .replace('    if(library&&recipe<4.5)light*=cavity;\n','')
      .replace('if(recipe<.5&&!library&&!lightSoil','if(recipe<.5&&!lightSoil')
      .replace('if(vObject>.5&&m<2.5&&!library){','if(vObject>.5&&m<2.5){');
    // FERRO 0.3.67 : éclat et reflet direct du soleil répartis sur le feuillage, WebGL2 compris. Retirés à l'identique.
    const feuillage0367=["    // 0.3.67 : même raison pour le reflet direct, qui blanchissait les feuilles vues en rasance : réparti, et à leur couleur.\n    if(recipe>6.5&&recipe<7.5)specular*=.22*mix(vec3(1.),base/max(max(base.r,max(base.g,base.b)),.02),.7);\n",
      "      // 0.3.67 : un triangle de feuillage vaut des dizaines de feuilles en désordre ; l'éclat plein le blanchissait d'un bloc.\n      if(recipe>6.5&&recipe<7.5)glint*=.05;\n"];
    for(const ajout of feuillage0367)assert.equal(compiles.filter(code=>code.split(ajout).length===2).length,1,nom+' : le feuillage 0.3.67 ne touche que le monde WebGL2');
    const feuilles0367=code=>feuillage0367.reduce((c,ajout)=>c.replace(ajout,''),code);
    // FERRO 0.3.68 : le vernis automobile renvoie une image nette de l'horizon. Les deux passages de 0.3.42 sont rétablis avant l'empreinte.
    const vernis0368=[["      // 0.3.68 : vernis poli. La nappe est lisse ; seule la courbure sous un pixel l'élargit encore.\n      float coatRough=sqrt(.0100+min(.18,.30*variance));\n",
        '      float coatRough=sqrt(.0324+min(.18,.30*variance));\n'],
      ["      // 0.3.68 : un vernis renvoie une image, pas une teinte. L'horizon s'y découpe en silhouette sombre et inégale sur la\n      // bande claire du ciel bas, plus vive vers le soleil ; le bord s'adoucit avec la courbure et avec l'éloignement.\n      vec2 around=normalize(reflected.xz+vec2(.0001));\n      float skyline=.07+.20*noise(around*4.3+vec2(11.7,5.1))+.07*noise(around*17.+vec2(3.4,27.2));\n      // 0.3.72 : sous une voûte d'arbres (effects.photo proche de 2), le vernis renvoie la lisière et ses trouées, pas le ciel nu.\n      float trees=clamp(uPhoto-1.,0.,1.),crowns=noise(around*9.+vec2(5.7,31.3)+reflected.y*2.3)*.6+noise(around*31.+vec2(17.1,3.9)+reflected.y*6.1)*.4;\n      skyline+=trees*(.10+.62*smoothstep(.30,.62,crowns));\n      float soft=.018+coatRough*.12+fwidth(reflected.y)+trees*.05;\n      float above=smoothstep(skyline-soft,skyline+soft,reflected.y);\n      float facing=max(dot(reflected,uSunDirection),0.),low=exp(-max(reflected.y,0.)*3.2);\n      vec3 coatSky=mix(uSkyTop,uSkyBottom,low)*(.62+.22*low)+uSunColor*(.30*pow(facing,7.)+.55*pow(facing,90.))*sunlight;\n      vec3 coatGround=mix(mix(uAmbient*.10,uAmbient*vec3(.30,.26,.16)*(.5+crowns),trees*smoothstep(0.,.06,reflected.y)),uAmbient*.30,smoothstep(.02,-.30,reflected.y));\n      vec3 coatEnv=mix(inside,mix(coatGround,coatSky,above),outdoors);\n",
        '      vec3 coatEnv=mix(mix(uAmbient*.24,uSkyBottom,.18),sky,smoothstep(-.20,.22,reflected.y));\n      coatEnv=mix(inside,coatEnv,outdoors);\n']];
    const vernis=code=>vernis0368.reduce((c,[neuf,ancien])=>c.replace(neuf,ancien),code);
    // FERRO 0.3.69 : horizon reflété par le mouillé, couchant du ciel et rayons dans l'air. Chaque passage est rétabli avant l'empreinte.
    // Seule l'initialisation des coins du bruit du ciel change en 0.3.98.
    // Revenir au bloc exact précédent pour vérifier l'empreinte des autres octets.
    const nuage0398=`  // FERRO 0.3.98 (BITUME) : un même coin du ciel doit donner le même résultat
  // depuis les quatre mailles, y compris aux coordonnées négatives.
  // Le hachage reste entier jusqu'à la conversion des 24 bits de poids fort.
  precision highp int;
  float cloudCorner(ivec2 cell){
    uint h=uint(cell.x)*0x9e3779b1u+uint(cell.y)*0x85ebca77u+0x68bc21ebu;
    h=(h^(h>>16u))*0x7feb352du;
    h=(h^(h>>15u))*0x846ca68bu;
    return float((h^(h>>16u))>>8u)*(1./16777216.);
  }
  float noise(vec2 p){
    ivec2 a=ivec2(floor(p));
    vec2 b=fract(p);b=b*b*(3.-2.*b);
    return mix(mix(cloudCorner(a),cloudCorner(a+ivec2(1,0)),b.x),
               mix(cloudCorner(a+ivec2(0,1)),cloudCorner(a+ivec2(1)),b.x),b.y);
  }
`;
    assert.equal(compiles.filter(c=>c.includes(nuage0398)).length,1,nom+' : hachage entier du ciel');
    const couchant0369=[
      [nuage0398,`  float noise(vec2 p){
    vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
    return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),mix(hash(a+vec2(0.,1.)),hash(a+vec2(1.)),b.x),b.y);
  }
`],
      // 0.3.94 : ménisque des perles, peinture et gomme mouillées. Rétablir exactement les sources précédentes.
      ["          // La couche mouillée absorbe une partie du retour diffus. Garder les\n          // petites trouées du ciel plus lumineuses que les masses de feuillage.\n          color*=1.-lacquer*wet*(.21-.12*clearing);\n          color+=trees*gloss*highlight*(.13+.97*clearing)*(.032+.72*wet)*(1.-.35*sheet);\n", "          color+=trees*gloss*highlight*(.22+.78*clearing)*(.032+.72*wet)*(1.-.35*sheet);\n"],
      ["            ((.012+.026*clearing)*shoulder+(.13+1.36*shoulder)*fleck)*smoothstep(.02,.39,lift);\n", "            ((.012+.026*clearing)*shoulder+(.13+.92*shoulder)*fleck)*smoothstep(.02,.39,lift);\n"],
      ["      if(vMaterial==7.){\n        // À courte portée, la piste de roulement renvoie une bande de ciel\n        // étroite qui se déplace avec la tête et suit le bombé du pneu.\n        float glancing=pow(1.-clamp(nv,0.,1.),4.);\n        float film=rainSkin*(1.-smoothstep(2.5,4.8,distanceToEye));\n        float band=1.-smoothstep(.08,.38,abs(reflected.y-.24));\n        color*=1.-film*(.33-.18*glancing);\n        color+=film*band*smoothstep(.32,.90,n.y)*(uSkyBottom*.072+uSunColor*.047)*(.24+.76*glancing);\n      }\n", ""],
      ["        // Le flanc vertical reçoit moins de ciel que la bande polie. Éviter\n        // de brûler son grain au couchant, surtout sur le congé de l'épaule.\n        float sidewall=smoothstep(.13,.74,abs(vSurfaceNormal.z));\n        float weight=closeTyre*damp;\n        color*=1.-weight*(.25+.15*sidewall);\n        color/=1.+weight*sidewall*dot(color,vec3(.30,.55,.15))*2.4;\n", ""],
      ["    // 0.3.94 : calottes d'eau du poste. La teinte provient de la pièce\n    // mouillée. Le ménisque réfléchit la voûte, le centre laisse voir le\n    // support. L'angle solide du pixel adoucit le reflet des petites perles.\n    if(objectPhoto&&vMaterial==19.375){\n      float incidence=clamp(dot(view,geometricNormal),0.,1.);\n      float fresnel=.0204+.9796*pow(1.-incidence,5.);\n      vec3 ray=reflect(-view,geometricNormal);\n      float cone=min(.8,length(fwidth(geometricNormal)));\n      float sky=smoothstep(.12-.34*cone,.46+.32*cone,ray.y);\n      float sun=pow(max(0.,dot(ray,uSunDirection)),mix(76.,9.,cone));\n      vec3 radiance=mix(uAmbient*.12,uSkyBottom*.92+uSunColor*.18,sky);\n      vec3 through=tintRGB*(uAmbient*.94+uSunColor*(.09+.34*sunlight));\n      float lip=1.-smoothstep(.06,.68,incidence);\n      color=mix(through*(.73+.24*incidence),radiance,.83*fresnel);\n      color+=radiance*sky*(.094+.37*lip)+uSunColor*sun*(.16+.63*sunlight)/(1.+3.*cone);\n    }\n", ""],
      // 0.3.86 : lumière de la voûte sur la piste, la laque, la gomme et le cuir.
      ["        color*=mix(1.,.51+.27*pebble+.22*worn,nearWheel);\n        // Le même film se prolonge sur le congé entre piste de roulement et\n        // flanc. Les micro-facettes tournent, la voûte reste dans le monde.\n        float roll=smoothstep(.03,.54,abs(vSurfaceNormal.z));\n        float fringe=smoothstep(.61,.88,pebble)*smoothstep(.34,.75,worn);\n        vec3 lightRim=uSkyBottom*.56+uSunColor*vec3(.27,.20,.14)*(.38+.62*toSun);\n        color+=bounced*wet*(.062+.17*crown+.34*rim+.30*band*crown);\n        color+=lightRim*wet*crown*(.21*roll+.32*rim+fringe*(.24+.72*rim));\n        color+=wet*(.057+.48*rim)*crown*(uAmbient+.37*softSky);\n",
        "        color*=mix(1.,.51+.27*pebble+.22*worn,nearWheel);\n        color+=bounced*wet*(.059+.14*crown+.30*rim+.26*band*crown);\n"],
      ["      // Filtrer à la taille du pixel pour ne pas faire scintiller le lointain.\n      float scatter=0.,openWater=0.,roughSky=0.;\n      float nearRoad=1.-smoothstep(8.,52.,distanceToEye);\n",
        "      // Filtrer à la taille du pixel pour ne pas faire scintiller le lointain.\n      float scatter=0.;\n"],
      ["        float span=max(length(dFdx(vWorld.xz)),length(dFdy(vWorld.xz)));\n        float resolved=1.-smoothstep(.018,.19,span);\n        // L'empreinte d'un pixel s'allonge en profondeur à l'horizon.\n        // Élargir le reflet dans cette direction, sans figer une colonne\n        // de ciel à un azimut fixe dès que le gravier devient sous-pixel.\n        openWater=1.-smoothstep(.08,.78,span);\n        roughSky=noise(vWorld.xz*.78+vec2(6.7,1.9));\n        vec2 perturb=vec2(roughSky,noise(vWorld.zx*vec2(1.7,2.2)))-.5;\n        if(resolved>0.)perturb=mix(perturb,vec2(noise(vWorld.xz*vec2(7.6,9.7)),noise(vWorld.zx*vec2(16.1,13.2)))-.5,.72*resolved);\n        scatter=(.38+.62*openStone)*(1.-.55*puddle)*resolved;\n        bearing=normalize(bearing+perturb*(.09*scatter+.065*openWater));\n",
        "        float span=max(length(dFdx(vWorld.xz)),length(dFdy(vWorld.xz)));\n        float resolved=1.-smoothstep(.015,.12,span);\n        vec2 perturb=vec2(noise(vWorld.xz*vec2(7.6,9.7)),noise(vWorld.zx*vec2(16.1,13.2)))-.5;\n        scatter=(1.-.78*puddle)*resolved;\n        bearing+=perturb*.075*scatter;\n"],
      ["      float gap=noise(bearing*26.+vec2(7.3,19.1)+height*1.2)*.56+noise(bearing*92.+vec2(2.9,41.7)+height*1.9)*.44;\n      float sunArc=pow(facing,8.);\n      if(trackAsphalt){\n        float glade=smoothstep(.47,.75,gap+.095*sunArc+.16*(roughSky-.5));\n        float average=.23+.17*sunArc;\n        gap=mix(average,glade,openWater*(.30+.70*nearRoad));\n      }else gap=smoothstep(.55,.67,gap+.13*sunArc);\n",
        "      float gap=noise(bearing*26.+vec2(7.3,19.1)+height*1.2)*.56+noise(bearing*92.+vec2(2.9,41.7)+height*1.9)*.44;\n      gap=smoothstep(.55,.67,gap+.13*pow(facing,8.));\n"],
      ["      vec3 gold=softSky*(.55+.80*gap)+uSunColor*vec3(1.,.84,.58)*(.016*pow(facing,5.)+.30*pow(facing,22.)+.75*pow(facing,90.))*gap*stone*pool;\n      float gilded=max(canopy,exp(-height*6.));\n      if(trackAsphalt)gilded*=.47+.53*facing*facing;\n      vec3 horizon=mix(softSky*.40,mix(sky*.62,gold,gilded),open);\n",
        "      vec3 gold=softSky*(.55+.80*gap)+uSunColor*vec3(1.,.84,.58)*(.016*pow(facing,5.)+.30*pow(facing,22.)+.75*pow(facing,90.))*gap*stone*pool;\n      vec3 horizon=mix(softSky*.40,mix(sky*.62,gold,max(canopy,exp(-height*6.))),open);\n"],
      ["      // Les stries courtes restent attachées au bitume à mesure que le pilote avance.\n      if(trackAsphalt&&canopy>.0&&nearRoad>0.){\n",
        "      // Les stries courtes restent attachées au bitume à mesure que le pilote avance.\n      if(trackAsphalt&&canopy>.0){\n        float nearRoad=1.-smoothstep(8.,52.,distanceToEye);\n"],
      ["        float streak=smoothstep(.45,.81,.33*gap+.38*fleck+.29*glade);\n        horizon*=mix(1.,.58+.47*glade+.20*fleck,nearRoad);\n",
        "        float streak=smoothstep(.45,.81,.33*gap+.38*fleck+.29*glade);\n        horizon*=.58+.47*glade+.20*fleck;\n"],
      ["        sheen*=mix(1.,.36+.56*fleck+.72*glade+.34*glimmer,nearRoad)*(.95-.22*scatter);\n        // À incidence rasante, les crêtes élargissent les trouées même en\n        // contre-jour. Le liant nu et la peinture ne portent pas le même reflet.\n        float skySlit=smoothstep(.35,.76,glade*.42+fleck*.21+.37*gap);\n        float ripple=mix(.64,1.31,fleck)+.47*glimmer;\n        vec3 skylight=.72*softSky+.49*uAmbient+\n          uSunColor*vec3(.21,.17,.13)*(.22+.35*sunArc);\n        float facet=nearRoad*canopy*trackExposed*(.52+.48*openStone);\n        horizon+=skylight*facet*ripple*(.19+.45*skySlit+.39*glimmer);\n        color+=rainSkin*facet*skylight*(.053+.091*skySlit)*(.42+.58*stone);\n",
        "        sheen*=mix(1.,.36+.56*fleck+.72*glade+.34*glimmer,nearRoad)*(.95-.22*scatter);\n"],
      ["      float film=rainSkin*sheen*(.035+.965*pow(1.-nv,trackAsphalt?3.:5.));\n      color=mix(color*(trackAsphalt?1.-(.30+.12*puddle)*rainSkin:1.),horizon,clamp(film,0.,.92));\n",
        "      float film=rainSkin*sheen*(.035+.965*pow(1.-nv,trackAsphalt?3.:5.));\n      color=mix(color*(trackAsphalt?1.-.52*rainSkin:1.),horizon,clamp(film,0.,.92));\n"],
      ["        // qu'une trouée trace une ligne continue sur une tôle presque plane.\n        // Le reflet d'un ciel presque tangent au capot ne doit pas filer\n        // à l'infini. Intersecter une voûte arrondie, puis filtrer séparément\n        // les feuilles et les masses de branches sur l'empreinte projetée.\n        vec2 ray=(vWorld.xz+reflected.xz*(5.2*inversesqrt(.38+lift*lift)))*vec2(5.2,7.4);\n        float cone=max(length(dFdx(ray)),length(dFdy(ray)));\n        float blur=smoothstep(.26,1.36,cone);\n",
        "        // qu'une trouée trace une ligne continue sur une tôle presque plane.\n        vec2 ray=(vWorld.xz+reflected.xz*(3.8/max(.22,lift)))*vec2(5.2,7.4);\n        float blur=smoothstep(.22,1.3,length(fwidth(ray)));\n"],
      ["        float speck=mix(noise(ray+vec2(7.7,9.3)),.5,blur);\n        float crown=mix(noise(ray*.38+vec2(2.4,8.7)),.5,smoothstep(.7,3.6,cone));\n        float clearing=smoothstep(.52,.72,.18*leaves+.46*speck+.36*crown);\n",
        "        float speck=mix(noise(ray+vec2(7.7,9.3)),.5,blur);\n        float crown=noise(ray*.38+vec2(2.4,8.7));\n        float clearing=smoothstep(.52,.71,.22*leaves+.42*speck+.36*crown);\n"],
      ["        vec3 highlight=uSkyBottom*.74+uSunColor*vec3(.86,.78,.62)*(.14+.58*pow(toward,4.));\n        float lacquer=1.-smoothstep(2.1,4.,distanceToEye);\n        float broad=1.-smoothstep(.15,.83,abs(vSurfaceNormal.z));\n        float sheet=wet*lacquer*broad;\n        color+=highlight*sheen*trees*slit*(.042+.955*clearing)*(1.-.69*sheet);\n",
        "        vec3 highlight=uSkyBottom*.74+uSunColor*vec3(.86,.78,.62)*(.14+.58*pow(toward,4.));\n        color+=highlight*sheen*trees*slit*(.045+.955*clearing);\n"],
      ["        if(vMaterial==17.125){\n          // Une tôle bombée renvoie le ciel sur les épaulements. Le film\n          // conserve de petites trouées franches à côté du reflet diffus.\n",
        "        if(vMaterial==17.125){\n          // Le bourrelet du cockpit passe du reflet des arbres à celui du ciel.\n"],
      ["          float gloss=pow(1.-nv,2.)*smoothstep(.42,.88,lift);\n          float shoulder=smoothstep(.12,.67,abs(vSurfaceNormal.z))*smoothstep(-.04,.38,n.y);\n          float fleck=smoothstep(.61,.86,.54*speck+.31*crown+.15*leaves);\n          color+=trees*gloss*highlight*(.22+.78*clearing)*(.032+.72*wet)*(1.-.35*sheet);\n          color+=trees*lacquer*wet*(uSkyBottom*.82+uSunColor*vec3(.39,.32,.26))*\n            ((.012+.026*clearing)*shoulder+(.13+.92*shoulder)*fleck)*smoothstep(.02,.39,lift);\n          // La partie roulée renvoie la lisière latérale même quand le\n          // rayon descend vers le sol. La pente du métal commande le filet.\n          float arc=exp(-pow(abs(abs(vSurfaceNormal.z)-.735)/.128,2.));\n          float shine=pow(1.-clamp(nv,0.,1.),2.)*lacquer*wet*trees;\n          color+=shine*(uSkyBottom*.71+uSunColor*vec3(.55,.43,.32))*\n            ((.062+.15*clearing+.53*fleck)*arc+.041*broad);\n",
        "          float gloss=pow(1.-nv,2.)*smoothstep(.42,.88,lift);\n          color+=trees*gloss*highlight*(.22+.78*clearing)*(.032+.72*wet);\n"],
      ["    roughness=min(.98,sqrt(roughness*roughness+min(.16,max(dot(ndx,ndx),dot(ndy,ndy))*.28)));\n    float puddle=0.,openStone=0.;\n",
        "    roughness=min(.98,sqrt(roughness*roughness+min(.16,max(dot(ndx,ndx),dot(ndy,ndy))*.28)));\n    float puddle=0.;\n"],
      ["      puddle=wet*pool;\n      // L'eau remplit les creux avant d'atteindre les pointes des granulats.\n      // Conserver l'état du liant avant d'aplanir la normale sous le film.\n      if(trackAsphalt)openStone=trackExposed*clamp(.65+2.8*(roughness-.82),.12,1.)*(1.-.86*pool);\n",
        "      puddle=wet*pool;\n"],
      ["    // Les hautes fréquences sont filtrées par la largeur réelle du pixel.\n    if(uPhoto>.5&&trackAsphalt&&distanceToEye<24.){\n",
        "    // Les hautes fréquences sont filtrées par la largeur réelle du pixel.\n    if(uPhoto>.5&&trackAsphalt&&rainSkin<.8&&distanceToEye<24.){\n"],
      ["      // Les deux tailles de pierre s'effacent indépendamment à distance.\n      vec2 stepXZ=vec2(length(dFdx(vWorld.xz)),length(dFdy(vWorld.xz)));\n      float footprint=max(stepXZ.x,stepXZ.y);\n      float across=min(stepXZ.x,stepXZ.y);\n      float resolved=mix(1.-smoothstep(.004,.023,footprint),\n        (1.-smoothstep(.0025,.013,across))*(1.-smoothstep(.014,.045,footprint)),rainSkin);\n",
        "      // Les deux tailles de pierre s'effacent indépendamment à distance.\n      float footprint=max(length(dFdx(vWorld.xz)),length(dFdy(vWorld.xz)));\n      float resolved=1.-smoothstep(.004,.023,footprint);\n"],
      ["      float gravel=noise(vWorld.xz*324.+vec2(17.9,42.6));\n      float stone=((grit-.5)*resolved*.68+(gravel-.5)*fine*.72)*(1.-smoothstep(18.,24.,distanceToEye));\n",
        "      float gravel=noise(vWorld.xz*324.+vec2(17.9,42.6));\n      float stone=(grit-.5)*resolved*.68+(gravel-.5)*fine*.72;\n"],
      ["        float facets=(.34+.66*sunlight)*smoothstep(.10,.38,stone);\n        color+=rainSkin*facets*(uSkyBottom*.16+uSunColor*vec3(.058,.041,.028))*(1.+openStone*.85);\n",
        "        float facets=(.34+.66*sunlight)*smoothstep(.10,.38,stone);\n        color+=rainSkin*facets*(uSkyBottom*.16+uSunColor*vec3(.058,.041,.028));\n"],
      ["        float bounce=closeTyre*(.19+.81*duskSky)*(.72+.28*damp);\n        bounce*=1.-.39*damp*smoothstep(.20,.74,abs(vSurfaceNormal.z));\n",
        "        float bounce=closeTyre*(.19+.81*duskSky)*(.72+.28*damp);\n"],
      ["        vec2 hide=vSurface.xy+vSurface.z*vec2(.35,.8);\n        float pores=(noise(hide*580.)-.5)*(1.-smoothstep(.001,.003,pixelSpan));\n        float grainHide=noise(hide*86.);\n        float leather=(1.+.32*pores)*(.84+.29*grainHide);\n",
        "        vec2 hide=vSurface.xy+vSurface.z*vec2(.35,.8);\n        float leather=1.+.36*(noise(hide*580.)-.5)*(1.-smoothstep(.001,.003,pixelSpan));\n        leather*=.82+.31*noise(hide*86.);\n"],
      ["        color*=leather*wrap;\n        // Les replis des gants sont plus lustrés que le cuir noir du volant.\n        // La lumière rasante provient du ciel, sans émission sur le tissu.\n        float pale=smoothstep(.055,.36,max(base.r,base.g));\n        float crease=pow(max(0.,dot(n,normalize(view+vec3(0.,.74,0.)+uSunDirection*.46))),38.);\n        float sheen=(.58+.59*grainHide+.54*pores)*pale*top;\n        color+=sheen*(uSkyBottom*.46+uSunColor*vec3(.14,.11,.08))*(.36*crease+.054*edge);\n",
        "        color*=leather*wrap;\n"],
      ["    float reflection=(vOverlay>.5||emission>.5||naturalGround&&puddle<.01)?0.:clamp((1.-roughness)*(.13+metalness*.6)+puddle*.30,0.,.75);\n    if(uPhoto>.5&&trackAsphalt)reflection*=mix(.48,1.,smoothstep(.05,.52,puddle))*(1.-.65*openStone*rainSkin);\n",
        "    float reflection=(vOverlay>.5||emission>.5||naturalGround&&puddle<.01)?0.:clamp((1.-roughness)*(.13+metalness*.6)+puddle*.30,0.,.75);\n    if(uPhoto>.5&&trackAsphalt)reflection*=mix(.48,1.,smoothstep(.05,.52,puddle));\n"],
      // 0.3.85 : diffusion sur enrobé humide et lumière de la gomme polie.
      ["      float toSun=max(dot(n,normalize(uSunDirection)),0.),lively=pow(fract(draw*211.7),5.);\n      // 0.3.85 : bande de roulement polie. L'usure tourne avec la roue, le\n      // reflet de ciel reste lié à la normale. Épargner le fond des rainures.\n      if(vMaterial==7.&&distanceToEye<4.8){\n        float footprint=max(length(dFdx(skin)),length(dFdy(skin)));\n        float fineWear=1.-smoothstep(.0012,.0048,footprint);\n        float pebble=mix(.5,rubberNoise(skin*298.),fineWear);\n        float worn=rubberNoise(skin*41.);\n        float polish=(.64+.72*worn)*(.74+.52*pebble);\n        float crown=smoothstep(.22,.96,n.y);\n        float rim=pow(1.-clamp(nv,0.,1.),4.);\n        float band=exp(-pow(abs(reflect(-view,n).y-.42)/.26,2.));\n        float nearWheel=1.-smoothstep(2.5,4.8,distanceToEye);\n        float wet=rainSkin*nearWheel*polish;\n        vec3 bounced=uAmbient*.70+uSkyBottom*.28+uSunColor*vec3(.11,.095,.07)*(.30+.70*toSun);\n        color*=mix(1.,.51+.27*pebble+.22*worn,nearWheel);\n        color+=bounced*wet*(.059+.14*crown+.30*rim+.26*band*crown);\n      }\n",
        "      float toSun=max(dot(n,normalize(uSunDirection)),0.),lively=pow(fract(draw*211.7),5.);\n"],
      ["      // de l'axe du soleil, la route rend un ciel presque gris : l'or reste dans les traînées.\n      // Les irrégularités du film d'eau dévient les rayons hors des flaques.\n      // Filtrer à la taille du pixel pour ne pas faire scintiller le lointain.\n      float scatter=0.;\n      if(trackAsphalt){\n        float span=max(length(dFdx(vWorld.xz)),length(dFdy(vWorld.xz)));\n        float resolved=1.-smoothstep(.015,.12,span);\n        vec2 perturb=vec2(noise(vWorld.xz*vec2(7.6,9.7)),noise(vWorld.zx*vec2(16.1,13.2)))-.5;\n        scatter=(1.-.78*puddle)*resolved;\n        bearing+=perturb*.075*scatter;\n      }\n",
        "      // de l'axe du soleil, la route rend un ciel presque gris : l'or reste dans les traînées.\n"],
      ["        horizon+=nearRoad*canopy*pool*warm*(streak*(.71+.64*glimmer)+glimmer*gap*1.56);\n        // Les creux renvoient le ciel, les pointes des granulats le dispersent.\n        sheen*=mix(1.,.36+.56*fleck+.72*glade+.34*glimmer,nearRoad)*(.95-.22*scatter);\n",
        "        horizon+=nearRoad*canopy*pool*warm*(streak*(.71+.64*glimmer)+glimmer*gap*1.56);\n        sheen*=1.+nearRoad*(.23+.46*fleck);\n"],
      ["      float flash=smoothstep(.15,.55,stone)*(.14+.86*sunlight);\n      color*=1.+stone*mix(.85,1.52,rainSkin)*(1.-.73*puddle);\n      color+=uSunColor*vec3(.90,.92,.89)*flash*(.043+.095*duskSky)*(1.-.5*rainSkin);\n      if(rainSkin>.02){\n        float facets=(.34+.66*sunlight)*smoothstep(.10,.38,stone);\n        color+=rainSkin*facets*(uSkyBottom*.16+uSunColor*vec3(.058,.041,.028));\n      }\n",
        "      float flash=smoothstep(.15,.55,stone)*(.14+.86*sunlight);\n      color*=1.+stone*.85*(1.-rainSkin);\n      color+=uSunColor*vec3(.90,.92,.89)*flash*(.043+.095*duskSky)*(1.-rainSkin);\n"],
      ["    float reflection=(vOverlay>.5||emission>.5||naturalGround&&puddle<.01)?0.:clamp((1.-roughness)*(.13+metalness*.6)+puddle*.30,0.,.75);\n    if(uPhoto>.5&&trackAsphalt)reflection*=mix(.48,1.,smoothstep(.05,.52,puddle));\n",
        "    float reflection=(vOverlay>.5||emission>.5||naturalGround&&puddle<.01)?0.:clamp((1.-roughness)*(.13+metalness*.6)+puddle*.30,0.,.75);\n"],
      // 0.3.84 : grain de gomme volumique, teinte du jour et instruments sous verre.
      ["      mix(hash(a+vec2(0,1)),hash(a+vec2(1,1)),b.x),b.y);\n  }\n  // 0.3.84 : interpolation de deux coupes d'un bruit volumique. Une projection\n  // unique sur le plan de la roue étirait le grain en longues traînées au roulage.\n  float rubberNoise(vec3 p){\n    float z=floor(p.z),t=fract(p.z);\n    const vec2 stepZ=vec2(23.,71.);\n    vec2 uv=p.xy+stepZ*z;\n    return mix(noise(uv),noise(uv+stepZ),t*t*(3.-2.*t));\n",
        "      mix(hash(a+vec2(0,1)),hash(a+vec2(1,1)),b.x),b.y);\n"],
      ["        vec3 tyre=vLocal*vDimensions;\n        float span=max(length(dFdx(tyre)),length(dFdy(tyre)));\n        float resolved=1.-smoothstep(.0012,.0052,span);\n        float wear=.50,bead=.50,patches=.50;\n        if(resolved>0.){\n          wear=mix(.50,rubberNoise(tyre*346.),resolved);\n          bead=mix(.50,rubberNoise(tyre*189.+vec3(4.5,8.2,2.4)),resolved);\n        }\n        if(span<.032)patches=mix(rubberNoise(tyre*58.),.5,smoothstep(.008,.032,span));\n        float flecks=smoothstep(.68,.90,bead)*(.12+.88*wear);\n        float film=(.22+1.06*patches)*(.52+.96*wear);\n",
        "        vec3 tyre=vLocal*vDimensions;\n        vec2 st=tyre.xy+tyre.z*vec2(.714,-.861);\n        float resolved=1.-smoothstep(.0012,.006,length(fwidth(st)));\n        float wear=mix(.50,noise(st*346.),resolved);\n        float bead=mix(.50,noise(st*189.+vec2(4.5,8.2)),resolved);\n        float flecks=smoothstep(.71,.96,bead)*(.12+.88*wear);\n        float film=(.39+.72*noise(st*41.))*(.62+.76*wear);\n"],
      ["        // La crête humide reflète aussi la trouée du ciel, même à l'ombre du stand.\n        // La lumière diffuse du jour est plus intense que celle du couchant.\n        // Seule la pellicule sur la crête humide peut la renvoyer en plein.\n        float bounce=closeTyre*(.19+.81*duskSky)*(.72+.28*damp);\n        color+=bounce*day*vec3(1.09,.93,.82)*(.050+.053*top+.44*crown+.64*horizon*crown)*film;\n        color+=bounce*skyBand*(.22*grazingBand+.81*rimBand+.24*damp*horizon)*film*top;\n        color+=skyBand*flecks*crown*(.10+2.61*damp+(.09+.33*damp)*closeTyre);\n        color+=skyBand*closeTyre*duskSky*pow(max(0.,n.y),12.)*film*(.24+.19*damp);\n",
        "        // La crête humide reflète aussi la trouée du ciel, même à l'ombre du stand.\n        color+=closeTyre*day*vec3(1.09,.93,.82)*(.054+.058*top+.44*crown+.64*horizon*crown)*film;\n        color+=closeTyre*skyBand*(.20*grazingBand+.54*rimBand+.23*damp*horizon)*film*top;\n        color+=skyBand*flecks*crown*(.35+2.25*damp+.66*closeTyre);\n"],
      ["      }\n    }\n    // Cadran émaillé sous une glace bombée, en retrait de la lunette.\n    // Les graduations et aiguilles sont des pièces indépendantes au-dessus du fond.\n    if(objectPhoto&&vMaterial==18.0625){\n      vec2 dial=vLocal.zy*2.;\n      float r=length(dial);\n      float recess=smoothstep(.68,.99,r)*(.56+.31*dial.y);\n      float sag=dot(dial,dial)*.065;\n      float upper=reflected.y+.24*dial.y-sag;\n      float gleam=exp(-pow(abs(upper-.38)/.067,2.));\n      vec3 glaze=uSkyBottom*.084+uAmbient*.17;\n      color=base*uAmbient*(.75-.36*dial.y)*(1.-recess)+glaze*(.055+.42*gleam)*(.96-.53*r);\n",
        "      }\n"],
      // 0.3.83 : réflexion sur les pneus et les métaux proches, grain de la chaussée et ombre portée.
      ["        horizon*=.58+.47*glade+.20*fleck;\n        vec3 warm=softSky*vec3(.95,.74,.57)+uSunColor*vec3(.58,.39,.24)*(.27+.73*facing);\n        // Une trouée se fragmente en éclats espacés, au lieu de produire une colonne uniforme.\n        float glimmer=smoothstep(.57,.84,fleck*.58+glade*.42);\n        horizon+=nearRoad*canopy*pool*warm*(streak*(.71+.64*glimmer)+glimmer*gap*1.56);\n",
        "        horizon*=.58+.47*glade+.20*fleck;\n        horizon+=nearRoad*canopy*pool*(softSky*.54+uSunColor*vec3(.48,.33,.22)*(.32+.68*facing))*streak;\n"],
      ["        float stripe=.032/width*exp(-band*band);\n        float closeTrim=1.-smoothstep(2.6,4.4,distanceToEye);\n        color+=stripe*(uSkyBottom*1.14+uSunColor*.48)*(.34+.66*sunlight+.86*closeTrim);\n        color+=closeTrim*(uAmbient*.25+uSkyBottom*.115)*smoothstep(-.25,.78,n.y);\n",
        "        float stripe=.032/width*exp(-band*band);\n        color+=stripe*(uSkyBottom*.98+uSunColor*.32)*(.34+.66*sunlight);\n"],
      ["        float wet=clamp(uWeather.x,0.,1.);\n        float sheen=(.32+.68*pow(1.-nv,2.))*(vMaterial==17.125?.62+1.50*wet:.104);\n",
        "        float wet=clamp(uWeather.x,0.,1.);\n        float sheen=(.32+.68*pow(1.-nv,2.))*(vMaterial==17.125?.46+.75*wet:.078);\n"],
      ["        color+=highlight*sheen*trees*slit*(.045+.955*clearing);\n        if(vMaterial==17.125){\n          // Le bourrelet du cockpit passe du reflet des arbres à celui du ciel.\n          float gloss=pow(1.-nv,2.)*smoothstep(.42,.88,lift);\n          color+=trees*gloss*highlight*(.22+.78*clearing)*(.032+.72*wet);\n        }\n",
        "        color+=highlight*sheen*trees*slit*(.045+.955*clearing);\n"],
      ["    float leafBack=m>10.5&&m<11.5&&recipe<6.5?max(dot(-n,uSunDirection),0.)*.24:0.;\n    // Une caméra placée à la tête du pilote ne dessine pas son casque.\n    // À soleil rasant dans le dos, la tête et les épaules occultent néanmoins\n    // le faisceau direct sur les mains et les instruments, pas sur les roues.\n    if(vObject>.5&&vOverlay<.5&&uPhoto>.5&&outdoors>.5&&distanceToEye<1.86){\n      float backlight=smoothstep(.42,.79,dot(view,normalize(uSunDirection)));\n      float shoulder=(1.-smoothstep(1.28,1.86,distanceToEye))*(1.-smoothstep(.20,.56,uSunDirection.y));\n      sunlight*=1.-backlight*shoulder;\n    }\n",
        "    float leafBack=m>10.5&&m<11.5&&recipe<6.5?max(dot(-n,uSunDirection),0.)*.24:0.;\n"],
      ["    if(uPhoto>.5&&trackAsphalt&&rainSkin<.8&&distanceToEye<24.){\n      // Le granulat apparaît par facettes dans la nappe de lumière incidente.\n      // Les deux tailles de pierre s'effacent indépendamment à distance.\n      float footprint=max(length(dFdx(vWorld.xz)),length(dFdy(vWorld.xz)));\n      float resolved=1.-smoothstep(.004,.023,footprint);\n      float fine=1.-smoothstep(.0012,.009,footprint);\n      float grit=noise(vWorld.xz*143.+vec2(4.7,8.1));\n      float gravel=noise(vWorld.xz*324.+vec2(17.9,42.6));\n      float stone=(grit-.5)*resolved*.68+(gravel-.5)*fine*.72;\n      float flash=smoothstep(.15,.55,stone)*(.14+.86*sunlight);\n      color*=1.+stone*.85*(1.-rainSkin);\n      color+=uSunColor*vec3(.90,.92,.89)*flash*(.043+.095*duskSky)*(1.-rainSkin);\n",
        "    if(uPhoto>.5&&trackAsphalt&&rainSkin<.8&&distanceToEye<24.){\n      float resolu=1.-smoothstep(.004,.016,pixelSpan);\n      float grit=noise(vWorld.xz*154.+vec2(4.7,8.1));\n      float flash=smoothstep(.72,.93,grit)*(.16+.84*sunlight);\n      color*=1.+(grit-.5)*.49*resolu*(1.-rainSkin);\n      color+=uSunColor*flash*resolu*(1.-rainSkin)*.05;\n"],
      ["      if(vMaterial==7.25){\n        // 0.3.83 : la gomme retient un film irrégulier entre ses deux épaules.\n        // Le reflet est orienté par le ciel et le regard. Le grain et les perles\n        // restent dans le repère du pneu, y compris au braquage et au roulage.\n        float damp=clamp(uWeather.x,0.,1.),closeTyre=1.-smoothstep(2.6,4.8,distanceToEye);\n        vec3 tyre=vLocal*vDimensions;\n        vec2 st=tyre.xy+tyre.z*vec2(.714,-.861);\n        float resolved=1.-smoothstep(.0012,.006,length(fwidth(st)));\n        float wear=mix(.50,noise(st*346.),resolved);\n        float bead=mix(.50,noise(st*189.+vec2(4.5,8.2)),resolved);\n        float flecks=smoothstep(.71,.96,bead)*(.12+.88*wear);\n        float film=(.39+.72*noise(st*41.))*(.62+.76*wear);\n        float rimBand=pow(1.-clamp(nv,0.,1.),5.)*top;\n        float grazingBand=pow(max(0.,dot(n,normalize(view+vec3(0.,1.4,0.)))),19.);\n        float horizon=exp(-pow(abs(reflect(-view,n).y-.34)/.23,2.));\n        float towardsSun=max(dot(-view,normalize(uSunDirection)),0.);\n        float crown=smoothstep(.34,.98,n.y);\n        vec3 skyBand=day+uSunColor*vec3(.39,.31,.26)*(.12+.31*towardsSun)*(.4+.6*sunlight);\n        color*=mix(1.,.53+.15*crown,damp*(1.-closeTyre))*(.86+.26*wear);\n        color+=day*(.008+.017*top+.026*crown+.039*top*edge)+uSunColor*rimBand*rimBand*.11;\n        color*=1.-.36*crown*(1.-damp)*(1.-closeTyre);\n        color+=skyBand*film*(.025*crown+.090*rimBand+.067*grazingBand)*(.35+.65*top);\n        color+=damp*skyBand*(.011+.063*crown+.134*grazingBand+.29*rimBand)*film;\n        // La crête humide reflète aussi la trouée du ciel, même à l'ombre du stand.\n        color+=closeTyre*day*vec3(1.09,.93,.82)*(.054+.058*top+.44*crown+.64*horizon*crown)*film;\n        color+=closeTyre*skyBand*(.20*grazingBand+.54*rimBand+.23*damp*horizon)*film*top;\n        color+=skyBand*flecks*crown*(.35+2.25*damp+.66*closeTyre);\n",
        "      if(vMaterial==7.25){\n        float damp=clamp(uWeather.x,0.,1.);\n        float grazingBand=pow(max(0.,dot(n,normalize(view+vec3(0.,1.4,0.)))),12.);\n        color+=day*(.009+.016*top+.046*top*edge)+uSunColor*edge*edge*edge*top*.065;\n        color+=damp*day*(.036+.12*top+.21*grazingBand)*(.58+.42*noise(vSurface.xy*42.+vSurface.z*65.));\n"],
      ["      color*=vec3(.79,.73,.68)*(.85+.30*n.y);\n      // La direction d'usinage suit la pièce à chaque rotation du volant.\n      vec3 part=vLocal*vDimensions;\n      float scratch=mix(noise(part.yz*vec2(2150.,86.)),.5,smoothstep(.00045,.0019,pixelSpan));\n      color*=.85+.30*scratch;\n      color+=glint*(.32*stripe+.34*rim+.078*max(0.,reflected.y));\n",
        "      color*=vec3(.79,.73,.68)*(.85+.30*n.y);\n      color+=glint*(.10*stripe+.14*rim+.06*max(0.,reflected.y));\n"],
      ["        float brushed=pow(abs(dot(radial,normalize(vec2(.62,.78)))),7.);\n        float rings=length(part.yz)*1075.;\n        float lathe=cos(6.283185*rings)*(1.-smoothstep(.26,.65,fwidth(rings)));\n        color+=glint*(.012+.124*brushed)*(.94+.26*lathe);\n",
        "        float brushed=pow(abs(dot(radial,normalize(vec2(.62,.78)))),7.);\n        color+=glint*(.016+.088*brushed);\n"],
      // 0.3.82 : laques, métal, cuir et gomme des véhicules. Reflets et granularité de la chaussée.
      ["    }\n    if(rainSkin>.02&&(trackAsphalt||!naturalGround&&recipe<3.5||recipe>3.5&&recipe<4.5)&&vMaterial!=15.875&&vMaterial!=16.125&&vMaterial!=17.125&&vMaterial!=18.125){\n",
        "    }\n    if(rainSkin>.02&&(trackAsphalt||!naturalGround&&recipe<3.5||recipe>3.5&&recipe<4.5)&&vMaterial!=16.125&&vMaterial!=17.125&&vMaterial!=18.125){\n"],
      ["      float sheen=trackAsphalt?(.34+.66*puddle)*(.55+.45*noise(vWorld.xz*vec2(5.3,5.9))):.30+.70*up;\n      // Les flaques renvoient aussi les trouées du côté opposé au soleil.\n      // Les stries courtes restent attachées au bitume à mesure que le pilote avance.\n      if(trackAsphalt&&canopy>.0){\n        float nearRoad=1.-smoothstep(8.,52.,distanceToEye);\n        vec2 rock=vWorld.xz*vec2(24.,31.);\n        float fleck=mix(noise(rock),.5,smoothstep(.25,1.5,length(fwidth(rock))));\n        float glade=noise(vWorld.xz*vec2(2.3,1.9)+bearing*7.);\n        float streak=smoothstep(.45,.81,.33*gap+.38*fleck+.29*glade);\n        horizon*=.58+.47*glade+.20*fleck;\n        horizon+=nearRoad*canopy*pool*(softSky*.54+uSunColor*vec3(.48,.33,.22)*(.32+.68*facing))*streak;\n        sheen*=1.+nearRoad*(.23+.46*fleck);\n      }\n",
        "      float sheen=trackAsphalt?(.34+.66*puddle)*(.55+.45*noise(vWorld.xz*vec2(5.3,5.9))):.30+.70*up;\n"],
      ["    // Variance and grain are already filtered in the object-space material pass.\n    // 0.3.82 (BITUME) : laque et satin sur coque verticale, métal noir poli. Variantes opaques à la demande.\n    bool shell=objectPhoto&&(vMaterial==15.875||vMaterial==17.25),trim=objectPhoto&&vMaterial==17.375;\n    bool coatedMetal=vMaterial==16.125||vMaterial==15.875,polished=objectPhoto&&((vMaterial>16.9&&vMaterial<17.1)||vMaterial==17.25||trim);\n",
        "    // Variance and grain are already filtered in the object-space material pass.\n    bool coatedMetal=vMaterial==16.125,polished=objectPhoto&&vMaterial>16.9&&vMaterial<17.1;\n"],
      ["      color+=(base*.35+vec3(.16))*uSunColor*vec3(1.,.80,.60)*trees*.042*pow(max(1.-n.y*n.y,0.),1.5)*(1.-.75*sunlight)*outdoors;\n      if(shell){\n        // La ceinture sous l'épaule reçoit de moins en moins de ciel. En bas du flanc,\n        // la roue et le soubassement masquent aussi la route. Le dessus reste éclairé.\n        float side=(1.-smoothstep(.12,.89,vSurfaceNormal.y))*smoothstep(.06,.68,abs(vSurfaceNormal.z));\n        float low=1.-smoothstep(-.28,.45,vLocal.y);\n        // Le renvoi du sol sur le bas de la laque claire évite de boucher les creux.\n        // En arrière du museau, le flanc reçoit le retour clair du ponton.\n        float sill=low*(1.-smoothstep(-.23,.02,vLocal.x));\n        float shade=side*(coatedMetal?.68+.08*low-.48*sill:.04+.57*low);\n        color*=1.-trees*shade*(1.-.60*sunlight);\n        if(!coatedMetal){\n          float clear=smoothstep(.22,.80,n.y);\n          color=mix(color,base*light,trees*.75*clear);\n          color+=trees*uAmbient*.28*smoothstep(-.14,.11,vLocal.y)*(1.-clear);\n        }\n      }\n      if(trim){\n        // Reflet du jour entre les cimes sur un tube poli. L'empreinte du pixel élargit\n        // le rai et réduit son intensité quand le tube s'éloigne.\n        float width=.032+.32*fwidth(lift),band=(lift-.82)/width;\n        float stripe=.032/width*exp(-band*band);\n        color+=stripe*(uSkyBottom*.98+uSunColor*.32)*(.34+.66*sunlight);\n      }\n      // La réflexion se déplace avec le regard. Les deux échelles de feuillage\n      // se fondent quand le rayon couvre plus d'une trouée (jantes, voitures lointaines).\n      if(objectPhoto&&(vMaterial==17.125||shell)){\n        // Hauteur moyenne du premier rideau de branches. La parallaxe évite\n        // qu'une trouée trace une ligne continue sur une tôle presque plane.\n        vec2 ray=(vWorld.xz+reflected.xz*(3.8/max(.22,lift)))*vec2(5.2,7.4);\n        float blur=smoothstep(.22,1.3,length(fwidth(ray)));\n        float speck=mix(noise(ray+vec2(7.7,9.3)),.5,blur);\n        float crown=noise(ray*.38+vec2(2.4,8.7));\n        float clearing=smoothstep(.52,.71,.22*leaves+.42*speck+.36*crown);\n        float slit=smoothstep(.04,.44,lift)*(1.-smoothstep(.76,.98,lift));\n        float wet=clamp(uWeather.x,0.,1.);\n        float sheen=(.32+.68*pow(1.-nv,2.))*(vMaterial==17.125?.46+.75*wet:.078);\n        vec3 highlight=uSkyBottom*.74+uSunColor*vec3(.86,.78,.62)*(.14+.58*pow(toward,4.));\n        color+=highlight*sheen*trees*slit*(.045+.955*clearing);\n      }\n",
        "      color+=(base*.35+vec3(.16))*uSunColor*vec3(1.,.80,.60)*trees*.042*pow(max(1.-n.y*n.y,0.),1.5)*(1.-.75*sunlight)*outdoors;\n"],
      ["    }\n    // En contre-jour les grains du macadam sec éclatent ponctuellement.\n    // Les hautes fréquences sont filtrées par la largeur réelle du pixel.\n    if(uPhoto>.5&&trackAsphalt&&rainSkin<.8&&distanceToEye<24.){\n      float resolu=1.-smoothstep(.004,.016,pixelSpan);\n      float grit=noise(vWorld.xz*154.+vec2(4.7,8.1));\n      float flash=smoothstep(.72,.93,grit)*(.16+.84*sunlight);\n      color*=1.+(grit-.5)*.49*resolu*(1.-rainSkin);\n      color+=uSunColor*flash*resolu*(1.-rainSkin)*.05;\n    }\n    // 0.3.82 (BITUME) : la gomme usée et le cuir souple reçoivent le jour diffus de la voûte,\n    // avec un reflet plus étroit sur les reliefs mouillés et sur les plis vus de biais.\n    if(uPhoto>.5&&vObject>.5&&vOverlay<.5&&outdoors>.5&&(vMaterial==7.25||vMaterial==28.25)){\n      float top=smoothstep(-.66,.86,n.y),edge=pow(1.-clamp(nv,0.,1.),3.);\n      vec3 day=uAmbient*.65+uSkyBottom*.22;\n      if(vMaterial==7.25){\n        float damp=clamp(uWeather.x,0.,1.);\n        float grazingBand=pow(max(0.,dot(n,normalize(view+vec3(0.,1.4,0.)))),12.);\n        color+=day*(.009+.016*top+.046*top*edge)+uSunColor*edge*edge*edge*top*.065;\n        color+=damp*day*(.036+.12*top+.21*grazingBand)*(.58+.42*noise(vSurface.xy*42.+vSurface.z*65.));\n      }else{\n        float fold=pow(max(0.,dot(n,normalize(view+vec3(0.,1.1,0.)))),24.);\n        vec2 hide=vSurface.xy+vSurface.z*vec2(.35,.8);\n        float leather=1.+.36*(noise(hide*580.)-.5)*(1.-smoothstep(.001,.003,pixelSpan));\n        leather*=.82+.31*noise(hide*86.);\n        float wrap=clamp(.65+.38*n.y+.20*dot(n,uSunDirection),.28,1.);\n        color+=base*day*(.21+1.38*top)+day*(.020+.22*edge+.48*fold)*top;\n        color*=leather*wrap;\n      }\n    }\n    // Magnésium et acier tourné des roues et de la direction. Le poli radial suit\n    // le moyeu même lorsque le volant tourne, le bord capte la voûte du ciel.\n    if(objectPhoto&&(vMaterial==1.375||vMaterial==1.4375)){\n      float rim=pow(1.-nv,3.);\n      float stripe=exp(-pow(abs(reflected.y-.52)/(.12+.7*fwidth(reflected.y)),2.));\n      vec3 glint=uSkyBottom*.42+uSunColor*vec3(.32,.23,.15);\n      color*=vec3(.79,.73,.68)*(.85+.30*n.y);\n      color+=glint*(.10*stripe+.14*rim+.06*max(0.,reflected.y));\n      if(vMaterial==1.4375){\n        vec2 radial=normalize(vLocal.yz+vec2(.0001));\n        float brushed=pow(abs(dot(radial,normalize(vec2(.62,.78)))),7.);\n        color+=glint*(.016+.088*brushed);\n      }\n    }\n",
        "    }\n"],
      // 0.3.80 : liseré de contre-jour resserré sur l'arête, lumière de la route renvoyée sur les flancs laqués.
      ["      color=color*(1.-fresnel)+coatEnv*fresnel+solar*flakes;\n      // 0.3.80 : sous la voûte, la route ensoleillée éclaire les flancs par en dessous. Une part garde la teinte de la peinture,\n      // l'autre est le reflet clair du sol dans le vernis ; ni le dessus, ni le dessous des volumes, ni les faces au soleil n'en reçoivent.\n      color+=(base*.35+vec3(.16))*uSunColor*vec3(1.,.80,.60)*trees*.042*pow(max(1.-n.y*n.y,0.),1.5)*(1.-.75*sunlight)*outdoors;\n",
        "      color=color*(1.-fresnel)+coatEnv*fresnel+solar*flakes;\n"],
      ["        float against=max(dot(-view,sunDir),0.),turned=smoothstep(-.35,.45,dot(n,sunDir)),bend=length(fwidth(geometricNormal)),curve=clamp(bend*130.,0.,1.)*(1.-smoothstep(.22,.70,bend));\n        // 0.3.80 : le liseré se resserre sur l'arête même. Plus large, il posait un voile clair sur tout un capot peu bombé.\n        color+=uSunColor*pow(1.-nv,7.)*turned*curve*(.05+.34*against)*mix(.45,1.,sunlight)*.20;\n",
        "        float against=max(dot(-view,sunDir),0.),turned=smoothstep(-.35,.45,dot(n,sunDir)),bend=length(fwidth(geometricNormal)),curve=clamp(bend*130.,0.,1.)*(1.-smoothstep(.22,.70,bend));\n        color+=uSunColor*pow(1.-nv,3.2)*turned*curve*(.05+.34*against)*mix(.45,1.,sunlight);\n"],
      // 0.3.78 : laque vive sans voile sous la voûte, filet solaire net, canopée relevée, fond peint (paintedBackdrop).
      ["      float skyline=mix(.07+.20*noise(around*4.3+vec2(11.7,5.1))+.07*noise(around*17.+vec2(3.4,27.2)),\n        .64+.26*noise(around*2.3+vec2(11.7,5.1))+.13*noise(around*9.+vec2(3.4,27.2))+.05*(leaves-.5),trees);\n",
        "      float skyline=mix(.07+.20*noise(around*4.3+vec2(11.7,5.1))+.07*noise(around*17.+vec2(3.4,27.2)),\n        .46+.34*noise(around*2.3+vec2(11.7,5.1))+.15*noise(around*9.+vec2(3.4,27.2))+.05*(leaves-.5),trees);\n"],
      ["      float above=smoothstep(skyline-edge,skyline+edge,lift);\n      float gaps=trees*smoothstep(.56,.76,noise(around*46.+vec2(7.1,2.3)+lift*vec2(3.1,-2.3))*.7+noise(around*11.+vec2(1.4,8.8))*.3)*smoothstep(.04,.22,lift)*(.16+.34*pow(toward,3.));\n",
        "      float above=smoothstep(skyline-edge,skyline+edge,lift);\n      float gaps=trees*smoothstep(.56,.76,noise(around*31.+vec2(7.1,2.3))*.7+noise(around*11.+vec2(1.4,8.8))*.3)*smoothstep(0.,.05,lift)*(.16+.70*pow(toward,3.));\n"],
      ["      coatEnv=mix(inside,coatEnv,outdoors);\n      // 0.3.78 : sous la voûte, le soleil ne laisse qu'un filet net sur la courbure ; plus large, il voilait tout le capot.\n      vec3 solar=metalHighlight(n,view,uSunDirection,mix(coatRough,max(.045,coatRough*.42),trees),vec3(.04))*sunlight*uSunColor*mix(.54,mix(.025,.012,trees),duskSky);\n      solar/=1.+trees*1.5*dot(solar,vec3(.30,.55,.15));\n",
        "      coatEnv=mix(inside,coatEnv,outdoors);\n      vec3 solar=metalHighlight(n,view,uSunDirection,coatRough,vec3(.04))*sunlight*uSunColor*mix(.54,mix(.025,.012,trees),duskSky);\n      solar/=1.+trees*2.6*dot(solar,vec3(.30,.55,.15));\n"],
      ["    environmentReflection=mix(environmentReflection,vec3(dot(environmentReflection,vec3(.30,.55,.15)))*vec3(.82,.78,.68),.8*treeCover);\n    // 0.3.78 : une laque vive n'est pas un métal. Sous la voûte, son reflet vient du vernis seul ; l'environnement large du métal\n    // y posait un voile rose sur tout le capot.\n    if(objectPhoto)environmentReflection*=1.-.88*treeCover*smoothstep(.55,.85,1.-min(min(base.r,base.g),base.b)/max(max(max(base.r,base.g),base.b),.001));\n",
        "    environmentReflection=mix(environmentReflection,vec3(dot(environmentReflection,vec3(.30,.55,.15)))*vec3(.82,.78,.68),.8*treeCover);\n"],
      ["    }\n    // 0.3.78 : fond peint (paintedBackdrop). La teinte du sommet est la radiance elle-même : ni soleil, ni ombre, ni brume, ni\n    // contraste du couchant. Réservé aux nappes teintées au sommet ; le décor lointain d'une scène fixe s'y peint comme une toile.\n    if(smoothTerrainTint&&vMaterial==18.875){\n      vec3 painted=max(tintRGB,vec3(0.));\n      color=pow(painted/(painted+vec3(.76)),vec3(.4545));\n    }\n",
        "    }\n"],
      ["        // 0.3.77 : un air plus sec que .0004 diffuse moins ; au-dessus, rien ne change.\n        float air=(1.-exp(-distanceToEye*.016))*smoothstep(0.,.0004,uEnvironment.y);\n",
        "        float air=1.-exp(-distanceToEye*.016);\n"],
      // 0.3.77 : reflets tassés sous la voûte, arêtes fines sans scintillement, air sec moins lumineux.
      ["      float variance=max(dot(ndx,ndx),dot(ndy,ndy));\n      // 0.3.77 : une arête plus fine que le pixel ne porte plus de reflet entier ; elle scintillait en pointillés.\n      fresnel*=1.-.75*smoothstep(.22,.70,length(fwidth(geometricNormal)));\n",
        "      float variance=max(dot(ndx,ndx),dot(ndy,ndy));\n"],
      ["      float above=smoothstep(skyline-edge,skyline+edge,lift);\n      float gaps=trees*smoothstep(.56,.76,noise(around*31.+vec2(7.1,2.3))*.7+noise(around*11.+vec2(1.4,8.8))*.3)*smoothstep(0.,.05,lift)*(.16+.70*pow(toward,3.));\n      vec3 coatSky=mix(uSkyBottom,uSkyTop,smoothstep(.02,.75,lift))*mix(1.5,1.35,trees)*mix(1.,.40+.75*leaves,trees*(1.-smoothstep(.45,.95,lift)))+uSunColor*(mix(.07,.025,trees)*pow(facing,7.)+mix(.30,.9,trees)*pow(facing,160.))*sunlight;\n",
        "      float above=smoothstep(skyline-edge,skyline+edge,lift);\n      float gaps=trees*smoothstep(.54,.72,noise(around*13.+vec2(7.1,2.3)))*smoothstep(0.,.05,lift)*(.16+.70*pow(toward,3.));\n      vec3 coatSky=mix(uSkyBottom,uSkyTop,smoothstep(.02,.75,lift))*mix(1.5,1.35,trees)*mix(1.,.40+.75*leaves,trees*(1.-smoothstep(.45,.95,lift)))+uSunColor*(.07*pow(facing,7.)+mix(.30,.9,trees)*pow(facing,160.))*sunlight;\n"],
      ["      if(uBolt.w>0.)coatSky+=boltGlow(reflected);\n      vec3 wood=mix(uAmbient*.10,uAmbient*vec3(.26,.21,.13)*(.35+.9*leaves)+uSkyBottom*gaps*1.35,trees);\n",
        "      if(uBolt.w>0.)coatSky+=boltGlow(reflected);\n      vec3 wood=mix(uAmbient*.10,uAmbient*vec3(.26,.21,.13)*(.35+.9*leaves)+uSkyBottom*gaps*2.6,trees);\n"],
      ["      vec3 coatEnv=mix(floorLight,mix(wood,coatSky,above),smoothstep(-.015-edge,.015+edge,lift));\n      // 0.3.77 : sous la voûte, les reflets vifs se tassent avant de brûler la peinture ; la forme reste lisible.\n      coatEnv/=1.+trees*.85*dot(coatEnv,vec3(.30,.55,.15));\n",
        "      vec3 coatEnv=mix(floorLight,mix(wood,coatSky,above),smoothstep(-.015-edge,.015+edge,lift));\n"],
      ["      coatEnv=mix(inside,coatEnv,outdoors);\n      vec3 solar=metalHighlight(n,view,uSunDirection,coatRough,vec3(.04))*sunlight*uSunColor*mix(.54,mix(.025,.012,trees),duskSky);\n      solar/=1.+trees*2.6*dot(solar,vec3(.30,.55,.15));\n      color=color*(1.-fresnel)+coatEnv*fresnel+solar*flakes;\n",
        "      coatEnv=mix(inside,coatEnv,outdoors);\n      vec3 solar=metalHighlight(n,view,uSunDirection,coatRough,vec3(.04))*sunlight*uSunColor;\n      color=color*(1.-fresnel)+coatEnv*fresnel+solar*(mix(.54,.025,duskSky)*flakes);\n"],
      ["    specular+=uSunColor*sunlight*metalHighlight(n,view,uSunDirection,roughness,f0);\n    // 0.3.77 : sous les arbres, un dessus plat pris à contre-jour garde sa couleur au lieu de virer au blanc pur.\n    if(objectPhoto)specular/=1.+treeCover*2.6*dot(specular,vec3(.30,.55,.15));\n",
        "    specular+=uSunColor*sunlight*metalHighlight(n,view,uSunDirection,roughness,f0);\n"],
      ["      if(recipe>5.5&&recipe<6.5)glint*=.03;\n      if(objectPhoto)glint/=1.+treeCover*4.*glint; // 0.3.77 : même tassement que le reflet direct.\n",
        "      if(recipe>5.5&&recipe<6.5)glint*=.03;\n"],
      ["        // Une face plate vue en rasance n'a pas d'arête : seule la courbure, lue sur la normale lisse, porte le liseré.\n        float against=max(dot(-view,sunDir),0.),turned=smoothstep(-.35,.45,dot(n,sunDir)),bend=length(fwidth(geometricNormal)),curve=clamp(bend*130.,0.,1.)*(1.-smoothstep(.22,.70,bend));\n",
        "        // Une face plate vue en rasance n'a pas d'arête : seule la courbure, lue sur la normale lisse, porte le liseré.\n        float against=max(dot(-view,sunDir),0.),turned=smoothstep(-.35,.45,dot(n,sunDir)),curve=clamp(length(fwidth(geometricNormal))*130.,0.,1.);\n"],
      // 0.3.76 : vernis à forte dynamique, lumière d'objet à deux côtés, liseré de contre-jour sur les arêtes courbes.
      ["    // Variance and grain are already filtered in the object-space material pass.\n    bool coatedMetal=vMaterial==16.125,polished=objectPhoto&&vMaterial>16.9&&vMaterial<17.1;\n    if(coatedMetal||vMaterial==17.125||polished){\n      float fresnel=polished?.018+.42*dot(base,vec3(.30,.55,.15))+.38*grazing:.04+.44*grazing;\n",
        "    // Variance and grain are already filtered in the object-space material pass.\n    bool coatedMetal=vMaterial==16.125;\n    if(coatedMetal||vMaterial==17.125){\n      float fresnel=.04+.96*grazing;\n"],
      ["      }\n      // 0.3.76 : ce que voit le vernis a la dynamique du dehors, pas celle d'une couleur : le ciel y est dix à trente fois plus\n      // vif que la peinture à l'ombre, si bien que quatre pour cent de reflet suffisent à dessiner la forme. Sous les arbres\n      // (effects.photo proche de 2), le ruban de ciel au-dessus de la route se découpe entre deux cimes, des trouées verticales\n      // passent entre les troncs, plus vives vers le soleil, et le bas renvoie le sol avec ses taches de lumière.\n      vec2 around=normalize(reflected.xz+vec2(.0001)),sunSide=normalize(uSunDirection.xz+vec2(.0001));\n      float trees=clamp(uPhoto-1.,0.,1.),lift=reflected.y,edge=.020+coatRough*.14+fwidth(reflected.y)*.8;\n      float toward=max(dot(around,sunSide),0.),facing=max(dot(reflected,uSunDirection),0.);\n      float leaves=noise(around*vec2(19.,19.)+lift*vec2(5.,7.)+vec2(17.1,3.9));\n      leaves=mix(leaves,.5,clamp(length(fwidth(around))*14.,0.,1.));\n      float skyline=mix(.07+.20*noise(around*4.3+vec2(11.7,5.1))+.07*noise(around*17.+vec2(3.4,27.2)),\n        .46+.34*noise(around*2.3+vec2(11.7,5.1))+.15*noise(around*9.+vec2(3.4,27.2))+.05*(leaves-.5),trees);\n      float above=smoothstep(skyline-edge,skyline+edge,lift);\n      float gaps=trees*smoothstep(.54,.72,noise(around*13.+vec2(7.1,2.3)))*smoothstep(0.,.05,lift)*(.16+.70*pow(toward,3.));\n      vec3 coatSky=mix(uSkyBottom,uSkyTop,smoothstep(.02,.75,lift))*mix(1.5,1.35,trees)*mix(1.,.40+.75*leaves,trees*(1.-smoothstep(.45,.95,lift)))+uSunColor*(.07*pow(facing,7.)+mix(.30,.9,trees)*pow(facing,160.))*sunlight;\n",
        "      }\n      // 0.3.68 : un vernis renvoie une image, pas une teinte. L'horizon s'y découpe en silhouette sombre et inégale sur la\n      // bande claire du ciel bas, plus vive vers le soleil ; le bord s'adoucit avec la courbure et avec l'éloignement.\n      vec2 around=normalize(reflected.xz+vec2(.0001));\n      float skyline=.07+.20*noise(around*4.3+vec2(11.7,5.1))+.07*noise(around*17.+vec2(3.4,27.2));\n      // 0.3.72 : sous une voûte d'arbres (effects.photo proche de 2), le vernis renvoie la lisière et ses trouées, pas le ciel nu.\n      float trees=clamp(uPhoto-1.,0.,1.),crowns=noise(around*9.+vec2(5.7,31.3)+reflected.y*2.3)*.6+noise(around*31.+vec2(17.1,3.9)+reflected.y*6.1)*.4;\n      skyline+=trees*(.10+.62*smoothstep(.30,.62,crowns));\n      float soft=.018+coatRough*.12+fwidth(reflected.y)+trees*.05;\n      float above=smoothstep(skyline-soft,skyline+soft,reflected.y);\n      float facing=max(dot(reflected,uSunDirection),0.),low=exp(-max(reflected.y,0.)*3.2);\n      vec3 coatSky=mix(uSkyTop,uSkyBottom,low)*(.62+.22*low)+uSunColor*(.07*pow(facing,7.)+.30*pow(facing,140.))*sunlight;\n"],
      ["      if(uBolt.w>0.)coatSky+=boltGlow(reflected);\n      vec3 wood=mix(uAmbient*.10,uAmbient*vec3(.26,.21,.13)*(.35+.9*leaves)+uSkyBottom*gaps*2.6,trees);\n      vec2 spot=vWorld.xz+reflected.xz*(max(vWorld.y,.02)/max(-lift,.03));\n      float patch0=trees*smoothstep(.42,.78,noise(spot*vec2(.55,1.6)+vec2(3.7,9.2))*.80+noise(spot*vec2(1.7,4.1)+vec2(21.4,1.8))*.20)*smoothstep(.03,.16,-lift);\n      vec3 floorLight=uAmbient*.30+uSunColor*patch0*.17;\n      vec3 coatEnv=mix(floorLight,mix(wood,coatSky,above),smoothstep(-.015-edge,.015+edge,lift));\n      coatEnv=mix(inside,coatEnv,outdoors);\n",
        "      if(uBolt.w>0.)coatSky+=boltGlow(reflected);\n      vec3 coatGround=mix(mix(uAmbient*.10,uAmbient*vec3(.30,.26,.16)*(.5+crowns),trees*smoothstep(0.,.06,reflected.y)),uAmbient*.30,smoothstep(.02,-.30,reflected.y));\n      vec3 coatEnv=mix(inside,mix(coatGround,coatSky,above),outdoors);\n"],
      ["      vec3 solar=metalHighlight(n,view,uSunDirection,coatRough,vec3(.04))*sunlight*uSunColor;\n      color=color*(1.-fresnel)+coatEnv*fresnel+solar*(mix(.54,.025,duskSky)*flakes);\n",
        "      vec3 solar=metalHighlight(n,view,uSunDirection,coatRough,vec3(.04))*sunlight*uSunColor;\n      color=color*(1.-fresnel)+coatEnv*fresnel+solar*(mix(.54,.07,duskSky)*flakes);\n"],
      ["    light=mix(light,vec3(dot(light,vec3(.30,.55,.15)))*vec3(1.06,1.,.88),.80*treeCover);\n    // 0.3.76 : un objet dehors reçoit un ciel qui a un côté. Le flanc tourné vers le soleil prend l'or du bas du ciel, l'autre le gris\n    // froid de la voûte, et les dessous ne voient que le sol : c'est ce modelé, pas la couleur, qui donne le volume d'une photo.\n    bool objectPhoto=vObject>.5&&vOverlay<.5&&uPhoto>.5&&outdoors>.5&&vMaterial<19.5;\n    if(objectPhoto){\n      float sunwardSide=dot(n,normalize(vec3(uSunDirection.x,.0001,uSunDirection.z)));\n      light*=(.86+.34*n.y)*(1.+.20*sunwardSide)*mix(vec3(.96,.99,1.05),vec3(1.16,1.01,.82),.5+.5*sunwardSide);\n    }\n",
        "    light=mix(light,vec3(dot(light,vec3(.30,.55,.15)))*vec3(1.06,1.,.88),.80*treeCover);\n"],
      ["      if(recipe>8.5)color+=base*(uAmbient*.42+uSunColor*sunlight*.16)*pow(1.-nv,3.6)*.22;\n      // 0.3.76 : à contre-jour, la lumière basse accroche l'arête des volumes : un liseré fin, doré, du côté du soleil seulement.\n      if(objectPhoto){\n        // Une face plate vue en rasance n'a pas d'arête : seule la courbure, lue sur la normale lisse, porte le liseré.\n        float against=max(dot(-view,sunDir),0.),turned=smoothstep(-.35,.45,dot(n,sunDir)),curve=clamp(length(fwidth(geometricNormal))*130.,0.,1.);\n        color+=uSunColor*pow(1.-nv,3.2)*turned*curve*(.05+.34*against)*mix(.45,1.,sunlight);\n      }\n",
        "      if(recipe>8.5)color+=base*(uAmbient*.42+uSunColor*sunlight*.16)*pow(1.-nv,3.6)*.22;\n"],
      // FERRO 0.3.75 : gomme mouillée sombre de face, grain de la route en deux tailles.
      ["    if(recipe>4.5&&recipe<7.5)color*=1.-(wetRubber?.34:.42)*rainSkin;\n    // 0.3.75 : de face, le film assombrit la gomme au lieu de la voiler ; il ne s'éclaire plus qu'en lisière.\n",
        "    if(recipe>4.5&&recipe<7.5)color*=1.-(wetRubber?.08:.42)*rainSkin;\n"],
      ["      color=mix(color,softSky*.85,rainSkin*(.012+.34*pow(1.-nv,4.))*(.5+.5*noise(skin.xy*37.+skin.z*23.)));\n",
        "      color=mix(color,softSky*.85,rainSkin*(.11+.50*pow(1.-nv,3.))*(.5+.5*noise(skin.xy*37.+skin.z*23.)));\n"],
      ["      float stone=mix(1.,1.15*smoothstep(.34,.86,noise(vWorld.xz*vec2(71.,67.)))+1.5*smoothstep(.46,.84,noise(vWorld.xz*vec2(233.,219.))),clamp(1.5-max(fwidth(vWorld.x),fwidth(vWorld.z))*45.,0.,1.));\n",
        "      float stone=mix(1.,2.1*smoothstep(.40,.80,noise(vWorld.xz*vec2(71.,67.))),clamp(1.5-max(fwidth(vWorld.x),fwidth(vWorld.z))*45.,0.,1.));\n"],
      // FERRO 0.3.74 : éclair localisé.
      ["  uniform vec4 uBolt;\n  vec3 boltGlow(vec3 ray){\n    vec3 q=ray-uBolt.xyz;if(q.y<0.)q.y*=.35;\n    float r=dot(q,q);\n    return uBolt.w*(vec3(1.,1.,1.05)*(.95/(1.+r*210.))+vec3(.55,.70,1.)*(.42/(1.+r*20.)+.13/(1.+r*2.6)));\n  }\n",
        ""],
      ["    ['plateBark',26.25,6,.90,1,1.5,1],['fissuredBark',26.375,7,.80,1,2,1],\n",
        "    ['plateBark',26.25,6,.90,1,1,0],['fissuredBark',26.375,7,.80,1,1,0],\n"],
      ["      if(uBolt.w>0.)coatSky+=boltGlow(reflected);\n",
        ""],
      ["      if(uBolt.w>0.)horizon+=boltGlow(mirror)*(.35+.65*stone)*pool;\n",
        ""],
      ["      // 0.3.74 : une écorce n'est jamais satinée, quelle que soit la couche.\n      if(recipe>5.5&&recipe<6.5)roughness=max(roughness,.90);\n",
        ""],
      ["      roughness=mix(roughness,recipe<5.5?mix(.49,.84,soilSnow):recipe<6.5?.76:.32,wet*.78);\n",
        "      roughness=mix(roughness,recipe<5.5?mix(.49,.84,soilSnow):recipe<6.5?.54:.32,wet*.78);\n"],
      ["    if(uBolt.w>0.){\n      // Lumière rasante et froide du côté de l'éclair ; le feuillage mince la laisse traverser.\n      float struck=max(dot(n,uBolt.xyz),0.)+(m>10.5&&m<11.5?.45*max(dot(-n,uBolt.xyz),0.):0.);\n      light+=vec3(.74,.85,1.)*uBolt.w*outdoors*(.06+.80*struck);\n      specular+=vec3(.82,.90,1.)*uBolt.w*outdoors*metalHighlight(n,view,uBolt.xyz,roughness,f0)*1.3;\n    }\n",
        ""],
      ["    if(uBolt.w>0.)sky+=boltGlow(reflected)*.8;\n",
        ""],
      ["      // 0.3.74 : sur un fût, l'éclat solaire ajouté dessinait une bande blanche de haut en bas (David, 14/12).\n      if(recipe>5.5&&recipe<6.5)glint*=.03;\n",
        ""],
      ["    if(uBolt.w>0.&&vOverlay<.5)color+=boltGlow(-view)*min(fog*.8,.60)*outdoors;\n",
        ""],
      ["    if(uBolt.w>0.){\n      // L'éclair allume les nuages de l'intérieur : leurs plis se découpent autour de lui, en clair et en sombre.\n      float billow=smoothstep(.30,.72,cloud(ray.xz/max(.13,ray.y+.18)*3.1+uCloudOffset*1.4));\n      color+=boltGlow(ray)*mix(1.,.28+1.55*billow,clamp(uWeather.y,0.,1.)*smoothstep(-.02,.10,ray.y));\n    }\n",
        ""],
      ["    let sunLotPlans=new WeakMap(),treeReach=.95;\n",
        "    let sunLotPlans=new WeakMap();\n"],
      ["      // Grand vent : les arbres couchés débordent davantage ; les bornes sont refaites une fois quand il se lève ou tombe.\n      const reach=weather.gale[2]>0?GALE_REACH:.95;\n      if(reach!==treeReach){treeReach=reach;sunLotPlans=new WeakMap();}\n",
        ""],
      ["  // Grand vent (0.3.73) : xy direction unitaire, z force de 0 à 1, w réservé. Force nulle : l'image d'avant, à l'octet près.\n  uniform vec4 uWindGale;\n  // Rafale de 0 à 1 : deux fronts de 121 m et 52 m de long, poussés à 18 m/s dans le sens du vent, ourlés en travers.\n  float galeGust(vec2 p){\n    float along=dot(p,uWindGale.xy),across=dot(p,vec2(-uWindGale.y,uWindGale.x)),time=uWindTime.y;\n    return clamp(.5+.34*sin(along*.052-time*.95+1.4*sin(across*.031+time*.11))+.22*sin(along*.121-time*2.1+across*.067),0.,1.);\n  }\n",
        ""],
      ["      if(uWindGale.z>0.){\n        float gale=uWindGale.z*root*root,surge=galeGust(windPosition.xz);\n        vWorld.xz+=uWindGale.xy*height*gale*(.24+.56*surge+.08*flutter);\n        vWorld.y-=height*gale*uWindGale.z*(.06+.24*surge*surge);\n      }\n",
        ""],
      ["      if(uWindGale.z>0.)vWorld.xz+=uWindGale.xy*(aPosition.y+.5)*uWindGale.z*min(abs(iScale.y),6.)*(.05+.20*galeGust(anchor.xz));\n",
        ""],
      ["      }\n      // Grand vent (David, 14/12 : « pas courber les gros troncs mais leurs branches et feuilles ») : le fût ne bouge pas\n      // sur ses sept premiers mètres, sa flèche fine plie un peu ; tout ce qui s'écarte du fût file sous le vent,\n      // fouette et revient entre deux rafales. Le déplacement ne dépend que de la place : bois et feuilles restent unis.\n      // Tout se mesure en mètres depuis le pied, pour les formes unitaires comme pour les arbres modelés en mètres.\n      // Le tout reste sous 9 m, marge des ombres et du tri (GALE_REACH).\n      if(uWindGale.z>0.){\n        float gale=uWindGale.z*(.45+.55*uWindGale.z),surge=galeGust(phasePosition);\n        float rise=clamp((aPosition.y+.5)*abs(iScale.y),0.,22.);vec2 radial=aPosition.xz*abs(iScale.xz);\n        float limb=clamp(length(radial)-.45,0.,6.)*min(rise*.35,1.)*gale,tip=max(rise-7.,0.)*gale;\n        float beat=uWindTime.y*1.95+dot(radial,vec2(.61,-.47))+phasePosition.x*1.31+phasePosition.y*.89+rise*.17;\n        float shake=.6*sin(uWindTime.y*5.1+beat*1.7)+.4*sin(uWindTime.y*8.3+beat*2.9);\n        float push=.08+.92*surge*surge+.20*sin(uWindTime.y*2.4+phasePosition.x*.61+phasePosition.y*.47);\n        float stream=limb*(.40*push+.13*shake)+tip*(.15*push+.02*shake);\n        vWorld.xz+=uWindGale.xy*stream+vec2(-uWindGale.y,uWindGale.x)*limb*.09*shake;\n        vWorld.y+=limb*(.14*shake-.10*push)-stream*stream*.045;\n        if(iPosition.w>26.5){\n          // Chaque bouquet bat pour lui-même : le houppier frémit entier, envers et endroit.\n          float flap=sin(uWindTime.y*13.+dot(aPosition*iScale.xyz,vec3(3.1,2.3,-2.7))+anchor.x)*gale*.11*min(rise*.35,1.);\n          vWorld+=vec3(flap,flap*.7,-flap*.8);\n        }\n",
        ""],
      ["  // Déplacement maximal d'un sommet d'arbre par grand vent, en mètres.\n  const GALE_REACH=9;\n",
        ""],
      ["    out=out||{values:new Float32Array(4),skyTop:new Float32Array(3),skyBottom:new Float32Array(3),fog:new Float32Array(3),sunColor:new Float32Array(3),ambient:new Float32Array(3),cloudOffset:new Float32Array(2),gale:new Float32Array(4)};\n",
        "    out=out||{values:new Float32Array(4),skyTop:new Float32Array(3),skyBottom:new Float32Array(3),fog:new Float32Array(3),sunColor:new Float32Array(3),ambient:new Float32Array(3),cloudOffset:new Float32Array(2)};\n"],
      ["    // La dérive (intégrale du vent) tient les nuages d'un seul mouvement quand les rafales changent de force.\n    const dx=Number.isFinite(w.deriveX)?w.deriveX:time*vx,dz=Number.isFinite(w.deriveZ)?w.deriveZ:time*vz;\n    out.cloudOffset[0]=time*.0018+dx*.00015;out.cloudOffset[1]=vector?0:time*.0005+dz*.00015;\n    // Grand vent : direction constante de la séance et force de 0 à 1 ; jamais le vecteur instantané, qui ferait sauter les fronts.\n    const g=vector?null:w.grandVent,gx=g?Number(g[0])||0:0,gz=g?Number(g[1])||0:0,n=Math.hypot(gx,gz);\n    out.gale=out.gale||new Float32Array(4);out.gale[0]=n>0?gx/n:0;out.gale[1]=n>0?gz/n:0;out.gale[2]=n>0?unit(g[2]):0;\n",
        "    out.cloudOffset[0]=time*(.0018+vx*.00015);out.cloudOffset[1]=vector?0:time*(.0005+vz*.00015);\n"],
      ["      // Envoyé seulement par grand vent, puis une fois pour l'éteindre : sans lui, aucun appel GL de plus.\n      if(weather.gale[2]>0||locations.galeActive){gl.uniform4fv(locations.uWindGale,weather.gale);locations.galeActive=weather.gale[2]>0;}\n",
        ""],
      ["      uniforms={};for(const name of ['uViewProjection','uWindTime','uWindStrength','uWindGale','uGroundCoverEye','uGroundCoverDensity','uGroundCoverRange','uLocalWindCount','uLocalWindPosition','uLocalWindMotion','uSeaOrigin','uSeaMotion','uEye','uForward','uLightPosition','uLightColor','uLightRange','uLightDirection','uLightCone','uWeather','uCloudOffset','uPbrAlbedo','uPbrNormal','uPbrRough','uPbrReady','uLightCount','uResolution','uEffects','uShadowMap','uShadowMatrix','uShadowSettings','uTorchPosition','uSunDirection','uSunColor','uAmbient','uSkySH0','uSkySH1','uSkySH2','uFogColor','uSkyTop','uSkyBottom','uEnvironment','uNightHour','uPhoto','uFovea','uOverlayMode','uSeaMode','uSceneProbe','uProbeReady','uProbeOrigin']) uniforms[name]=gl.getUniformLocation(program,name);\n",
        "      uniforms={};for(const name of ['uViewProjection','uWindTime','uWindStrength','uGroundCoverEye','uGroundCoverDensity','uGroundCoverRange','uLocalWindCount','uLocalWindPosition','uLocalWindMotion','uSeaOrigin','uSeaMotion','uEye','uForward','uLightPosition','uLightColor','uLightRange','uLightDirection','uLightCone','uWeather','uCloudOffset','uPbrAlbedo','uPbrNormal','uPbrRough','uPbrReady','uLightCount','uResolution','uEffects','uShadowMap','uShadowMatrix','uShadowSettings','uTorchPosition','uSunDirection','uSunColor','uAmbient','uSkySH0','uSkySH1','uSkySH2','uFogColor','uSkyTop','uSkyBottom','uEnvironment','uNightHour','uPhoto','uFovea','uOverlayMode','uSeaMode','uSceneProbe','uProbeReady','uProbeOrigin']) uniforms[name]=gl.getUniformLocation(program,name);\n"],
      ["      depthLocalWind={};for(const name of ['uWindStrength','uWindGale','uGroundCoverEye','uGroundCoverDensity','uGroundCoverRange','uLocalWindCount','uLocalWindPosition','uLocalWindMotion'])depthLocalWind[name]=gl.getUniformLocation(depthProgram,name);\n",
        "      depthLocalWind={};for(const name of ['uWindStrength','uGroundCoverEye','uGroundCoverDensity','uGroundCoverRange','uLocalWindCount','uLocalWindPosition','uLocalWindMotion'])depthLocalWind[name]=gl.getUniformLocation(depthProgram,name);\n"],
      ["          // in X and at most .6 of that in Z. Materials 26 and 27 remain within .95 m,\n          // and within GALE_REACH when a gale leans them.\n          const wind=material>10.5&&material<11.5 ? (treeReach>1?1.7:.14)*(half[1]+.5) : material>25.5&&material<27.5 ? treeReach : 0;\n",
        "          // in X and at most .6 of that in Z. Materials 26 and 27 remain within .95 m.\n          const wind=material>10.5&&material<11.5 ? .14*(half[1]+.5) : material>25.5&&material<27.5 ? .95 : 0;\n"],
      ["      gl.uniform1f(depthLocalWind.uWindStrength,0);if(depthLocalWind.galeActive){gl.uniform4f(depthLocalWind.uWindGale,0,0,0,0);depthLocalWind.galeActive=false;}gl.uniform1i(depthLocalWind.uLocalWindCount,0);depthLocalWind.localWindActive=true;\n",
        "      gl.uniform1f(depthLocalWind.uWindStrength,0);gl.uniform1i(depthLocalWind.uLocalWindCount,0);depthLocalWind.localWindActive=true;\n"],
      ["    // 0.3.72 : entre deux rangs d'arbres (effects.photo proche de 2), la lumière du ciel traverse et longe les feuillages. Elle\n    // garde sa force, pas son bleu : sans cela la route, la gomme et les troncs à l'ombre viraient à l'encre.\n    float treeCover=clamp(uPhoto-1.,0.,1.)*outdoors;\n    light=mix(light,vec3(dot(light,vec3(.30,.55,.15)))*vec3(1.06,1.,.88),.80*treeCover);\n",
        ""],
      ["      light+=uSunColor*vec3(.65,1.,.38)*leafTransmission*back*(.55+.45*forward)*sunlight*(uPhoto>.5?1.+.9*smoothstep(.18,.46,1.-uSkyBottom.b/max(uSkyBottom.r,.001)):1.);\n",
        "      light+=uSunColor*vec3(.65,1.,.38)*leafTransmission*back*(.55+.45*forward)*sunlight;\n"],
      ["    // 0.3.72 : entre deux rangs d'arbres, le bas du ciel est caché par les feuillages ; ce que renvoient route, gomme et métal\n    // perd sa teinte bleue et un tiers de son éclat.\n    environmentReflection=mix(environmentReflection,vec3(dot(environmentReflection,vec3(.30,.55,.15)))*vec3(.82,.78,.68),.8*treeCover);\n",
        ""],
      ["    // 0.3.72 : contraste de pellicule au couchant, autour d'un gris sombre ; nul en plein jour.\n    if(duskSky>0.&&vOverlay<.5){\n      float tone=clamp(dot(color,vec3(.30,.55,.15)),.001,1.);\n      color*=1.+(tone-.20)*(1.-tone)*1.35*duskSky;\n    }\n",
        ""],
      ["      vec3 coatSky=mix(uSkyTop,uSkyBottom,low)*(.62+.22*low)+uSunColor*(.07*pow(facing,7.)+.30*pow(facing,140.))*sunlight;\n",
        "      vec3 coatSky=mix(uSkyTop,uSkyBottom,low)*(.62+.22*low)+uSunColor*(.30*pow(facing,7.)+.55*pow(facing,90.))*sunlight;\n"],
      ["      color=color*(1.-fresnel)+coatEnv*fresnel+solar*(mix(.54,.07,duskSky)*flakes);\n",
        "      color=color*(1.-fresnel)+coatEnv*fresnel+solar*(.54*flakes);\n"],
      ["      roughness=mix(.46,.3,min(uPhoto,1.));metalness=.04;\n",
        "      roughness=mix(.46,.3,uPhoto);metalness=.04;\n"],
      ["    // 0.3.69 : part de couchant, zéro tant que le bleu domine à l'horizon. Le soleil rasant y est quatre fois plus vif que\n    // l'ambiance : son éclat direct est ramené à la dynamique d'une photo, sans quoi chaque arête se consume.\n    float duskSky=uPhoto>.5?smoothstep(.18,.46,clamp(1.-uSkyBottom.b/max(max(max(uSkyBottom.r,uSkyBottom.g),uSkyBottom.b),.001),0.,1.)):0.;\n",
        ""],
      ["    float rainSkin=uPhoto>.5&&vOverlay<.5?clamp(uWeather.x,0.,1.)*outdoors:0.;\n    bool wetRubber=rainSkin>.02&&vObject>.5&&vMaterial>6.9&&vMaterial<7.3;\n    vec3 softSky=mix(vec3(dot(uSkyBottom,vec3(.30,.55,.15))),uSkyBottom,.45);\n    if(recipe>4.5&&recipe<7.5)color*=1.-(wetRubber?.08:.42)*rainSkin;\n    // 0.3.72 : gomme mouillée. Un film qui prend le ciel aux angles rasants, et des perles de quatre à six millimètres tirées\n    // dans le volume de la pièce ; trop petites pour le pixel, elles se fondent dans le film.\n    if(wetRubber){\n      vec3 skin=vLocal*vDimensions,cell=skin*230.,inCell=fract(cell)-.5;\n      float draw=fract(sin(dot(floor(cell),vec3(12.9898,78.233,37.719)))*43758.5453),size=.16+.24*fract(draw*17.3);\n      vec3 heart=(vec3(fract(draw*57.31),fract(draw*91.7),fract(draw*133.1))-.5)*.4;\n      float drop=draw<.72?1.-smoothstep(size*.55,size,length(inCell-heart)):0.,fine=clamp(1.6-length(fwidth(cell))*.8,0.,1.);\n      float toSun=max(dot(n,normalize(uSunDirection)),0.),lively=pow(fract(draw*211.7),5.);\n      color=mix(color,softSky*.85,rainSkin*(.11+.50*pow(1.-nv,3.))*(.5+.5*noise(skin.xy*37.+skin.z*23.)));\n      color=mix(color,softSky*(.30+.75*fract(draw*71.9))+uSunColor*(.05+.30*toSun)*lively,drop*fine*rainSkin*(.28+.60*lively));\n    }\n    if(rainSkin>.02&&(trackAsphalt||!naturalGround&&recipe<3.5||recipe>3.5&&recipe<4.5)&&vMaterial!=16.125&&vMaterial!=17.125&&vMaterial!=18.125){\n      float canopy=clamp(uPhoto-1.,0.,1.),up=clamp(geometricNormal.y,0.,1.);\n      vec3 mirror=reflect(-view,normalize(mix(n,geometricNormal,trackAsphalt?.55:0.)));\n      vec2 bearing=normalize(mirror.xz+vec2(.0001));\n      float height=max(mirror.y,0.),facing=max(dot(bearing,normalize(uSunDirection.xz+vec2(.0001))),0.);\n      // 0.3.72 : échappées étroites, franches, brisées par la pierre du revêtement et par les creux où l'eau s'amasse. Hors\n      // de l'axe du soleil, la route rend un ciel presque gris : l'or reste dans les traînées.\n      float gap=noise(bearing*26.+vec2(7.3,19.1)+height*1.2)*.56+noise(bearing*92.+vec2(2.9,41.7)+height*1.9)*.44;\n      gap=smoothstep(.55,.67,gap+.13*pow(facing,8.));\n      float open=mix(smoothstep(.05,.22,height),gap*exp(-height*1.9),canopy);\n      float stone=mix(1.,2.1*smoothstep(.40,.80,noise(vWorld.xz*vec2(71.,67.))),clamp(1.5-max(fwidth(vWorld.x),fwidth(vWorld.z))*45.,0.,1.));\n      float pool=.30+1.25*smoothstep(.34,.70,noise(vWorld.xz*vec2(2.9,3.3)+vec2(4.7,8.1)));\n      vec3 gold=softSky*(.55+.80*gap)+uSunColor*vec3(1.,.84,.58)*(.016*pow(facing,5.)+.30*pow(facing,22.)+.75*pow(facing,90.))*gap*stone*pool;\n      vec3 horizon=mix(softSky*.40,mix(sky*.62,gold,max(canopy,exp(-height*6.))),open);\n      float sheen=trackAsphalt?(.34+.66*puddle)*(.55+.45*noise(vWorld.xz*vec2(5.3,5.9))):.30+.70*up;\n      float film=rainSkin*sheen*(.035+.965*pow(1.-nv,trackAsphalt?3.:5.));\n      color=mix(color*(trackAsphalt?1.-.52*rainSkin:1.),horizon,clamp(film,0.,.92));\n    }\n",
        ""],
      ["      color+=uSunColor*glint*sunlight*mix(1.5,.34,duskSky);\n",
        "      color+=uSunColor*glint*sunlight*1.5;\n"],
      ["    }\n    if(uPhoto>.5&&vOverlay<.5&&outdoors>.5){\n      float dusk=duskSky;\n      if(dusk>0.){\n        vec3 sunAxis=normalize(uSunDirection),sunSide=normalize(vec3(sunAxis.z,0.,-sunAxis.x)+vec3(.0001,0.,0.)),sunOver=cross(sunAxis,sunSide);\n        float toSun=max(dot(-view,sunAxis),0.);\n        vec2 spoke=normalize(vec2(dot(-view,sunSide),dot(-view,sunOver))+vec2(.0001));\n        float shafts=smoothstep(.36,.74,noise(spoke*4.1+vec2(9.7,3.1))*.6+noise(spoke*13.+vec2(5.3,21.7))*.4);\n        float air=1.-exp(-distanceToEye*.016);\n        color+=uSunColor*vec3(.90,.98,1.20)*dusk*air*(pow(toSun,5.)*(.006+.050*shafts)+pow(toSun,60.)*.040);\n      }\n",
        ""],
      ["    float brightest=max(max(uSkyBottom.r,uSkyBottom.g),uSkyBottom.b);\n    // FERRO 0.3.69 : couchant, de 0 (bleu dominant à l'horizon : rien ne change) à 1. Le disque y est petit et doré.\n    float dusk=smoothstep(.18,.46,clamp(1.-uSkyBottom.b/max(brightest,.001),0.,1.))*(1.-uSkyNight);\n    vec3 sunTint=uSunColor*mix(vec3(1.),vec3(.34,.27,.16),dusk);\n    color+=sunTint*(pow(sun,48.)*.20+pow(sun,650.)*.65+smoothstep(mix(.99925,.99982,dusk),mix(.99965,.99993,dusk),sun)*2.8)*(1.-uSkyNight);\n",
        "    color+=uSunColor*(pow(sun,48.)*.20+pow(sun,650.)*.65+smoothstep(.99925,.99965,sun)*2.8)*(1.-uSkyNight);\n"],
      ["      // 0.3.69 : au couchant, le nuage prend la teinte de l'horizon et le soleil perce dessous.\n      vec3 cloudColor=mix(uSkyBottom,mix(vec3(1.12,1.10,1.01)*skyLight,uSkyBottom*.80,dusk*.85),.62)+uSunColor*pow(sun,6.)*.12;\n",
        "      vec3 cloudColor=mix(uSkyBottom,vec3(1.12,1.10,1.01)*skyLight,.62)+uSunColor*pow(sun,6.)*.12;\n"],
      ["      color+=sunTint*(pow(sun,14.)*.06+pow(sun,90.)*.20+pow(sun,3200.)*1.8)*dusk*clouds;\n",
        ""]];
    const couchant=code=>couchant0369.reduce((c,[neuf,ancien])=>c.replace(neuf,()=>ancien),code);
    // Le grand vent 0.3.73 s'ajoute au milieu du vent 0.3.52 : compter celui-ci une fois les ajouts déclarés retirés.
    assert.equal(compiles.filter(code=>couchant(code).includes(vent0352)).length,2,nom+' : seuls les programmes de sommets monde et ombre portent le vent 0.3.52');
    // FERRO 0.3.70 : feuilles découpées, matière 27.125 seulement. Trois passages ajoutés, aucun modifié : retirés avant l'empreinte.
    const decoupe0370=["\n  vec3 leafInfo=vec3(.5,1.,0.);\n  void leafCutDiscard(){\n    vec3 leafPoint=vLocal*vDimensions,leafX=dFdx(leafPoint),leafY=dFdy(leafPoint);\n    if(vMaterial<27.06||vMaterial>27.19)return;\n    vec3 axes=abs(cross(leafX,leafY))*vec3(1.,1.07,.94);\n    vec2 p=axes.y>axes.x&&axes.y>axes.z?leafPoint.xz:axes.x>axes.z?leafPoint.zy:leafPoint.xy;\n    float octave=max(0.,log2(max(length(leafX),length(leafY))/.040)),grow=1.+.30*fract(octave);\n    p/=.135*exp2(floor(octave));\n    for(int i=0;i<3;i++){\n      vec2 cell=floor(p),f=p-cell-.5;\n      float h=fract(sin(dot(cell+vec2(float(i)*37.,float(i)*17.),vec2(127.1,311.7)))*43758.5453),k=fract(h*57.31),a=h*6.2831853;\n      f-=(vec2(k,fract(h*113.7))-.5)*.20;\n      float size=mix(.40,.54,k)*grow,x=(f.x*cos(a)+f.y*sin(a))/size,y=(f.y*cos(a)-f.x*sin(a))/size;\n      float limb=(1.-x*x)*(.56-.16*x)*(1.+.30*sin(x*10.5+h*6.));\n      if(abs(x)<1.&&abs(y)<limb){leafInfo=vec3(fract(h*331.9),abs(y),x);return;}\n      p=mat2(.7986,.6018,-.6018,.7986)*p*1.13+vec2(3.7,8.1);\n    }\n    discard;\n  }",
      "    leafCutDiscard();\n","leafCutDiscard();","    if(vMaterial>27.06&&vMaterial<27.19){\n      // 0.3.70 : chaque feuille découpée a son pigment, son inclinaison et sa nervure claire.\n      float tone=leafInfo.x;\n      base*=mix(.48,1.42,tone)*mix(vec3(1.14,.84,.60),vec3(.95,1.08,1.),fract(tone*7.3))*(1.+.40*(1.-smoothstep(.02,.11,leafInfo.y)));\n      n=normalize(n+1.1*(vec3(fract(tone*13.7),fract(tone*29.3),fract(tone*51.1))-.5));\n      leafTransmission=1.2+1.6*fract(tone*3.1);\n    }\n"];
    assert.equal(compiles.filter(code=>code.includes(decoupe0370[0])).length,2,nom+' : la découpe 0.3.70 est partagée par la couleur et les ombres');
    const decoupe=code=>decoupe0370.reduce((c,ajout)=>c.replace(ajout,''),code);
    const sources=compiles.map(code=>sol0353(matieres0361(taa0360(vernis(feuilles0367(couchant(decoupe(code)))))).replace(gardienGrain,'').replace(vent0352,vent0351)));
    assert(!sources.some(s=>/libEntry|libNormal|libraryEntry|macroOcclusion|\blibrary\b/.test(s)),nom+' : les ajouts 0.3.61 sont retirés des empreintes');
    assert(compiles.some(code=>code.includes('FERRO_GROUND_LIBRARY')),nom+' : le monde porte la bibliothèque de sols 0.3.53');
    assert(!sources.some(s=>/FERRO_GROUND_LIBRARY|naturalGround|groundLibrary|groundFetch|groundScale|uGroundAlbedo|uGroundDetail|uGroundReady|perspective aérienne/.test(s)),nom+' : les ajouts 0.3.53 sont retirés des empreintes');
    assert.equal(sources.filter(s=>blocHorizons0349.test(s)).length,1,nom+' : seul le ciel porte les nouveaux seuils');
    assert.equal(sha(sources.map(s=>s.replace(blocHorizons0349,HORIZONS_0348)).join('\n/* --- */\n')),SHADERS_FX_0337[nom],nom+' : tous les autres octets des programmes historiques');
    assert.equal(sha(sources.join('\n/* --- */\n')),SHADERS_CIEL_0349[nom],nom+' : empreinte des programmes compilés avec le ciel 0.3.49');
    assert.equal(sans.traces,TRACES_0327_RENUMEROTEES[nom].appels,nom+' : appels GL de 0.3.27 (handles renumérotés)');
    assert.equal(avec.shaders,sans.shaders,nom+' : nouveaux champs ignorés (shaders)');
    assert.equal(avec.appels,sans.appels,nom+' : nouveaux champs ignorés (appels GL)');
    // Foule de l'hôte : sans l'option, rien n'est fait autour de ses appels (mêmes appels qu'en 0.3.26).
    const foule=empreintes(SOURCE,creation,{foule:FOULE()},modules),fouleAvec=empreintes(SOURCE,creation,{...NOUVEAUX,foule:FOULE()},modules);
    assert.equal(foule.traces,TRACES_0327_RENUMEROTEES[nom].foule,nom+' : appels GL avec une foule de l\'hôte (handles renumérotés)');
    assert.equal(fouleAvec.appels,foule.appels,nom+' : foule et nouveaux champs');
    assert.equal(sans.f.renderer.stats.ombresPhoto,undefined);assert.equal(sans.f.renderer.precalculerOmbre({centre:[0,0,0],etendue:100}),null);
    assert.equal(sans.f.resources('Sampler').length,0,'aucun échantillonneur sans l\'option');
  }
});

test('with ombresPhoto, the world shader gains the four effects once each and the original shadow() stays intact',()=>{
  const sans=fixture(SOURCE,{creation:BITUME}),avec=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:true}});
  const monde=f=>f.shaders.find(h=>h.code.includes('uniform vec3 uSunColor;')&&h.code.includes('float shadow(vec3 n,vec3 l,int slot)')).code;
  const a=monde(sans),b=monde(avec);
  for(const nom of ['photoContact','photoSoleil','uContact','uOmbreTuile','uOmbreLoin','uOmbreComparee','uPenombre'])assert(!a.includes(nom),nom);
  for(const piece of ['float photoContact(vec3 p,vec3 n)','float photoSoleil(vec3 n,vec3 l)','uniform highp sampler2DShadow uOmbreLoin;','light*=1.-uContactReglages.x*contactOcc;',
    'float sunlight=outdoors>.5?photoSoleil(geometricNormal,uSunDirection):0.;','environmentReflection*=1.-uContactReglages.x*contactOcc;'])
    assert.equal(b.split(piece).length-1,1,piece);
  const debut=a.indexOf('  float shadow(vec3 n,vec3 l,int slot)'),fin=a.indexOf('  void main() {');
  assert(b.includes(a.slice(debut,fin)),'shadow() inchangée (lampes, torche)');
  assert(!b.includes('float sunlight=outdoors>.5?shadow('));
  assert(!b.includes('g/rayon'), 'la phase de la pénombre ne dépend pas du rayon');
  assert.match(b,/uvS\+a,z-marge\+dot\(slope,a\)/);
  assert.match(b,/if\(c5\.w>0\.\)/, 'lame basse facultative');
  assert.match(b,/cielLibre\*cielLibre/, 'le ciel réfléchi respecte les appuis');
  // Les autres programmes (profondeur, post, ciel, effets, réflexions d'écran) ne changent pas.
  const autres=f=>f.shaders.map(h=>h.code).filter(code=>code!==monde(f)).join('\n');
  assert.equal(autres(avec),autres(sans));
  assert.equal(avec.renderer.stats.ombresPhoto.penombre,'off');
  sans.renderer.dispose();avec.renderer.dispose();
});

test('le reflet mouillé épouse les deux bourrelets de la laque sans éclaircir le plat',()=>{
  const f=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:true,vehiclePaint:true}});
  const monde=f.shaders.find(h=>h.code.includes('float photoSoleil(')).code;
  const profil=monde.match(/float arc=exp\(-pow\(abs\(abs\(vSurfaceNormal\.z\)-([.\d]+)\)\/([.\d]+),2\.\)\);/);
  assert(profil);
  const amplitude=z=>Math.exp(-(((Math.abs(z)-Number(profil[1]))/Number(profil[2]))**2));
  assert(amplitude(-.86)>.9&&amplitude(.83)>.9);
  assert(amplitude(.50)<.01&&amplitude(0)<.01);
  assert(monde.includes('float shine=pow(1.-clamp(nv,0.,1.),2.)*lacquer*wet*trees;'));
  f.renderer.dispose();
});

test('the shadow tile and comparison resources are created with the context, never while drawing',()=>{
  const f=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:true}});
  const d16=f.depth(f.gl.DEPTH_COMPONENT16);
  assert.deepEqual(d16.map(h=>h.storage.width).sort((x,y)=>x-y),[1,1024],'profondeur 1 × 1 et tuile 1024²');
  assert.equal(f.resources('Sampler').length,1);
  assert.equal(f.samplers.get(8)?.kind,'Sampler');assert.equal(f.samplers.get(10)?.kind,'Sampler');assert.equal(f.samplers.get(9),undefined);
  const g=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:{tuile:512}}});
  assert.deepEqual(g.depth(g.gl.DEPTH_COMPONENT16).map(h=>h.storage.width).sort((x,y)=>x-y),[1,512]);
  // Après une première image (cibles du jeu), les images avec tous les effets ne créent rien.
  const {dynamic}=scene(f,NOUVEAUX);f.renderer.resetStats();
  f.renderer.precalculerOmbre({centre:[0,0,-40],etendue:300,taille:2048,hauteur:900});
  for(let k=0;k<5;k++)f.renderer.draw(camera,dynamic,fxImage(2+k/60,NOUVEAUX));
  assert.equal(f.renderer.stats.creations,0,'aucune création en course');
  assert.deepEqual({...f.renderer.stats.ombresPhoto},{contacts:2,tuile:true,loin:true,penombre:'pcss',loinTaille:2048});
  f.renderer.dispose();
  for(const kind of ['Sampler','Framebuffer'])assert.equal(f.resources(kind).length,0,kind+' libérés');
  assert.equal(f.depth(f.gl.DEPTH_COMPONENT16).length,0,'textures de profondeur 16 bits libérées');
});

test('fx.ombreProche moves the filmed car out of the sun pass and into the tile; the colour pass keeps every piece and the same calls',()=>{
  const f=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:true}});
  const {dynamic}=scene(f);
  const tile=f.depth(f.gl.DEPTH_COMPONENT16).find(h=>h.storage.width===1024);
  const cible=d=>d.target&&d.target[f.gl.DEPTH_ATTACHMENT];
  const passe=(fx)=>{f.draws.length=0;f.renderer.draw(camera,dynamic,fxImage(2,fx));return f.draws.filter(d=>d.kind==='instanced');};
  const somme=list=>list.reduce((s,d)=>s+d.instances,0);
  const base=passe({}),avec=passe({ombreProche:{centre:[0,.4,-8],etendue:3.5,debut:0,fin:5}});
  const soleil=list=>list.filter(d=>cible(d)&&cible(d)!==tile&&cible(d).storage?.format===f.gl.DEPTH_COMPONENT24);
  const tuile=list=>list.filter(d=>cible(d)===tile);
  const couleur=list=>list.filter(d=>!d.target||!d.target[f.gl.DEPTH_ATTACHMENT]||d.target[f.gl.COLOR_ATTACHMENT0]);
  const dynamicBuffer=base.filter(d=>d.instances===2&&d.count===36)[0]?.buffer;
  // Passe du soleil : les cinq pièces de la voiture filmée en moins ; tuile : ces cinq pièces et les cinq de l'habitacle.
  assert.equal(somme(soleil(base).filter(d=>d.buffer===dynamicBuffer))-somme(soleil(avec).filter(d=>d.buffer===dynamicBuffer)),5);
  assert.equal(somme(tuile(base)),0);assert.equal(somme(tuile(avec)),10);
  assert.equal(somme(couleur(avec)),somme(couleur(base)),'passe couleur : toutes les pièces');
  assert.equal(couleur(avec).length,couleur(base).length,'passe couleur : autant d\'appels');
  assert.equal(f.uniforms.get('uOmbreTuileReglages')[0],1);
  // Sans ombres (Légère), ni tuile ni partage : le contact seul reste.
  const leger=passe({shadows:false,ombreProche:{centre:[0,.4,-8],etendue:3.5,debut:0,fin:5},contacts:contacts(1)});
  assert.equal(somme(tuile(leger)),0);assert.equal(f.uniforms.get('uOmbreTuileReglages')[0],0);
  assert.deepEqual({...f.renderer.stats.ombresPhoto,loinTaille:0},{contacts:1,tuile:false,loin:false,penombre:'off',loinTaille:0});
  f.renderer.dispose();
});

test('a host crowd (fx.foule) keeps its own textures on units 8 to 10: no comparison sampler during its calls, the option takes its units back after',()=>{
  // BITUME (public.js) lie ses spectateurs aux unités 8 et 9, crowd.js de FERRO aux unités 8, 9 et 10. Avant la
  // correction, l'échantillonneur de comparaison restait sur 8 et 10 pendant leurs appels (textures de couleur
  // incomplètes : foule invisible), et la passe de l'habitacle trouvait leurs textures à la place de la tuile.
  const f=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:{tuile:512,pcss:false}}}),gl=f.gl;
  const vus=[],foule=FOULE(quand=>vus.push({quand,rang:f.draws.length,s8:f.samplers.get(8)??null,s10:f.samplers.get(10)??null}));
  const fx={...NOUVEAUX,penombre:'meteo',foule};
  const {dynamic}=scene(f,fx);
  f.renderer.precalculerOmbre({centre:[0,0,-40],etendue:300,taille:2048,hauteur:900});
  const unite=n=>gl['TEXTURE'+n]-gl.TEXTURE0,echantillonneur=f.resources('Sampler')[0];
  const tuile=f.depth(gl.DEPTH_COMPONENT16).find(h=>h.storage.width===512),loin=f.depth(gl.DEPTH_COMPONENT16).find(h=>h.storage.width===2048);
  for(let k=0;k<2;k++){
    vus.length=0;f.draws.length=0;f.state.releve=true;
    f.renderer.draw(camera,dynamic,fxImage(2+k/60,fx));f.state.releve=false;
    assert.deepEqual(vus.map(v=>v.quand),['ombre','couleur']);
    for(const v of vus){assert.equal(v.s8,null,v.quand+' : unité 8 sans échantillonneur');assert.equal(v.s10,null,v.quand+' : unité 10 sans échantillonneur');}
    const hote=foule.textures(),monde=f.draws.filter(d=>d.program?.shaders?.some(s=>s.code?.includes('float photoSoleil(')));
    const apres=monde.filter(d=>f.draws.indexOf(d)>=vus[1].rang);
    assert(monde.length>apres.length&&apres.length>0,'dessins du monde avant et après la foule (habitacle)');
    for(const d of monde){
      for(const n of [8,9,10])assert(!hote.includes(d.unites.get(unite(n))),'unité '+n+' : pas de texture de la foule');
      assert.equal(d.echant.get(8),echantillonneur);assert.equal(d.echant.get(10),echantillonneur);
      assert.equal(d.unites.get(unite(9)),tuile,'unité 9 : la tuile');assert.equal(d.unites.get(unite(10)),loin,'unité 10 : la carte lointaine');
    }
  }
  assert.deepEqual({...f.renderer.stats.ombresPhoto},{contacts:2,tuile:true,loin:true,penombre:'meteo',loinTaille:2048});
  f.renderer.dispose();
});

test('fx.contacts sends at most six cars of 24 floats with their settings; zero cars switch the term off',()=>{
  const f=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:true}});
  const {dynamic}=scene(f);
  const c=contacts(6);c.nombre=9;c.ambiance=.7;c.soleil=.9;c.exposant=2;c.marge=1.2;
  f.renderer.draw(camera,dynamic,fxImage(2,{contacts:c}));
  assert.equal(f.uniforms.get('uContactCount')[0],6);assert.equal(f.uniforms.get('uContact').length,144);
  assert.deepEqual(f.uniforms.get('uContactReglages').map(v=>+v.toFixed(4)),[.7,.9,2,1.2]);
  const deux=contacts(2);deux.boites=deux.boites.subarray(0,30);deux.nombre=2;
  f.renderer.draw(camera,dynamic,fxImage(2,{contacts:deux}));assert.equal(f.uniforms.get('uContactCount')[0],1,'borné par la taille du tableau');
  f.renderer.draw(camera,dynamic,fxImage(2,{contacts:{nombre:0,boites:new Float32Array(24)}}));
  assert.equal(f.uniforms.get('uContactCount')[0],0);assert.deepEqual(f.uniforms.get('uContactReglages').slice(0,2),[0,0]);
  f.renderer.dispose();
});

test('ombresPhoto.pcss false compiles the world shader without the PCSS block; fx.penombre pcss then gives the weather floor',()=>{
  const monde=f=>f.shaders.find(h=>h.code.includes('uniform vec3 uSunColor;')&&h.code.includes('float shadow(vec3 n,vec3 l,int slot)')).code;
  const avec=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:{tuile:512}}}),sans=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:{tuile:512,pcss:false}}});
  const a=monde(avec),b=monde(sans);
  assert.equal(a.split('float photoPcss(').length-1,1);assert.equal(a.split('uniform highp sampler2DShadow uOmbreComparee;').length-1,1);
  for(const nom of ['photoPcss','uOmbreComparee','zb','nb>0.'])assert(!b.includes(nom),nom);
  for(const piece of ['float photoSoleil(vec3 n,vec3 l)','float photoContact(vec3 p,vec3 n)','uniform highp sampler2DShadow uOmbreLoin;','v+=wx[x]*wy[y]*step(z+dot(slope,tap-uv),texture(uShadowMap,tap).r);'])
    assert.equal(b.split(piece).length-1,1,piece);
  // Seul le bloc PCSS sépare les deux shaders : sans lui, le reste du texte est le même.
  const sansBloc=a.replace(/\n  \/\/ PCSS allégé[\s\S]*?\n  }\n  \/\/ Soleil avec l'option/,"\n  // Soleil avec l'option").replace('\n  uniform highp sampler2DShadow uOmbreComparee;','')
    .replace('\n      if(uPenombre.x>1.5&&full)v=photoPcss(uv,centre,wx,wy,z,slope,texel,p.z,n);\n      else','');
  assert.equal(sansBloc,b);
  const {dynamic}=scene(sans);
  sans.renderer.draw(camera,dynamic,fxImage(2,{penombre:'pcss'}));
  assert.equal(sans.uniforms.get('uPenombre')[0],1);assert.equal(sans.renderer.stats.ombresPhoto.penombre,'meteo');
  sans.renderer.draw(camera,dynamic,fxImage(2,{penombre:'meteo'}));assert.equal(sans.uniforms.get('uPenombre')[0],1);
  avec.renderer.dispose();sans.renderer.dispose();
});

test('fx.contacts sends one sphere that holds the reach of every car, so the shader skips the loop outside it',()=>{
  const f=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:true}});
  const monde=f.shaders.find(h=>h.code.includes('float photoContact(vec3 p,vec3 n)')).code;
  assert.equal(monde.split('if(dot(e,e)>=uContactSphere.w*uContactSphere.w)return 0.;').length-1,1);
  const {dynamic}=scene(f);
  const c=contacts(6);c.marge=1.2;
  for(let i=0;i<6;i++){c.boites[i*24]=[-30,4,9,0,12,-7][i];c.boites[i*24+2]=[-8,15,-3,40,-22,1][i];c.boites[i*24+7]=1.5+i*.3;}
  f.renderer.draw(camera,dynamic,fxImage(2,{contacts:c}));
  const S=f.uniforms.get('uContactSphere');
  for(let i=0;i<6;i++){
    const o=i*24,d=Math.hypot(c.boites[o]-S[0],c.boites[o+1]-S[1],c.boites[o+2]-S[2]);
    assert(d+c.boites[o+7]+1.2<=S[3],'voiture '+i+' : '+(d+c.boites[o+7]+1.2)+' > '+S[3]);
  }
  assert(S[3]<60,'sphère bornée : '+S[3]);
  f.renderer.draw(camera,dynamic,fxImage(2,{contacts:{nombre:0,boites:new Float32Array(24)}}));
  assert.deepEqual(f.uniforms.get('uContactSphere'),[0,0,0,0]);
  f.renderer.dispose();
});

// Octets alloués à l'image par chaque fonction du moteur (renderer.js), mesurés par l'échantillonneur du tas de V8
// (un relevé tous les 16 octets en moyenne, objets ramassés compris) pendant 1000 images, après 1000 images de
// chauffe (code optimisé), avec 300 pièces dynamiques de plus que la scène commune.
async function allocations(source){
  const f=fixture(source,{creation:{...BITUME,ombresPhoto:{tuile:512}}});
  const commune=scene(f).dynamic,dynamic=[...commune];
  for(let i=0;i<60;i++)dynamic.push(...voiture(i%10*3-15,-20-Math.floor(i/10)*6));
  f.renderer.precalculerOmbre({taille:256,marge:20,dessous:300});
  const fx=fxImage(2,{contacts:contacts(3),ombreProche:{centre:[0,.4,-8],etendue:3.5,debut:0,fin:5},penombre:'meteo',ombreLoin:true});
  for(let i=0;i<1000;i++){fx.time=2+i/60;f.renderer.draw(camera,dynamic,fx);}
  const session=new inspector.Session();session.connect();
  const post=(m,p={})=>new Promise((ok,ko)=>session.post(m,p,(e,r)=>e?ko(e):ok(r)));
  await post('HeapProfiler.enable');
  await post('HeapProfiler.startSampling',{samplingInterval:16,includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true});
  for(let i=0;i<1000;i++){fx.time=60+i/60;f.renderer.draw(camera,dynamic,fx);}
  const {profile}=await post('HeapProfiler.stopSampling');session.disconnect();
  const octets={};const visiter=n=>{const nom=n.callFrame.functionName||'(anonyme)';if(n.callFrame.url==='renderer.js')octets[nom]=(octets[nom]||0)+n.selfSize/1000;for(const k of n.children)visiter(k);};
  visiter(profile.head);f.renderer.dispose();
  return octets;
}
test('the tile partition reuses its two arrays: partitionDynamic avoids allocating new backing stores per frame',async()=>{
  const apres=(await allocations(SOURCE)).partitionDynamic||0;
  // Témoin : vider les deux mêmes tableaux au début de chaque image force leur réallocation
  // pendant la répartition commune. La scène, les entrées et les seuils restent identiques.
  const neuf="    function partitionDynamic(dynamic,tile){";
  const ancien=neuf+"\n      ordinary.length=0;nearOrdinary.length=0;";
  assert.equal(SOURCE.split(neuf).length-1,1);
  const avant=(await allocations(SOURCE.replace(neuf,ancien))).partitionDynamic||0;
  console.log(`# partitionDynamic, octets par image : ${apres.toFixed(1)} (avec réallocation : ${avant.toFixed(1)})`);
  assert(apres<64,String(apres));assert(avant>1000,String(avant));
});

test('fx.penombre: PCSS in full-atlas sun only, the weather floor alone in meteo, nothing without shadows',()=>{
  const f=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:true}});
  const {dynamic}=scene(f);
  const mode=fx=>{f.renderer.draw(camera,dynamic,fxImage(2,fx));return f.uniforms.get('uPenombre');};
  const pcss=mode({penombre:'pcss'});assert.equal(pcss[0],2);assert.equal(pcss[2],4);
  // rayon en texels par unité de profondeur : portée 285 m × 0,02 / (200 m / 2048)
  assert(Math.abs(pcss[1]-285*.02/(200/2048))<1e-3,String(pcss[1]));
  assert.equal(mode({penombre:{mode:'pcss',k:.04,rayonMax:3}})[2],3);
  assert.equal(mode({penombre:'meteo'})[0],1);
  assert.equal(mode({penombre:'pcss',sunOnly:false})[0],1,'atlas partagé : la météo seule');
  assert.equal(mode({penombre:'pcss',shadows:false})[0],0);
  assert.equal(mode({})[0],0);
  f.renderer.dispose();
});

test('precalculerOmbre draws shadow-casting lots once (far versions), reuses its target, and is invalidated or replayed',()=>{
  const f=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:true}});
  const {dynamic}=scene(f);
  f.draws.length=0;
  const r=f.renderer.precalculerOmbre({centre:[0,0,-60],etendue:400,taille:2048,hauteur:1200});
  const far=f.depth(f.gl.DEPTH_COMPONENT16).find(h=>h.storage.width===2048);assert(far,'carte 2048²');
  assert.equal(r.taille,2048);assert.equal(r.octets,2048*2048*2);assert(Math.abs(r.texel-800/2048)<1e-9);
  // Deux lots projettent (le lot « ombre: false » non), chacun dans sa version lointaine ; aucune nappe.
  assert.equal(r.instances,2);assert.equal(f.draws.filter(d=>d.kind==='elements').length,0);
  assert.equal(f.draws.filter(d=>d.kind==='instanced').length,r.appels);
  assert(f.draws.every(d=>d.target&&d.target[f.gl.DEPTH_ATTACHMENT]===far));
  const textures=f.resources('Texture').length;
  f.renderer.precalculerOmbre({centre:[0,0,-60],etendue:400,taille:2048,hauteur:1200});
  assert.equal(f.resources('Texture').length,textures,'même taille : cible reprise');
  f.renderer.draw(camera,dynamic,fxImage(2));assert.equal(f.uniforms.get('uOmbreLoinReglages')[0],1);
  f.renderer.draw(camera,dynamic,fxImage(2,{ombreLoin:false}));assert.equal(f.uniforms.get('uOmbreLoinReglages')[0],0,'coupure par image');
  // Nouveaux lots : la carte n'est plus valable jusqu'au prochain précalcul.
  f.renderer.setLots([{centre:[8,0,-30],rayon:6,objets:[box([8,2,-30],[2,4,2])],loin:[box([8,2,-30],[2,4,2])]}]);
  f.renderer.draw(camera,dynamic,fxImage(2));assert.equal(f.uniforms.get('uOmbreLoinReglages')[0],0);
  f.renderer.precalculerOmbre({centre:[0,0,-60],etendue:400,taille:2048,hauteur:1200});
  f.renderer.draw(camera,dynamic,fxImage(2));assert.equal(f.uniforms.get('uOmbreLoinReglages')[0],1);
  // Autre soleil : invalide aussi.
  f.renderer.setWorld([],[],{...ATMOSPHERE,sunDirection:[-.4,.6,.3]});
  f.renderer.draw(camera,dynamic,fxImage(2));assert.equal(f.uniforms.get('uOmbreLoinReglages')[0],0);
  f.renderer.setWorld([],[],ATMOSPHERE);
  // Perte puis restauration du contexte : la carte est refaite sans appel du jeu.
  f.lose();f.restore();
  f.renderer.draw(camera,dynamic,fxImage(2));assert.equal(f.uniforms.get('uOmbreLoinReglages')[0],1);
  assert.equal(f.depth(f.gl.DEPTH_COMPONENT16).filter(h=>h.storage.width===2048).length>=1,true);
  // null libère la carte.
  f.renderer.precalculerOmbre(null);f.renderer.draw(camera,dynamic,fxImage(2));assert.equal(f.uniforms.get('uOmbreLoinReglages')[0],0);
  assert.throws(()=>f.renderer.precalculerOmbre({centre:[0,0],etendue:10}),/centre et etendue/);
  f.renderer.dispose();
});

test('prewarm renders the shadow tile with a witness piece, and the race then creates nothing',async()=>{
  const f=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:true}});
  f.renderer.resize(1);f.renderer.setWorld([],[],ATMOSPHERE);f.renderer.setNappes([nappe(-20)]);
  f.renderer.setLots([{centre:[8,0,-30],rayon:6,objets:[box([8,2,-30],[2,4,2])],loin:[box([8,2,-30],[2,4,2])]}]);
  const tile=f.depth(f.gl.DEPTH_COMPONENT16).find(h=>h.storage.width===1024);
  f.draws.length=0;
  const report=await f.renderer.prewarm(camera,[],fxImage(1,{contacts:contacts(2),penombre:'pcss'}));
  assert.equal(report.fallback,false);
  assert(f.draws.some(d=>d.kind==='instanced'&&d.target&&d.target[f.gl.DEPTH_ATTACHMENT]===tile),'la tuile est tracée au préchauffage');
  const dynamic=[...voiture(0,-8),...voiture(0,-1,true)];
  for(let k=0;k<4;k++)f.renderer.draw(camera,dynamic,fxImage(2+k/60,NOUVEAUX));
  assert.equal(f.renderer.stats.creations,0);
  f.renderer.dispose();
});

test('precalculerOmbre without a centre fits the shadow-casting lots in the sun frame; the same lot objects keep the map',()=>{
  const f=fixture(SOURCE,{creation:{...BITUME,ombresPhoto:true}});
  const {dynamic,lots}=scene(f);
  const r=f.renderer.precalculerOmbre({taille:1024,marge:20,dessous:300});
  assert.equal(r.taille,1024);assert.equal(r.instances,2);
  f.renderer.draw(camera,dynamic,fxImage(2));
  const M=f.uniforms.get('uOmbreLoinMatrice')[1],clip=c=>[0,1,2].map(i=>M[i]*c[0]+M[4+i]*c[1]+M[8+i]*c[2]+M[12+i]);
  // Chaque sphère de lot qui projette tient dans le carré, en profondeur aussi ; l'emprise est serrée à la marge près.
  let bord=0;
  for(const l of lots.filter(l=>l.ombre!==false)){
    const [x,y,z]=clip(l.centre),k=l.rayon/r.etendue;
    assert(Math.abs(x)+k<=1+1e-6&&Math.abs(y)+k<=1+1e-6,'lot dans le carré');
    assert(z-2*l.rayon/r.profondeur>=-1-1e-6&&z+2*l.rayon/r.profondeur<=1+1e-6,'lot dans la profondeur');
    bord=Math.max(bord,Math.abs(x)+k,Math.abs(y)+k);
  }
  assert(Math.abs(bord-(1-20/r.etendue))<1e-6,String(bord));
  assert(Math.abs(r.texel-2*r.etendue/1024)<1e-9);
  // setLots avec les mêmes objets (même tableau ou copie) garde la carte ; d'autres objets l'invalident.
  f.renderer.setLots(lots);f.renderer.draw(camera,dynamic,fxImage(2));assert.equal(f.uniforms.get('uOmbreLoinReglages')[0],1);
  f.renderer.setLots(lots.slice());f.renderer.draw(camera,dynamic,fxImage(2));assert.equal(f.uniforms.get('uOmbreLoinReglages')[0],1);
  f.renderer.setLots(lots.slice(0,2));f.renderer.draw(camera,dynamic,fxImage(2));assert.equal(f.uniforms.get('uOmbreLoinReglages')[0],0);
  // Rejouée après restauration avec la même emprise automatique.
  f.renderer.setLots(lots);f.renderer.precalculerOmbre({taille:1024,marge:20,dessous:300});
  f.lose();f.restore();f.renderer.draw(camera,dynamic,fxImage(2));
  assert.equal(f.uniforms.get('uOmbreLoinReglages')[0],1);assert.deepEqual(f.uniforms.get('uOmbreLoinMatrice')[1],M);
  // Le lot « ombre: false » n'entre pas dans l'emprise : sans lui, la même.
  f.renderer.setLots([lots[0],lots[2]]);const sans=f.renderer.precalculerOmbre({taille:1024,marge:20,dessous:300});
  assert.equal(sans.etendue,r.etendue);assert.deepEqual(sans.centre,r.centre);assert.equal(sans.profondeur,r.profondeur);
  // Sans lot qui projette, pas de carte.
  f.renderer.setLots([lots[1]]);assert.equal(f.renderer.precalculerOmbre({taille:1024}),null);
  f.renderer.dispose();
});
