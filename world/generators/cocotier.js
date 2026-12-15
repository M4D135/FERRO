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
