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
