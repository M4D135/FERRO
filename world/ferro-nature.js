/* FERRO World Library · Nature. Concatenation reproductible des sources validées.
   Les générateurs ne partagent ni espace global ni état avec les jeux. */
(function(host){
'use strict';
const generators=(function(globalThis){
/* BITUME — cocotier du circuit de corail, entièrement construit en mètres.
   x avant, y haut, z droite ; pied à y=0, hauteur hors tout 11 m.
   Niveaux 0/1/2 : folioles fines / folioles regroupées / silhouette des 16 palmes.
   Les deux faces du limbe sont comptées dans les budgets 6000 / 1100 / 150.
   Une même graine garde la courbure, les directions des palmes et les grappes.
   Aucune ressource externe ; appeler creer({ graine: 37, niveau: 0 }). */
(function (B) {
  'use strict';

  const TAU = Math.PI * 2;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
  const mix = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
  const linear = rgb => rgb.map(c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

  function graineValide(graine) {
    if (typeof graine === 'number' && Number.isFinite(graine)) return graine >>> 0;
    if (typeof graine === 'string') {
      let n = 2166136261;
      for (let i = 0; i < graine.length; i++) n = Math.imul(n ^ graine.charCodeAt(i), 16777619);
      return n >>> 0;
    }
    return 37;
  }

  function generateur(graine) {
    let n = graine >>> 0;
    return () => {
      n = (n + 0x6d2b79f5) >>> 0;
      let x = Math.imul(n ^ (n >>> 15), 1 | n);
      x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Hasard local : le détail d'une foliole ne décale jamais les autres organes.
  function bruit(graine, index) {
    let x = Math.imul((graine ^ index) >>> 0, 0x45d9f3b);
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }

  function creer(options) {
    options = options || {};
    const graine = graineValide(options.graine);
    const niveau = typeof options.niveau === 'number' && Number.isFinite(options.niveau)
      ? Math.max(0, Math.min(2, Math.floor(options.niveau))) : 0;
    const hasard = generateur(graine), pieces = [];

    function piece(nom, mat, rgb) {
      const p = { nom: 'poste-cocotier-' + nom, tri: [], mat, couleur: linear(rgb), groupe: 'cocotier' };
      pieces.push(p);
      return p;
    }

    // Moyenne pondérée par l'aire, avec séparation des arêtes à plus de 75°.
    // Le lissage précède la répartition des couleurs : pas de couture aux anneaux.
    function surface(points, faces, destination, doubleFace) {
      const ns = faces.map(f => cross(sub(points[f[1]], points[f[0]]), sub(points[f[2]], points[f[0]])));
      const nu = ns.map(unit), voisins = points.map(() => []);
      faces.forEach((f, i) => f.forEach(j => voisins[j].push(i)));
      faces.forEach((f, i) => {
        const normales = f.map(j => {
          let n = [0, 0, 0];
          for (const k of voisins[j]) if (dot(nu[i], nu[k]) > 0.2588) n = add(n, ns[k]);
          return unit(n);
        });
        const cible = typeof destination === 'function' ? destination(i) : destination;
        cible.tri.push([points[f[0]], points[f[1]], points[f[2]], ...normales]);
        if (doubleFace) cible.tri.push([points[f[0]], points[f[2]], points[f[1]], mul(normales[0], -1), mul(normales[2], -1), mul(normales[1], -1)]);
      });
    }

    function exterieur(points, a, b, c, dedans) {
      const n = cross(sub(points[b], points[a]), sub(points[c], points[a]));
      const centre = mul(add(add(points[a], points[b]), points[c]), 1 / 3);
      return dot(n, sub(centre, dedans)) < 0 ? [a, c, b] : [a, b, c];
    }

    function tube(centres, rayons, cotes, destination, piedHorizontal) {
      const points = [], faces = [];
      let precedent;
      for (let i = 0; i < centres.length; i++) {
        const t = piedHorizontal && i === 0 ? [0, 1, 0]
          : unit(sub(centres[Math.min(i + 1, centres.length - 1)], centres[Math.max(0, i - 1)]));
        // Transport du repère : aucun quart de tour brutal quand la pente change.
        const u = precedent ? unit(sub(precedent, mul(t, dot(precedent, t))))
          : unit(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]));
        const v = cross(t, u);
        precedent = u;
        for (let j = 0; j < cotes; j++) {
          const a = TAU * j / cotes;
          points.push(add(centres[i], add(mul(u, Math.cos(a) * rayons[i]), mul(v, Math.sin(a) * rayons[i]))));
        }
      }
      for (let i = 0; i < centres.length - 1; i++) {
        const dedans = mix(centres[i], centres[i + 1], 0.5);
        for (let j = 0; j < cotes; j++) {
          const a = i * cotes + j, b = i * cotes + (j + 1) % cotes;
          const c = b + cotes, d = a + cotes;
          faces.push(exterieur(points, a, b, c, dedans), exterieur(points, a, c, d, dedans));
        }
      }
      surface(points, faces, destination, false);
      // Bouchons indépendants pour garder un dessous horizontal et une arête nette.
      for (const i of [0, centres.length - 1]) {
        const anneau = points.slice(i * cotes, (i + 1) * cotes).concat([centres[i]]);
        const dedans = centres[i === 0 ? 1 : i - 1], caps = [];
        for (let j = 0; j < cotes; j++) caps.push(exterieur(anneau, cotes, j, (j + 1) % cotes, dedans));
        surface(anneau, caps, typeof destination === 'function' ? destination(i === 0 ? 0 : faces.length - 1) : destination, false);
      }
    }

    function tetra(points, cible) {
      const dedans = mul(points.reduce(add, [0, 0, 0]), 0.25);
      surface(points, [[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]].map(f => exterieur(points, ...f, dedans)), cible, false);
    }

    function noix(centre, rayon, cible, loin) {
      const points = [], faces = [];
      if (loin) {
        points.push(add(centre, [0, rayon[1], 0]), add(centre, [0, -rayon[1], 0]));
        for (let j = 0; j < 4; j++) points.push(add(centre, [rayon[0] * Math.cos(j * TAU / 4), 0, rayon[2] * Math.sin(j * TAU / 4)]));
        for (let j = 0; j < 4; j++) {
          const a = 2 + j, b = 2 + (j + 1) % 4;
          faces.push(exterieur(points, 0, a, b, centre), exterieur(points, 1, b, a, centre));
        }
      } else {
        points.push(add(centre, [0, rayon[1], 0]), add(centre, [0, -rayon[1], 0]));
        for (let i = 1; i < 3; i++) {
          const a = Math.PI * i / 3;
          for (let j = 0; j < 8; j++) {
            const b = TAU * j / 8;
            points.push(add(centre, [rayon[0] * Math.sin(a) * Math.cos(b), rayon[1] * Math.cos(a), rayon[2] * Math.sin(a) * Math.sin(b)]));
          }
        }
        for (let j = 0; j < 8; j++) {
          const a = 2 + j, b = 2 + (j + 1) % 8;
          faces.push(exterieur(points, 0, a, b, centre), exterieur(points, a, a + 8, b + 8, centre),
            exterieur(points, a, b + 8, b, centre), exterieur(points, 1, b + 8, a + 8, centre));
        }
      }
      // Normales analytiques de l'ellipsoïde, lisses même sur les petits LOD.
      for (const f of faces) {
        const ns = f.map(i => unit(points[i].map((v, k) => (v - centre[k]) / (rayon[k] * rayon[k]))));
        cible.tri.push([points[f[0]], points[f[1]], points[f[2]], ...ns]);
      }
    }

    // Descripteurs tirés avant tout choix de LOD : les tirages restent identiques.
    const azimut = hasard() * TAU, courbure = 1.25 + hasard() * 0.7;
    const penche = [Math.cos(azimut) * courbure, 0, Math.sin(azimut) * courbure];
    const hauteurStipe = 9.15;
    const axe = t => [penche[0] * (0.18 * t + 0.82 * t * t), hauteurStipe * t,
      penche[2] * (0.18 * t + 0.82 * t * t) + 0.13 * Math.sin(Math.PI * t)];
    const rayonStipe = t => 0.185 + 0.045 * (1 - t) + 0.175 * Math.exp(-19 * t);
    const sommet = axe(1), palmes = [], fruits = [];
    for (let i = 0; i < 16; i++) {
      const jeune = i < 5, vieille = i > 10;
      const a = azimut + i * 2.399963229728653 + (hasard() - 0.5) * 0.24;
      palmes.push({ i, d: [Math.cos(a), 0, Math.sin(a)], s: [-Math.sin(a), 0, Math.cos(a)],
        origine: add(sommet, [Math.cos(a) * 0.12, jeune ? 0.15 : vieille ? -0.15 : 0, Math.sin(a) * 0.12]),
        longueur: (jeune ? 3.25 : vieille ? 4.15 : 3.9) * (0.91 + 0.18 * hasard()),
        levee: (jeune ? 1.9 : vieille ? 0.55 : 1.3) * (0.86 + hasard() * 0.24),
        chute: (jeune ? 0.55 : vieille ? 2 : 1.15) * (0.82 + hasard() * 0.3),
        balayage: (hasard() - 0.5) * 0.65, teinte: hasard(), vieille });
    }
    for (let i = 0; i < 6; i++) {
      const a = azimut + 0.7 + Math.floor(i / 3) * 2.6 + (i % 3 - 1) * 0.53;
      const distance = 0.51 + hasard() * 0.12;
      fruits.push({ centre: add(sommet, [Math.cos(a) * distance, -0.67 - (i % 3) * 0.12, Math.sin(a) * distance]),
        rayon: [0.18 + hasard() * 0.025, 0.235 + hasard() * 0.025, 0.17 + hasard() * 0.025] });
    }

    const ecorce = [piece('stipe-ecorce', 7, [0.51, 0.49, 0.43]),
      piece('stipe-patine', 7, [0.55, 0.525, 0.46]), piece('stipe-anneaux', 7, [0.43, 0.405, 0.345])];
    const centres = [], rayons = [];
    const cotes = [10, 7, 5][niveau];
    if (niveau === 0) {
      // Trois sections par cicatrice : fût, lèvre saillante, sillon étroit.
      const limite = i => i === 0 || i === 23 ? i / 23 : (i + (bruit(graine, 9000 + i) - 0.5) * 0.28) / 23;
      for (let i = 0; i < 23; i++) for (let j = 0; j < 3; j++) {
        const t = limite(i) + (limite(i + 1) - limite(i)) * [0, 0.84, 0.96][j];
        centres.push(axe(t));
        rayons.push(rayonStipe(t) + [0, 0.005, -0.002][j]);
      }
      centres.push(sommet); rayons.push(rayonStipe(1));
    } else {
      const segments = niveau === 1 ? 12 : 5;
      for (let i = 0; i <= segments; i++) { centres.push(axe(i / segments)); rayons.push(rayonStipe(i / segments)); }
    }
    tube(centres, rayons, cotes, face => {
      const bande = Math.floor(face / (cotes * 2));
      const pan = Math.floor(face / 2) % cotes;
      return ecorce[niveau === 0 && bande % 3 === 2 ? 2
        : bruit(graine, 12000 + Math.floor(bande / 3) * 31 + pan) > 0.67 ? 1 : 0];
    }, true);

    function chemin(p, t) {
      return add(p.origine, add(mul(p.d, p.longueur * t), add(mul(p.s, p.balayage * Math.sin(Math.PI * t) * t),
        [0, p.levee * Math.sin(Math.PI * t) - p.chute * t * t, 0])));
    }

    // Un limbe lancéolé à pli transversal ; dessus et dessous sont lissés séparément.
    function limbe(base, milieu, bout, travers, demiLargeur, cible, torsion) {
      const bord = add(mul(travers, demiLargeur), [0, torsion || 0, 0]);
      const points = [base, sub(milieu, bord), add(milieu, bord), bout];
      const faces = [[0, 1, 2], [1, 3, 2]].map(f => {
        const n = cross(sub(points[f[1]], points[f[0]]), sub(points[f[2]], points[f[0]]));
        return n[1] < 0 ? [f[0], f[2], f[1]] : f;
      });
      surface(points, faces, cible, true);
    }

    let hautCanonique = 0;
    for (const p of palmes) {
      // L'apex est présent dans chacun des trois maillages ; échelle commune.
      let bas = 0, haut = 0.5;
      for (let k = 0; k < 20; k++) {
        const t = (bas + haut) * 0.5;
        if (p.levee * Math.PI * Math.cos(Math.PI * t) - 2 * p.chute * t > 0) bas = t;
        else haut = t;
      }
      const pic = (bas + haut) * 0.5;
      hautCanonique = Math.max(hautCanonique, chemin(p, pic)[1] + 0.035);
      const nom = 'palme-' + String(p.i).padStart(2, '0');
      const verts = [piece(nom + '-folioles', 27, [0.24 + 0.04 * p.teinte, 0.385 + 0.04 * p.teinte, 0.115]),
        piece(nom + '-nuances', 27, [0.29 + 0.04 * p.teinte, 0.43, 0.13]),
        piece(nom + '-pointes', 27, p.vieille ? [0.45, 0.42, 0.18] : [0.34, 0.46, 0.14])];
      if (niveau === 2) {
        limbe(p.origine, chemin(p, pic), chemin(p, 1), p.s, 0.66, verts[0], 0.04 * p.balayage);
        continue;
      }
      const rachis = piece(nom + '-rachis', 27, [0.42, 0.47, 0.19]);
      const temps = niveau === 0 ? [0, pic * 0.5, pic, pic + (1 - pic) * 0.25, pic + (1 - pic) * 0.5, pic + (1 - pic) * 0.75, 1]
        : [0, pic, pic + (1 - pic) * 0.55, 1];
      const segments = temps.length - 1;
      const ligne = temps.map(t => chemin(p, t));
      const surLigne = t => {
        let f = 0;
        while (f < segments - 1 && t > temps[f + 1]) f++;
        return mix(ligne[f], ligne[f + 1], (t - temps[f]) / (temps[f + 1] - temps[f]));
      };
      if (niveau === 0) tube(ligne, temps.map(t => 0.044 * Math.pow(1 - t, 1.15) + 0.003), 3, rachis, false);
      else {
        const points = [];
        ligne.forEach((c, i) => {
          const w = 0.026 * (1 - i / segments) + 0.003;
          points.push(sub(c, mul(p.s, w)), add(c, mul(p.s, w)));
        });
        const faces = [];
        for (let i = 0; i < segments; i++) faces.push([2 * i, 2 * i + 1, 2 * i + 3], [2 * i, 2 * i + 3, 2 * i + 2]);
        surface(points, faces, rachis, true);
      }
      const paires = niveau === 0 ? 28 : 5;
      for (let j = 0; j < paires; j++) for (const signe of [-1, 1]) {
        const t = 0.1 + (0.83 * j / (paires - 1)) + signe * 0.004;
        const cle = p.i * 104729 + Math.round(t * 4096) * 17 + (signe > 0 ? 11 : 0);
        const n = bruit(graine, cle), n2 = bruit(graine, cle + 5);
        const longueur = (0.2 + 0.91 * Math.pow(Math.sin(Math.PI * t), 0.8)) * (0.9 + 0.2 * n);
        const direction = unit(add(mul(p.s, signe), mul(p.d, 0.27 + 0.18 * n2)));
        const travers = unit(cross([0, 1, 0], direction));
        const base = surLigne(t);
        const milieu = add(base, add(mul(direction, longueur * 0.49), [0, -longueur * (0.13 + n * 0.06), 0]));
        const bout = add(base, add(mul(direction, longueur), [0, -longueur * (0.42 + n2 * 0.25), 0]));
        const largeur = (0.045 + 0.019 * n) * (niveau === 1 ? 2.2 : 1) * Math.pow(Math.sin(Math.PI * t), 0.5);
        const couleur = j === paires - 1 || (p.vieille && n < 0.16) ? 2 : n > 0.7 ? 1 : 0;
        limbe(base, milieu, bout, travers, largeur, verts[couleur], (n2 - 0.5) * largeur * 0.55);
      }
      if (niveau === 0) {
        // Foliole terminale : la nervure ne se termine pas en tige nue.
        limbe(surLigne(0.88), surLigne(0.945), ligne[segments], p.s, 0.047, verts[2], 0);
        const gaine = piece('couronne-gaine-' + String(p.i).padStart(2, '0'), 7, [0.39, 0.355, 0.235]);
        tetra([add(sommet, [0, -0.27, 0]), add(p.origine, add(mul(p.d, 0.06), mul(p.s, -0.10))),
          add(p.origine, add(mul(p.d, 0.06), mul(p.s, 0.10))), add(chemin(p, 0.15), [0, -0.035, 0])], gaine);
      }
    }

    fruits.forEach((f, i) => {
      if (niveau === 2 && i % 2 !== 0) return;
      const cible = piece('noix-' + String(i).padStart(2, '0'), 18.125, i < 4 ? [0.48, 0.46, 0.205] : [0.43, 0.315, 0.16]);
      noix(f.centre, f.rayon, cible, niveau > 0);
      if (niveau === 0) {
        const pedoncule = piece('couronne-pedoncule-' + i, 7, [0.38, 0.35, 0.18]);
        const a = add(f.centre, [0, f.rayon[1] * 0.6, 0]);
        tetra([add(a, [0.025, 0, 0]), add(a, [-0.015, 0, 0.022]), add(a, [-0.015, 0, -0.022]), add(sommet, [0, -0.1, 0])], pedoncule);
      }
    });

    // Échelle canonique indépendante du LOD : noix et pied restent fixes à la bascule.
    // Le sommet de la peau reste à moins de 4 cm des onze mètres annoncés.
    const sommets = new Set();
    for (const p of pieces) for (const t of p.tri) for (let i = 0; i < 3; i++) {
      sommets.add(t[i]);
    }
    const echelle = 11 / hautCanonique;
    for (const p of sommets) for (let i = 0; i < 3; i++) p[i] *= echelle;
    return pieces.filter(p => p.tri.length > 0);
  }

  B.poste = B.poste || {};
  B.poste['cocotier'] = { creer };
})(globalThis.BITUME = globalThis.BITUME || {});

;
(function(B){'use strict';
  B.poste=B.poste||{};
  // Dicksonia : stipe de racines adventives, frondes pennées persistantes.
  // Métres, x avant, y haut, z droite. Les teintes sont en RGB linéaire.
  const TAU=2*Math.PI, NOM='fougere-arbre';
  const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]);
  const mul=(a,s)=>a.map(v=>v*s), dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>mul(a,1/Math.hypot(...a)), mix=(a,b,t)=>add(a,mul(sub(b,a),t));
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const UP=[0,1,0];
  function seed(g){
    if(typeof g==='number'&&Number.isFinite(g))return g>>>0;
    if(typeof g==='string'){let h=2166136261;for(let i=0;i<g.length;i++)h=Math.imul(h^g.charCodeAt(i),16777619);return h>>>0;}
    return 54;
  }
  function rng(s){return ()=>{s=(s+0x6d2b79f5)>>>0;let t=Math.imul(s^(s>>>15),1|s);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
  // Maillages fermés : normales par angle au sommet, indépendantes par organe.
  function mesh(p,v,f){
    const n=v.map(()=>[0,0,0]), fn=[];
    for(const ids of f){
      const a=v[ids[0]],b=v[ids[1]],c=v[ids[2]],d=unit(cross(sub(b,a),sub(c,a)));fn.push(d);
      for(let k=0;k<3;k++){
        const i=ids[k],u=sub(v[ids[(k+1)%3]],v[i]),w=sub(v[ids[(k+2)%3]],v[i]);
        n[i]=add(n[i],mul(d,Math.atan2(Math.hypot(...cross(u,w)),dot(u,w))));
      }
    }
    const ns=n.map(unit);
    f.forEach((ids,j)=>{
      const d=fn[j];
      // Aux plis concaves très minces, limite la normale au demi-espace visible.
      const normals=ids.map(i=>dot(ns[i],d)>1e-6?ns[i]:unit(add(ns[i],mul(d,1e-4-dot(ns[i],d)))));
      p.tri.push([...ids.map(i=>v[i]),...normals]);
    });
  }
  function tube(p,centres,rayons,cotes,ref,relief){
    const v=[],f=[],m=centres.length;
    for(let k=0;k<m;k++){
      const w=k===0&&centres[k][1]===0?UP:unit(sub(centres[Math.min(k+1,m-1)],centres[Math.max(0,k-1)]));
      const u=unit(cross(ref,w)),z=cross(w,u);
      for(let j=0;j<cotes;j++){
        const a=TAU*j/cotes,r=rayons[k]*(relief?relief(k,j):1);
        v.push(add(centres[k],add(mul(u,r*Math.cos(a)),mul(z,r*Math.sin(a)))));
      }
    }
    for(let k=0;k<m-1;k++)for(let j=0;j<cotes;j++){
      const a=k*cotes+j,b=k*cotes+(j+1)%cotes,c=b+cotes,d=a+cotes;
      f.push([a,b,c],[a,c,d]);
    }
    const bas=v.length;v.push(centres[0],centres[m-1]);
    for(let j=0;j<cotes;j++){
      const k=(j+1)%cotes,haut=(m-1)*cotes;
      f.push([bas,k,j],[bas+1,haut+j,haut+k]);
    }
    mesh(p,v,f);
  }
  // Fuseau pointu pour les fibres, les stipes desséchés et les extrémités.
  function fuseau(p,a,b,largeur,epaisseur,ref){
    const w=unit(sub(b,a)),u=unit(cross(ref,w)),z=cross(w,u),m=mix(a,b,.44);
    const v=[a,b,add(m,mul(u,largeur)),add(m,mul(z,epaisseur)),add(m,mul(u,-largeur)),add(m,mul(z,-epaisseur))],f=[];
    for(let j=0;j<4;j++){const i=2+j,k=2+(j+1)%4;f.push([0,k,i],[1,i,k]);}
    mesh(p,v,f);
  }
  // Penne charnue et festonnée : deux lobes de chaque côté, nervure bombée.
  function penne(p,a,b,largeur,epaisseur,roulis){
    const w=unit(sub(b,a)),u0=unit(cross(UP,w)),z0=cross(w,u0);
    const u=add(mul(u0,Math.cos(roulis)),mul(z0,Math.sin(roulis))),z=cross(w,u);
    const v=[a],f=[];
    for(const [t,l] of [[.23,.83],[.44,.63],[.65,1]])v.push(add(mix(a,b,t),mul(u,largeur*l)));
    v.push(b);
    for(const [t,l] of [[.70,.82],[.49,.56],[.28,1]])v.push(add(mix(a,b,t),mul(u,-largeur*l)));
    const m=mix(a,b,.48);v.push(add(m,mul(z,epaisseur)),add(m,mul(z,-epaisseur*.65)));
    for(let i=0;i<8;i++){const j=(i+1)%8;f.push([8,j,i],[9,i,j]);}
    mesh(p,v,f);
  }
  const saisons={
    printemps:[[.061,.158,.030],[.095,.233,.041],[.139,.291,.062],[.176,.330,.071]],
    ete:[[.037,.110,.023],[.064,.171,.035],[.099,.213,.043],[.121,.254,.050]],
    automne:[[.052,.110,.026],[.086,.164,.035],[.127,.211,.045],[.172,.237,.051]],
    hiver:[[.049,.079,.023],[.078,.124,.030],[.102,.155,.040],[.143,.178,.047]]
  };
  B.poste[NOM]={
    placement:{recul:[2.6,9],pas:6.5,souplesse:.52,rayon:2.25,raccord:0},
    creer(options){
      const o=options&&typeof options==='object'?options:{},g=seed(o.graine),loin=o.niveau===1;
      const saison=typeof o.saison==='string'&&Object.hasOwn(saisons,o.saison)?o.saison:'automne';
      const vent=Number.isFinite(o.vent)?clamp(o.vent,-1,1):0;
      const pieces=[],parNom=Object.create(null),palette=saisons[saison];
      function piece(nom,mat,couleur){
        if(!parNom[nom]){parNom[nom]={nom:'poste-'+NOM+'-'+nom,tri:[],mat,couleur:couleur.slice(),groupe:NOM};pieces.push(parNom[nom]);}
        return parNom[nom];
      }
      const tirage=(f,i)=>rng(g^Math.imul(f,0x9e3779b1)^Math.imul(i+1,0x85ebca6b));
      const r=tirage(1,0),phase=r()*TAU,h=2.96+.09*(r()-.5),incl=.16*(r()-.5),dev=.17*(r()-.5);
      const axe=t=>[incl*t*t,h*t,dev*t*t];
      const rayon=t=>.146+.105*Math.exp(-t*9)+.041*t*t*t;
      const tronc=piece('tronc',26,[.060,.035,.017]);
      const n=loin?3:11,centres=[],rayons=[];
      for(let i=0;i<=n;i++){const t=i/n;centres.push(axe(t));rayons.push(rayon(t));}
      tube(tronc,centres,rayons,loin?5:12,[0,0,1],(k,j)=>1+.06*Math.sin(j*2.7+phase+k*.48));
      if(!loin){
        // Mèches de racines verticales entrelacées, sans texture ni anneaux réguliers.
        for(let i=0;i<64;i++){
          const q=tirage(2,i),a=q()*TAU,t=.025+.92*q(),l=.18+.49*q(),d=[Math.cos(a),0,Math.sin(a)];
          const u=Math.min(.99,t+l/h),p=add(axe(t),mul(d,rayon(t)*1.01));
          const b=add(axe(u),mul([Math.cos(a+.13*(q()-.5)),0,Math.sin(a+.13*(q()-.5))],rayon(u)*1.015));
          fuseau(piece(i%3?'fibres':'fibres-claires',26,i%3?[.039,.021,.011]:[.112,.065,.028]),p,b,.008+.009*q(),.012+.012*q(),d);
        }
        for(let i=0;i<8;i++){
          const q=tirage(3,i),a=phase+i*TAU/8+.25*q(),d=[Math.cos(a),0,Math.sin(a)];
          fuseau(piece('fibres',26,[.039,.021,.011]),mul(d,.27+.055*q()),add(axe(.16+.09*q()),mul(d,.13)),.028,.052,d);
          const p=add(axe(.92+.045*q()),mul(d,.125));
          const b=add(axe(.82+.035*q()),mul(d,.26+.09*q()));
          fuseau(piece('stipes-secs',26,[.119,.067,.028]),p,b,.042,.034,d);
        }
      }
      const sommet=axe(1);
      // Huit frondes adultes et quatre plus dressées, décalées en azimut.
      for(let i=0;i<12;i++){
        const q=tirage(4,i),haut=i>=8,j=haut?i-8:i;
        const a=phase+j*TAU/(haut?4:8)+(haut?.36:0)+.21*(q()-.5);
        const d=[Math.cos(a),0,Math.sin(a)],c=[-d[2],0,d[0]];
        const l=(haut?1.19:1.76)+.14*(q()-.5),arc=(haut?.85:.62)+.22*(q()-.5),chute=haut?.32:-.43;
        const torsion=.20*(q()-.5),base=add(sommet,add(mul(d,.075),[0,-.045,0]));
        function courbe(t){
          return add(base,add(mul(d,l*t),add(mul(c,t*t*torsion),[.14*vent*t*t,arc*Math.sin(Math.PI*.93*t)+chute*t*t,.06*vent*t*t])));
        }
        if(loin){
          // Silhouette continue et découpée : cinq sections en losange suivent l'arc.
          const v=[courbe(0)],f=[],sections=[[.20,.60],[.37,1],[.48,.29],[.65,.85],[.82,.47]];
          for(const [t,k] of sections){
            const p=courbe(t),w=unit(sub(courbe(t+.01),courbe(t-.01))),u=unit(cross(c,w)),side=cross(w,u);
            const largeur=(haut?.34:.46)*k;
            v.push(add(p,mul(u,.014)),add(p,mul(side,largeur)),add(p,mul(u,-.010)),add(p,mul(side,-largeur)));
          }
          v.push(courbe(1));
          for(let j=0;j<4;j++){
            const k=(j+1)%4;f.push([0,1+k,1+j],[21,17+j,17+k]);
            for(let m=0;m<4;m++){
              const a=1+m*4+j,b=1+m*4+k;f.push([a,b,b+4],[a,b+4,a+4]);
            }
          }
          mesh(piece('pennes-'+i%4,27,palette[i%4]),v,f);continue;
        }
        const seg=7,pts=[],rs=[];
        for(let k=0;k<=seg;k++){const t=k/seg;pts.push(courbe(t));rs.push(.0035+.018*Math.pow(1-t,1.3));}
        tube(piece('rachis',27,[.105,.145,.032]),pts,rs,3,c);
        function ancrage(t){const u=t*seg,k=Math.min(seg-1,Math.floor(u));return mix(pts[k],pts[k+1],u-k);}
        const paires=haut?8:10;
        for(let k=0;k<paires;k++)for(const signe of [-1,1]){
          const t=.20+.72*(k+.12*(signe>0?1:0))/Math.max(1,paires-.83);
          const p=ancrage(t),enveloppe=Math.sin(Math.PI*(t-.07)/.98);
          const longueur=(haut?.35:.46)*Math.pow(Math.max(.10,enveloppe),.80)*(.90+.20*q());
          const b=add(p,add(mul(c,signe*longueur),add(mul(d,longueur*(.30+.25*t)),[0,.045-.17*t+.035*(q()-.5),0])));
          const teinte=(i+k+(signe>0?1:0))%3+(haut?1:0);
          const largeur=longueur*.23,roulis=(signe*.62+.48*(q()-.5));
          const folioles=piece('pennes-'+teinte,27,palette[teinte]);
          if(k>=paires-2)fuseau(folioles,p,b,largeur,.004,UP);
          else penne(folioles,p,b,largeur,.007,roulis);
        }
        {const a0=ancrage(.90),b=courbe(1);fuseau(piece('pennes-'+(haut?3:1),27,palette[haut?3:1]),a0,b,.030,.004,c);}
      }
      // Deux jeunes crosses circinées, chacune avec une spirale qui s'amenuise.
      const jeune=piece('crosses',27,saison==='printemps'?[.267,.354,.084]:[.198,.240,.052]);
      for(let i=0;i<2;i++){
        const q=tirage(5,i),a=phase+1.55+i*2.78+.2*q(),d=[Math.cos(a),0,Math.sin(a)],c=[-d[2],0,d[0]];
        const pts=[],rs=[],seg=loin?5:15,s=.86+.14*q();
        for(let k=0;k<=seg;k++){
          const t=k/seg;let x,y;
          if(t<=.27){const u=t/.27;x=.045+.25*u;y=.57*u;}
          else{const u=(t-.27)/.73,az=-Math.PI/2+TAU*1.12*u,rad=.195*(1-u)+.024*u;x=.295+rad*Math.cos(az);y=.765+rad*Math.sin(az);}
          pts.push(add(sommet,add(mul(d,x*s),[.055*vent*t,y*s,.018*vent*t])));rs.push(.007+.022*(1-t));
        }
        tube(jeune,pts,rs,3,c);
      }
      return pieces;
    }
  };
})(globalThis.BITUME=globalThis.BITUME||{});

;
(function(B){
  'use strict';
  B.poste=B.poste||{};

  // Sous-bois autonome. Mètres, y vertical, couleurs linéaires ; aucune texture.
  // Les feuilles sont des limbes découpés avec deux peaux opposées. Les volumes
  // de bois sont fermés ; les normales sont moyennées sur chaque peau continue.
  const PI=Math.PI, TAU=2*PI;
  const VERT=[0.075,0.095,0.022], ROUX=[0.24,0.115,0.026];
  const BOIS=[0.060,0.045,0.033], MOUSSE=[0.060,0.075,0.020];
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>{const n=Math.hypot(a[0],a[1],a[2]);return n>1e-16?mul(a,1/n):[0,1,0];};
  const lerp=(a,b,t)=>add(mul(a,1-t),mul(b,t));

  function hasard(graine,sel){
    let s=(graine^Math.imul(sel+1,0x9e3779b9))>>>0;
    return function(){
      s=(s+0x6d2b79f5)>>>0;
      let t=Math.imul(s^(s>>>15),1|s);
      t^=t+Math.imul(t^(t>>>7),61|t);
      return ((t^(t>>>14))>>>0)/4294967296;
    };
  }

  function piece(pieces,nom,mat,couleur){
    const p={nom:'poste-fougeres-'+nom,tri:[],mat,couleur:couleur.slice(),groupe:'fougeres'};
    pieces.push(p);return p;
  }

  function face(v,f,a,b,c,dehors){
    if(dot(cross(sub(v[b],v[a]),sub(v[c],v[a])),dehors)<0)f.push([a,c,b]);
    else f.push([a,b,c]);
  }

  function peau(p,v,f){
    const n=v.map(()=>[0,0,0]);
    for(const [a,b,c] of f){
      const q=cross(sub(v[b],v[a]),sub(v[c],v[a]));
      for(const i of [a,b,c])n[i]=add(n[i],q);
    }
    const normales=n.map(unit);
    for(const [a,b,c] of f)p.tri.push([v[a],v[b],v[c],normales[a],normales[b],normales[c]]);
  }

  function doublePeau(p,v,f,n){
    const dessus=[];
    for(const [a,b,c] of f)face(v,dessus,a,b,c,n);
    peau(p,v,dessus);
    // Deux peaux séparées de 0,12 mm : pas de faces coplanaires ni de scintillement.
    peau(p,v.map(q=>sub(q,mul(n,0.00012))),dessus.map(([a,b,c])=>[a,c,b]));
  }

  function tube(p,chemin,rayon,segments,cotes,echantillons){
    const centres=[],tangentes=[],v=[],f=[];
    let axe=null,precedente=null;
    for(let i=0;i<=segments;i++){
      const t=echantillons?echantillons[i]:i/segments,c=chemin(t);
      const tangent=unit(sub(chemin(Math.min(1,t+0.001)),chemin(Math.max(0,t-0.001))));
      if(axe){
        // Transport par rotation minimale : pas de vrille au sommet des arceaux.
        const q=cross(precedente,tangent),c=dot(precedente,tangent);
        if(c>-0.999999)axe=unit(add(axe,add(cross(q,axe),mul(cross(q,cross(q,axe)),1/(1+c)))));
      }else axe=unit(cross(tangent,Math.abs(tangent[1])<0.9?[0,1,0]:[1,0,0]));
      precedente=tangent;
      const autre=cross(tangent,axe),r=rayon(t);
      centres.push(c);tangentes.push(tangent);
      for(let j=0;j<cotes;j++){
        const a=TAU*j/cotes;
        v.push(add(c,add(mul(axe,r*Math.cos(a)),mul(autre,r*Math.sin(a)))));
      }
    }
    for(let i=0;i<segments;i++)for(let j=0;j<cotes;j++){
      const a=i*cotes+j,b=i*cotes+(j+1)%cotes,c=b+cotes,d=a+cotes;
      const dehors=sub(mul(add(add(v[a],v[b]),add(v[c],v[d])),0.25),lerp(centres[i],centres[i+1],0.5));
      face(v,f,a,b,c,dehors);face(v,f,a,c,d,dehors);
    }
    peau(p,v,f);
    for(const i of [0,segments]){
      const w=[centres[i],...v.slice(i*cotes,(i+1)*cotes)],g=[];
      for(let j=0;j<cotes;j++)face(w,g,0,1+j,1+(j+1)%cotes,mul(tangentes[i],i?1:-1));
      peau(p,w,g);
    }
  }

  function lame(p,base,direction,longueur,largeur,n,detail){
    const d=unit(direction),s=unit(cross(n,d));
    const point=(t,w,bombe=0)=>add(base,add(mul(d,t*longueur),add(mul(s,w*largeur),mul(n,bombe))));
    if(!detail){
      const v=[point(0,0),point(0.42,-1),point(1,0,largeur*0.10),point(0.42,1)];
      doublePeau(p,v,[[0,1,2],[0,2,3]],n);return;
    }
    // Deux dents franches sur chaque bord ; nervure bombée, pointe retombante.
    const contour=[[0,0],[0.20,-0.64],[0.32,-0.43],[0.49,-1],[0.68,-0.56],
      [1,0],[0.68,0.56],[0.49,1],[0.32,0.43],[0.20,0.64]];
    const v=contour.map(([t,w])=>point(t,w,-0.07*largeur*t*t));
    v.push(point(0.45,0,largeur*0.16));
    const f=[];
    for(let j=0;j<contour.length;j++)f.push([10,j,(j+1)%10]);
    doublePeau(p,v,f,n);
  }

  function penne(p,base,direction,longueur,n,detail){
    const d=unit(direction),s=unit(cross(n,d));
    if(!detail){lame(p,base,d,longueur,longueur*0.16,n,false);return;}
    lame(p,base,d,longueur,longueur*0.035,n,false);
    // Trois paires de pinnules distinctes, ajours réels entre les dents.
    for(let k=0;k<3;k++)for(const signe of [-1,1]){
      const t=0.15+k*0.23,r=add(base,mul(d,longueur*t));
      const pointe=add(r,add(mul(d,longueur*(0.34-k*0.025)),mul(s,signe*longueur*(0.24-k*0.035))));
      const pied=add(r,mul(d,longueur*0.24));
      doublePeau(p,[r,pied,pointe],[[0,1,2]],n);
    }
  }

  function plaque(p,surface,n,r,cotes){
    // Couche de mousse millimétrique, contour irrégulier épousant le bois.
    const v=[surface(0,0,0.004)],contour=[];
    for(let j=0;j<cotes;j++){
      const a=TAU*j/cotes,rayon=0.70+0.30*r();
      contour.push([Math.cos(a)*rayon,Math.sin(a)*rayon]);
    }
    for(const [u,w] of contour)v.push(surface(u,w,0.002));
    const f=[];
    for(let j=0;j<cotes;j++)face(v,f,0,1+j,1+(j+1)%cotes,n);
    peau(p,v,f);
    const bas=[surface(0,0,-0.002),...contour.map(([u,w])=>surface(u,w,-0.002))],g=[];
    for(let j=0;j<cotes;j++)face(bas,g,0,1+j,1+(j+1)%cotes,mul(n,-1));
    peau(p,bas,g);
    for(let j=0;j<cotes;j++){
      const k=(j+1)%cotes,w=[v[1+j],v[1+k],bas[1+k],bas[1+j]],h=[];
      const bord=sub(mul(add(w[0],w[1]),0.5),v[0]);
      face(w,h,0,1,2,bord);face(w,h,0,2,3,bord);peau(p,w,h);
    }
  }

  function surEcorce(v,n,segments,t,angle){
    // Interpolation dans le triangle réellement livré, pour plaquer la mousse.
    const u=Math.max(0,Math.min(0.999999999,t))*segments,i=Math.floor(u),s=u-i;
    const tour=((angle/TAU)%1+1)%1*n,j=Math.floor(tour),q=tour-j;
    const a=v[i*n+j],b=v[i*n+(j+1)%n],c=v[(i+1)*n+(j+1)%n],d=v[(i+1)*n+j];
    return q>=s?add(add(mul(a,1-q),mul(b,q-s)),mul(c,s)):
      add(add(mul(a,1-s),mul(c,q)),mul(d,s-q));
  }

  function eclat(p,base,direction,longueur,largeur){
    const d=unit(direction),u=unit(cross(d,Math.abs(d[1])<0.9?[0,1,0]:[1,0,0])),w=cross(d,u);
    const v=[add(base,mul(u,largeur)),add(base,add(mul(u,-largeur*0.6),mul(w,largeur))),
      add(base,add(mul(u,-largeur*0.6),mul(w,-largeur))),add(base,mul(d,longueur))];
    const centre=mul(v.reduce(add,[0,0,0]),0.25),f=[];
    for(const [a,b,c] of [[0,1,2],[0,1,3],[1,2,3],[2,0,3]])
      face(v,f,a,b,c,sub(mul(add(add(v[a],v[b]),v[c]),1/3),centre));
    // Les arêtes de cassure restent nettes.
    for(const q of f)peau(p,q.map(i=>v[i]),[[0,1,2]]);
  }

  function fougere(pieces,graine,loin){
    const vert=piece(pieces,'frondes-vertes',27.25,VERT),roux=piece(pieces,'frondes-rousses',27.25,ROUX);
    const rachis=piece(pieces,'rachis',26.25,BOIS);
    const indices=loin?[0,2,5,7]:[0,1,2,4,5,7];
    for(const i of indices){
      const r=hasard(graine,10+i),interieur=i>=5;
      const angle=(interieur?(i-5)*TAU/3+0.6:i*TAU/5)+(r()-0.5)*0.45;
      const radial=[Math.cos(angle),0,Math.sin(angle)],lateral=[-Math.sin(angle),0,Math.cos(angle)];
      const portee=(interieur?0.44:0.76)*(0.86+r()*0.26),hauteur=(interieur?0.92:0.71)*(0.94+r()*0.12);
      const origine=mul(radial,0.022),vrille=(r()-0.5)*0.14;
      const chemin=t=>add(origine,add(mul(radial,portee*Math.pow(t,1.65)),
        add([0,hauteur*Math.sin(PI*0.88*t),0],mul(lateral,vrille*t*t))));
      // Les anneaux distants se resserrent au sommet pour préserver la courbure.
      tube(rachis,chemin,t=>0.0048*(1-t*0.83),loin?5:6,loin?3:4,
        loin?[0,0.32,0.50,0.64,0.80,1]:null);
      const paires=loin?3:11;
      for(let j=0;j<paires;j++){
        const t=0.14+j*(0.80/(paires-1)),centre=chemin(t);
        const tangent=unit(sub(chemin(t+0.003),chemin(t-0.003)));
        const n0=unit(cross(lateral,tangent)),vrilleLocale=0.22*Math.sin(i*1.7+t*3.1);
        const cote=unit(add(mul(lateral,Math.cos(vrilleLocale)),mul(n0,Math.sin(vrilleLocale))));
        const n=unit(cross(cote,tangent));
        const longueur=(0.26+0.04*r())*Math.pow(Math.sin(PI*(t+0.02)),0.85);
        for(const signe of [-1,1]){
          const d=unit(add(mul(cote,signe),mul(tangent,0.30)));
          const p=(i%3===0||j===paires-1&&i%2===0)?roux:vert;
          penne(p,centre,d,longueur*(0.92+r()*0.14),n,!loin);
        }
      }
      const t=0.91,d=unit(sub(chemin(1),chemin(t))),n=unit(cross(lateral,d));
      lame(i%3===0?roux:vert,chemin(t),d,Math.hypot(...sub(chemin(1),chemin(t))),0.012,n,false);
    }
  }

  function ronce(pieces,graine,loin){
    const bois=piece(pieces,'ronce-tiges',26.25,BOIS),vert=piece(pieces,'ronce-feuilles-vertes',27.25,VERT);
    const roux=piece(pieces,'ronce-feuilles-rousses',27.25,ROUX);
    for(const i of (loin?[0,2,4]:[0,1,2,3,4])){
      const r=hasard(graine,100+i),angle=i*TAU/5+(r()-0.5)*0.50;
      const radial=[Math.cos(angle),0,Math.sin(angle)],lateral=[-Math.sin(angle),0,Math.cos(angle)];
      const portee=0.90+r()*0.35,h=0.98+r()*0.34,derivation=(r()-0.5)*0.42;
      const origine=add(mul(radial,0.06),mul(lateral,(r()-0.5)*0.12));
      const chemin=t=>add(origine,add(mul(radial,portee*t),add([0,h*Math.sin(PI*t)+0.05*t,0],mul(lateral,derivation*t*t))));
      tube(bois,chemin,t=>0.0095*(1-0.82*t),loin?6:10,loin?3:5);
      const touffes=loin?(i===4?1:2):5;
      for(let j=0;j<touffes;j++){
        const t=0.20+j*(0.62/Math.max(1,touffes-1)),base=chemin(t),signe=j%2?1:-1;
        const d=unit(add(mul(lateral,signe),add(mul(radial,0.35),[0,0.38,0])));
        const bout=add(base,mul(d,0.08));
        tube(bois,u=>lerp(base,bout,u),u=>0.0025*(1-0.45*u),1,3);
        for(let k=0;k<3;k++){
          const direction=unit(add(d,add(mul(radial,(k-1)*0.9),[0,-0.20*Math.abs(k-1),0])));
          const n=unit(add([0,1,0],add(mul(radial,-0.35+0.6*r()),mul(lateral,(r()-0.5)*0.8))));
          lame((i+j+k)%4===0?roux:vert,bout,direction,k===1?0.24:0.18,k===1?0.082:0.062,n,!loin);
        }
      }
      if(!loin)for(let j=0;j<7;j++){
        const t=0.12+j*0.10,base=chemin(t),signe=j%2?1:-1;
        eclat(bois,base,add(mul(lateral,signe),[0,-0.42,0]),0.021,0.0034);
      }
    }
  }

  function souche(pieces,graine,loin){
    const bois=piece(pieces,'souche-bois-fendu',26.25,BOIS),mousse=piece(pieces,'souche-mousse',27.25,MOUSSE);
    const r=hasard(graine,210),phase=r()*TAU,n=loin?12:64,etages=loin?3:7;
    const taille=0.62,irregularite=Array.from({length:16},()=>r());
    const bruit=a=>{
      const t=((a/TAU)%1+1)%1*16,i=Math.floor(t),u=t-i;
      return irregularite[i]*(1-u)+irregularite[(i+1)%16]*u;
    };
    const haut=a=>taille+0.040*Math.sin(3*a+phase)+0.025*Math.sin(7*a-0.4)+0.04*(bruit(a)-0.5);
    const rayon=(a,t)=> (0.25+0.11*Math.pow(1-t,3)+0.055*Math.pow(Math.max(0,Math.cos(5*a+phase)),4)*(1-t))
      *(0.94+0.10*bruit(a)+0.012*Math.sin(27*a+11*t))
      *(1-(0.045+0.055*bruit(a+1.4))*Math.pow((1+Math.cos(13*a+phase+0.65*Math.sin(3*a)+0.24*Math.sin(12*t+4*a)))/2,6));
    const v=[],f=[];
    for(let i=0;i<=etages;i++)for(let j=0;j<n;j++){
      const a=TAU*j/n,t=i/etages,rad=rayon(a,t);
      v.push([rad*Math.cos(a)+0.020*t,haut(a)*t,rad*Math.sin(a)]);
    }
    for(let i=0;i<etages;i++)for(let j=0;j<n;j++){
      const a=i*n+j,b=i*n+(j+1)%n,c=b+n,d=a+n,angle=TAU*(j+0.5)/n;
      face(v,f,a,b,c,[Math.cos(angle),0,Math.sin(angle)]);face(v,f,a,c,d,[Math.cos(angle),0,Math.sin(angle)]);
    }
    peau(bois,v,f);
    const dessous=[[0,0,0],...v.slice(0,n)],fd=[];
    for(let j=0;j<n;j++)face(dessous,fd,0,j+1,(j+1)%n+1,[0,-1,0]);
    peau(bois,dessous,fd);
    const bord=v.slice(etages*n),creux=[],fond=[];
    for(let j=0;j<n;j++){
      const a=TAU*j/n;
      creux.push([0.020+0.13*Math.cos(a),haut(a)-0.055,0.13*Math.sin(a)]);
      fond.push([0.020+0.10*Math.cos(a),0.34+0.012*Math.sin(3*a),0.10*Math.sin(a)]);
    }
    for(const [anneau1,anneau2,interieur] of [[bord,creux,false],[creux,fond,true]]){
      const w=[...anneau1,...anneau2],g=[];
      for(let j=0;j<n;j++){
        const k=(j+1)%n,a=TAU*(j+0.5)/n,dehors=interieur?[-Math.cos(a),0,-Math.sin(a)]:[0,1,0];
        face(w,g,j,k,n+k,dehors);face(w,g,j,n+k,n+j,dehors);
      }
      peau(bois,w,g);
    }
    const w=[[0.020,0.33,0],...fond],g=[];
    for(let j=0;j<n;j++)face(w,g,0,1+j,1+(j+1)%n,[0,1,0]);
    peau(bois,w,g);
    const racines=loin?3:5;
    for(let j=0;j<racines;j++){
      const a=j*TAU/racines+phase+(r()-0.5)*0.35,radial=[Math.cos(a),0,Math.sin(a)];
      tube(bois,t=>add(mul(radial,0.22+t*0.29),[0,0.16*Math.pow(1-t,2)+0.022,0]),
        t=>0.073*(1-0.83*t),loin?2:4,loin?3:5);
    }
    for(let j=0;j<(loin?3:8);j++){
      const a=phase+j*2.39996323,t=0.19+0.58*r(),largeur=0.19+0.12*r(),longueur=0.12+0.08*r();
      plaque(mousse,(u,w,e)=>{
        const angle=a+u*largeur,niveau=t+w*longueur;
        return add(surEcorce(v,n,etages,niveau,angle),[e*Math.cos(angle),0,e*Math.sin(angle)]);
      },[Math.cos(a),0,Math.sin(a)],r,loin?4:10);
    }
    for(let j=0;j<(loin?3:8);j++){
      const a=phase+j*TAU/(loin?3:8),rad=rayon(a,1)*0.88;
      eclat(bois,[0.020+rad*Math.cos(a),haut(a)-0.065,rad*Math.sin(a)],
        [0.20*Math.cos(a),1,0.20*Math.sin(a)],0.07+0.06*r(),0.012);
    }
  }

  function tronc(pieces,graine,loin){
    const bois=piece(pieces,'tronc-ecorce-fendue',26.25,BOIS),mousse=piece(pieces,'tronc-mousse',27.25,MOUSSE);
    const r=hasard(graine,310),phase=r()*TAU,n=loin?12:48,segments=loin?4:10;
    const centre=t=>[-1.45+2.90*t,0.23+0.020*Math.sin(PI*t),0.035*Math.sin(PI*1.6*t)];
    const rayon=(a,t)=>0.22*(1-0.22*t)*(1+0.05*Math.cos(3*a+phase)+0.012*Math.sin(19*a+13*t))
      *(1-0.11*Math.pow((1+Math.cos(11*a+phase+0.55*Math.sin(3*a)+0.27*Math.sin(8*t+a)))/2,8));
    const v=[],f=[];
    for(let i=0;i<=segments;i++)for(let j=0;j<n;j++){
      const t=i/segments,a=TAU*j/n,c=centre(t),rad=rayon(a,t);
      const cassure=(i===0?-1:i===segments?1:0)*(0.035+0.028*Math.sin(5*a+phase)+0.018*Math.cos(11*a));
      v.push([c[0]+cassure,c[1]+rad*Math.cos(a),c[2]+rad*Math.sin(a)]);
    }
    for(let i=0;i<segments;i++)for(let j=0;j<n;j++){
      const a=i*n+j,b=i*n+(j+1)%n,c=b+n,d=a+n,theta=TAU*(j+0.5)/n;
      const dehors=[0,Math.cos(theta),Math.sin(theta)];
      face(v,f,a,b,c,dehors);face(v,f,a,c,d,dehors);
    }
    peau(bois,v,f);
    for(const bout of [0,1]){
      const c=centre(bout),ring=v.slice(bout*segments*n,(bout*segments+1)*n);
      const anneaux=loin?1:3,w=ring.slice(),g=[],sens=bout?1:-1;
      for(let k=1;k<anneaux;k++)for(let j=0;j<n;j++){
        const q=lerp(c,ring[j],1-k/anneaux);
        q[0]=c[0]+sens*(0.010+0.006*Math.sin(5*TAU*j/n+k));w.push(q);
      }
      for(let k=0;k<anneaux-1;k++)for(let j=0;j<n;j++){
        const a=k*n+j,b=k*n+(j+1)%n;
        face(w,g,a,b,b+n,[sens,0,0]);face(w,g,a,b+n,a+n,[sens,0,0]);
      }
      const milieu=w.length;w.push(c);
      for(let j=0;j<n;j++)face(w,g,milieu,(anneaux-1)*n+j,(anneaux-1)*n+(j+1)%n,[sens,0,0]);
      peau(bois,w,g);
    }
    for(let j=0;j<(loin?1:2);j++){
      const t=0.32+0.40*j,c=centre(t),a=phase+0.8+j*1.1;
      const direction=unit([0.35,Math.abs(Math.cos(a))*0.7,Math.sin(a)]);
      const base=add(c,mul(direction,0.14));
      tube(bois,u=>add(base,mul(direction,0.20*u)),u=>0.050*(1-0.60*u),loin?2:4,loin?4:6);
    }
    for(let j=0;j<(loin?4:8);j++){
      const t=0.10+0.80*r(),a=(r()-0.5)*1.6,longueur=0.04+0.035*r(),largeur=0.27+0.16*r();
      plaque(mousse,(u,w,e)=>{
        const position=t+u*longueur,angle=a+w*largeur;
        return add(surEcorce(v,n,segments,position,angle),[0,e*Math.cos(angle),e*Math.sin(angle)]);
      },[0,Math.cos(a),Math.sin(a)],r,loin?4:10);
    }
    if(!loin)for(let j=0;j<6;j++){
      const a=phase+j*TAU/6,c=centre(j%2),rad=rayon(a,j%2)*0.85;
      eclat(bois,add(c,[0,rad*Math.cos(a),rad*Math.sin(a)]),[j%2?1:-1,0.12*Math.cos(a),0.12*Math.sin(a)],0.06,0.015);
    }
  }

  function cadrer(pieces,type){
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],sommets=new Set();
    for(const p of pieces)for(const t of p.tri)for(let k=0;k<3;k++)sommets.add(t[k]);
    for(const v of sommets)for(let k=0;k<3;k++){min[k]=Math.min(min[k],v[k]);max[k]=Math.max(max[k],v[k]);}
    const axe=type==='tronc-mort'?0:1,cote=type==='fougere'?0.9:type==='ronce'?1.4:type==='souche'?0.7:3;
    const echelle=cote/(max[axe]-min[axe]),cx=(min[0]+max[0])/2,cz=(min[2]+max[2])/2;
    // Échelle uniforme : proportions et normales conservées, instances indépendantes.
    for(const v of sommets){v[0]=(v[0]-cx)*echelle;v[1]=(v[1]-min[1])*echelle;v[2]=(v[2]-cz)*echelle;}
  }

  B.poste['fougeres']={creer(options){
    const o=options&&typeof options==='object'?options:{};
    const type=['fougere','ronce','souche','tronc-mort'].includes(o.type)?o.type:'fougere';
    const graine=Number.isFinite(o.graine)?o.graine>>>0:1,loin=o.niveau===1,pieces=[];
    if(type==='fougere')fougere(pieces,graine,loin);
    else if(type==='ronce')ronce(pieces,graine,loin);
    else if(type==='souche')souche(pieces,graine,loin);
    else tronc(pieces,graine,loin);
    const resultat=pieces.filter(p=>p.tri.length);
    cadrer(resultat,type);return resultat;
  }};
})(globalThis.BITUME=globalThis.BITUME||{});

;
(function (B) {
  'use strict';
  B.poste = B.poste || {};
  const TAU = 2 * Math.PI;
  const add = (a,b) => a.map((v,i)=>v+b[i]);
  const sub = (a,b) => a.map((v,i)=>v-b[i]);
  const mul = (a,s) => a.map(v=>v*s);
  const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit = a => mul(a,1/Math.hypot(...a));
  const mix = (a,b,t) => add(a,mul(sub(b,a),t));
  const palette = {
    corneille:[7,[.022,.025,.030]], reflets:[7,[.036,.041,.052]],
    remiges:[7,[.010,.012,.016]], blanc:[7,[.72,.73,.69]],
    gris:[7,[.27,.31,.34]], jaune:[18.125,[.62,.39,.066]],
    becnoir:[7,[.021,.020,.017]], oeil:[17,[.005,.004,.003]],
    brun:[7,[.18,.096,.045]], creme:[7,[.52,.40,.25]],
    sombre:[7,[.069,.037,.023]], ocre:[18.125,[.40,.23,.060]],
    pointes:[7,[.86,.84,.76]]
  };
  const oiseaux = [
    {s:.48, sol:.41, envergure:1.04, corps:'corneille', aile:'reflets', bout:'remiges', tete:'corneille', bec:'becnoir', pied:'becnoir', largeur:.157, queue:.66},
    {s:.57, sol:.41, envergure:1.34, corps:'blanc', aile:'gris', bout:'remiges', tete:'blanc', bec:'jaune', pied:'ocre', largeur:.172, queue:.54},
    {s:.55, sol:.36, envergure:1.24, corps:'brun', aile:'brun', bout:'sombre', tete:'brun', bec:'becnoir', pied:'ocre', largeur:.192, queue:.61}
  ];
  function seed(g) {
    if(typeof g==='number'&&Number.isFinite(g)) return g>>>0;
    if(typeof g==='string'){let h=2166136261;for(let i=0;i<g.length;i++)h=Math.imul(h^g.charCodeAt(i),16777619);return h>>>0;}
    return 129;
  }
  function rng(s){return ()=>{s=(s+0x6d2b79f5)>>>0;let t=Math.imul(s^(s>>>15),1|s);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
  // Coques fermées; normales pondérées par angle, indépendantes d'un volume à l'autre.
  function coque(piece,p,f,transform) {
    p=p.map(transform);
    const n=p.map(()=>[0,0,0]), ns=[], origine=p[0];
    const volume=f.reduce((v,t)=>v+dot(sub(p[t[0]],origine),cross(sub(p[t[1]],origine),sub(p[t[2]],origine))),0);
    for(const t of f){
      let v=cross(sub(p[t[1]],p[t[0]]),sub(p[t[2]],p[t[0]]));
      if(volume<0){[t[1],t[2]]=[t[2],t[1]];v=mul(v,-1);}
      v=unit(v);ns.push(v);
      for(let j=0;j<3;j++){const i=t[j],a=sub(p[t[(j+1)%3]],p[i]),b=sub(p[t[(j+2)%3]],p[i]);n[i]=add(n[i],mul(v,Math.atan2(Math.hypot(...cross(a,b)),dot(a,b))));}
    }
    const l=n.map(unit);
    f.forEach((t,i)=>piece.tri.push([...t.map(j=>p[j]),...t.map(j=>dot(l[j],ns[i])>1e-8?l[j]:ns[i])]));
  }
  // Fuseau à sections elliptiques; orientation de la largeur dans le plan de la plume.
  function fuseau(piece,a,b,sections,k,ref,T){
    const w=unit(sub(b,a));let u=sub(ref,mul(w,dot(w,ref)));
    if(Math.hypot(...u)<1e-7)u=cross(w,[0,0,1]);
    u=unit(u);const v=cross(w,u),p=[a,b],f=[];
    for(const [t,r,h] of sections){const c=mix(a,b,t);for(let i=0;i<k;i++){const phi=TAU*i/k;p.push(add(c,add(mul(u,r*Math.cos(phi)),mul(v,h*Math.sin(phi)))));}}
    const last=2+(sections.length-1)*k;
    for(let i=0;i<k;i++){
      const j=(i+1)%k;f.push([0,2+i,2+j],[1,last+j,last+i]);
      for(let r=0;r<sections.length-1;r++){const d=2+r*k;f.push([d+i,d+k+i,d+k+j],[d+i,d+k+j,d+j]);}
    }
    coque(piece,p,f,T);
  }
  // Profil continu cambré : sections portantes suivant les trois os de l'aile.
  function voilure(piece,shoulder,elbow,wrist,tip,largeur,loin,T){
    const p=[add(shoulder,[.015,0,0]),tip], f=[], k=loin?4:8;
    const stations=[[mix(shoulder,elbow,.14),.80,.045],[elbow,1,.047],[wrist,.70,.033]];
    if(!loin)stations.push([mix(wrist,tip,.72),.32,.017]);
    const w=unit(sub(tip,shoulder)), ref=[1,0,0], u=unit(sub(ref,mul(w,dot(w,ref)))), v=cross(w,u);
    for(const [a,facteur,h] of stations){
      const c=add(a,[-largeur*facteur*.37,0,0]);
      for(let j=0;j<k;j++){const phi=TAU*j/k;p.push(add(c,add(mul(u,largeur*facteur*Math.cos(phi)),mul(v,h*Math.sin(phi)))));}
    }
    const last=2+(stations.length-1)*k;
    for(let i=0;i<k;i++){const j=(i+1)%k;f.push([0,2+i,2+j],[1,last+j,last+i]);
      for(let r=0;r<stations.length-1;r++){const d=2+r*k;f.push([d+i,d+k+i,d+k+j],[d+i,d+k+j,d+j]);}}
    coque(piece,p,f,T);
  }
  function creer(options){
    const o=options&&typeof options==='object'?options:{},loin=o.niveau===1;
    const pose=o.pose, etat=typeof pose==='object'&&pose?pose.etat:pose;
    const phase=typeof pose==='number'?pose:typeof pose==='object'&&pose?pose.phase:undefined;
    const vol=etat==='vol'||etat==='envol'||etat==='flight'||etat==='plane'||(typeof etat==='number'&&Number.isFinite(etat)&&etat!==0);
    const decolle=etat==='envol', plan=etat==='plane';
    const pieces=[],index=Object.create(null);
    function piece(nom){if(!index[nom]){const [mat,couleur]=palette[nom];const p={nom:'poste-oiseaux-poses-'+nom,tri:[],mat,couleur:couleur.slice(),groupe:'oiseaux-poses'};index[nom]=p;pieces.push(p);}return index[nom];}
    oiseaux.forEach((d,i)=>{
      const r=rng(seed(o.graine)^Math.imul(i+1,0x9e3779b1)),s=d.s*(.96+.08*r());
      const az=(i-1)*.21+(r()-.5)*.24, ca=Math.cos(az),sa=Math.sin(az);
      const x=[-.38,.35,-.28][i],z=(i-1)*1.48;
      const y=vol?(decolle?.62:1.55+i*.19):s*d.sol;
      const T=p=>[x+s*(p[0]*ca-p[2]*sa),y+s*p[1],z+s*(p[0]*sa+p[2]*ca)];
      const F=(nom,a,b,sec,k,ref=[0,0,1])=>fuseau(piece(nom),a,b,sec,k,ref,T);
      const ell=(nom,a,b,w,h,k=loin?6:12)=>F(nom,a,b,loin?[[.27,w*.82,h*.82],[.66,w,h]]:[[.12,w*.61,h*.61],[.34,w*.94,h*.94],[.59,w,h],[.82,w*.70,h*.70]],k);
      const plume=(nom,a,b,w,h,ref=[1,0,0])=>F(nom,a,b,loin?[[.48,w,h]]:[[.28,w*.82,h],[.65,w,h*.64]],loin?4:5,ref);
      const tige=(nom,a,b,w)=>F(nom,a,b,loin?[[.48,w,w]]:[[.12,w,w],[.77,w*.78,w*.78]],loin?3:6,[1,0,0]);
      // Poitrail, dos et tête profilés; le cou se rétracte en vol.
      ell(d.corps,[-.39,-.02,0],[.30,.025,0],d.largeur,.195);
      const hy=vol?.10:(i===1?.285:i===0?.255:.208),hx=vol?.26:.205;
      if(!loin)ell(d.corps,[.015,.035,0],[hx+.055,hy+.02,0],i===1?.103:.122,.129,12);
      ell(d.tete,[hx-(i===0?.165:.145),hy-.012,0],[hx+.142,hy-.018,0],i===2?.119:i===0?.092:.101,i===1?.096:i===2?.108:.105,loin?5:12);
      // Bec droit et massif de corneille, comprimé de mouette, crochu de buse.
      const b0=[hx+.108,hy-.026,0], bt=[hx+(i===2?.245:i===1?.32:.30),hy-(i===2?.101:.05),0];
      F(d.bec,b0,bt,loin?[[.31,.043,.039]]:[[.16,.045,.045],[.52,.030,.026]],loin?4:8);
      if(i===2&&!loin){F('ocre',[hx+.097,hy-.024,0],[hx+.164,hy-.040,0],[[.47,.039,.030]],8);plume('becnoir',[hx+.195,hy-.036,0],[hx+.212,hy-.119,0],.024,.018,[0,0,1]);}
      for(const sign of [-1,1]){
        const e=[hx+.037,hy+.022,sign*(i===2?.101:i===0?.078:.084)];
        F('oeil',add(e,[0,0,-sign*.009]),add(e,[0,0,sign*.017]),[[.5,.018,.018]],loin?3:8,[1,0,0]);
        if(!loin)F('pointes',add(e,[.004,.006,sign*.013]),add(e,[.004,.006,sign*.019]),[[.5,.004,.004]],4,[1,0,0]);
      }
      // Queue en éventail: arrondie chez la buse, plus longue chez la corneille.
      const tail=vol?-.045:-.095, nt=loin?2:8;
      for(let j=0;j<nt;j++){
        const q=2*j/(nt-1)-1, spread=vol?(i===2?.19:.115):.068;
        plume(i===1?'blanc':d.bout,[-.26,-.005,q*.035],[-d.queue+.055*q*q,tail,q*spread],(loin?.093:.045),.011,[0,0,1]);
      }
      for(const sign of [-1,1]){
        const shoulder=[.12,.07,sign*.12];
        if(vol){
          // Chaîne articulée: rotation de l'humérus, flexion du coude puis du poignet.
          const p=Number.isFinite(phase)?phase%1: .18+.14*i+.06*r();
          const flap=plan?0:Math.sin(TAU*p), a=plan?.08:.22+.55*flap+(decolle?.21:0);
          const b=a-.12-.25*flap, c=b-.12-.20*flap;
          const span=d.envergure/(2*s)-.12;
          const seg=(from,dx,len,angle)=>add(from,[dx,len*Math.sin(angle),sign*len*Math.cos(angle)]);
          const elbow=seg(shoulder,-.075,span*.37,a), wrist=seg(elbow,.055,span*.34,b), tip=seg(wrist,i===1?-.10:-.24,span*.29,c);
          // Les volumes des couvertures suivent les os, les rémiges suivent le poignet.
          const inner=i===2?.26:i===1?.16:.20;
          voilure(piece(d.aile),shoulder,elbow,wrist,tip,inner,loin,T);
          const n=loin?2:8;
          for(let j=0;j<n;j++){
            const t=(j+.35)/n, root=t<.52?mix(shoulder,elbow,t/.52):mix(elbow,wrist,(t-.52)/.48);
            const length=(i===2?.44:i===1?.30:.37)*(1-.24*t);
            plume(j%4===0&&i!==1?d.bout:d.aile,add(root,[-.10,-.009,0]),add(root,[-length,-.024,sign*.035]),loin?.13:.063,.012,[0,0,1]);
          }
          const m=loin?2:(i===2?8:9);
          for(let j=0;j<m;j++){
            const t=(j+.2)/m, root=mix(wrist,tip,t*.78);
            const fin=add(mix(wrist,tip,.30+.70*t),[-(.36*(1-t)+.065),-.018,sign*(i===1?.012:.065)*(1-t)]);
            plume(d.bout,root,fin,loin?.09:(i===2?.048:.043),.012,[1,0,0]);
            if(!loin&&i===1&&j>m-3)plume('pointes',mix(root,fin,.78),fin,.019,.009,[1,0,0]);
          }
          if(!loin)for(let j=0;j<5;j++){
            const t=(j+.5)/5, root=t<.52?mix(shoulder,elbow,t/.52):mix(elbow,wrist,(t-.52)/.48);
            plume(i===2&&j%2===0?'creme':d.aile,add(root,[-.025,.027,0]),add(root,[-.18,.019,sign*.03]),.038,.009,[0,0,1]);
          }
        }else{
          // Ailes repliées sur le flanc, rémiges convergeant vers le croupion.
          const a=[.17,.075,sign*.117],b=[-.48,-.005,sign*.09];
          ell(d.aile,a,b,i===2?.14:.112,.075,loin?5:12);
          const n=loin?2:8;
          for(let j=0;j<n;j++){
            const t=(j+.5)/n;
            const root=[.11-.32*t,.09-.19*t,sign*(d.largeur+.005-.025*t)];
            const end=[-.48+.12*t,-.014-.09*t,sign*(.10+.035*t)];
            plume(i===1&&j<n*.6?'gris':d.bout,root,end,loin?.065:.038,.014,[0,1,0]);
          }
          if(!loin)for(let j=0;j<5;j++){
            const t=j/5;plume(i===2&&j%2===0?'creme':d.aile,[.12-.21*t,.095-.14*t,sign*(d.largeur+.018)],[-.19-.11*t,.065-.16*t,sign*(d.largeur+.012)],.035,.013,[0,1,0]);
          }
        }
        // Tarses, doigts et palmure. Les serres se replient sous le ventre en vol.
        const root=[-.055,-.15,sign*.076], joint=vol?[-.19,-.19,sign*.075]:[-.11,-d.sol*.73,sign*.079];
        const foot=vol?[-.255,-.205,sign*.076]:[.015,-d.sol+.014,sign*.080];
        if(!loin)tige(d.pied,root,joint,.018);
        tige(d.pied,loin?root:joint,foot,i===2?.022:.015);
        const end=add(foot,[vol?-.09:.115,0,0]);
        F(d.pied,foot,end,[[.5,i===1?.054:.029,.014]],loin?4:8,[0,0,1]);
        if(!loin&&i!==1)for(let j=-1;j<=1;j++){
          const fin=add(end,[j===0?.032:0,0,j*.029]);tige(d.pied,foot,fin,.008);
          plume('becnoir',fin,add(fin,[.025,.004,0]),.006,.006,[0,0,1]);
        }
      }
      if(i===2&&loin)F('creme',[.27,.05,0],[-.10,-.18,0],[[.5,.12,.08]],4,[0,0,1]);
      if(i===2&&!loin){ // Plastron clair et mèches brun crème orientées vers la queue.
        ell('creme',[.272,.052,0],[-.10,-.180,0],.123,.081,10);
        for(let j=0;j<12;j++){const a=j*2.39996323, q=.78+.22*r();const p=[.172+.065*Math.cos(a),-.115-.018*Math.sin(a),.074*Math.sin(a)];plume('sombre',p,add(p,[-.043*q,-.007,0]),.010,.004,[0,0,1]);}
      }
    });
    return pieces;
  }
  // pose: 'pose' (défaut), 'vol', 'plane', 'envol', ou {etat:'vol',phase:0..1}.
  // Phase numérique non nulle = fraction du battement; 0 = posé.
  B.poste['oiseaux-poses']={placement:{recul:[4,15],pas:35,souplesse:0,rayon:2.5,raccord:0},creer};
})(globalThis.BITUME=globalThis.BITUME||{});

;
(function (B) {
  'use strict';

  B.poste = B.poste || {};

  // Calcaire des calanques, en metres : x avant, y haut, z droite.
  // 0 bloc detache, 1 dalle, 2 aiguille, 3 affleurement. Le niveau 1
  // garde les lits principaux et les deux grandes alveoles du niveau 0.
  // Les alveoles sont des cavites borgnes fermees avec des parois en volume.
  const TEINTES = [
    [0.73, 0.735, 0.69], [0.70, 0.71, 0.665],
    [0.77, 0.775, 0.73], [0.67, 0.68, 0.635],
    [0.71, 0.69, 0.635], [0.54, 0.565, 0.515],
    [0.48, 0.505, 0.46], [0.70, 0.715, 0.675]
  ];
  const COTES = [[4.2, 3.25, 3.4], [5.65, 2.30, 3.8],
    [2.8, 5.8, 2.65], [5.8, 4.1, 4.25]];
  const LITS = [0, 0.13, 0.31, 0.324, 0.53, 0.548, 0.68, 0.699, 0.89, 1];
  const PROFILS = [
    [0.83, 0.96, 1, 0.995, 0.98, 0.975, 0.925, 0.92, 0.84, 0.76],
    [0.89, 1, 1.015, 1.01, 1, 0.995, 0.96, 0.955, 0.90, 0.81],
    [0.88, 1, 0.97, 0.965, 0.91, 0.905, 0.85, 0.845, 0.71, 0.52],
    [0.90, 1, 1.005, 1, 0.98, 0.975, 0.94, 0.935, 0.88, 0.78]
  ];
  const TAU = Math.PI * 2;

  function unite(v) {
    const l = Math.hypot(v[0], v[1], v[2]);
    return l > 1e-14 ? v.map(x => x / l) : [0, 1, 0];
  }
  function croix(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]];
  }
  function moins(a, b) { return a.map((v, i) => v - b[i]); }
  function point(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function melange(a, b, t) { return a + (b - a) * t; }
  function borner(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function creer(options) {
    options = options || {};
    const graine = Number.isFinite(options.graine) ? options.graine >>> 0 : 34;
    const type = Number.isFinite(options.type) ? borner(Math.floor(options.type), 0, 3) : 0;
    const loin = Number.isFinite(options.niveau) && options.niveau >= 1;
    // Tirages adresses : changer le niveau ne change ni les cotes, ni les lits.
    function alea(i) {
      let n = (graine ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(type + 1, 0x85ebca6b)) >>> 0;
      n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
      n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }
    // Champ mineral continu : grands eclats et petit relief utilisent les
    // memes coordonnees aux deux niveaux, sans texture ni etat de generateur.
    function bruit(x, y, z) {
      const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
      const doux = t => t * t * (3 - 2 * t);
      const fx = doux(x - ix), fy = doux(y - iy), fz = doux(z - iz);
      const valeur = (a, b, c) => alea(Math.imul(a, 73856093) ^
        Math.imul(b, 19349663) ^ Math.imul(c, 83492791));
      const couche = k => melange(
        melange(valeur(ix, iy, k), valeur(ix + 1, iy, k), fx),
        melange(valeur(ix, iy + 1, k), valeur(ix + 1, iy + 1, k), fx), fy);
      return melange(couche(iz), couche(iz + 1), fz);
    }
    const subdivision = loin ? 1 : 5;
    const pasLit = loin ? 1 : 2;
    const n = 12 * subdivision;
    const nr = 9 * pasLit + 1;
    const taille = COTES[type].map((v, i) => v * (0.88 + 0.12 * alea(11 + i)));
    const sommets = [], faces = [];
    const ajouter = p => { sommets.push(p); return sommets.length - 1; };
    const face = (a, b, c, teinte, lissage) => faces.push({ ids: [a, b, c], teinte, lissage });
    const quad = (a, b, c, d, teinte, lissage) => {
      face(a, b, c, teinte, lissage); face(a, c, d, teinte, lissage);
    };
    const contour = [];
    const phase = (alea(20) - 0.5) * 0.28;
    for (let k = 0; k < 12; k++) {
      const a = k * TAU / 12 + phase + (alea(40 + k) - 0.5) * 0.10;
      const r = 0.82 + 0.26 * alea(80 + k);
      // Une enveloppe polygonale, avec des pans tailles et non une sphere bruitee.
      const c = Math.cos(a), s = Math.sin(a);
      contour.push([Math.sign(c) * Math.pow(Math.abs(c), 0.60) * r,
        Math.sign(s) * Math.pow(Math.abs(s), 0.60) * r]);
    }
    const anneaux = [];
    for (let j = 0; j < nr; j++) {
      const lit = Math.min(8, Math.floor(j / pasLit));
      const v = (j - lit * pasLit) / pasLit;
      const t = melange(LITS[lit], LITS[lit + 1], v);
      const profil = melange(PROFILS[type][lit], PROFILS[type][lit + 1], v);
      const anneau = [];
      for (let i = 0; i < n; i++) {
        const secteur = Math.floor(i / subdivision), u = i / subdivision - secteur;
        const a = contour[secteur], b = contour[(secteur + 1) % 12];
        let x = melange(a[0], b[0], u), z = melange(a[1], b[1], u);
        const angle = i * TAU / n;
        const bruitLit = l => melange(alea(140 + l * 12 + secteur),
          alea(140 + l * 12 + (secteur + 1) % 12), u);
        const litR = melange(bruitLit(lit), bruitLit(lit + 1), v);
        const usure = 0.025 * Math.sin(angle * 3 + t * 9 + phase) + (litR - 0.5) * 0.06;
        const grain = loin || j === 0 ? 0 :
          0.011 * Math.sin(angle * 19 + t * 31 + graine % 31) * Math.sin(Math.PI * u);
        const retrait = l => [3, 5, 7].includes(l) ?
          0.07 * Math.pow(Math.max(0, Math.sin(angle * 2 + l * 1.4 + phase)), 2) : 0;
        const eclats = 0.14 * (bruit(x * 2.7 + 6, t * 3.1 + 4, z * 2.7 + 6) - 0.5);
        const relief = loin ? 0 : 0.045 * (bruit(x * 12 + 16, t * 16 + 6, z * 12 + 16) - 0.5);
        const fente = a => {
          const d = Math.abs(Math.atan2(Math.sin(angle - a), Math.cos(angle - a)));
          return 0.055 * Math.max(0, 1 - d / 0.13) * Math.sin(Math.PI * t);
        };
        const r = profil - melange(retrait(lit), retrait(lit + 1), v) + usure + grain + eclats + relief +
          t * t * (0.105 * Math.cos(angle + phase) + 0.045 * Math.sin(angle * 3)) -
          fente((2.3 + alea(26) * 0.4) * TAU / 12) - fente((7.3 + alea(27) * 0.4) * TAU / 12);
        const pente = [0.14, 0.16, 0.09, 0.38][type];
        let y = t * (1 + pente * x + 0.055 * z) +
          0.028 * Math.sin(Math.PI * t) * Math.sin(angle * 2 + t * 3 + phase);
        if (j === nr - 1) y += 0.05 * Math.sin(angle * 3 + phase);
        x = x * r + 0.10 * t * t * (type === 2 ? 1.8 : 1);
        z = z * r + 0.055 * Math.sin(t * 3);
        anneau.push(ajouter([x, y, z]));
      }
      anneaux.push(anneau);
    }

    // Reserver des panneaux entiers avant de creuser : aucun triangle de peau
    // ne reste au travers d'une ouverture ; ses parois et son fond sont reels.
    const cavites = [];
    const occupe = new Set();
    function cavite(col, ligne, largeur, hauteur, profondeur, importante) {
      if (col + largeur >= n || ligne + hauteur >= nr) return;
      for (let y = ligne; y < ligne + hauteur; y++) {
        for (let x = col; x < col + largeur; x++) {
          if (occupe.has(y * n + x)) return;
        }
      }
      for (let y = ligne; y < ligne + hauteur; y++) {
        for (let x = col; x < col + largeur; x++) occupe.add(y * n + x);
      }
      cavites.push({ col, ligne, largeur, hauteur, profondeur, importante });
    }
    const decalage = Math.floor(alea(23) * 2);
    cavite((1 + decalage) * subdivision, 3 * pasLit, subdivision, pasLit, 0.23, true);
    cavite((7 + decalage) * subdivision, 5 * pasLit, subdivision, pasLit, 0.19, true);
    if (!loin) {
      for (let k = 0; k < 10; k++) {
        const secteur = (k * 5 + 3 + decalage) % 11;
        const lit = [1, 3, 5, 7][k % 4];
        cavite(secteur * subdivision + 1, lit * pasLit, 2, 1,
          0.055 + 0.065 * alea(320 + k), false);
      }
    }

    for (let j = 0; j < nr - 1; j++) {
      const lit = Math.floor(j / pasLit);
      for (let i = 0; i < n; i++) {
        if (occupe.has(j * n + i)) continue;
        const suivant = (i + 1) % n, secteur = Math.floor(i / subdivision);
        const p = sommets[anneaux[j][i]];
        const patine = bruit(p[0] * 1.7 + 27, p[1] * 2.5 + 17, p[2] * 1.7 + 19);
        const joint = [2, 4, 6].includes(lit) && Math.sin(i * TAU / n * 2 + (lit + 1) * 1.4 + phase) > 0.55;
        const teinte = joint ? 3 : (patine < 0.28 ? 4 : patine < 0.46 ? 1 : patine > 0.72 ? 2 : 0);
        quad(anneaux[j][i], anneaux[j + 1][i], anneaux[j + 1][suivant], anneaux[j][suivant],
          teinte, 'pan-' + secteur);
      }
    }
    for (let h = 0; h < cavites.length; h++) {
      const { col, ligne, largeur, hauteur, profondeur, importante } = cavites[h];
      const bord = [];
      for (let j = 0; j < hauteur; j++) bord.push(anneaux[ligne + j][col]);
      for (let i = 0; i < largeur; i++) bord.push(anneaux[ligne + hauteur][col + i]);
      for (let j = hauteur; j > 0; j--) bord.push(anneaux[ligne + j][col + largeur]);
      for (let i = largeur; i > 0; i--) bord.push(anneaux[ligne][col + i]);
      const centre = [0, 0, 0];
      bord.forEach(id => sommets[id].forEach((a, k) => { centre[k] += a / bord.length; }));
      const radial = unite([centre[0] - 0.05, 0, centre[2] - 0.03]);
      const tangente = [radial[2], 0, -radial[0]];
      const coordonnees = bord.map(id => {
        const q = moins(sommets[id], centre);
        return [point(q, tangente), q[1]];
      });
      const rx = Math.max(...coordonnees.map(p => Math.abs(p[0])));
      const ry = Math.max(...coordonnees.map(p => Math.abs(p[1])));
      const entree = [], fond = [];
      for (let k = 0; k < bord.length; k++) {
        const q = coordonnees[k], a = Math.atan2(q[1] / ry, q[0] / rx);
        const variation = 0.91 + 0.075 * Math.sin(a * 3 + alea(600 + h) * TAU) +
          0.035 * Math.sin(a * 5 + h);
        const u = Math.cos(a) * rx * variation, v = Math.sin(a) * ry * variation;
        // Ellipse erodee dans le plan de la paroi : les bords du panneau
        // restent raccordes, mais l'ouverture n'herite pas de leur rectangle.
        entree.push(ajouter(centre.map((p, d) => p + tangente[d] * u * 0.74 +
          (d === 1 ? v * 0.76 : 0) - radial[d] * 0.018)));
        fond.push(ajouter(centre.map((p, d) => p + tangente[d] * u * 0.36 +
          (d === 1 ? v * 0.38 - ry * 0.10 : 0) - radial[d] * profondeur)));
      }
      const bout = ajouter(centre.map((v, d) => v - radial[d] * profondeur * 1.06 -
        (d === 1 ? ry * 0.10 : 0)));
      for (let k = 0; k < bord.length; k++) {
        const s = (k + 1) % bord.length;
        quad(bord[k], bord[s], entree[s], entree[k], 1, 'pan-' + Math.floor(col / subdivision));
        quad(entree[k], entree[s], fond[s], fond[k], importante ? 5 : 3, 'alveole-' + h);
        face(fond[k], fond[s], bout, importante ? 6 : 5, 'alveole-' + h);
      }
    }

    // Semelle coplanaire a y=0 et sommet fracture, fermes meme en vue basse.
    const bas = ajouter([0, 0, 0]);
    for (let i = 0; i < n; i++) face(anneaux[0][i], anneaux[0][(i + 1) % n], bas, 3, 'semelle');
    const sommet = type === 3 ? [0.34, 1.08, -0.10] :
      type === 2 ? [0.06, 1.12, -0.12] : [0.06, 1.035, -0.02];
    const haut = anneaux[nr - 1], cime = ajouter(sommet.slice());
    if (loin) {
      for (let i = 0; i < n; i++) face(haut[i], cime, haut[(i + 1) % n], 2, 'sommet');
    } else {
      const crete = haut.map((id, i) => {
        const p = sommets[id];
        return ajouter([melange(p[0], sommet[0], 0.52),
          melange(p[1], sommet[1], 0.52) + 0.038 * Math.sin(i * TAU / n * 5 + phase),
          melange(p[2], sommet[2], 0.52)]);
      });
      for (let i = 0; i < n; i++) {
        const s = (i + 1) % n;
        quad(haut[i], crete[i], crete[s], haut[s], i % 17 < 5 ? 7 : 2, 'sommet');
        face(crete[i], cime, crete[s], 2, 'sommet');
      }
    }

    // Appliquer les cotes AVANT les normales (l'echelle est anisotrope).
    const mini = [Infinity, Infinity, Infinity], maxi = [-Infinity, -Infinity, -Infinity];
    sommets.forEach(p => p.forEach((v, k) => { mini[k] = Math.min(mini[k], v); maxi[k] = Math.max(maxi[k], v); }));
    sommets.forEach(p => p.forEach((v, k) => {
      p[k] = ((v - mini[k]) / (maxi[k] - mini[k]) - (k === 1 ? 0 : 0.5)) * taille[k];
    }));

    // Normales ponderees par aire, lissees sur chaque pan ; les cassures des
    // lits, des aretes principales et des levres restent franches.
    const voisins = sommets.map(() => []);
    faces.forEach((f, index) => {
      const [a, b, c] = f.ids.map(id => sommets[id]);
      f.aire = croix(moins(b, a), moins(c, a)); f.normale = unite(f.aire);
      f.ids.forEach(id => voisins[id].push(index));
    });
    // Le registre des formes peut contenir plusieurs rochers et niveaux a la fois.
    const identifiant = '-t' + type + '-g' + graine + '-n' + (loin ? 1 : 0);
    const pieces = TEINTES.map((couleur, i) => ({
      nom: 'poste-rocher-calcaire-' + ['blanc', 'patine', 'cassure', 'lit', 'ocre', 'alveole', 'fond', 'crete'][i] + identifiant,
      tri: [], mat: 23, couleur: couleur.slice(), groupe: 'rocher-calcaire'
    }));
    faces.forEach(f => {
      const normales = f.ids.map(id => {
        const somme = [0, 0, 0];
        voisins[id].forEach(index => {
          const v = faces[index];
          if (v.lissage === f.lissage && point(f.normale, v.normale) > 0.72) {
            v.aire.forEach((a, k) => { somme[k] += a; });
          }
        });
        return unite(somme);
      });
      pieces[f.teinte].tri.push([...f.ids.map(id => sommets[id].slice()), ...normales]);
    });
    return pieces.filter(p => p.tri.length);
  }

  B.poste['rocher-calcaire'] = { creer };
})(globalThis.BITUME = globalThis.BITUME || {});

return globalThis.BITUME.poste;
})({});
const sources={"cocotier":{"chemin":"src/patrimoine/cocotier.js","origine":"bitume","commit":"1fd7a4c43fc9133c0a6ee3d240f4793cfb9a61b9","source":"src/poste/cocotier.js","sha256":"8264b79aa67cbaf4357a5f0e6ef3112f15722025257459c12c214817b090645f"},"fougere-arbre":{"chemin":"src/patrimoine/fougere-arbre.js","origine":"bitume","commit":"96edb7e925e8f941ed0c4d56aa4fb41b892d0567","source":"src/poste/fougere-arbre.js","sha256":"a2ae7db39a89b0069c57f52103d9fadcef3ed06f1c993811995add35cdfdaa4d"},"fougeres":{"chemin":"src/patrimoine/fougeres.js","origine":"bitume","commit":"63c58efc5d66b2be0df3d51d6f102d9c7dfdfbc6","source":"src/poste/fougeres.js","sha256":"89d7aeb8436e9e7b214b93ff2f092904ba795091ad881c2037cd7822277a765d"},"oiseaux-poses":{"chemin":"src/patrimoine/oiseaux-poses.js","origine":"bitume","commit":"a6c5a8324f0fff12a5b4ebe6e01a6c47da70e71a","source":"src/poste/oiseaux-poses.js","sha256":"53ae3816e7f1c908a0bb02b321501d14ae9fc69d95f9c27b0cd1a9e7b1419c36"},"rocher-calcaire":{"chemin":"src/patrimoine/rocher-calcaire.js","origine":"bitume","commit":"2ce00893277de9bcb54be06a4aac533cb4a76469","source":"src/poste/rocher-calcaire.js","sha256":"2c2abd42094366a5e90cc429a98e2d5d5a62db327e24530926ef49e22006e71b"}};
const version='0.2.0';
const index=[
  ['cocotier','Cocotier','cocotier','wood','stem',3],
  ['fougere-arbre','Fougère arborescente','fougere-arbre','wood','stem',2],
  ['fougere','Fougère','fougeres',null,'none',2],
  ['ronce','Roncier','fougeres',null,'none',2],
  ['souche','Souche','fougeres','wood','box',2],
  ['tronc-mort','Tronc mort','fougeres','wood','box',2],
  ['rocher-calcaire','Rocher calcaire','rocher-calcaire','stone','box',2],
  ['oiseaux-poses','Oiseaux posés','oiseaux-poses',null,'none',2]
].map(([key,label,source,physics,collision,levels])=>Object.freeze({
  id:'nature.'+key,key,label,source,origin:Object.freeze(sources[source]),physics:physics&&'world.'+physics,collision,levels
}));
function surface(entry,part) {
  switch(entry.source) {
    case 'cocotier': return part.mat===27?'botanicalFoliage':part.mat===7?'palmBark':'fibrousBark';
    case 'fougere-arbre': return part.mat===27?'botanicalFoliage':'fibrousBark';
    case 'fougeres': return part.mat===27.25?'broadLeaves':'plateBark';
    case 'rocher-calcaire': return 'limestoneRock';
    // Plumes non qualifiées. Le jeu choisit explicitement un matériau de teinte.
    case 'oiseaux-poses': return 'pigment';
    default: throw new Error('Générateur sans correspondance');
  }
}
function bounds(parts) {
  const min=[Infinity,Infinity,Infinity],max=min.map(n=>-n);
  for(const p of parts)for(const t of p.tri)for(let v=0;v<3;v++)for(let k=0;k<3;k++){
    const x=t[v][k];min[k]=Math.min(min[k],x);max[k]=Math.max(max[k],x);
  }
  return {min,max,size:max.map((x,k)=>x-min[k]),center:max.map((x,k)=>(x+min[k])/2)};
}
function proxy(entry,parts,b) {
  if(entry.collision==='none')return null;
  if(entry.collision==='box')return {shape:'box',center:b.center.slice(),size:b.size.slice(),approximate:true};
  const trunk=bounds(parts.filter(p=>surface(entry,p)===(entry.key==='cocotier'?'palmBark':'fibrousBark')));
  const height=Math.min(2,trunk.size[1]);
  // Seul le pied de l'arbre est bloquant. La couronne reste traversable.
  return {shape:'cylinder',center:[0,trunk.min[1]+height/2,0],height,radius:entry.key==='cocotier'?.33:.22,approximate:true};
}
function generate(id,{seed=1704,lod=0,pose}={}) {
  const entry=index.find(x=>x.id===id);
  if(!entry)throw new RangeError('Identifiant inconnu '+id);
  if(!Number.isSafeInteger(seed)||seed<0||seed>2147483647)throw new RangeError('Graine hors limites');
  if(!Number.isInteger(lod)||lod<0||lod>=entry.levels)throw new RangeError('Niveau de détail inconnu');
  if(pose!==undefined&&(entry.key!=='oiseaux-poses'||!['pose','plane','vol','envol'].includes(pose)))throw new RangeError('Pose inconnue');
  const read=niveau=>generators[entry.source].creer({graine:seed,niveau,pose,type:entry.source==='fougeres'?entry.key:undefined});
  const base=read(0),b=bounds(base),parts=(lod?read(lod):base).map(p=>({
    name:p.nom,surface:surface(entry,p),color:p.couleur.slice(),triangles:p.tri
  }));
  return {id,version,seed,lod,pose,unit:'m',bounds:b,collision:proxy(entry,base,b),physics:entry.physics,
    surfaces:[...new Set(parts.map(p=>p.surface))],triangles:parts.reduce((s,p)=>s+p.triangles.length,0),parts};
}
function resolve(asset,palette) {
  const result={};
  for(const key of asset.surfaces){
    if(!Object.hasOwn(palette,key)||!Number.isFinite(palette[key]))throw new TypeError('Surface absente · '+key);
    result[key]=palette[key];
  }
  return result;
}
// Enregistrer les formes au chargement, avant la création du rendu. Instancier ensuite à volonté.
function register(asset,render,geometry,palette=render.materials) {
  const ids=resolve(asset,palette);
  const items=asset.parts.map((p,i)=>{
    const shape=[asset.id,version,asset.seed,asset.lod,asset.pose||"pose",i].join('/');
    const norm=geometry.normaliser(p.triangles);
    render.forme(shape,norm.triangles);
    return {shape,offset:norm.centre,size:norm.taille,mat:ids[p.surface],color:p.color};
  });
  return function instance(origin=[0,0,0]){
    return items.map(p=>Object.assign(render.mesh(p.shape,p.offset.map((x,k)=>x+origin[k]),p.size.slice(),p.mat),
      {color:p.color.slice(),outdoor:true,surface:'object'}));
  };
}
const api=Object.freeze({version,index:Object.freeze(index),generate,resolve,register});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else host.FerroNature=api;
})(globalThis);
