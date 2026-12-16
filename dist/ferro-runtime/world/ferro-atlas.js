/* FERRO Atlas — Marseille · Vieux-Port
   © les contributeurs d'OpenStreetMap — données sous licence ODbL (https://www.openstreetmap.org/copyright) · tuiles OpenFreeMap, schéma OpenMapTiles
   Licence des données ODbL 1.0 — https://opendatacommons.org/licenses/odbl/1-0/
   Extraction de Point de rupture, Jeu/outils/plans/extraire.py, plan du commit 7e988b0b44bcf3593ab996f22a206bca3b7f8cdb.
   Découpe de rive issue d’EMPRISE, src/pdr/ville-reelle.js, commit ba2657271b3bb2fb3e12f9284fa2dccae7c36131.
   Les hôtes conservent les mentions du plan dans leur interface.
   {
     cle: 'marseille', nom: 'Marseille', centre: { lat: 43.2962, lon: 5.3734 }   origine du repère
     cote: 1100, marge: 60, etendue: { x0: -610, z0: -610, x1: 610, z1: 610 }   m : plus grand carré de jeu,
                                    marge autour, et zone couverte par les données (le carré plus la marge)
     carres: {"9": 660, "13": 950, "15": 1100}   côté du carré de jeu (m) selon le nombre d’îlots ;
     carre(ilots) → { cote, x0, z0, x1, z1 }   le carré de jeu, centré sur l'origine
     attribution, licence, source, empreinte (FNV-1a des données), comptes (par genre et par sorte)
     rues:      [ { classe, sousClasse, nom, pont, niveau, sens, points } ]                       × 1177
     batiments: [ { points, trous, hauteur, base, connue, contour, couleur } ]                    × 5274
     eau:       [ { sorte, nom, points, trous } ]                                                  × 5
     espaces:   [ { sorte, nom, points, trous } ]                                                  × 166
     reperes:   [ { nom, sorte, classe, sousClasse, rang, x, z } ]                                × 119
     mobilier:  [ { sorte, x, z } ]                                                               × 1008
     lointain:  null ou { zone, tuilesAbsentes, reperes, sommets, batiments, boites, eau, espaces, voies }
   }
   Repère : mètres, x vers l'est, z vers le sud (y vers le haut dans le jeu), origine au centre ; échelle exacte au
   centre (ellipsoïde WGS 84), moins de 1e-4 d'écart au bord. Coordonnées au décimètre près.
   points : Float32Array [x0, z0, x1, z1, …] (sous-tableau d'un seul tampon par genre). Polyligne pour une rue ;
   anneau fermé implicitement (le premier point n'est pas répété) pour un polygone, au moins 3 points. Aire signée
   A = ½ Σ (x_i z_i+1 − x_i+1 z_i) : positive pour un anneau extérieur (sens horaire sur une carte nord en haut),
   négative pour un trou ; trous : [Float32Array]. Les objets sont découpés à l'étendue ; rien n'en dépasse.

   rues — ni tunnel ni souterrain ni intérieur. classe (et ses classes OpenMapTiles) : autoroute (motorway),
     voie-express (trunk), primaire (primary), secondaire (secondary), tertiaire (tertiary), rue (minor), desserte
     (service), piste (track), chemin (path), voie-bus (busway, bus_guideway), circuit (raceway), rail (rail,
     transit), jetee (pier : pontons du port, sur l'eau). sousClasse : pietonne (rue piétonne), pieton (allée,
     trottoir), escalier, cyclable, sentier, cavaliere, train, tram, funiculaire, monorail, ruelle, acces, parking,
     bus, ou ''. nom : nom de la voie ('' s'il n'est pas connu). pont : sur un pont ; niveau : couche OSM (0 au sol,
     1, 2… au-dessus). sens : 1 si la circulation ne va que dans le sens des points, 0 sinon.
   batiments — hauteur = render_height et base = render_min_height d'OpenMapTiles (m), base ramenée à 0 si elle est
     négative : le bâtiment occupe y ∈ [base, hauteur], toujours 0 ≤ base < hauteur (rien d'enterré ni de plat).
     connue : faux quand OSM ne dit rien (OpenMapTiles met alors 5 m et 0) ; le constructeur choisit une hauteur
     vraisemblable. contour : emprise d'un bâtiment décrit aussi par ses parties (hide_3d) ; ne pas l'élever, ses
     parties sont dans la liste. couleur : [r, g, b] sRGB 0..1 si OSM en donne une, sinon null. Pas de toit ni de
     forme de toit dans les données.
   eau — sorte : port (bassin d'un port, nommé), mer, riviere, bassin (plan d'eau, fontaine), piscine. L'eau est à
     plat ; un polygone en double (mer et bassin du port, par exemple) n'est gardé qu'une fois.
   espaces — au sol, sans hauteur. sorte : place (aire piétonne nommée « Place … »), quai (aire nommée « Quai … »),
     pietonne (autre aire piétonne), arret (quai d'arrêt de tram ou de bus), jetee (ponton ou jetée), pont (tablier),
     parc, jardin, pelouse, bois, roche, sable, plage, marais, champ, terrain (de sport), piste, jeux, cimetiere,
     voies (ferrées), gare-routiere, chantier, digue. nom : '' si aucun ; OpenMapTiles ne nomme pas les aires
     piétonnes, leur nom vient de la rue nommée qui les parcourt quand il y en a une.
   reperes — points nommés. sorte : place, quartier, ville, eau (nom d'un plan d'eau), site (aire protégée ou site
     historique nommé, calque park d'OpenMapTiles), mairie, police, justice, culte, musee, monument, curiosite,
     fontaine, marche, theatre, bibliotheque, embarcadere, port, gare, tram, metro, parc, jardin, jeux, point-de-vue,
     stade. classe, sousClasse : celles d'OpenMapTiles (poi, place) ; rang : importance (1 la plus grande ; 0 sans
     rang). Aucun commerce, café, bureau, école, lieu de soins ni œuvre d'art. Un lieu de culte n'est qu'un repère du
     décor : jamais un lieu à prendre ni une cible.
   mobilier — points sans nom, au sol et dehors, tirés des points d'intérêt d'OpenStreetMap. sorte : terrasse,
     potelet, corbeille, conteneur, velos, velos-partage, motos, arret-bus, abri, boite-lettres, fontaine-a-boire,
     toilettes, kiosque, oeuvre, panneau. Une terrasse marque un restaurant, un café, un bar ou un glacier : jamais
     son nom ni son enseigne.
   lointain — ce que l'on voit des bords du carré sans pouvoir y aller : zone { x0: -1250, z0: -1250, x1: 1250, z1:
     1460 } (m ; rognée là où une tuile manquait : tuilesAbsentes). Rien de ce qui touche le carré du plan n'y est
     répété, sauf l'eau, reprise en entier à gros traits.
   lointain.reperes [ { nom, modele, x, z, rayon } ] : points nommés d'OpenStreetMap autour desquels les bâtiments
     gardent leur emprise (modèles présents : major, fort-saint-jean, saint-laurent, fort-saint-nicolas, saint-victor,
     garde, villa-mediterranee, mucem, porte-aix, reformes) ; sommets [ { nom, x, z, altitude } ] (m). batiments :
     comme ceux du plan, plus repere (indice dans reperes). boites : Float32Array [x, z, a, b, angle, hauteur] × n,
     les autres bâtiments regroupés en boîtes orientées (centre, demi-côtés a ≥ b en m, angle de l'axe de a en radians
     : direction (cos, sin) dans le plan x, z ; hauteur en m, 0 si OSM ne la dit pas). eau et espaces [ { sorte, nom:
     '', points, trous } ] simplifiés à 2.5 et 4 m (espaces : parc, jardin, pelouse, bois, cimetiere, terrain, roche,
     sable, plage, de 1500 m² au moins). voies [ { classe, points } ] (autoroute à tertiaire), hors du carré.
   Taille des données codées : 218352 octets (base64).
*/

(function(host) {
  'use strict';
  const version = '0.4.0';
  const index = Object.freeze([Object.freeze({
    id: 'atlas.marseille', key: 'marseille', label: 'Marseille · Vieux-Port',
    origin: Object.freeze({ source: 'Jeu/src/villes/marseille.js',
      commit: '7e988b0b44bcf3593ab996f22a206bca3b7f8cdb',
      sha256: 'b2cb276ff41ef5a94a15d90f79f30d68b307f0154e9d728c0490055ee9455f5b' })
  })]);
  /** base64 → octets, sans atob ni Buffer : le même code dans la page, le travailleur et Node. */
  function octets(texte) {
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', T = new Uint8Array(128);
    for (let k = 0; k < 64; k++) T[A.charCodeAt(k)] = k;
    let n = texte.length;
    while (n > 0 && texte.charCodeAt(n - 1) === 61) n--;
    const out = new Uint8Array((n * 3) >> 2);
    let i = 0, j = 0;
    for (; i + 4 <= n; i += 4) {
      const v = (T[texte.charCodeAt(i)] << 18) | (T[texte.charCodeAt(i + 1)] << 12) | (T[texte.charCodeAt(i + 2)] << 6) |
        T[texte.charCodeAt(i + 3)];
      out[j++] = v >>> 16; out[j++] = (v >>> 8) & 255; out[j++] = v & 255;
    }
    if (n - i >= 2) {
      const v = (T[texte.charCodeAt(i)] << 18) | (T[texte.charCodeAt(i + 1)] << 12) | (n - i === 3 ? T[texte.charCodeAt(i + 2)] << 6 : 0);
      out[j++] = v >>> 16;
      if (n - i === 3) out[j++] = (v >>> 8) & 255;
    }
    return out;
  }

  /** Données codées → plan : tableaux typés en mètres. Vérifie que chaque flux est lu jusqu'au bout et que
   *  l'empreinte FNV-1a des valeurs lues est celle qu'a calculée l'outil. */
  function decoder(D) {
    // Math.imul en variable locale : dans un contexte vm de Node, chaque lecture d'un global coûte cher (10× plus lent).
    const U = D.unite, T = D.textes, imul = Math.imul;
    let h = 0x811c9dc5 | 0;
    const flux = (S, g) => {
      const b = octets(S.octets), mal = () => { throw new Error(`plan ${D.cle} : flux ${g} mal formé`); };
      let i = 0;
      /** Un entier (varint). Lire au-delà du flux est une erreur : des données altérées ne font jamais boucler. */
      const u = () => {
        let v = 0, p = 1, c;
        do { if (i >= b.length) mal(); c = b[i++]; v += (c & 127) * p; p *= 128; } while (c & 128);
        h = imul(h ^ (v & 255), 16777619); h = imul(h ^ ((v >>> 8) & 255), 16777619);
        h = imul(h ^ ((v >>> 16) & 255), 16777619); h = imul(h ^ (v >>> 24), 16777619);
        return v;
      };
      const z = () => { const v = u(); return (v >>> 1) ^ -(v & 1); };
      const tout = new Float32Array(S.points * 2);
      let o = 0, cx = 0, cz = 0;
      /** Une suite de points : sous-tableau [x0, z0, x1, z1, …] d'un seul Float32Array par genre. */
      const points = () => {
        const n = u(), debut = o;
        for (let k = 0; k < n; k++) { cx += z(); cz += z(); tout[o++] = cx / U; tout[o++] = cz / U; }
        return tout.subarray(debut, o);
      };
      const repere = () => { cx += z(); cz += z(); return [cx / U, cz / U]; };
      const fin = () => { if (i !== b.length || o !== tout.length) mal(); };
      return { u, z, points, repere, fin, tout };
    };
    const couleur = c => (c < 0 ? null : [((c >>> 16) & 255) / 255, ((c >>> 8) & 255) / 255, (c & 255) / 255]);
    /** Polygones { sorte, nom, points, trous } ; sans nom dans le lointain. */
    const polygones = (S, g, nomme) => {
      const liste = [], f = flux(S, g);
      for (let k = 0; k < S.n; k++) {
        const sorte = T[f.u()], nom = nomme ? T[f.u()] : '', nt = f.u(), points = f.points(), trous = [];
        for (let t = 0; t < nt; t++) trous.push(f.points());
        liste.push({ sorte, nom, points, trous });
      }
      f.fin();
      return liste;
    };
    const rues = [], batiments = [], reperes = [], mobilier = [];
    let f = flux(D.rues, 'rues');
    for (let k = 0; k < D.rues.n; k++) {
      const classe = T[f.u()], sousClasse = T[f.u()], nom = T[f.u()], dr = f.u(), niveau = f.u();
      rues.push({ classe, sousClasse, nom, pont: !!(dr & 1), sens: dr & 2 ? 1 : 0, niveau, points: f.points() });
    }
    f.fin();
    f = flux(D.batiments, 'batiments');
    for (let k = 0; k < D.batiments.n; k++) {
      const hauteur = f.u() / U, base = f.u() / U, dr = f.u(), c = dr & 4 ? f.u() : -1, nt = f.u();
      const points = f.points(), trous = [];
      for (let t = 0; t < nt; t++) trous.push(f.points());
      batiments.push({ points, trous, hauteur, base, connue: !!(dr & 1), contour: !!(dr & 2), couleur: couleur(c) });
    }
    f.fin();
    const eau = polygones(D.eau, 'eau', true), espaces = polygones(D.espaces, 'espaces', true);
    f = flux(D.reperes, 'reperes');
    for (let k = 0; k < D.reperes.n; k++) {
      const nom = T[f.u()], sorte = T[f.u()], classe = T[f.u()], sousClasse = T[f.u()], rang = f.u(), [x, z] = f.repere();
      reperes.push({ nom, sorte, classe, sousClasse, rang, x, z });
    }
    f.fin();
    f = flux(D.mobilier, 'mobilier');
    for (let k = 0; k < D.mobilier.n; k++) { const sorte = T[f.u()], [x, z] = f.repere(); mobilier.push({ sorte, x, z }); }
    f.fin();
    let lointain = null;
    if (D.lointain) {
      const L = D.lointain, bl = [], voies = [];
      f = flux(L.batiments, 'lointain.batiments');
      for (let k = 0; k < L.batiments.n; k++) {
        const hauteur = f.u() / U, base = f.u() / U, dr = f.u(), c = dr & 4 ? f.u() : -1, repere = f.u(), nt = f.u();
        const points = f.points(), trous = [];
        for (let t = 0; t < nt; t++) trous.push(f.points());
        bl.push({ points, trous, hauteur, base, connue: !!(dr & 1), contour: !!(dr & 2), couleur: couleur(c), repere });
      }
      f.fin();
      f = flux(L.boites, 'lointain.boites');
      const boites = new Float32Array(L.boites.n * 6), pas = L.pas, tour = Math.PI / L.angles;
      for (let k = 0, x = 0, z = 0, o = 0; k < L.boites.n; k++) {
        x += f.z(); z += f.z();
        boites[o++] = x * pas; boites[o++] = z * pas; boites[o++] = f.u() * pas; boites[o++] = f.u() * pas;
        boites[o++] = f.u() * tour; boites[o++] = f.u();
      }
      f.fin();
      const eauL = polygones(L.eau, 'lointain.eau', false), espacesL = polygones(L.espaces, 'lointain.espaces', false);
      f = flux(L.voies, 'lointain.voies');
      for (let k = 0; k < L.voies.n; k++) { const classe = T[f.u()]; voies.push({ classe, points: f.points() }); }
      f.fin();
      lointain = Object.freeze({
        zone: Object.freeze({ x0: L.zone[0], z0: L.zone[1], x1: L.zone[2], z1: L.zone[3] }), tuilesAbsentes: L.tuilesAbsentes,
        reperes: L.reperes.map(([nom, modele, x, z, rayon]) => ({ nom, modele, x: x / U, z: z / U, rayon })),
        sommets: L.sommets.map(([nom, x, z, altitude]) => ({ nom, x: x / U, z: z / U, altitude })),
        batiments: bl, boites, eau: eauL, espaces: espacesL, voies,
      });
    }
    if ((h >>> 0) !== D.empreinte) throw new Error(`plan ${D.cle} : empreinte ${(h >>> 0).toString(16)} au lieu de ${D.empreinte.toString(16)}`);
    const carres = Object.freeze({ ...D.carres });
    const demi = D.demi;
    return Object.freeze({
      cle: D.cle, nom: D.nom, centre: Object.freeze({ ...D.centre }), cote: D.cote, marge: D.marge, carres,
      etendue: Object.freeze({ x0: -demi, z0: -demi, x1: demi, z1: demi }),
      attribution: D.attribution, licence: D.licence, source: D.source, empreinte: D.empreinte, comptes: D.comptes,
      rues, batiments, eau, espaces, reperes, mobilier, lointain,
      /** Carré de jeu centré sur l'origine pour un nombre d'îlots par côté. */
      carre(ilots) {
        const cote = carres[ilots] || Math.min(D.cote, Math.round(ilots * D.cote / 15));
        return { cote, x0: -cote / 2, z0: -cote / 2, x1: cote / 2, z1: cote / 2 };
      },
    });
  }


  // Un chargement par monde, sans cache mutable. Les hauteurs relevées par un hôte
  // et les sous-tableaux de points restent indépendants des autres consommateurs.
  function load(id = 'atlas.marseille') {
    if (id !== 'atlas.marseille') throw new RangeError('Plan inconnu · ' + id);
    return decoder({"version":2,"cle":"marseille","nom":"Marseille","centre":{"lat":43.2962,"lon":5.3734},"cote":1100,"marge":60,"demi":610.0,"carres":{"9":660,"13":950,"15":1100},"unite":10,"attribution":"© les contributeurs d'OpenStreetMap — données sous licence ODbL (https://www.openstreetmap.org/copyright) · tuiles OpenFreeMap, schéma OpenMapTiles","licence":"ODbL 1.0 — https://opendatacommons.org/licenses/odbl/1-0/","source":{"donnees":"OpenStreetMap","tuiles":"OpenFreeMap 20261101_080013_pt","schema":"OpenMapTiles","zoom":14,"fichiers":["marseille-14-8436-6001.pbf","marseille-14-8436-6002.pbf"],"fichiersLointain":["marseille-14-8435-6001.pbf","marseille-14-8436-6001.pbf","marseille-14-8437-6001.pbf","marseille-14-8435-6002.pbf","marseille-14-8436-6002.pbf","marseille-14-8437-6002.pbf"]},"empreinte":1651787597,"comptes":{"rues":1177,"batiments":5274,"eau":5,"espaces":166,"reperes":119,"mobilier":1008,"points":{"rues":3294,"batiments":25922,"eau":45,"espaces":1603},"ruesParClasse":{"chemin":666,"desserte":105,"jetee":56,"rail":13,"rue":253,"secondaire":38,"tertiaire":34,"voie-bus":8,"voie-express":4},"eauParSorte":{"bassin":4,"port":1},"espacesParSorte":{"arret":16,"bois":1,"jardin":7,"jetee":8,"jeux":3,"parc":7,"pelouse":32,"pietonne":75,"place":9,"pont":1,"quai":2,"terrain":5},"reperesParSorte":{"bibliotheque":4,"culte":13,"curiosite":4,"eau":1,"embarcadere":4,"jardin":2,"justice":4,"mairie":2,"marche":2,"metro":7,"monument":8,"musee":5,"parc":7,"place":27,"police":4,"port":1,"quartier":7,"site":2,"theatre":8,"tram":6,"ville":1},"mobilierParSorte":{"abri":28,"arret-bus":45,"boite-lettres":16,"conteneur":46,"corbeille":65,"fontaine-a-boire":11,"kiosque":6,"motos":4,"oeuvre":36,"panneau":36,"potelet":163,"terrasse":451,"toilettes":7,"velos":69,"velos-partage":25},"batimentsHauteurConnue":1080,"batimentsContour":5,"ruesNommees":662,"lointain":{"batiments":201,"boites":3898,"eau":12,"espaces":31,"voies":314,"reperes":10,"sommets":1}},"textes":["","chemin","pieton","rue","Rue de l'Évêché","Rue Jean-François Leca","Rue Gilbert Dru","Place Francis Chirat","Rue de l'Observance","desserte","pietonne","Rue François Moisson","escalier","secondaire","Rue de la République","rail","tram","Rue des Phocéens","tertiaire","Avenue Robert Schuman","Rue Antoine Becker","Place des Treize Cantons","Impasse Sainte-Françoise","Rue du Petit Puits","Rue Four du Chapitre","Rue des Repenties","Traverse Sainte-Françoise","Rue Sainte-Françoise","Traverse Beaussenque","Rue des Honneurs","Rue Trigance","Rue de la Charité","Rue Rodillat","Traverse de la Charité","Rue des Pistoles","Rue de la Vieille Tour","Rue Malaucène","Rue Jean-Marc Cathala","Rue Saint-Mathieu","Rue du Timon","Rue des Cordelles","Rue du Bon Jésus","Rue Sainte-Élisabeth","Place de Lorette","Rue de Lorette","Rue Delui","Rue du Panier","Rue Ballard","Place des Pistoles","Rue du Bouleau","Rue du Refuge","Rue Puits du Denier","sentier","Rue Michel Salvarelli","Rue des Mauvestis","Rue des Moulins","Rue du Puits Saint-Antoine","Traverse de Saint-Antoine","Rue Guintrand","Rue Saint-Antoine","Traverse des Cartiers","Rue des Cartiers","Montée du Saint-Esprit","Rue Jean Trinquet","Rue du Terras","Place du Terras","Rue Louis Astouin","Boulevard des Dames","Rue de la Joliette","Jules Guesde","Rue Sainte-Barbe","Place Jules Guesde","voie-bus","cyclable","Rue Lucien Gaillard","Rue Bernard du Bois","Rue Docteur C. Régaud","Impasse Tancrede Martel","acces","Rue d'Aix","Passage des Folies Bergères","Passage de Lorette","Rue des Carmelins","Place des Grands Carmes","Rue des Grands Carmes","Place des Hugolins","Rue Félix Éboué","Rue des Icardins","Rue des Hugolins","Rue de la Clovisse","Rue Montbrion","Rue des Belles Ecuelles","Rue Fontaine Neuve","Place Sadi Carnot","Rue du Chevalier Roze","Rue Saint-Cannat","Place Pierre Bertas","Place Roquebarbe","Colbert","Rue Puvis de Chavannes","Rue des Chapeliers","Rue Halle Puget","Rue des Dominicaines","Place de l'Hôtel des Postes","Rue des Pénitents Bleus","Rue Henri Barbusse","Rue du Colonel Jean-Baptiste Pétré","Rue Neuve Saint-Martin","Rue Fontaine d'Arménie","Rue Magenta","Traverse du Mont de Piété","Rue du Saule","Place François Mireur","Cours Belsunce","Rue Colbert","Rue Fontaine de Caylus","Rue Puits Baussenque","Montée des Accoules","Rue Baussenque","Rue Porte Baussenque","Rue Saint-Pons","Place de Lenche","Rue Henri Tasso","Impasse Fonderie Vieille","Rue Fonderie Vieille","Avenue de Saint-Jean","Traverse de la Madeleine","Traverse Fontaine de Caylus","ruelle","Impasse Colombani","Rue des Muettes","Rue de Beauregard","Rue du Poirier","Rue de l'Hotel-Dieu","Rue de l'Abadie","Rue de la Prison","Le Lacydon","Place Daviel","Rue du Coq d'Inde","Place du Mazeau","Rue Caisserie","Place Vivaux","Impasse Roqueplan","parking","Rue du Lacydon","Rue des Olives","Rue de la Loge","Quai du Port","jetee","Passage Claude McKay","Passage Adrien Bles","Place Jules Verne","Passage Pentecontore","Rue des Bannières","Rue de la Guirlande","Grand Rue","Rue Méry","Place des Prêcheurs","Rue des Prêcheurs","Place Victor Gélu","Rue des Consuls","Rue de la Mure","Rue de la Coutellerie","Rue Saint-Victoret","Rue Juge du Palais","Rue Saint-Jaume","Rue Henri Fiocca","Voie Antique","Rue du Docteur Denis Avierinos","Rue Reine Élisabeth Von Wittelbach","Rue de Beausset","Rue de Bir Hakeim","Rue Albert 1er","Rue des Fabres","Rue de la Mairie","Rue Bonneterie","Quai des Belges","Rue des Augustins","La Canebière","Rue Beauvau","Place du Général de Gaulle","lebateau Frioul If","Cours Jean Ballard","Rue du Bailli de Suffren","Rue Pavillon","Rue Glandevès","Rue Pythéas","Rue Vacon","Rue Francis de Pressensé","Rue de la Fare","Traverse des Petites Maries","Rue Maurice Korsec","Rue des Petites Maries","Place des Marseillaises","Escalier Saint-Charles","Rue François Bazin","Rue Philippe de Girard","Boulevard d'Athènes","Rue Saint-Théodore","Rue de l'Étoile","Rue Longue des Capucins","Rue du Baignoir","Rue du Petit Saint-Jean","Rue Nationale","Rue de la Providence","Rue des Convalescents","Boulevard de la Liberté","Rue Saint-Bazile","Rue Saint-Dominique","Rue Parmentier","Traverse Saint-Dominique","Tunnel Saint-Charles","Rue de Jemmapes","Place des Capucines","Boulevard Dugommier","Allée Léon Gambetta","Rue du Relais","Rue Tapis Vert","Rue Thubaneau","Rue des Récolettes","Rue du Poids de la Farine","Rue Vincent Scotto","Passage de l'Égalité","Cours Saint-Louis","Rue des Feuillants","Place du Marché des Capucins","Rue Mission de France","Impasse Mission de France","Rue Papère","Rue Saint-Ferréol","Rue Rouget de Lisle","Rue de Rome","Rue Méolan et du Père Blaize","Rue d'Aubagne","Rue de la Glace","Rue Saint-Saëns","Rue du Jeune Anacharsis","Rue Haxo","Rue de la Palud","Rue Rouvière","Rue Rodolphe Pollak","Rue de l'Académie","Rue du Musée","Rue Halle Delacroix","Domaine Ventre","Rue Chateauredon","Rue de l'Arc","Quai des Ligures","Quai de Rive-Neuve","Rue Robert","Passerelle Neuve Sainte-Catherine","Rue Plan-Fourmiguier","Rue du Chantier","Rue de la Croix","Rue Neuve Sainte-Catherine","Rue des Tyrans","voie-express","Impasse Paul Valéry","Rue d'Endoume","Rue du Petit Chantier","Place aux Huiles","Rue de la Paix Marcel Paul","Rue Euthymènes","Rue Fort Notre-Dame","Montée Ludovic Henri Monnier","Rue de la Taulière","Rue Fortia","Rue Corneille","Rue Molière","Rue de La Tour","Rue Francis Davso","Rue Breteuil","Rue Sainte","Rue Lulli","Rue Grignan","Rue Rigord","Boulevard de la Corderie","Place de la Corderie Henri Bergasse","Rue des Brusques","Rue Émile Pollak","Passage Timon David","Rue Joseph Autran","Rue Dumarsais","Rue Paradis","Rue Pisançon","Rue Jean-Pierre Moustier","Rue Venture","Rue Montgrand","Rue Jean-Baptiste Estelle","Rue Balthazar Dieudé","Rue Gustave Ricard","Rue Armény","Rue Lafon","Sortie Parking Félix Baret","Allée de la Veuve Perrin","Entrée Parking Félix Baret","Boulevard Paul Peytral","bassin","port","Bassin du Vieux Port","parc","Jardin Francis Chirat","jardin","Les Jardiniers du Panier","terrain","place","pelouse","Espace vert de la Bibliothèque","jeux","bois","Square Chevalier Paul","arret","quai","Jardin des Vestiges","Jardin Velten","Square Louise Michel","Jardin du Baignoir","pont","Jardin de l'Hôtel de l'Abbaye","Cours Honoré-d'Estienne-d'Orves","park","square","Musée des Arts Africains, Océaniens, Amérindiens","musee","museum","L'Évêché - Hôtel de Police","police","Bibliothèque du Centre international de poésie","bibliotheque","library","Chapelle de la Vieille Charité","curiosite","attraction","Musée d'Archéologie Méditerranéenne","Le Panier","quartier","neighbourhood","garden","Bibliothèque municipale du Panier","L'Atelier de Mars","theatre","Les Grands Carmes","quarter","metro","entrance","subway_entrance","Aqueduc de l'Huveaune","site","historic","Sadi Carnot","railway","tram_stop","Église Notre-Dame-du-Mont-Carmel","culte","place_of_worship","christian","Mosquée des Grands Carmes","muslim","Amphithéâtre de l’hôtel de région","Métro Colbert","Église Saint-Théodore","Halle Puget","Théâtre Joliette","Préau des Accoules","Clocher des Accoules","Théâtre du Lacydon","Notre-Dame-des-Accoules","Musée des Docks romains","monument","Espace Protestant du Panier (EPP)","Hôtel de Ville","Hôtel de ville","mairie","town_hall","townhall","eau","lake","Vieux-Port","harbor","marina","Église Saint-Cannat-les-Prêcheurs","Tour penchée","castle","ruins","Tour carrée","Aqueduc portique","Terrasse funéraire","Bibliothèque du Musée d'Histoire de Marseille","Bassin d'eau douce","Tour sud","Port antique","embarcadere","ferry_terminal","Sortie Place Gabriel Péri","Église Saint-Ferréol","Château d'If - Parc National des Calanques","Sortie Canebière","Vieux Port","Marché aux Poissons","marche","grocery","marketplace","Sortie Vieux Port","Ombrière du Vieux Port","Mosquée Bilal Ben Rabah","Saint-Charles","Bibliothèque de l'Alcazar","Belsunce","Belsunce Alcazar","Église Saint-Pie X","Mémorial de La Marseillaise","Marseille","ville","city","Mairie des 1er et 7e arrondissements","Police municipale - Poste Canebière","Canebière Capucins","Théâtre de l'Œuvre","Police nationale","Marché des Capucins","Noailles","Mosquée Tahara","La Criée","Badaboum Théâtre","Opéra","Opéra de Marseille","Église Saint-Charles","Tribunal de Commerce","justice","courthouse","Tribunaux de police et d'instance","Tribunal judiciaire","Palais de justice","Rome Davso","Église protestante unie De Grignan","Musée Cantini","Église de La Trinité-La Palud","Place de Rome","toilettes","terrasse","boite-lettres","conteneur","velos","potelet","oeuvre","panneau","fontaine-a-boire","velos-partage","corbeille","arret-bus","abri","motos","kiosque","mer","roche","autoroute"],"rues":{"n":1177,"points":3294,"octets":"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"},"batiments":{"n":5274,"points":25922,"octets":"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GRk7QwgJEhkAB50ByAEHC48BhgQACFwyAAAABJUPxgQIGhkABxGWAQABAASGAp0CGoIBkwRgEXmWAQABAAS2BJQBjQI0GXmYAjMyAAAABkSQAyzQAaUBKiTcAq0ERHmHBDIAAAAE1gbuAxFNJAcQVjIAAAAEYPMCK70BsAEjItABMgAAAASlARLSAREajAHRARoyAAAABmr1AqQBGRquATsACDRnCDIAAAAEYDs8AApGPQgyAAAABQAAEgAScAkKDwAyAAAABBoJEW8sBxBwMgAAAAieATuKAREZkwGBARIRvQGmASM0hgOtARoyAAAABAAApQESM+MCrgEpMgAAAATiAVYKeiMID4EBMgAAAAQ0eghwIQAJZ9wBAAEACSxo/AEZWLoHBxKRA1YppQKUARk9uwM0BygAAQAEpgHXBQg8gwI0CTO+AQABAASgAgASjAGnAiIReb4BAAEABLoCWAh4+wEkCXncAQABAASGAlYIevsBGgdvMgAAAASGBskC+gEtAIQB7wEsMgAAAAYqiATGASsAvAEXBAoinQEkvgEAAQAErAH1BwBi+QEwB1cyAAAABIICsgLfASoPgQHwASsyAAAABACWAtUBLAmTAeABKTIAAAAGAKoCFwQYWMUBKg/xAdYBK9wBAAEABME57gcsjgKDARAhgwLcAQABAASCAekBO/sBggEhPIQCvgEAAQAEXd4DK/MBehkq/AGWAQABAARNpgKBARorgwKEAQ+WAQABAAQq+gEpkwKCAREsjAIyAAAABE/XBVX1AsgBKU70ApYBAAEABk2GB/ADZxqUAUVGADyXA1a+AQABAAQJowV5GimDAnohlgEAAQAEVpAEId8BggEZIuABvgEAAQAEgQEabxoriwJwEb4BAAEABFilAiLqAYEBGiHpAb4BAAEABK4B8gEriwJ6GSKMApYBAAEABEWeAiHfAXIRItgBMgAAAARVzwEJITQRCiy+AQABAAQrtwKCASMkjgKDARoyAAAABCzlA/MBPE3zAuIBM74BAAEABGDeCCuLAoQBGSqMAjIAAAAELIIBehkSTnFgvgEAAQAELO0DPdsCpgEpTtoCMgAAAASjAY8EPfsBggEZPvwBMgAAAAeBARqDASKTAecE0gErYKYBIoIBiwEivgEAAQAEUO4HEYkBtgErJIwBlgEAAQAGxwEqyAEpGpIBrQGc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"},"eau":{"n":5,"points":45,"octets":"qQIAAAeNRNtBIQAREQgrEgciCAokqgKrAgAYqxvsUfoKnQPWCtkClAilAYoRtwIaesYKtQEJRcoc2wPoCtwDwgKGCz0S2gHcBz4P4gH2B8MD+APvGqwJIRoAJLkWqAfbJ5wJ1wfQAZsBgwKTARypAgAABLB1oiEXTVgZIGipAgAABdw3ADuTAYoBD9IBM1jYAakCAAAF/gLbA7YB3AP1AgBvlQJwOw=="},"espaces":{"n":166,"points":1603,"octets":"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"},"reperes":{"n":119,"points":0,"octets":"rQKsAsACwAITg1GVVQexAsECAADUA6kBwgLDAsQCxAJrrgqCA8UCxgLGAsYCDfsbsB4VsQLBAgAAmAmPA8cCyALJAskCFegK5xDKAssCzALMAgmoBfEBzQLDAsQCxAJv4gSTASuxAsECAACWDNwLMLECwQIAAPMPggXOAs8C0AIAOTK+BK8CrgLRAtECQu8NuAqzAqwCwALAAhKwBcEC0gLIAskCyQIU2gEs0wLUAtQC1AJKpARW1QLPAtYCADa0JaMqQbECwQIAAOwRiQVF1wLYAtkCO9QU4QHaAtsC3AIAAY8D1AdHsQLBAgAAmBCNBd0CEN4C3wIBpy7QHOAC4QLiAuMCTYQP/wtVsQLBAgAAhAefA1OxAsECAACvCtoG5ALhAuIC5QKFAZQE7gJdsQLBAgAAowj2DuYC1ALUAtQCiAGEF50ZYLECwQIAAKQNpANhsQLBAgAAhRL2DOcC1wLYAtkCXqIQyQLoAuEC4gLjAkryFN0EZ7ECwQIAANsZuhbpAssCzALMAgq+DvELcLECwQIAAMwIrhHqAtQC1ALUAimbf/oR6wLDAsQCxAIm5gkIebECwQIAAI0KxAbsAssCzALMAgrmIuUG7QLUAtQC1AJM4AOhBO4C4QLiAuMCQIIBeIkBsQLBAgAAmgWmAosBsQLBAgAA4gTmArYCrALAAsACDYkThguNAbECwQIAAL8GsATvAvAC8ALwAh+wA98C8QLhAuIC4wI7tArPBfICzwLWAgAxvg7AApcBsQLBAgAAuxGuCPMC9AL1AvYCDLYPE6sC9wL4AgAA2RL2J/kCqgL6AvsCC9IL+wWdAbECwQIAAJIszz6fAbECwQIAALMW6BP8AuEC4gLjAkygH88U/QLwAv4C/wJQtg64CoAD8AL+Av8CUQihBLkC2wLcAgAB6AO8BLkCrALAAsACDwAAgQPwAv4C/wJUggG7BIID8AL+Av8CUyKDAoMDyALJAskCE5QEcIQD8AL+Av8CUq4BrgWFA/AC/gL/AlXbDMgFhgPwAv4C/wJPkAbZAfIChwOIA4gDLLk4/hqJA9cC2ALZAscBwjFxigPhAuIC4wKKAaQBtwaLA4cDiAOIA6EBzw6CCfkCzwLQAgA6tA2SCIwD1wLYAtkCzAHiBBGNA4cDiAOIA9QBjw3mC44DjwOQA5EDRfwBvwmSA9cC2ALZAsoBPPYCkwPLAswCzAIP7gKWBrQBsQLBAgAA2hWBB7oCrgLRAtECJKAQ32y7AqwCwALAAjLuDHKUA+EC4gLlAtQBsA+cAZUD1wLYAtkCb7oJ2wbBAbECwQIAAOwDhAGWA8gCyQLJAhKNL6AslwPPAtYCABuOBdMC1QGxAsECAADwK4gCmAMQ3gLfAgHtMfYIvAKsAsACwAIQxA1OmQPhAuIC4wJj1BZgmgPDAsQCxAKAAYcN4gqbA5wDnQMABa8ImhieA/QC9QL2AhWeD+MKnwPGAsYCxgIe1QqyC6ADEN4C3wIDlAvLB6ED1ALUAtQCZKQOhxiiA8YCxgLGAh2UCJwR4QGxAsECAACPCoQNowOPA5ADkQNZNAakA9cC2ALZAr0BggSmAd8BEN4C3wIF3R3QBaUD4QLiAuUCmAGIHsgOpAPPAtYCABzrBawEpgPUAtQC1AI77ZYByiu+AqwCwALAAhGjB+wKhAKHA4gDiAMtoC6JHacD1ALUAtQCOv0FggmEArECwQIAAIoQjAOoA88C1gIAFOon7QipA9QC1ALUAowB8gpdvwKxAsECAACvH/wKqgPhAuIC4wJChhmuDZUCsQLBAgAA7Sm2EasDrAP1Aq0DC7Ab9wOuA6wD9QKtAw6QBhKvA6wD9QKtAwzZC64BsAOsA/UCrQMNgg6ZBLEDEN4C3wIHmjnhJrID4QLiAuMCZc0KshSzA8MCxALEAmLZBIYDtAPhAuIC4wKXAfgX1xm1AxDeAt8CAqQH3iiiA8YCxgLGAhQk1AY="},"mobilier":{"n":1008,"points":0,"octets":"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"},"lointain":{"zone":[-1250,-1250,1250,1460],"tuilesAbsentes":[],"pas":1.0,"angles":120,"reperes":[["Cathédrale de la Major","major",-6866,-3989,60.0],["Tour du Roi René","fort-saint-jean",-8560,1667,170.0],["Église Saint-Laurent","saint-laurent",-8103,279,25.0],["Fort Saint-Nicolas","fort-saint-nicolas",-8978,5671,60.0],["Basilique Saint-Victor","saint-victor",-6348,6543,5.0],["Basilique Notre-Dame de la Garde","garde",-1752,13614,40.0],["Grotte Cosquer","villa-mediterranee",-9256,-1179,5.0],["Musée des Civilisations de l'Europe et de la Méditerranée","mucem",-10040,-589,5.0],["Porte d'Aix","porte-aix",1091,-6279,12.0],["Église Saint-Vincent-de-Paul-Les Réformés","reformes",10159,-2914,30.0]],"sommets":[["Notre-Dame de la Garde",-1756,13844,144.0]],"batiments":{"n":201,"points":1454,"octets":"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"},"boites":{"n":3898,"points":0,"octets":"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"},"eau":{"n":12,"points":423,"octets":"xQMAFuGgAafDAecEhBFNESOUAUYSTZ4C2QFWwQLoCAicAXp6tQTkDyEHzwTMEKUIyCaBARppggHzAfIIesYBACwkCLkFohgAo4sBqgIAOgD0kQGcBJ0DessDgQFNng/LRTQQxhP/RNYbAIMI8iSnBZMBTdQDxBr8BZ0B2AXsAaADiyO2FRFENE4aCtIB0gIJIj5gGgCEAswDRhpOKworkg67CAcZVju8BsoK5R2mEp0CignmEMIbxwSOA+gDqAbRI/oVtQGdAiMSZ9EBGQqtAckCGQgzVQAZRYEBRRoSLMsCPDNfTkMHGRkIGSIrAHFYowGFAtEBhAGDCO8MqgIAvwEAiwScBJ0DessDgQFNng/LRTQQxhP/RNYbAIMI8iSnBZMBTdQDxBr8BZ0B2AXsAaADiyO2FRFENE4aCtIB0gIJIj5gGgCEAswDRhpOKworkg67CAcZVju8BsoK5R2mEp0CignmEMIbxwSOA+gDqAbRI/oVtQGdAiMSZ9EBGQqtAckCGQgzVQAZRYEBRRoSLMsCPDNfTkMHGRkIGSIrAHFYowGFAtEBcrAWzCTKAZMB4wWbCeAE6wKwBc4I1g27CK8F1QieAV/6BJIIugWxAzRO6wHeCKkKuAaLBG/HAbYFmwFwX+oBTvQB4gGKAYwEygbkBboDK0bQAdABYBIHNOII8gEkNPwBWJQBvwGuOsMQnhndAxp6xgq1AQlFyhzbA+gK3APCAoYLPRLaAdwHPg/iAfYHwwP4A5EbxgkAJLkWqAezL+wKmwGDApMLhAKuAaoH6gEZ5gL2BwfkAleUAccEhgPTCdoBpwKbATONApwE/QqUAW+QBnm/AbsIjQLLA5sBkwH/ApEB6wUiADsrCVfxCc8ENArKAmcAAFZpAMcBpQIH2QFxmwEaowHBAjM75QODAT1nYKUIWOEIXxF6NDTgB6QBpwLMB6UFlAEINI4FiwGKAa4B0wLQAVicAU0sPGCjAURWlAGDBeoBxwGRBNsMmw49PDs7PE0ZGyTJA6gMVgg7LAAIM+cK8wGfCRIZPSsHZ1WtAckCECtdkwGLAQ9ncSMHedcBQ9EBpQFnKzMrGiEZRSQrIxkaMwClAekB2QWdAusBvQGFAiupAgAWtCiJEccBtgWbAXBf6gFO9AHiAYoBwAGwAuEBCKcCiQGhBs8JygGTAeMFmwngBOsCsAXOCNYNuwivBdUIngFf+gSSCLoFsQM0TusB3gipCrgGqQIAGpUPmCc9PDs7PE0ZGyTJA6gMVgg7LACIA4YDEXo0NOAHpAGnAswHpQWUAQg0jgWLAYoBrgHTAtABWJwBTSw8YKMBRFaUAYMF6gHHAZEEqgIAKoYhwwjPBDQKygJnAABWaQDHAaUCB9kBcZsBGqMBwQIzO+UDgwE9kwGvC54BI06bAa46wxCeGd0DGnrGCrUBCUXKHNsD6ArcA8IChgs9EtoB3Ac+D+IB9gfDA/gDkRvGCQAkuRaoB7Mv7AqbAYMCkwuEAosBygKBAdUE9QLDA/8CkQHrBSIAOysJqgIADZAN0AmMAckCrgGqB+oBGYADnAmlAY4D8QTuAssJrAHZAZEBM40CnAT9CpQBb5AGeakCAAyyf6AXWBkqjAFQGRA8WBmCAaADoQOCAYEBnwNWIQ8zThmpAgAE7DfRAdwCQ6YBmAPBAoIBqQIABPIEnQa2AdwDwQKCAaMBlwOpAgAPqivNMTSEAiIAO4wBX023AXAHgQErAEVXPm9OBxJnNBB6kwK2AYoBqgIADqAq3FyuAU0aTkQhNhoQGSwALBoSLEUiGjxxNBk7xwFG"},"espaces":{"n":31,"points":588,"octets":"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"},"voies":{"n":314,"points":808,"octets":"EgLJXqfDAbcCggzHAwPAA4EM/wHqCL8BmAOAAgLYBIEM6QGUCBIC7QLuA7kCoAsSAgAAwQK4DhIEtgSLDo4C4QnKAt8EhAKLCQ0CzhCGFuYEhRYSAqciri2ZA+YMEgL8BLkU4QHUBxIC/gKxB5oDrQ4SAukEghbQAdMHEgKXBpgUyQKQCxICAADpBNgVgAID6gTXFfMB3APjAqQNEgLCBtUQqAX9Fw0C2hXkAqQB7wQSAqMB8ATkAkYNAr8BtQWWBb0VEgLVA/Qa+BOKIhICriOHUrAI3hQSAgAA7ga8EMcDAowhlSa7AfoLxwMCAACtAZoNEgLFGNUI+Qa9EBICqgmEEa8CRRICsAJGqASDEccDAuwTjhZoxwXHAwIAAIACxRDHAwLlBJQZyQKkFccDApwEmRUsjwPHAwIIhgMHhQPHAwJWoAMS5wgSAvUd0BX6BJEVEgLJBZAcrgG6AxIJKe0D2AHJAjOnArcC+QGxAiLzAZYCB7ACugKuAogDKRICKu4D1A/QJhICwQ/xKsYKngISAgAA0gieAhID0QidAsUD4QGFBs8BEgLQDoQCvQ7FBBICjBKSCOIBigESAtkB0wPVA4EBxwMCsAXWBPgDGRIC9wMatgSuAccDAoUC+wGGAvwBxwMC2QHnBCvsAscDAyzrAq0ByAG1AUbHAwKABJIBgAO5GA0DwQKCGrQKngLGFNAFEgPNHpEJ6QS1AdkBIscDAr4H8QXQAeERxwMCiwHiEdoBxxHHAwLPAeoVCaEEEgIStgWZB/MBxwMEwAjEA4MBV2fXAQ/VBMcDAv4JtAmBCK0CEgOCCK4CjQZn6QTFAQ0CjAyCAY8KyQISAscYpAXLA/cIEgLnfLpq/wL0DRIChAWPD6YB8wISAgAAuAixJIACApkK2jOBBJQREgJFtw6JBKYSEgKYBsET9gLzDYACAoEBsA6JBKIMEgLhAegE+APFEYACA/YCiBCAA9MG7AXDCIACBOsImA+0CqsQpgG/AoIB8QQSAvsViBzHAeAIEgjaAc8JEXBgjAH8AUUKrQFXX60BAE1YgAIIRrQEeZwJTuoFeuwC9AG6A5YCngK0A9AB1gNgEgKbC+EWVrsDEgOCAcEDygGTAbwR0RoSBsMX6CQsnAmOAvoFiAPmA5gD0AGsAz4SBlbHAccEzwHRAsEC8wGfA5MBlQYs/QcSAqAJjhf8ASsSAgAAvA2FAxICzwTddu8DrhISAuQFnxP6BL0VDQKUFYQGugWzGRIDqyWOPI0F/BaLBfIREgLiC8Eo+AOlEhIClhXOB7QBywYSAgAA6APhEQ0C+hSWBvcrwwwNA/grxAyIA8gBygW+ARIDrwLVBD2UAa0BcA0CmgNoggHqAQ0CAAD2CJIPDQL1CJEPsgmeAhICzweNA5sYuSgNAqQbiC2cAYMCDQSsA0SzCocEmwSJAbMDEQ0CthSYEoEKgRASApU0wkC4Ba4BEgLsAfcH4gTdFRICzQbWHewB9wcNAt5g9SmbLPMMEgLSO9oB4QHoBBICmgPbBt8NmSESAoIO0iMhtwISAsUDjg3oA9UKEgK7A6QEnwKyBg0C7g0AigbVAg0CGU3hB6QDDQL8B9UC/ATJAg0CAACVBfwBEgLXjQHAO4AD3wESBAAAlAGTBWhfyAEHEgOGDPYrzQOEAskF8AgSA9MJhgf9BdoBxwQ8EgLiDukB1gNnEgLZAYEBlwa+ARIC8gc7ggHPARIDAAAHnQJo2wISAgAAuwPIBRICwsIB8dABtgeUCBICAADCGfAhDQLHRP4OzxHXBA0C3BLCBleaBA0C0gH3AwCnAw0CAKgDuAJgDQIAAI4FwAINApkDmwXtFpMGDQKaEJwOVpMCDQMAAGhXap8DDQPGB6ADxgSYA+IEyAUNAoMI8wqXA68CDQKeDOwO5Rr2Dw0D5hr1D8IF3AecAewCDQO5BoENlQKvA5MH0QYNAtgK9gutAfMBEgKePvkm5xahHxIC+AiEKqAJlwcSAgAA0ATJAxICjAX0BosF8wYNAuwZ8CXDGpQSEgTSPskg6RXmBKMO0AnhAdkCDQObZfwO+wGRCcsDhwcNAs0GsheJC5QGDQL6LLcPtwWXBw0CjAWOCyz1Aw0CK/YDoAKIDA0CAACYAdoEDQOgB7MD2wUz2wJxDQLWEK4BkwQ7DQKEDCvvB2gNAuAR4wLvCfwBDQPwCfsBkwEz7QyOAg0D0g/7AdQJzwHcAtkBDQL3II4btAmDAg0DAACAFNUE4gGBAQ0DgR/IKjRFR+EEEgKkEOcBoxBzEgSkEHSmAWCIAxqCAT0SAgAA8ApGEgPvCkVnTccEEg0D1BDpNqYBGZAD4wINAwAA1QPqAV+UAQ0C4QGyE5YPthYNA5UPtRZ5/QKmAacPDQK+Jb8NjQXdCA0CthiwJ6cT0R4SAvMc9EPHBywNAqgP9wyCCLwMEgLFBLACxgSvAg0CAACSLIsUEgKRLIwUwggqEgPBCCnLDT2VAk4NApY79RP5CqsREgL3F7wlrQSLAhICrgSMAtAjpAINAudixg+DAckLDQOEAcoLNXI24gYNAgAAIuQCDQJW2wd32wINApwBhgcjqQQSAiSqBPQw6RYNA+0xnBpOqAauAZ4CDQJfoQgZjQINAnqwCl+hCA0EYKIInBjuZaIeiFCMKpINEgL3FJfCAdwM/SMSAtcR1jH8BNcNEgOBDpAkgAfBE4YC9QISA+UJpiKDBdYQNIIBEgTQBNcRJIkB/wKTAbwDzwkSAjvkCrAJ5gMNAp/gAqwhqQzYAQ0DxAw70gWtAZYCqwENAtsCNKUFigENAoIIvQHbAjQNBNwCM94QrwKGJETQDk0NArcW7gLyAbkCDQLxAboCEcECgAIHtgGIBGqrAZwBTZoDAJ4CeIIBwgJVggWAAgWjBK8KnASWAnquASq4ApsBtAQNAvkD5gvpAZ8GgAIC6gGgBq0B/QYNAsIC7gtnnwMNAudGgCreCaMCDQJV9QJW9gINA1X1ApMBgwLzB/0EDQLeCfgJ+gN5DQIAAP4FowESAnnbApcG+TUNApIH1jjsiAHLHxIC64gBzB952wKAAgXoOak8B4cElAG9AfYCeZYCVoACBNsC8QGVAk7rAdgBmwG2BYACBfoH6QW2AY4CALgCVfIBlQKMAYACBKMHiATZAYAMGp4CggH8AYACA/gG+RDIAfkByATZAQ0ClAERggQ7DQXvAwj7Aa0CtwGRBKcCzwGVAjMNAuILvAiGAiENAvQFxwHzBcgBDQIAAJgGQYACApMEwAPIAdYEgAICAADMAv4GgAIFywL9BoQBxARX1gPjAqgDjQXqAYACA7cPqwmlAfwFNO4DgAICngGrBLgCuwSAAgO3ArwE3ALpCTPNBIACAhD8CaIDkQiAAgL3BvoQcsACgAIEAADAAfQBiAM0ghXvAoACBckZSK4BjAGGAjTKE4UDzAJzgAID/xZdkwG5A64B1QSAAgXSAdoKrwKBAYsBowFXzwEKpwKAAgSQDZoExQeuAf0BRa0BrQGAAgOMC4IB4wXSAbsDCYACAoILrwLhAWiAAgLiAWf7ASyAAgTEBtkCsw26A5UCI+sBgQGAAgKAF5MJxwHxBYACBKED3A7zC7IDvQQApwK/AQ0CuwOgC68BowUNAqAFkhXvA+0PEhKMIJwJ7AHIDbwDxBDmBoYvtAPSBsIC7AGwAhrYB/UC7gKcAdABuAI7qgOBAZQB5QzcA5cDygJPgARy1gSOAroGgAOMBRICjBTnhAGyAdAFEgLiF88Fpw6yAxICvhj7AYMCtQENBbkWsgNoqALGAz2CAUawBYQGDQIAANoBhAINAwAAhAKMAcwCCRICqgqzBPUCgQkSA/YCggm5DeoBvwHIAQ0C0ASCAdo08wYSAq0C9we+AfoEEgIAAHD+AhICb/0Cvym+BRICsCq/ApwO3C8NA5sO2y+QGtMDpgFWEgKNPoQe1wfFGBIN9bcBkmaWGfsOuAGNA2nVB9QFuQf4A60B6BcAsgNNzgOtAvwEsQegApUCrhz/C7gIiQkSArBngD37FbVGEgX8FbZGhgWIEHmmAU/SAvMFtAcSAoAKtQzBAooBEgOTFKwLowGDAWeEARICvkTnhAGrC4YDEgO7A1XLAjODFv4CEgKMHPMBuwNVDQPWA8oCnAHMA5QBrgENAgAAkBDMNBIEjxDLNJYMtgGyAqcCpAHJAhIDAACMAZEBxA2lBRIC/AT7AZ4FnQISArICqQjDCKgDEgKSBoIFhAWVAhICAADRApMGEgLSApQG/g/5ARICwiD5INgKkQUSBbcmjBLwGvgUrg+aFL4KihGuD4oXEgK7Q8dRmAJNEgIAAKoD2QESAqEDaJ8CwAESAsIFpwKhA2gSAqIDZ9AVrwoSAqQO+w7sCOYDEgK3DIQGhwbFDBICiAbGDLgMgwYSAgAAmBDKBxIEkUqYG/4Bb1bpBYQFmQQSAtFSoFT2CIweDQLkFp8XmAOeChIC+xmCDaUc0iISAqYc0SK2Aa4FEgIAAL4M2ikNAogMiTyCDsgtDQKaZbU68R/KCw0C7w3OBKIDIg0CAAC8A4kBDQK7A4oBNJ0CDQIAANUD/AENAt4GZ5IH5QMNAgAAmQrSAg0CjTuaLM4D7gsSAoUJ1AKGCdMCDQIAAJIv8w0SApEv9A1q1AINAqguxxCaBHcNAgAAoAWtAQ0CAACWDIYLDQfhDugHvQ7BIgDpAe0CsQdytQXiAckCwgyBBRICmhuyKNcHsAYSAqAJmwXHAZMBDQKhCsYIvAOQAxIDvwGtAcoIqQekAekBEgKfCZwFyQKWAhICvAOQA9wE2AQNA9sE1wT+AooBsBbEAhICAJsB/xDzDA=="}}});
  }

  // Les globales des boucles, lues une fois : dans un contexte vm de Node (les vérifications), chaque lecture d'une
  // globale passe par un intercepteur et coûte cent fois plus cher que celle d'une variable.
  const { Math, Infinity, Uint8Array, Int32Array, Float32Array, Float64Array, Map, Set } = globalThis;

  // ---- Trigonométrie sans Math.sin, Math.cos ni Math.atan2 : mêmes octets dans la page, le travailleur et Node. ----
  const PI = Math.PI, DEUX_PI = 2 * Math.PI, DEMI_PI = Math.PI / 2, RAC3 = Math.sqrt(3), TAN15 = 2 - Math.sqrt(3);
  /** sin(a) par la série de Taylor après réduction à [-π/2, π/2] (écart < 1e-11). */
  function sinus(a) {
    a -= DEUX_PI * Math.round(a / DEUX_PI);
    if (a > DEMI_PI) a = PI - a; else if (a < -DEMI_PI) a = -PI - a;
    const c = a * a;
    return a * (1 - c / 6 * (1 - c / 20 * (1 - c / 42 * (1 - c / 72 * (1 - c / 110 * (1 - c / 156 * (1 - c / 210)))))));
  }
  const cosinus = a => sinus(a + DEMI_PI);
  /** atan2(y, x) : réduction à [0, tan 15°], puis la série de l'arc tangente (écart < 1e-12). */
  function angle(y, x) {
    const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
    if (ax === 0 && ay === 0) return 0;
    let t = ax >= ay ? ay / ax : ax / ay, d = 0;
    if (t > TAN15) { t = (t * RAC3 - 1) / (t + RAC3); d = PI / 6; }
    const c = t * t;
    let s = d + t * (1 - c * (1 / 3 - c * (1 / 5 - c * (1 / 7 - c * (1 / 9 - c * (1 / 11 - c * (1 / 13 - c * (1 / 15 - c / 17))))))));
    if (ay > ax) s = DEMI_PI - s;
    if (x < 0) s = PI - s;
    return y < 0 ? -s : s;
  }
  /** Lacet du moteur (rotation Ry) qui couche l'axe x local d'une pièce sur la direction (ux, uz) du sol. */
  const lacetDe = (ux, uz) => angle(-uz, ux);
  const longueur = (x, z) => Math.sqrt(x * x + z * z);
  const borner = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  /** Hasard rapide et reproductible (mulberry32), le même que celui de la ville en damier. */
  function hasard(graine) {
    let a = graine >>> 0;
    const r = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.entre = (a, b) => a + (b - a) * r();
    r.entier = (a, b) => a + Math.floor(r() * (b - a + 1));
    r.choix = liste => liste[Math.floor(r() * liste.length)];
    return r;
  }
  /** Un nombre de [0, 1) tiré de deux entiers, toujours le même : la variété d'un bâtiment ne dépend que de lui. */
  function hacher(a, b = 0) {
    let t = (Math.imul(a | 0, 0x9E3779B1) ^ Math.imul((b | 0) + 0x7F4A7C15, 0x85EBCA77)) >>> 0;
    t = Math.imul(t ^ (t >>> 15), 0x2C1B3C6D);
    t = Math.imul(t ^ (t >>> 12), 0x297A2D39);
    t ^= t >>> 15;
    return (t >>> 0) / 4294967296;
  }
  const nuance = (r, c, e) => c.map(v => borner(v + r.entre(-e, e), 0, 1));
  const fois = (c, k) => c.map(v => borner(v * k, 0, 1));

  // ---- Polygones : tableaux plats [x0, z0, x1, z1, …], anneau fermé implicitement. ----
  function aire(p) {
    let A = 0;
    const n = p.length;
    for (let i = 0; i < n; i += 2) {
      const j = i + 2 < n ? i + 2 : 0;
      A += p[i] * p[j + 1] - p[j] * p[i + 1];
    }
    return A / 2;
  }
  function dansAnneau(p, x, z) {
    let dedans = false;
    const n = p.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const zi = p[i + 1], zj = p[j + 1];
      if ((zi > z) !== (zj > z) && x < p[i] + (z - zi) * (p[j] - p[i]) / (zj - zi)) dedans = !dedans;
    }
    return dedans;
  }
  function centre(p) {
    let x = 0, z = 0;
    const n = p.length / 2;
    for (let k = 0; k < p.length; k += 2) { x += p[k]; z += p[k + 1]; }
    return [x / n, z / n];
  }
  /** Cut a thin ground box against actual water rings, in its unit coordinates.
   * Some OSM stop/pedestrian areas themselves overlap the port. Their former
   * rectangles became solid paving through boats, despite the water mask. A
   * segment sweep preserves exact banks/holes, without a raster approximation.
   * null means unchanged; [] keeps an empty shape at a fully submerged slot. */
  function decouperDalleEau(m, eaux) {
    const cap=-m.r[1],c=Math.cos(cap),s=Math.sin(cap),sx=m.s[0],sz=m.s[2],cx=m.p[0],cz=m.p[2],eps=1e-10;
    const toWorld=(x,z)=>[cx+x*sx*c-z*sz*s,cz+x*sx*s+z*sz*c],toLocal=(x,z)=>{const dx=x-cx,dz=z-cz;return [(dx*c+dz*s)/sx,(-dx*s+dz*c)/sz];};
    const hx=(Math.abs(c)*sx+Math.abs(s)*sz)/2,hz=(Math.abs(s)*sx+Math.abs(c)*sz)/2;
    const candidates=eaux.filter(e=>{let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;for(let i=0;i<e.points.length;i+=2){x0=Math.min(x0,e.points[i]);x1=Math.max(x1,e.points[i]);z0=Math.min(z0,e.points[i+1]);z1=Math.max(z1,e.points[i+1]);}return x1>cx-hx&&x0<cx+hx&&z1>cz-hz&&z0<cz+hz;});
    if(!candidates.length)return null;
    const wet=(x,z)=>{const p=toWorld(x,z);return candidates.some(e=>dansAnneau(e.points,...p)&&!(e.trous||[]).some(h=>dansAnneau(h,...p)));};
    const edges=[],levels=[-.5,.5];
    const clip=(a,b)=>{let lo=0,hi=1;for(let k=0;k<2;k++){const d=b[k]-a[k];if(Math.abs(d)<eps){if(a[k]<-.5||a[k]>.5)return;continue;}let p=(-.5-a[k])/d,q=(.5-a[k])/d;if(p>q)[p,q]=[q,p];lo=Math.max(lo,p);hi=Math.min(hi,q);if(hi<lo)return;}
      const x0=a[0]+(b[0]-a[0])*lo,z0=a[1]+(b[1]-a[1])*lo,x1=a[0]+(b[0]-a[0])*hi,z1=a[1]+(b[1]-a[1])*hi;levels.push(z0,z1);if(Math.abs(z1-z0)>eps)edges.push({x0,z0,x1,z1,at:z=>x0+(x1-x0)*(z-z0)/(z1-z0)});
    };
    for(const e of candidates)for(const ring of [e.points,...(e.trous||[])])for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2)clip(toLocal(ring[j],ring[j+1]),toLocal(ring[i],ring[i+1]));
    // Overlapping water polygons can reorder segments between their vertices.
    for(let i=0;i<edges.length;i++)for(let j=i+1;j<edges.length;j++){const a=edges[i],b=edges[j],dx=a.x1-a.x0,dz=a.z1-a.z0,ex=b.x1-b.x0,ez=b.z1-b.z0,den=dx*ez-dz*ex;if(Math.abs(den)<eps)continue;const px=b.x0-a.x0,pz=b.z0-a.z0,t=(px*ez-pz*ex)/den,u=(px*dz-pz*dx)/den;if(t>0&&t<1&&u>0&&u<1)levels.push(a.z0+t*dz);}
    levels.sort((a,b)=>a-b);const cuts=levels.filter((v,i)=>i===0||v-levels[i-1]>eps),cells=[];let area=0;
    for(let i=1;i<cuts.length;i++){const z0=cuts[i-1],z1=cuts[i],mid=(z0+z1)/2;if(z1-z0<eps)continue;const bounds=[{at:()=>-.5},{at:()=>.5},...edges.filter(e=>mid>Math.min(e.z0,e.z1)&&mid<Math.max(e.z0,e.z1))];bounds.sort((a,b)=>a.at(mid)-b.at(mid));
      for(let j=1;j<bounds.length;j++){const a=bounds[j-1],b=bounds[j],l=a.at(mid),r=b.at(mid);if(r-l<eps||wet((l+r)/2,mid))continue;const x0=borner(a.at(z0),-.5,.5),x1=borner(b.at(z0),-.5,.5),x2=borner(b.at(z1),-.5,.5),x3=borner(a.at(z1),-.5,.5);area+=((x1-x0)+(x2-x3))*(z1-z0)/2;cells.push([[x0,z0],[x1,z0],[x2,z1],[x3,z1]]);}
    }
    if(area>=1-eps)return null;
    const triangles=[],tri=(a,b,d)=>{const u=b.map((v,i)=>v-a[i]),v=d.map((n,i)=>n-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n);if(l<eps)return;const normal=n.map(v=>v/l);triangles.push([a,b,d,normal,normal,normal]);};
    for(const cell of cells){const top=cell.map(([x,z])=>[x,.5,z]),bottom=cell.map(([x,z])=>[x,-.5,z]);tri(top[0],top[2],top[1]);tri(top[0],top[3],top[2]);tri(bottom[0],bottom[1],bottom[2]);tri(bottom[0],bottom[2],bottom[3]);for(let i=0;i<4;i++){const j=(i+1)%4;tri(top[i],top[j],bottom[j]);tri(top[i],bottom[j],bottom[i]);}}
    return triangles;
  }
  /** Enveloppe convexe (chaîne monotone). */
  function enveloppe(p) {
    const n = p.length / 2, idx = [];
    for (let k = 0; k < n; k++) idx.push(k);
    idx.sort((a, b) => p[2 * a] - p[2 * b] || p[2 * a + 1] - p[2 * b + 1]);
    const cr = (o, a, b) => (p[2 * a] - p[2 * o]) * (p[2 * b + 1] - p[2 * o + 1]) - (p[2 * a + 1] - p[2 * o + 1]) * (p[2 * b] - p[2 * o]);
    const bas = [], haut = [];
    for (const k of idx) { while (bas.length >= 2 && cr(bas[bas.length - 2], bas[bas.length - 1], k) <= 0) bas.pop(); bas.push(k); }
    for (let q = idx.length - 1; q >= 0; q--) {
      const k = idx[q];
      while (haut.length >= 2 && cr(haut[haut.length - 2], haut[haut.length - 1], k) <= 0) haut.pop();
      haut.push(k);
    }
    bas.pop(); haut.pop();
    const h = [];
    for (const k of bas.concat(haut)) h.push(p[2 * k], p[2 * k + 1]);
    return h;
  }
  /** Rectangle d'aire minimale qui contient le polygone : axe u (unitaire) et bornes en coordonnées locales u, v,
   *  avec v = (-uz, ux). Les arêtes de l'enveloppe donnent les orientations candidates. */
  function rectangleMinimal(p) {
    const h = enveloppe(p), n = h.length / 2;
    let m = null;
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      let ux = h[2 * j] - h[2 * i], uz = h[2 * j + 1] - h[2 * i + 1];
      const L = longueur(ux, uz);
      if (L < 1e-9) continue;
      ux /= L; uz /= L;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (let k = 0; k < n; k++) {
        const x = h[2 * k], z = h[2 * k + 1], u = x * ux + z * uz, v = z * ux - x * uz;
        if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
      }
      const A = (u1 - u0) * (v1 - v0);
      if (!m || A < m.A - 1e-9) m = { A, ux, uz, u0, u1, v0, v1 };
    }
    return m || { A: 0, ux: 1, uz: 0, u0: 0, u1: 0, v0: 0, v1: 0 };
  }
  /** La boîte (centre, axe, demi-côtés a ≥ b) du rectangle minimal. */
  function boiteMinimale(p) {
    const r = rectangleMinimal(p);
    let a = (r.u1 - r.u0) / 2, b = (r.v1 - r.v0) / 2, ux = r.ux, uz = r.uz;
    const cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2;
    const x = cu * ux - cv * uz, z = cu * uz + cv * ux;
    if (b > a) { const t = a; a = b; b = t; const vx = -uz; uz = ux; ux = vx; }
    return { x, z, ux, uz, a, b };
  }
  /** Aire, centre de gravité et moments centrés du polygone dans le repère (u, v). */
  function moments(p, ux, uz) {
    let A = 0, Su = 0, Sv = 0, Suu = 0, Svv = 0;
    const n = p.length;
    for (let i = 0; i < n; i += 2) {
      const j = i + 2 < n ? i + 2 : 0;
      const u1 = p[i] * ux + p[i + 1] * uz, v1 = p[i + 1] * ux - p[i] * uz;
      const u2 = p[j] * ux + p[j + 1] * uz, v2 = p[j + 1] * ux - p[j] * uz;
      const c = u1 * v2 - u2 * v1;
      A += c; Su += (u1 + u2) * c; Sv += (v1 + v2) * c;
      Suu += (u1 * u1 + u1 * u2 + u2 * u2) * c; Svv += (v1 * v1 + v1 * v2 + v2 * v2) * c;
    }
    A /= 2;
    if (Math.abs(A) < 1e-9) return null;
    const cu = Su / (6 * A), cv = Sv / (6 * A);
    return { A, cu, cv, Juu: Suu / 12 - A * cu * cu, Jvv: Svv / 12 - A * cv * cv };
  }

  // ---- Découpe d'une emprise en boîtes orientées. ----
  const SEUIL_PLEIN = 0.85;
  function morceau(p) {
    const A = aire(p), r = rectangleMinimal(p);
    return { p, A, r, plein: r.A > 0 ? A / r.A : 1, gaspi: r.A - A, fige: false };
  }
  /** Coupe le polygone par le rayon issu du sommet i dans la direction (dx, dz), jusqu'au premier bord touché. */
  function couperAuSommet(p, i, dx, dz) {
    const n = p.length / 2, x = p[2 * i], z = p[2 * i + 1];
    let tMin = Infinity, kMin = -1;
    for (let k = 0; k < n; k++) {
      const k2 = k + 1 < n ? k + 1 : 0;
      if (k === i || k2 === i) continue;
      const ax = p[2 * k], az = p[2 * k + 1], ex = p[2 * k2] - ax, ez = p[2 * k2 + 1] - az;
      const den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-12) continue;
      const wx = ax - x, wz = az - z, t = (wx * ez - wz * ex) / den, s = (wx * dz - wz * dx) / den;
      if (t > 1e-6 && s >= -1e-9 && s <= 1 + 1e-9 && t < tMin) { tMin = t; kMin = k; }
    }
    if (kMin < 0) return null;
    const qx = x + dx * tMin, qz = z + dz * tMin, A = [], B = [];
    const pousser = (liste, px, pz) => {
      const m = liste.length;
      if (m >= 2 && Math.abs(liste[m - 2] - px) < 1e-4 && Math.abs(liste[m - 1] - pz) < 1e-4) return;
      liste.push(px, pz);
    };
    for (let k = i; ; k = k + 1 < n ? k + 1 : 0) { pousser(A, p[2 * k], p[2 * k + 1]); if (k === kMin) break; }
    pousser(A, qx, qz);
    pousser(B, qx, qz);
    for (let k = kMin + 1 < n ? kMin + 1 : 0; ; k = k + 1 < n ? k + 1 : 0) { pousser(B, p[2 * k], p[2 * k + 1]); if (k === i) break; }
    const nettoyer = q => {
      if (q.length >= 4 && Math.abs(q[0] - q[q.length - 2]) < 1e-4 && Math.abs(q[1] - q[q.length - 1]) < 1e-4) q.length -= 2;
      return q.length >= 6 && aire(q) > 0.05 ? q : null;
    };
    const a = nettoyer(A), b = nettoyer(B);
    return a && b ? [a, b] : null;
  }
  /** La coupe par un sommet rentrant qui laisse le moins de vide dans les deux rectangles minimaux. */
  function meilleureCoupe(p) {
    const n = p.length / 2;
    let meilleure = null;
    for (let i = 0; i < n; i++) {
      const h = (i + n - 1) % n, j = (i + 1) % n;
      const ex = p[2 * i] - p[2 * h], ez = p[2 * i + 1] - p[2 * h + 1], fx = p[2 * j] - p[2 * i], fz = p[2 * j + 1] - p[2 * i + 1];
      if (ex * fz - ez * fx >= -1e-9) continue;                  // sommet saillant (l'anneau tourne dans le sens positif)
      const le = longueur(ex, ez), lf = longueur(fx, fz);
      if (le < 1e-6 || lf < 1e-6) continue;
      for (const [dx, dz] of [[ex / le, ez / le], [-fx / lf, -fz / lf]]) {
        const parts = couperAuSommet(p, i, dx, dz);
        if (!parts) continue;
        const a = morceau(parts[0]), b = morceau(parts[1]);
        const gaspi = a.gaspi + b.gaspi;
        if (!meilleure || gaspi < meilleure.gaspi - 1e-9) meilleure = { gaspi, a, b };
      }
    }
    return meilleure;
  }
  /** Morceaux d'un polygone simple : on coupe tant qu'un morceau remplit moins de 85 % de son rectangle minimal. */
  function decomposer(p, maxBoites) {
    const pieces = [morceau(p)];
    while (pieces.length < maxBoites) {
      let k = -1;
      for (let q = 0; q < pieces.length; q++) {
        const m = pieces[q];
        if (!m.fige && m.plein < SEUIL_PLEIN && (k < 0 || m.gaspi > pieces[k].gaspi)) k = q;
      }
      if (k < 0) break;
      const c = meilleureCoupe(pieces[k].p);
      if (!c || c.gaspi > pieces[k].gaspi * 0.85) { pieces[k].fige = true; continue; }
      pieces.splice(k, 1, c.a, c.b);
    }
    return pieces;
  }
  /** Boîte d'un morceau : rectangle de mêmes aire, centre et moments que le polygone, dans l'axe du rectangle minimal
   *  et jamais plus grand que lui (il déborde aussi peu qu'il laisse de vide). Demi-côtés a ≥ b, axe u le long de a.
   *  Un morceau presque plein garde son rectangle minimal, exact. */
  function boiteDe(m) {
    if (m.plein > 0.97) return boiteMinimale(m.p);
    const r = m.r, M = moments(m.p, r.ux, r.uz);
    if (!M || M.A <= 0) return null;
    let a = Math.min((r.u1 - r.u0) / 2, Math.sqrt(Math.max(0, 3 * M.Juu / M.A)));
    let b = Math.min((r.v1 - r.v0) / 2, Math.sqrt(Math.max(0, 3 * M.Jvv / M.A)));
    let ux = r.ux, uz = r.uz;
    const x = M.cu * ux - M.cv * uz, z = M.cu * uz + M.cv * ux;
    if (b > a) { const t = a; a = b; b = t; const vx = -uz; uz = ux; ux = vx; }
    return { x, z, ux, uz, a, b };
  }
  /** Découpe en trame pour une emprise à cour : grille dans l'axe du rectangle minimal, puis les plus grands
   *  rectangles pleins, un à un, jusqu'à couvrir 92 % de l'emprise ou six boîtes. */
  function decomposerTrame(p, trous, maxBoites = 6) {
    const r = rectangleMinimal(p), ux = r.ux, uz = r.uz;
    const s = Math.max(0.5, Math.max(r.u1 - r.u0, r.v1 - r.v0) / 160);
    const nu = Math.max(1, Math.ceil((r.u1 - r.u0) / s)), nv = Math.max(1, Math.ceil((r.v1 - r.v0) / s));
    const g = new Uint8Array(nu * nv);
    const anneaux = [p, ...trous].map(q => {
      const l = [];
      for (let k = 0; k < q.length; k += 2) l.push(q[k] * ux + q[k + 1] * uz, q[k + 1] * ux - q[k] * uz);
      return l;
    });
    let plein = 0;
    for (let j = 0; j < nv; j++) {
      const v = r.v0 + (j + 0.5) * s;
      for (let i = 0; i < nu; i++) {
        const u = r.u0 + (i + 0.5) * s;
        let dedans = dansAnneau(anneaux[0], u, v);
        for (let t = 1; dedans && t < anneaux.length; t++) if (dansAnneau(anneaux[t], u, v)) dedans = false;
        if (dedans) { g[i + j * nu] = 1; plein++; }
      }
    }
    const boites = [], hauteurs = new Int32Array(nu), pile = new Int32Array(nu + 1);
    let couvert = 0;
    while (boites.length < maxBoites && couvert < 0.92 * plein) {
      hauteurs.fill(0);
      let best = 0, bi0 = 0, bi1 = 0, bj0 = 0, bj1 = 0;
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) hauteurs[i] = g[i + j * nu] ? hauteurs[i] + 1 : 0;
        let sommet = 0;
        for (let i = 0; i <= nu; i++) {
          const hh = i < nu ? hauteurs[i] : 0;
          while (sommet > 0 && hauteurs[pile[sommet - 1]] >= hh) {
            const hk = hauteurs[pile[--sommet]], gauche = sommet > 0 ? pile[sommet - 1] + 1 : 0, A = hk * (i - gauche);
            if (A > best) { best = A; bi0 = gauche; bi1 = i - 1; bj1 = j; bj0 = j - hk + 1; }
          }
          pile[sommet++] = i;
        }
      }
      if (best < Math.max(4, 0.04 * plein)) break;
      for (let j = bj0; j <= bj1; j++) for (let i = bi0; i <= bi1; i++) g[i + j * nu] = 0;
      couvert += best;
      const cu = r.u0 + (bi0 + bi1 + 1) * s / 2, cv = r.v0 + (bj0 + bj1 + 1) * s / 2;
      let a = (bi1 - bi0 + 1) * s / 2, b = (bj1 - bj0 + 1) * s / 2, ax = ux, az = uz;
      if (b > a) { const t = a; a = b; b = t; ax = -uz; az = ux; }
      boites.push({ x: cu * ux - cv * uz, z: cu * uz + cv * ux, ux: ax, uz: az, a, b });
    }
    return boites;
  }

  // ---- Distances entre un segment et une boîte orientée, pour retailler les bâtiments le long des voies. ----
  function distPointRect(u, v, a, b) {
    const eu = (u < 0 ? -u : u) - a, ev = (v < 0 ? -v : v) - b;
    const x = eu > 0 ? eu : 0, y = ev > 0 ? ev : 0;
    return Math.sqrt(x * x + y * y);
  }
  function distPointSeg(x, z, ax, az, bx, bz) {
    const ex = bx - ax, ez = bz - az, L = ex * ex + ez * ez;
    let t = L > 0 ? ((x - ax) * ex + (z - az) * ez) / L : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = ax + ex * t - x, dz = az + ez * t - z;
    return Math.sqrt(dx * dx + dz * dz);
  }
  /** Distance d'un segment (repère local de la boîte) au rectangle [-a, a] × [-b, b] ; 0 s'ils se coupent. */
  function distSegRect(pu, pv, qu, qv, a, b) {
    let t0 = 0, t1 = 1;
    const du = qu - pu, dv = qv - pv;
    const borne = (pp, q) => {
      if (pp === 0) return q >= 0;
      const t = q / pp;
      if (pp < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
      return true;
    };
    if (borne(-du, pu + a) && borne(du, a - pu) && borne(-dv, pv + b) && borne(dv, b - pv)) return 0;
    let d = Math.min(distPointRect(pu, pv, a, b), distPointRect(qu, qv, a, b));
    for (const [cu, cv] of [[-a, -b], [a, -b], [a, b], [-a, b]]) {
      const e = distPointSeg(cu, cv, pu, pv, qu, qv);
      if (e < d) d = e;
    }
    return d;
  }
  function distSegBoite(pu, pv, qu, qv, u0, u1, v0, v1) {
    const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
    return distSegRect(pu - cu, pv - cv, qu - cu, qv - cv, (u1 - u0) / 2, (v1 - v0) / 2);
  }
  /** Ce qui reste du rectangle local [u0, u1] × [v0, v1] hors de la capsule (segment, rayon R) : d'un côté, de l'autre
   *  ou des deux, coupé en travers de u ou de v ; on garde la découpe qui laisse le plus d'aire. Parts plus minces que
   *  ep écartées. Rend une liste de rectangles [u0, u1, v0, v1]. */
  function retailler(pu, pv, qu, qv, u0, u1, v0, v1, R, ep) {
    let meilleur = [], aireMax = -1;
    for (let axe = 0; axe < 2; axe++) {
      const a0 = axe ? v0 : u0, a1 = axe ? v1 : u1, travers = axe ? u1 - u0 : v1 - v0;
      const dist = (s0, s1) => (axe ? distSegBoite(pu, pv, qu, qv, u0, u1, s0, s1) : distSegBoite(pu, pv, qu, qv, s0, s1, v0, v1));
      let bas = a0, haut = a1;
      if (dist(a0, a0) >= R) {
        let lo = a0, hi = a1;
        for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (dist(a0, m) >= R) lo = m; else hi = m; }
        bas = lo;
      }
      if (dist(a1, a1) >= R) {
        let lo = a0, hi = a1;
        for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (dist(m, a1) >= R) hi = m; else lo = m; }
        haut = hi;
      }
      const parts = [];
      if (bas - a0 >= ep) parts.push([a0, bas]);
      if (a1 - haut >= ep && haut > bas) parts.push([haut, a1]);
      let A = 0;
      for (const [s, t] of parts) A += (t - s) * travers;
      if (A > aireMax) { aireMax = A; meilleur = parts.map(([s, t]) => (axe ? [u0, u1, s, t] : [s, t, v0, v1])); }
    }
    return meilleur;
  }

  // ---- Trames d'un mètre : cases centrées sur les entiers, de -L à L sur chaque axe. ----
  function trame(demiCote) { const L = Math.ceil(demiCote), n = 2 * L + 1; return { L, n, N: n * n }; }
  const caseDe = (T, x, z) => {
    const i = Math.floor(x + T.L + 0.5), j = Math.floor(z + T.L + 0.5);
    return i < 0 || j < 0 || i >= T.n || j >= T.n ? -1 : i + j * T.n;
  };
  /** Met v dans les cases dont le centre est dans les anneaux (règle pair-impair : les trous restent hors). */
  function remplirAnneaux(T, g, anneaux, v) {
    let zmin = Infinity, zmax = -Infinity;
    for (const p of anneaux) for (let k = 1; k < p.length; k += 2) { if (p[k] < zmin) zmin = p[k]; if (p[k] > zmax) zmax = p[k]; }
    const n = T.n, L = T.L, j0 = Math.max(0, Math.ceil(zmin + L)), j1 = Math.min(n - 1, Math.floor(zmax + L));
    const xs = [];
    for (let j = j0; j <= j1; j++) {
      const z = j - L;
      xs.length = 0;
      for (const p of anneaux) {
        const m = p.length;
        for (let i = 0, k = m - 2; i < m; k = i, i += 2) {
          const za = p[k + 1], zb = p[i + 1];
          if ((za > z) !== (zb > z)) xs.push(p[k] + (z - za) * (p[i] - p[k]) / (zb - za));
        }
      }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil(xs[q] + L)), i1 = Math.min(n - 1, Math.floor(xs[q + 1] + L));
        if (i1 >= i0) g.fill(v, i0 + j * n, i1 + 1 + j * n);
      }
    }
  }
  /** Met v dans les cases dont le centre est dans la boîte orientée (centre x, z ; axe ux, uz ; demi-côtés a, b). */
  function remplirBoite(T, g, x, z, ux, uz, a, b, v) {
    const n = T.n, L = T.L, ax = ux < 0 ? -ux : ux, az = uz < 0 ? -uz : uz;
    const ez = az * a + ax * b, ex = ax * a + az * b;
    const j0 = Math.max(0, Math.ceil(z - ez + L)), j1 = Math.min(n - 1, Math.floor(z + ez + L));
    for (let j = j0; j <= j1; j++) {
      const dz = j - L - z;
      let lo = -ex, hi = ex;
      if (ax > 1e-12) {
        const t0 = (-a - dz * uz) / ux, t1 = (a - dz * uz) / ux;
        lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
      } else if (Math.abs(dz * uz) > a) continue;
      if (az > 1e-12) {
        const t0 = (dz * ux - b) / uz, t1 = (dz * ux + b) / uz;
        lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
      } else if (Math.abs(dz * ux) > b) continue;
      if (lo > hi) continue;
      const i0 = Math.max(0, Math.ceil(x + lo + L)), i1 = Math.min(n - 1, Math.floor(x + hi + L));
      if (i1 >= i0) g.fill(v, i0 + j * n, i1 + 1 + j * n);
    }
  }
  function remplirDisque(T, g, x, z, rayon, v) {
    const n = T.n, L = T.L, r2 = rayon * rayon;
    const j0 = Math.max(0, Math.ceil(z - rayon + L)), j1 = Math.min(n - 1, Math.floor(z + rayon + L));
    for (let j = j0; j <= j1; j++) {
      const dz = j - L - z, e = Math.sqrt(Math.max(0, r2 - dz * dz));
      const i0 = Math.max(0, Math.ceil(x - e + L)), i1 = Math.min(n - 1, Math.floor(x + e + L));
      if (i1 >= i0) g.fill(v, i0 + j * n, i1 + 1 + j * n);
    }
  }
  /** Distance euclidienne au carré (en cases) à la case source la plus proche (Felzenszwalb et Huttenlocher). */
  function distance2(sources, n) {
    const INF = 1e20, f = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) f[k] = sources[k] ? 0 : INF;
    const g = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), zz = new Float64Array(n + 1);
    const ligne = () => {
      let k = 0;
      v[0] = 0; zz[0] = -INF; zz[1] = INF;
      for (let q = 1; q < n; q++) {
        let s;
        for (;;) {
          const p = v[k];
          s = ((g[q] + q * q) - (g[p] + p * p)) / (2 * q - 2 * p);
          if (s <= zz[k] && k > 0) k--; else break;
        }
        if (s <= zz[k]) { v[k] = q; zz[k] = -INF; zz[k + 1] = INF; continue; }
        k++; v[k] = q; zz[k] = s; zz[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < n; q++) { while (zz[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + g[p]; }
    };
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) g[j] = f[i + j * n];
      ligne();
      for (let j = 0; j < n; j++) f[i + j * n] = d[j];
    }
    for (let j = 0; j < n; j++) {
      const o = j * n;
      for (let i = 0; i < n; i++) g[i] = f[o + i];
      ligne();
      for (let i = 0; i < n; i++) f[o + i] = d[i];
    }
    return f;
  }
  /** La plus grande pièce 4-connexe d'un masque (nx × nz) : rend le masque de cette pièce et sa taille. */
  function plusGrandePiece(masque, nx, nz) {
    const etiquette = new Int32Array(nx * nz), file = new Int32Array(nx * nz);
    let meilleure = 0, taille = 0, num = 0;
    for (let s = 0; s < nx * nz; s++) {
      if (!masque[s] || etiquette[s]) continue;
      num++;
      let tete = 0, queue = 0;
      file[queue++] = s; etiquette[s] = num;
      while (tete < queue) {
        const c = file[tete++], i = c % nx, j = (c / nx) | 0;
        if (i > 0 && masque[c - 1] && !etiquette[c - 1]) { etiquette[c - 1] = num; file[queue++] = c - 1; }
        if (i < nx - 1 && masque[c + 1] && !etiquette[c + 1]) { etiquette[c + 1] = num; file[queue++] = c + 1; }
        if (j > 0 && masque[c - nx] && !etiquette[c - nx]) { etiquette[c - nx] = num; file[queue++] = c - nx; }
        if (j < nz - 1 && masque[c + nx] && !etiquette[c + nx]) { etiquette[c + nx] = num; file[queue++] = c + nx; }
      }
      if (queue > taille) { taille = queue; meilleure = num; }
    }
    const sortie = new Uint8Array(nx * nz);
    for (let s = 0; s < nx * nz; s++) if (etiquette[s] === meilleure && meilleure) sortie[s] = 1;
    return { masque: sortie, taille };
  }
  /** Le masque inverse (0 ↔ 1). */
  function inverse(m) { const s = new Uint8Array(m.length); for (let k = 0; k < m.length; k++) s[k] = m[k] ^ 1; return s; }
  /** 1 là où la valeur atteint le seuil. */
  function seuil(d, s) { const o = new Uint8Array(d.length); for (let k = 0; k < d.length; k++) o[k] = d[k] >= s ? 1 : 0; return o; }
  /** Rectangles qui couvrent les cases à 1 d'un masque (lignes en tronçons de `bloc` cases, fusionnés d'une ligne à l'autre). */
  function rectangles(masque, n, i0, i1, j0, j1, bloc = 40) {
    const sortie = [], ouverts = new Map();
    for (let j = j0; j <= j1 + 1; j++) {
      const ici = new Map();
      if (j <= j1) {
        for (let i = i0; i <= i1;) {
          if (!masque[i + j * n]) { i++; continue; }
          let k = i;
          while (k + 1 <= i1 && masque[k + 1 + j * n] && Math.floor((k + 1 - i0) / bloc) === Math.floor((i - i0) / bloc)) k++;
          ici.set(i * 65536 + k, true);
          i = k + 1;
        }
      }
      for (const [cle, r] of ouverts) {
        if (ici.has(cle)) { r.j1 = j; ici.set(cle, r); } else sortie.push(r);
      }
      ouverts.clear();
      for (const [cle, r] of ici) ouverts.set(cle, r === true ? { i0: Math.floor(cle / 65536), i1: cle % 65536, j0: j, j1: j } : r);
    }
    return sortie;
  }

  const MAT = Object.freeze({ METAL: 0, BETON: 3, MAT: 7, HERBE: 8, ROCHE: 9, ECORCE: 10, FEUILLAGE: 11, EAU: 12,
    FACADE: 13, ASPHALTE: 14, PAVE: 15, LAQUE: 17, TISSU: 18 });
  const RAYON_RUELLE = 4.5;       // les voies sont dégagées à 4,5 m de leur axe : 9 m de façade à façade
  const OUVERTURE = 4;            // rayon de l'ouverture (m) : rien de praticable de moins de 7 à 8 m de large
  const MARGE_DECOR = 150;        // le décor déborde du carré de jeu (dans la limite des données)
  const GONFLE = 0.15;            // les boîtes débordent un peu de l'emprise : pas de fente entre deux maisons
  const PENTE = 0.2967;           // 17° : tuiles canal
  const SIN_P = sinus(PENTE), COS_P = cosinus(PENTE), TAN_P = SIN_P / COS_P;
  const NIVEAU_EAU = -1.25;
  const Y_QUAI = 0.03, Y_PLACE = 0.05, Y_VOIE = 0.07;   // étages du sol : terre à 0, quais, places et parcs, voies

  // Voies dessinées : largeur maximale et minimale de la bande (m), matière.
  const VOIES = {
    'voie-express': [13, 7, 'asphalte'], primaire: [12, 7, 'asphalte'], secondaire: [11, 6, 'asphalte'],
    tertiaire: [8.5, 5, 'asphalte'], rue: [7, 4, 'asphalte'], 'voie-bus': [7, 4, 'asphalte'], desserte: [5, 3.2, 'asphalte'],
    piste: [4, 3, 'asphalte'], pietonne: [9, 3, 'pierre'], escalier: [4.5, 2.6, 'marches'], sentier: [2.6, 1.6, 'gravier'],
  };
  const sorteVoie = r => (r.classe === 'chemin' ? (r.sousClasse === 'pietonne' || r.sousClasse === 'escalier' || r.sousClasse === 'sentier' ? r.sousClasse : null)
    : r.classe === 'desserte' && (r.sousClasse === 'parking' || r.sousClasse === 'acces') ? null : VOIES[r.classe] ? r.classe : null);
  /** Voies dégagées à 9 m : les rues, et les ruelles, venelles et escaliers qui ont un nom. */
  const aDegager = r => {
    if (r.pont || r.niveau > 0) return false;
    if (['voie-express', 'primaire', 'secondaire', 'tertiaire', 'rue', 'voie-bus'].includes(r.classe)) return true;
    if (!r.nom) return false;
    return (r.classe === 'chemin' && (r.sousClasse === 'pietonne' || r.sousClasse === 'escalier'))
      || (r.classe === 'desserte' && (r.sousClasse === '' || r.sousClasse === 'ruelle'));
  };

  // Palettes de Marseille : enduits crème, ocre, rose pâle, sable ; pierre de taille ; tuiles canal ; zinc.
  const ENDUITS = [[0.91, 0.85, 0.71], [0.88, 0.72, 0.48], [0.91, 0.76, 0.66], [0.85, 0.77, 0.60], [0.93, 0.83, 0.60],
    [0.90, 0.88, 0.82], [0.89, 0.66, 0.53], [0.86, 0.80, 0.66], [0.80, 0.62, 0.45], [0.92, 0.80, 0.70]];
  const ENDUITS_PANIER = [[0.90, 0.70, 0.45], [0.88, 0.62, 0.48], [0.93, 0.80, 0.58], [0.85, 0.55, 0.40], [0.92, 0.84, 0.70],
    [0.80, 0.66, 0.52], [0.90, 0.74, 0.62], [0.78, 0.70, 0.56]];
  const PIERRE = [[0.87, 0.83, 0.73], [0.84, 0.80, 0.70], [0.89, 0.86, 0.78]];
  const PIERRE_ROSE = [0.91, 0.78, 0.68], PIERRE_BLONDE = [0.90, 0.83, 0.68], PIERRE_FORT = [0.85, 0.74, 0.62];
  // Tuiles canal : du rouge neuf à l'ocre et au brun des vieux toits.
  const TUILES = [[0.72, 0.37, 0.23], [0.77, 0.43, 0.27], [0.66, 0.34, 0.22], [0.80, 0.49, 0.31], [0.70, 0.46, 0.34],
    [0.82, 0.56, 0.36], [0.60, 0.36, 0.26], [0.78, 0.52, 0.40], [0.74, 0.40, 0.28], [0.68, 0.42, 0.27]];
  const ZINC = [0.46, 0.49, 0.53], ARDOISE = [0.30, 0.32, 0.36], VERRE = [0.34, 0.45, 0.52];
  const TERRASSES = [[0.55, 0.54, 0.52], [0.72, 0.70, 0.66], [0.62, 0.60, 0.56], [0.70, 0.50, 0.40], [0.48, 0.48, 0.48]];
  const VOITURES = [[0.75, 0.75, 0.76], [0.12, 0.13, 0.15], [0.55, 0.08, 0.08], [0.16, 0.25, 0.45], [0.85, 0.85, 0.83],
    [0.35, 0.37, 0.38], [0.62, 0.55, 0.40], [0.20, 0.35, 0.25]];
  const AUVENTS = [[0.80, 0.22, 0.18], [0.18, 0.42, 0.66], [0.92, 0.70, 0.20], [0.24, 0.55, 0.30], [0.86, 0.86, 0.82], [0.55, 0.30, 0.55]];
  const COQUES = [[0.95, 0.95, 0.93], [0.93, 0.93, 0.90], [0.14, 0.22, 0.40], [0.72, 0.16, 0.14], [0.90, 0.88, 0.80], [0.20, 0.45, 0.62], [0.55, 0.38, 0.22]];
  const BANDES_BARQUE = [[0.16, 0.36, 0.62], [0.72, 0.18, 0.14], [0.20, 0.50, 0.32], [0.92, 0.70, 0.18]];
  const VERTS = [[0.30, 0.45, 0.20], [0.34, 0.50, 0.22], [0.27, 0.42, 0.22], [0.38, 0.52, 0.24]];


  function landmarks() {
    return {
      place: [62, 60],
      // Repères bâtis : le point d'un repère du plan (ou, faute de repère nommé, un point de son emprise) désigne le
      // bâtiment ; le modèle l'habille. rayon : les bâtiments voisins suivent le même style (parties d'un ensemble).
      // La mer ouverte au-delà de la zone du lointain (x0, z0, x1, z1) : à l'ouest, et au nord-ouest les bassins du port.
      merLoin: [[-9000, -9000, -1250, 9000], [-9000, -9000, -740, -1250]],
      monuments: [
        { repere: 'Hôtel de ville', sorte: 'mairie', modele: 'hotel-de-ville', rayon: 30, face: [-289, 20] },
        { repere: 'Église Saint-Ferréol', modele: 'eglise', clocher: 0.9 },
        // Le palais de la Bourse n'a pas de repère nommé dans les tuiles : un point de son emprise (127..197 × -33..45).
        { point: [160, 2], nom: 'Palais de la Bourse', modele: 'palais', face: [150, 60] },
        { repere: 'Opéra de Marseille', modele: 'palais', face: [195, 285], scene: true },
        { repere: 'Chapelle de la Vieille Charité', modele: 'charite', rayon: 64 },
        { repere: 'Clocher des Accoules', modele: 'clocher' },
        { repere: 'Halle Puget', modele: 'halle' },
      ],
    };
  }
  const geometry = Object.freeze({ sinus, cosinus, angle, lacetDe, longueur, borner, fois, hasard, aire, dansAnneau,
    rectangleMinimal, decomposer, boiteDe, decomposerTrame, distSegRect, retailler, distance2, decouperDalleEau });
  const maintenant = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());


  /** Le socle fonctionne seul, en mètres, sans DOM ni moteur de rendu.
   * reserve et block ajoutent des emprises d'hôte avant le calcul des dégagements.
   * sites place les espaces publics sur le sol libre ; decorate et street insèrent
   * le décor local. clipWater reçoit les formes de rive pour un rendu triangulé.
   * Les objets du mobilier sont rendus à part, sans règle de simulation. */
  function compose(P = load(), options = {}) {
    if (P?.cle !== 'marseille' || typeof P.carre !== 'function') throw new TypeError('Plan décodé attendu');
    const nom = P.cle, AM = landmarks();
    const ms = {}, t00 = maintenant();
    let t0 = t00;
    const chrono = cle => { const t = maintenant(); ms[cle] = Math.round((t - t0) * 10) / 10; t0 = t; };
    const ilots = options.ilots === undefined ? 9 : options.ilots;
    if (!Number.isInteger(ilots) || ilots < 7 || ilots > 21 || ilots % 2 === 0) throw new Error('ilots : un entier impair de 7 à 21');
    const carre = P.carre(ilots), demi = carre.cote / 2;
    const etendue = { x0: carre.x0, z0: carre.z0, x1: carre.x1, z1: carre.z1 };
    const LIMITE = P.etendue.x1;
    const D = Math.min(LIMITE, demi + MARGE_DECOR);       // le décor s'étend jusque-là
    const DETAIL = demi + 30;                              // tout le détail jusque-là
    const dedans = (x, z, m = 0) => x >= etendue.x0 - m && x <= etendue.x1 + m && z >= etendue.z0 - m && z <= etendue.z1 + m;
    const enDetail = (x, z) => x >= -DETAIL && x <= DETAIL && z >= -DETAIL && z <= DETAIL;
    const enDecor = (x, z) => x >= -D && x <= D && z >= -D && z <= D;
    const r = hasard(0x5EED0 + ilots * 7919);              // décor
    const rc = hasard(0xCA55E + ilots * 104729);           // mobiles : tirage à part

    // ---- 1. Terre et eau. Les petits bassins (moins de 400 m²) sont des vasques posées sur la terre. ----
    const TD = trame(D + 3), terre = new Uint8Array(TD.N).fill(1);
    const eaux = [], fontaines = [];
    for (const e of P.eau) {
      if (e.sorte === 'piscine') continue;
      if (e.sorte === 'bassin' && Math.abs(aire(e.points)) < 400) { fontaines.push(boiteMinimale(e.points)); continue; }
      eaux.push(e);
    }
    for (const e of eaux) remplirAnneaux(TD, terre, [e.points, ...e.trous], 0);
    const surTerre = (x, z) => { const k = caseDe(TD, x, z); return k < 0 ? true : terre[k] === 1; };
    const surEau = (x, z) => { const k = caseDe(TD, x, z); return k >= 0 && terre[k] === 0; };

    // ---- 2. Bâtiments : emprises découpées en boîtes orientées. ----
    const axes = [];          // segments des grands axes (pour la hauteur des immeubles et la pierre de taille)
    const GRANDS = /^(La Canebière|Rue de la République|Quai du Port|Quai de Rive-Neuve|Quai des Belges|Rue de Rome|Rue Paradis|Rue Saint-Ferréol|Cours Belsunce|Boulevard d'Athènes|Rue Colbert|Cours Saint-Louis|Rue Henri Barbusse|Rue de la Canebière)$/;
    for (const rue of P.rues) {
      const pierre = GRANDS.test(rue.nom);
      if (!pierre && !['primaire', 'secondaire', 'voie-express'].includes(rue.classe)) continue;
      const p = rue.points;
      for (let k = 2; k < p.length; k += 2) axes.push([p[k - 2], p[k - 1], p[k], p[k + 1], pierre]);
    }
    const grilleAxes = new Map();
    const CA = 40;
    axes.forEach((s, q) => {
      const i0 = Math.floor((Math.min(s[0], s[2]) - 25) / CA), i1 = Math.floor((Math.max(s[0], s[2]) + 25) / CA);
      const j0 = Math.floor((Math.min(s[1], s[3]) - 25) / CA), j1 = Math.floor((Math.max(s[1], s[3]) + 25) / CA);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = i * 4096 + j; if (!grilleAxes.has(c)) grilleAxes.set(c, []); grilleAxes.get(c).push(q); }
    });
    const pres = (x, z) => {
      const l = grilleAxes.get(Math.floor(x / CA) * 4096 + Math.floor(z / CA));
      let d = Infinity, pierre = false;
      if (l) for (const q of l) { const s = axes[q], e = distPointSeg(x, z, s[0], s[1], s[2], s[3]); if (e < d) { d = e; pierre = s[4]; } }
      return [d, pierre];
    };
    const panier = P.reperes.find(q => q.nom === 'Le Panier') || { x: -437, z: -351 };
    /** Le Panier : la butte au nord du Vieux-Port, maisons basses aux enduits vifs, ruelles pavées. */
    const auPanierEn = (x, z) => longueur(x - panier.x, z - panier.z) < 300 && z < -60 && x < -170;
    const repOmbriere = P.reperes.find(q => /^Ombrière/.test(q.nom));

    // Gabarit des îlots : un bruit lent (trame de 64 m), pour que les voisins montent à peu près au même étage.
    const gabarit = (x, z) => {
      const i = Math.floor(x / 64), j = Math.floor(z / 64), fx = x / 64 - i, fz = z / 64 - j;
      const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
      const c00 = hacher(i, j * 7 + 3), c10 = hacher(i + 1, j * 7 + 3), c01 = hacher(i, j * 7 + 10), c11 = hacher(i + 1, j * 7 + 10);
      return c00 + (c10 - c00) * sx + (c01 - c00) * sz + (c00 - c10 - c01 + c11) * sx * sz;
    };
    // Repères bâtis : l'hôte de chaque repère est le plus grand bâtiment qui contient son point.
    const monuments = [];
    for (const m of AM.monuments || []) {
      const q = m.point ? { x: m.point[0], z: m.point[1] } : P.reperes.find(d => d.nom === m.repere && (!m.sorte || d.sorte === m.sorte));
      if (q && enDecor(q.x, q.z)) monuments.push({ ...m, x: q.x, z: q.z, hote: -1, aire: 0 });
    }
    for (const d of P.reperes) {
      if (d.sorte !== 'culte' || !/^(Église|Notre-Dame|Basilique|Chapelle)/.test(d.nom) || !enDecor(d.x, d.z)) continue;
      if (!monuments.some(m => m.repere === d.nom)) monuments.push({ repere: d.nom, modele: 'eglise', x: d.x, z: d.z, hote: -1, aire: 0 });
    }
    const STYLES = {
      'hotel-de-ville': { couleur: PIERRE_ROSE, toit: 'tuiles', hauteur: 17, mat: MAT.FACADE + 0.1 },
      eglise: { couleur: PIERRE_BLONDE, toit: 'tuiles', hauteur: 16, mat: MAT.PAVE, plein: true },
      clocher: { couleur: PIERRE_BLONDE, toit: 'terrasse', hauteur: 27, mat: MAT.PAVE, plein: true },
      halle: { couleur: [0.92, 0.89, 0.82], toit: 'tuiles', hauteur: 7, mat: MAT.PAVE, plein: true },
      palais: { couleur: [0.88, 0.84, 0.75], toit: 'terrasse', hauteur: 22, mat: MAT.FACADE + 0.02 },
      charite: { couleur: PIERRE_ROSE, toit: 'tuiles', hauteur: 12, mat: MAT.FACADE - 0.3 },
    };
    const bats = [], boites = [];
    let ombriere = null;
    // Les boucles lourdes vivent dans de petites fonctions : V8 n'optimise pas une fonction aussi longue que creerVille.
    (() => {
      const NB = P.batiments.length, bb = new Float32Array(NB * 4), aires = new Float32Array(NB);
      for (let k = 0; k < NB; k++) {
        const p = P.batiments[k].points;
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let q = 0; q < p.length; q += 2) {
          if (p[q] < x0) x0 = p[q]; if (p[q] > x1) x1 = p[q]; if (p[q + 1] < z0) z0 = p[q + 1]; if (p[q + 1] > z1) z1 = p[q + 1];
        }
        bb[4 * k] = x0; bb[4 * k + 1] = z0; bb[4 * k + 2] = x1; bb[4 * k + 3] = z1;
        aires[k] = aire(p);
        for (const m of monuments) {
          if (m.x >= x0 && m.x <= x1 && m.z >= z0 && m.z <= z1 && aires[k] > m.aire && dansAnneau(p, m.x, m.z)) { m.aire = aires[k]; m.hote = k; }
        }
      }
      const hotes = new Map();
      monuments.forEach((m, q) => { if (m.hote >= 0 && !hotes.has(m.hote)) hotes.set(m.hote, q); });
      /** Le repère dont ce bâtiment suit le style : son hôte, une partie logée dans un hôte plein, ou un voisin. */
      const reperDe = (k, cx, cz) => {
        if (hotes.has(k)) return hotes.get(k);
        for (let q = 0; q < monuments.length; q++) {
          const m = monuments[q];
          if (m.hote < 0) continue;
          if (m.rayon && longueur(cx - m.x, cz - m.z) <= m.rayon) return q;
          const h4 = 4 * m.hote;
          if (cx >= bb[h4] && cx <= bb[h4 + 2] && cz >= bb[h4 + 1] && cz <= bb[h4 + 3] && dansAnneau(P.batiments[m.hote].points, cx, cz)) return q;
        }
        return -1;
      };
      for (let k = 0; k < NB; k++) {
        const b = P.batiments[k], p = b.points, x0 = bb[4 * k], z0 = bb[4 * k + 1], x1 = bb[4 * k + 2], z1 = bb[4 * k + 3];
        if (x1 < -D || x0 > D || z1 < -D || z0 > D) continue;
        const A = aires[k];
        if (A < 3) continue;
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        if (repOmbriere && !ombriere && dansAnneau(p, repOmbriere.x, repOmbriere.z)) { ombriere = boiteMinimale(p); continue; }
        const im = reperDe(k, cx, cz), mon = im >= 0 ? monuments[im] : null, style = mon ? STYLES[mon.modele] : null;
        const hote = mon !== null && mon.hote === k;
        // L'emprise d'un bâtiment décrit par ses parties ne s'élève pas, sauf si elle porte un modèle plein (une église) ;
        // les parties logées dans un hôte plein lui laissent la place.
        if (b.contour && !(hote && style.plein)) continue;
        if (mon && style.plein && !hote) continue;
        const detail = enDetail(cx, cz);
        let liste;
        if (b.trous.length && A > 60) liste = decomposerTrame(p, b.trous, detail ? 6 : 3);
        else if (!detail || A < 40) { const m = morceau(p); const bx = m.plein > 0.97 ? boiteMinimale(p) : boiteDe(m); liste = bx ? [bx] : []; }
        else liste = decomposer(p, A > 1500 ? 6 : 4).map(boiteDe).filter(Boolean);
        const [dAxe, pierre] = pres(cx, cz);
        const axe = dAxe < 24, t = hacher(k, 11);
        const auPanier = auPanierEn(cx, cz);
        // Au bord de l'eau, un bâtiment sans hauteur connue est un kiosque ou un abri du quai.
        const kiosque = !b.connue && !style && A < 400 && (surEau(cx + 9, cz) || surEau(cx - 9, cz) || surEau(cx, cz + 9) || surEau(cx, cz - 9));
        let h;
        if (b.connue && !(hote && style.plein)) h = Math.max(b.hauteur, b.base + 2.5);
        else if (style) h = style.hauteur + (hote ? 0 : 2 * t - 1);
        else if (kiosque) h = 3.3 + 0.9 * t;
        else if (A < 18) h = 3 + 1.5 * t;
        else if (A < 45) h = 5 + 4 * t;
        else {
          // Étages : le gabarit de l'îlot, un immeuble sur trois qui dépasse ou qui manque d'un étage, des corniches
          // jamais tout à fait alignées.
          const g = gabarit(cx, cz), e = hacher(k, 13);
          let et = axe ? 6 + (g > 0.5 ? 1 : 0) : auPanier ? 3 + Math.floor(g * 2.5) : 4 + Math.floor(g * 2.7);
          if (e < 0.16) et--; else if (e > 0.84) et++;
          if (A > 1500) et = Math.min(et, 5);
          h = 4.4 + (et - 1) * 3.15 + (hacher(k, 17) - 0.5) * 0.9;
        }
        const base = b.base >= 2.5 ? b.base : 0;
        // Une partie mince posée haut (OSM décrit ainsi les toits et les corniches) est un morceau de toit.
        const toiture = base >= 6 && h - base <= 4.6;
        const t2 = hacher(k, 23);
        let couleur = b.couleur ? b.couleur.slice() : style ? style.couleur : axe && pierre ? PIERRE[Math.floor(t2 * PIERRE.length)]
          : auPanier ? ENDUITS_PANIER[Math.floor(t2 * ENDUITS_PANIER.length)] : ENDUITS[Math.floor(t2 * ENDUITS.length)];
        couleur = couleur.map((v, q) => borner(v + (hacher(k, 31 + q) - 0.5) * (style ? 0.025 : 0.05), 0, 1));
        let toit;
        if ((base > 0 && !toiture) || A < 30 || kiosque) toit = 'terrasse';
        else if (style) toit = style.toit;
        else if (hacher(k, 41) < (auPanier ? 0.06 : 0.11)) toit = 'terrasse';
        else if (axe && pierre && hacher(k, 43) < 0.6) toit = 'zinc';
        else if (!auPanier && A > 120 && hacher(k, 43) > 0.94) toit = 'zinc';
        else toit = 'tuiles';
        const bat = { k, A, h, base, couleur, toit, toiture, detail, souleve: base > 0, tuile: TUILES[Math.floor(hacher(k, 47) * TUILES.length)],
          mat: style ? style.mat : MAT.FACADE - 0.45 + hacher(k, 53) * 0.9, monument: im, hote, boites: [] };
        for (const bx of liste) {
          if (bx.a < 0.5 || bx.b < 0.5) continue;
          if (bx.a > 1 && bx.b > 1) { bx.a += GONFLE; bx.b += GONFLE; }
          bx.bat = bat;
          bat.boites.push(bx);
        }
        if (bat.boites.length) { bats.push(bat); if (hote) mon.bat = bat; }
      }
    })();
    chrono('batiments');

    const immeubles = [];
    for (const bat of bats) {
      if (bat.detail && !(bat.monument >= 0) && !bat.hote && bat.A >= 30) {
        const boites = [];
        let sumX = 0, sumZ = 0, sumAire = 0;
        for (const bx of bat.boites) {
          const aire = bx.a * bx.b;
          sumX += bx.x * aire;
          sumZ += bx.z * aire;
          sumAire += aire;
          const lacet = bx.uz >= 0 ? Math.acos(bx.ux) : -Math.acos(bx.ux);
          boites.push({ x: bx.x, z: bx.z, lx: 2 * bx.a, lz: 2 * bx.b, lacet });
        }
        const x = sumAire > 0 ? sumX / sumAire : 0;
        const z = sumAire > 0 ? sumZ / sumAire : 0;
        let rayon = 0;
        for (const bx of bat.boites) {
          const dx = bx.x - x, dz = bx.z - z;
          const d = Math.sqrt(dx * dx + dz * dz) + Math.sqrt(bx.a * bx.a + bx.b * bx.b);
          if (d > rayon) rayon = d;
        }
        const id = immeubles.length;
        immeubles.push({ id, x, z, rayon, h: bat.h, boites, pieces: [] });
        bat.immeuble = id;
      } else {
        bat.immeuble = -1;
      }
    }

    // ---- 3. Dégagements : ruelles élargies, terrains réservés. ----
    const capsules = [];     // [ax, az, bx, bz, R]
    for (const rue of P.rues) {
      if (!aDegager(rue)) continue;
      const p = rue.points;
      for (let k = 2; k < p.length; k += 2) {
        const ax = p[k - 2], az = p[k - 1], bx = p[k], bz = p[k + 1];
        if (!dedans(Math.min(ax, bx), Math.min(az, bz), 20) && !dedans(Math.max(ax, bx), Math.max(az, bz), 20)) continue;
        capsules.push([ax, az, bx, bz, RAYON_RUELLE]);
      }
    }
    options.reserve?.({ capsules, dedans });

    const CC = 24, grilleCaps = new Map();
    capsules.forEach((c, q) => {
      const R2 = c[4] + 1;
      const i0 = Math.floor((Math.min(c[0], c[2]) - R2) / CC), i1 = Math.floor((Math.max(c[0], c[2]) + R2) / CC);
      const j0 = Math.floor((Math.min(c[1], c[3]) - R2) / CC), j1 = Math.floor((Math.max(c[1], c[3]) + R2) / CC);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const cle = i * 4096 + j; if (!grilleCaps.has(cle)) grilleCaps.set(cle, []); grilleCaps.get(cle).push(q); }
    });
    let retaillees = 0, otees = 0;
    (() => { for (const bat of bats) {
      if (bat.souleve) continue;
      const file = bat.boites.slice(), gardees = [];
      let tours = 0;
      while (file.length) {
        const bx = file.shift();
        if (!dedans(bx.x, bx.z, 20) || ++tours > 40) { gardees.push(bx); continue; }
        const ray = Math.sqrt(bx.a * bx.a + bx.b * bx.b);
        const vues = new Set();
        let coupee = false;
        for (let j = Math.floor((bx.z - ray) / CC); j <= Math.floor((bx.z + ray) / CC) && !coupee; j++) {
          for (let i = Math.floor((bx.x - ray) / CC); i <= Math.floor((bx.x + ray) / CC) && !coupee; i++) {
            const l = grilleCaps.get(i * 4096 + j);
            if (!l) continue;
            for (const q of l) {
              if (vues.has(q)) continue;
              vues.add(q);
              const c = capsules[q];
              const vx = -bx.uz, vz = bx.ux;
              const pu = (c[0] - bx.x) * bx.ux + (c[1] - bx.z) * bx.uz, pv = (c[0] - bx.x) * vx + (c[1] - bx.z) * vz;
              const qu = (c[2] - bx.x) * bx.ux + (c[3] - bx.z) * bx.uz, qv = (c[2] - bx.x) * vx + (c[3] - bx.z) * vz;
              if (distSegRect(pu, pv, qu, qv, bx.a, bx.b) >= c[4] - 1e-6) continue;
              const parts = retailler(pu, pv, qu, qv, -bx.a, bx.a, -bx.b, bx.b, c[4], 2.2);
              coupee = true;
              retaillees++;
              if (!parts.length) otees++;
              for (const [u0, u1, v0, v1] of parts) {
                const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
                file.push({ x: bx.x + cu * bx.ux + cv * vx, z: bx.z + cu * bx.uz + cv * vz, ux: bx.ux, uz: bx.uz, a: (u1 - u0) / 2, b: (v1 - v0) / 2, bat, taillee: true });
              }
              break;
            }
          }
        }
        if (!coupee) gardees.push(bx);
      }
      bat.boites = gardees.filter(bx => bx.a * bx.b * 4 >= 5);
    } })();
    for (const bx of [].concat(...bats.map(b => b.boites))) boites.push(bx);
    chrono('degagements');

    // ---- 4. Ce qui bloque le passage : le bâti (trame du décor), l'eau, les constructions réservées, les vasques. ----
    const bati = new Uint8Array(TD.N);
    for (const bx of boites) if (!bx.bat.souleve) remplirBoite(TD, bati, bx.x, bx.z, bx.ux, bx.uz, bx.a, bx.b, 1);
    chrono('trame-bati');
    const W = Math.ceil(demi) + 10, TP = trame(W), NP = TP.N, n = TP.n, dec = TD.L - W;
    if (dec < 0) throw new Error('ville réelle : le décor ne couvre pas le carré de jeu');
    const libre = new Uint8Array(NP);
    (() => {
      let i = 0, o = dec * TD.n + dec;
      for (let k = 0; k < NP; k++) { libre[k] = terre[o] & (bati[o] ^ 1); o++; if (++i === n) { i = 0; o += TD.n - n; } }
    })();
    const obstacles = [];      // le décor qui bloque, hors bâti : { disque: true, x, z, r } ou { disque: false, x, z, ux, uz, a, b }
    const bloquerDisque = (x, z, rayon) => { obstacles.push({ disque: true, x, z, r: rayon }); remplirDisque(TP, libre, x, z, rayon, 0); };
    const bloquerBoite = (x, z, ux, uz, a, b) => { obstacles.push({ disque: false, x, z, ux, uz, a, b }); remplirBoite(TP, libre, x, z, ux, uz, a, b, 0); };
    options.block?.({ bloquerDisque, bloquerBoite });
    for (const f of fontaines) if (dedans(f.x, f.z, 10)) bloquerBoite(f.x, f.z, f.ux, f.uz, f.a + 0.4, f.b + 0.4);
    chrono('obstacles');

    // ---- 5. Le praticable : ouverture de 4 m, plus grande pièce, puis la grille de navigation de 4 m. ----
    const d2 = distance2(inverse(libre), n);                 // distance au carré (m²) au premier obstacle
    const R2O = OUVERTURE * OUVERTURE, d2n = distance2(seuil(d2, R2O), n), ouvert = new Uint8Array(NP);
    const ix0 = Math.ceil(etendue.x0 + 1 + W), ix1 = Math.floor(etendue.x1 - 1 + W), jz0 = Math.ceil(etendue.z0 + 1 + W), jz1 = Math.floor(etendue.z1 - 1 + W);
    (() => {
      for (let k = 0, i = 0, j = 0; k < NP; k++) {
        ouvert[k] = j >= jz0 && j <= jz1 && i >= ix0 && i <= ix1 && libre[k] && d2n[k] < R2O ? 1 : 0;
        if (++i === n) { i = 0; j++; }
      }
    })();
    const piece1 = plusGrandePiece(ouvert, n, n).masque;
    // Grille de navigation (sim/nav.js) : une case de 4 m est libre si ses quatre points de 2 m sont praticables. On la
    // simule ici, on garde sa plus grande pièce, et le praticable final est la bande d'1 m qui la borde : la simulation
    // voit alors une seule pièce, exactement.
    const navX0 = Math.floor((etendue.x0 - 8) / 4) * 4, navZ0 = Math.floor((etendue.z0 - 8) / 4) * 4;
    const nnx = Math.ceil((etendue.x1 + 8 - navX0) / 4), nnz = Math.ceil((etendue.z1 + 8 - navZ0) / 4);
    const ok = (x, z) => { const k = caseDe(TP, x, z); return k >= 0 && piece1[k] === 1; };
    const navLibre = new Uint8Array(nnx * nnz);
    (() => {
      for (let c = 0; c < nnx * nnz; c++) {
        const i = c % nnx, j = (c - i) / nnx;
        if (i === 0 || j === 0 || i === nnx - 1 || j === nnz - 1) continue;
        const x = navX0 + 4 * i + 1, z = navZ0 + 4 * j + 1;
        if (ok(x, z) && ok(x + 2, z) && ok(x, z + 2) && ok(x + 2, z + 2)) navLibre[c] = 1;
      }
    })();
    const navPiece = plusGrandePiece(navLibre, nnx, nnz);
    const coeur = new Uint8Array(NP);
    (() => {
      for (let c = 0; c < nnx * nnz; c++) {
        if (!navPiece.masque[c]) continue;
        const i = c % nnx, j = (c - i) / nnx, o = navX0 + 4 * i + W + (navZ0 + 4 * j + W) * n;
        coeur.fill(1, o, o + 5); coeur.fill(1, o + n, o + n + 5); coeur.fill(1, o + 2 * n, o + 2 * n + 5);
        coeur.fill(1, o + 3 * n, o + 3 * n + 5); coeur.fill(1, o + 4 * n, o + 4 * n + 5);
      }
    })();
    const d2c = distance2(coeur, n), prat = new Uint8Array(NP);
    (() => { for (let k = 0; k < NP; k++) prat[k] = piece1[k] && d2c[k] <= 4 ? 1 : 0; })();
    const praticable = (x, z) => { const k = caseDe(TP, x, z); return k >= 0 && prat[k] === 1; };
    const d2b = distance2(inverse(prat), n);                 // distance au bord du praticable (accrocher loin des murs)
    chrono('praticable');

    // ---- 6. Les voies : bandes de chaussée, de pierre ou de gravier ; le graphe des rues. ----
    const objets = [], parSection = {};
    let dejaCompte = 0;
    const marquer = nomSection => { parSection[nomSection] = (parSection[nomSection] || 0) + objets.length - dejaCompte; dejaCompte = objets.length; };
    const mesh = (shape, x, y, z, sx, sy, sz, rx, ry, rz, mat, color, objet) => {
      const m = { shape, p: [x, y, z], s: [sx, sy, sz], r: [rx, ry, rz], mat, outdoor: true };
      if (color) m.color = color;
      if (objet) m.surface = 'object';
      return m;
    };
    const poser = (...a) => { const m = mesh(...a); objets.push(m); return m; };
    /** Pièce posée par sa base (comme ville.js) : 'plan' est une dalle de 3 cm dont le dessus est à y ; 'cone' la moitié
     *  haute d'un octaèdre. */
    const piece = (g, x, y, z, sx, sy, sz, c, m, lacet = 0, objet = false) => {
      let py = y + sy / 2, hy = sy, shape = g;
      if (g === 'plan') { shape = 'box'; hy = 0.03; py = y - 0.015; } else if (g === 'cone') { shape = 'octa'; hy = sy * 2; py = y; }
      return mesh(shape, x, py, z, sx, hy, sz, 0, lacet, 0, m, c, objet);
    };
    const pose = (...a) => { const m = piece(...a); objets.push(m); return m; };
    /** Repère d'un objet : u le long (lacet), v en travers ; (x, z) au centre. */
    const repere = (x, z, lacet) => {
      const ca = cosinus(lacet), sa = sinus(lacet);
      return (g, u, v, y, su, sy, sv, c, m, rot = null, objet = true) => {
        const p = piece(g, x + u * ca + v * sa, y, z - u * sa + v * ca, su, sy, sv, c, m, lacet, objet);
        if (rot) { p.r[0] = rot[0]; p.r[2] = rot[2]; }
        return p;
      };
    };

    // Les nœuds : extrémités et points partagés par plusieurs voies.
    const cleP = (x, z) => Math.round(x * 10) * 100000 + Math.round(z * 10);
    const vus = new Map();
    const rues = P.rues.filter(rue => rue.classe !== 'rail' && rue.classe !== 'jetee' && rue.classe !== 'circuit');
    for (const rue of rues) {
      const p = rue.points, m = p.length / 2;
      for (let k = 0; k < m; k++) { const c = cleP(p[2 * k], p[2 * k + 1]); vus.set(c, (vus.get(c) || 0) + (k === 0 || k === m - 1 ? 2 : 1)); }
    }
    const chaussee = new Uint8Array(NP);
    const noeuds = [], idNoeud = new Map(), aretes = [];
    const noeudDe = (x, z) => {
      const c = cleP(x, z);
      if (!idNoeud.has(c)) { idNoeud.set(c, noeuds.length); noeuds.push([x, z]); }
      return idNoeud.get(c);
    };
    const segmentsVoies = [];     // [ax, az, bx, bz, largeur, sorte, rue, loin] : pour le mobilier
    const ecartEn = (x, z) => { const k = caseDe(TP, x, z); return k < 0 ? null : Math.sqrt(d2[k]); };
    (() => { for (const rue of rues) {
      const sorte = sorteVoie(rue);
      const p = rue.points, m = p.length / 2;
      let dansDecor = false;
      for (let k = 0; k < m; k++) if (enDecor(p[2 * k], p[2 * k + 1])) { dansDecor = true; break; }
      if (!dansDecor) continue;
      const def = sorte ? VOIES[sorte] : null;
      // Largeur de chaque segment : la place entre les façades (moins les trottoirs), bornée par la classe.
      const larg = [];
      for (let k = 1; k < m; k++) {
        const ax = p[2 * k - 2], az = p[2 * k - 1], bx = p[2 * k], bz = p[2 * k + 1];
        let w = def ? (def[0] + def[1]) / 2 : 3;
        if (def) {
          let dmin = Infinity;
          for (const t of [0.15, 0.5, 0.85]) { const d = ecartEn(ax + (bx - ax) * t, az + (bz - az) * t); if (d !== null && d < dmin) dmin = d; }
          if (dmin < Infinity) w = borner(2 * (dmin - (def[2] === 'asphalte' ? 1.6 : 0.5)), def[1], def[0]);
        }
        larg.push(w);
      }
      // Arêtes du graphe : coupées aux nœuds.
      if (dedans(p[0], p[1], 40) || dedans(p[p.length - 2], p[p.length - 1], 40)) {
        let debut = 0;
        for (let k = 1; k < m; k++) {
          const c = cleP(p[2 * k], p[2 * k + 1]);
          if (k === m - 1 || vus.get(c) > 1) {
            const pts = [];
            for (let q = debut; q <= k; q++) pts.push(p[2 * q], p[2 * q + 1]);
            let lmin = Infinity;
            for (let q = debut; q < k; q++) lmin = Math.min(lmin, larg[q]);
            aretes.push({ a: noeudDe(p[2 * debut], p[2 * debut + 1]), b: noeudDe(p[2 * k], p[2 * k + 1]), largeur: Math.round(lmin * 10) / 10,
              sorte: rue.classe === 'chemin' ? rue.sousClasse || 'chemin' : rue.classe, nom: rue.nom, points: pts });
            debut = k;
          }
        }
      }
      if (!def) continue;
      // Les rues et dessertes du Panier sont pavées (elles restent des chaussées pour la simulation).
      const pavee = (sorte === 'rue' || sorte === 'desserte') && auPanierEn((p[0] + p[p.length - 2]) / 2, (p[1] + p[p.length - 1]) / 2);
      const mat = pavee ? MAT.PAVE : def[2] === 'asphalte' ? MAT.ASPHALTE : def[2] === 'gravier' ? MAT.ROCHE : MAT.PAVE;
      const teinte = pavee ? [0.66, 0.62, 0.56] : def[2] === 'asphalte' ? [0.24, 0.24, 0.25] : def[2] === 'gravier' ? [0.72, 0.66, 0.54] : def[2] === 'marches' ? [0.86, 0.83, 0.76] : [0.84, 0.80, 0.71];
      const yv = def[2] === 'asphalte' ? Y_VOIE : Y_VOIE - 0.006;
      const loin = !enDetail((p[0] + p[p.length - 2]) / 2, (p[1] + p[p.length - 1]) / 2);
      for (let k = 1; k < m; k++) {
        const ax = p[2 * k - 2], az = p[2 * k - 1], bx = p[2 * k], bz = p[2 * k + 1];
        if (!enDecor(ax, az) && !enDecor(bx, bz)) continue;
        const L = longueur(bx - ax, bz - az);
        if (L < 0.05) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L, w = larg[k - 1];
        // Prolongement aux coudes doux ; disque aux coudes francs et aux carrefours.
        const prolonge = q => {
          if (q <= 0 || q >= m - 1) return 0;
          const cx = p[2 * q + 2] - p[2 * q], cz = p[2 * q + 3] - p[2 * q + 1], ex = p[2 * q] - p[2 * q - 2], ez = p[2 * q + 1] - p[2 * q - 1];
          const lc = longueur(cx, cz), le = longueur(ex, ez);
          if (lc < 1e-6 || le < 1e-6) return 0;
          const cosT = (cx * ex + cz * ez) / (lc * le);
          if (cosT < 0.9) return 0;
          return Math.min(w / 2, (w / 2) * Math.sqrt(Math.max(0, (1 - cosT) / (1 + cosT))) + 0.05);
        };
        const e0 = prolonge(k - 1), e1 = prolonge(k);
        const cx = (ax + bx) / 2 + ux * (e1 - e0) / 2, cz = (az + bz) / 2 + uz * (e1 - e0) / 2, Lt = L + e0 + e1;
        const lacet = lacetDe(ux, uz);
        poser('box', cx, yv - 0.015, cz, Lt, 0.03, w, 0, lacet, 0, mat, teinte);
        if (def[2] === 'asphalte') remplirBoite(TP, chaussee, cx, cz, ux, uz, Lt / 2, w / 2, 1);
        segmentsVoies.push([ax, az, bx, bz, w, sorte, rue, loin]);
        if (def[2] === 'marches' && !loin) {
          for (let s = 0.9; s < L - 0.4; s += 1.4) poser('box', ax + ux * s, yv + 0.008, az + uz * s, 0.12, 0.03, w * 0.92, 0, lacet, 0, MAT.MAT, [0.62, 0.60, 0.55], true);
        }
      }
      // Disques : coudes francs et extrémités partagées.
      for (let q = 0; q < m; q++) {
        const x = p[2 * q], z = p[2 * q + 1];
        if (!enDecor(x, z)) continue;
        let franc;
        if (q === 0 || q === m - 1) franc = vus.get(cleP(x, z)) > 2;
        else {
          const cx = p[2 * q + 2] - x, cz = p[2 * q + 3] - z, ex = x - p[2 * q - 2], ez = z - p[2 * q - 1];
          const lc = longueur(cx, cz), le = longueur(ex, ez);
          franc = lc > 1e-6 && le > 1e-6 && (cx * ex + cz * ez) / (lc * le) < 0.9;
        }
        if (!franc) continue;
        const w = larg[Math.min(q, m - 2)];
        poser('cylinder', x, yv - 0.015, z, w, 0.03, w, 0, 0, 0, mat, teinte);
        if (def[2] === 'asphalte') remplirDisque(TP, chaussee, x, z, w / 2, 1);
      }
    } })();
    // Rails du tram : deux files d'acier.
    for (const rue of P.rues) {
      if (rue.classe !== 'rail' || rue.sousClasse !== 'tram') continue;
      const p = rue.points;
      for (let k = 2; k < p.length; k += 2) {
        const ax = p[k - 2], az = p[k - 1], bx = p[k], bz = p[k + 1];
        if (!enDetail(ax, az) && !enDetail(bx, bz)) continue;
        const L = longueur(bx - ax, bz - az);
        if (L < 0.2) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L, lacet = lacetDe(ux, uz);
        for (const s of [-0.72, 0.72]) poser('box', (ax + bx) / 2 - uz * s, Y_VOIE + 0.01, (az + bz) / 2 + ux * s, L + 0.1, 0.03, 0.09, 0, lacet, 0, MAT.METAL, [0.62, 0.62, 0.63], true);
      }
    }
    const surChaussee = (x, z) => { const k = caseDe(TP, x, z); return k >= 0 && prat[k] === 1 && chaussee[k] === 1; };
    marquer('voies');
    chrono('voies');

    /** Le point praticable le plus proche, à au moins `marge` m du bord du praticable si possible. */
    function accrocher(x, z, marge = 2.2) {
      x = borner(x, etendue.x0 + 1, etendue.x1 - 1);
      z = borner(z, etendue.z0 + 1, etendue.z1 - 1);
      const k0 = caseDe(TP, x, z), m2 = marge * marge;
      if (k0 >= 0 && prat[k0] && d2b[k0] >= m2) return [x, z];
      const i0 = k0 % n, j0 = (k0 / n) | 0;
      let secours = -1;
      for (let rayon = 1; rayon < n; rayon++) {
        let trouve = -1, dmin = Infinity;
        for (let dj = -rayon; dj <= rayon; dj++) {
          const j = j0 + dj;
          if (j < 0 || j >= n) continue;
          const pas = dj === -rayon || dj === rayon ? 1 : 2 * rayon;
          for (let di = -rayon; di <= rayon; di += pas) {
            const i = i0 + di;
            if (i < 0 || i >= n) continue;
            const k = i + j * n;
            if (!prat[k]) continue;
            const dd = di * di + dj * dj;
            if (d2b[k] >= m2) { if (dd < dmin) { dmin = dd; trouve = k; } } else if (secours < 0) secours = k;
          }
        }
        if (trouve >= 0) return [(trouve % n) - W, ((trouve / n) | 0) - W];
        if (rayon > 80 && secours >= 0) return [(secours % n) - W, ((secours / n) | 0) - W];
      }
      return [x, z];
    }
    const largeurLibre = (x, z) => { const k = caseDe(TP, x, z); return k < 0 ? 0 : Math.sqrt(d2b[k]); };

    const { places: lieux = [], markets = [], works = [] } = options.sites?.({ dedans, accrocher, largeurLibre }) || {};
    chrono('sites');

    // ---- 8. Le sol : la mer sous la ville, la terre en grandes dalles, des quais de pierre larges et plats. ----
    // Étages : la terre à 0, les quais à Y_QUAI, les places et les parcs à Y_PLACE, les voies à Y_VOIE.
    poser('box', 0, NIVEAU_EAU - 0.015, 0, 8000, 0.03, 8000, 0, 0, 0, MAT.EAU, null);
    const SOL = [0.70, 0.66, 0.59], PIERRE_QUAI = [0.82, 0.78, 0.70];
    const Dc = Math.floor(D);
    (() => {
      // Mailles de 8 m entièrement en terre, à 2 m près ; les bords de l'eau, eux, sont couverts par les quais.
      const C8 = 8, nc = Math.ceil(2 * Dc / C8), plein = new Uint8Array(nc * nc), L = TD.L, m1 = TD.n + 1;
      const S = new Int32Array(m1 * m1);                 // S[i, j] : cases d'eau de [0, i) × [0, j)
      for (let k = 0, i = 0, j = 0; k < TD.N; k++) {
        const o = (j + 1) * m1 + i + 1;
        S[o] = (terre[k] ^ 1) + S[o - 1] + S[o - m1] - S[o - m1 - 1];
        if (++i === TD.n) { i = 0; j++; }
      }
      const eauDans = (xa, za, xb, zb) => {              // cases d'eau de [xa, xb] × [za, zb] (m, bornes comprises)
        const i0 = borner(xa + L, 0, TD.n), i1 = borner(xb + L + 1, 0, TD.n), j0 = borner(za + L, 0, TD.n), j1 = borner(zb + L + 1, 0, TD.n);
        return S[j1 * m1 + i1] - S[j0 * m1 + i1] - S[j1 * m1 + i0] + S[j0 * m1 + i0];
      };
      for (let c = 0; c < nc * nc; c++) {
        const I = c % nc, J = (c - I) / nc;
        const x0 = -Dc + I * C8, z0 = -Dc + J * C8, x1 = Math.min(Dc, x0 + C8), z1 = Math.min(Dc, z0 + C8);
        plein[c] = eauDans(x0 - 2, z0 - 2, x1 + 2, z1 + 2) === 0 ? 1 : 0;
      }
      for (const q of rectangles(plein, nc, 0, nc - 1, 0, nc - 1, 1 << 15)) {
        const x0 = -Dc + q.i0 * C8, x1 = Math.min(Dc, -Dc + (q.i1 + 1) * C8), z0 = -Dc + q.j0 * C8, z1 = Math.min(Dc, -Dc + (q.j1 + 1) * C8);
        poser('box', (x0 + x1) / 2, -0.015, (z0 + z1) / 2, x1 - x0, 0.03, z1 - z0, 0, 0, 0, MAT.PAVE, SOL);
      }
      // Au-delà du décor : le sol du lointain (section 14).
    })();
    // Quais : une dalle de pierre de 14 m le long de chaque bord d'eau, posée du fond jusqu'au-dessus de la terre. Le
    // bord côté eau est exact ; aux coins rentrants de la terre, la dalle se prolonge pour fermer l'angle.
    const QUAI = 14;
    for (const e of eaux) {
      for (const p of [e.points, ...e.trous]) {
        const m = p.length / 2;
        // sens = 1 si la terre est à droite du parcours (contour extérieur direct, ou trou indirect), -1 sinon.
        const sens = (aire(p) > 0) === (p === e.points) ? 1 : -1;
        for (let k = 0; k < m; k++) {
          const h = (k + m - 1) % m, q = (k + 1) % m, s = (k + 2) % m;
          const ax = p[2 * k], az = p[2 * k + 1], bx = p[2 * q], bz = p[2 * q + 1];
          if (!enDecor(ax, az) && !enDecor(bx, bz)) continue;
          // Les coupes du plan au bord de l'étendue ne sont pas des quais.
          if ((Math.abs(ax) > LIMITE - 0.5 && Math.abs(bx) > LIMITE - 0.5 && Math.abs(ax - bx) < 0.5) || (Math.abs(az) > LIMITE - 0.5 && Math.abs(bz) > LIMITE - 0.5 && Math.abs(az - bz) < 0.5)) continue;
          const L = longueur(bx - ax, bz - az);
          if (L < 0.1) continue;
          const ux = (bx - ax) / L, uz = (bz - az) / L, tx = sens * uz, tz = -sens * ux;   // vers la terre
          // Coin saillant de l'eau (rentrant pour la terre) : la dalle se prolonge pour fermer l'angle.
          const saillant = (px, pz, cx, cz, dx, dz) => sens * ((cx - px) * (dz - cz) - (cz - pz) * (dx - cx)) > 0;
          const e0 = saillant(p[2 * h], p[2 * h + 1], ax, az, bx, bz) ? QUAI : 0, e1 = saillant(ax, az, bx, bz, p[2 * s], p[2 * s + 1]) ? QUAI : 0;
          const cu = (L + e1 - e0) / 2, hq = Y_QUAI - NIVEAU_EAU + 0.3;
          poser('box', ax + ux * cu + tx * QUAI / 2, NIVEAU_EAU - 0.3 + hq / 2, az + uz * cu + tz * QUAI / 2, L + e0 + e1, hq, QUAI,
            0, lacetDe(ux, uz), 0, MAT.PAVE, PIERRE_QUAI);
        }
      }
    }
    // Vasques : les petits bassins du plan, une margelle de pierre et une eau claire.
    for (const f of fontaines) {
      if (!enDecor(f.x, f.z)) continue;
      const lacet = lacetDe(f.ux, f.uz);
      poser('box', f.x, Y_PLACE + 0.3, f.z, 2 * f.a + 0.8, 0.6, 2 * f.b + 0.8, 0, lacet, 0, MAT.BETON, [0.88, 0.85, 0.78]);
      poser('box', f.x, Y_PLACE + 0.58, f.z, 2 * f.a, 0.06, 2 * f.b, 0, lacet, 0, MAT.EAU, null);
    }
    marquer('sol');
    // Places, quais et parcs : des dalles (découpées comme les bâtiments).
    const places = [], parcs = [];
    const SORTES_PLACES = { place: [0.80, 0.76, 0.68], quai: [0.82, 0.78, 0.69], pietonne: [0.78, 0.74, 0.66], arret: [0.74, 0.74, 0.72], pont: [0.70, 0.68, 0.64] };
    const SORTES_PARCS = { parc: [0.36, 0.50, 0.25], jardin: [0.38, 0.52, 0.26], pelouse: [0.42, 0.55, 0.28], bois: [0.30, 0.42, 0.22],
      terrain: [0.42, 0.56, 0.32], jeux: [0.74, 0.52, 0.40], cimetiere: [0.46, 0.50, 0.36] };
    const arrets = [];
    for (const e of P.espaces) {
      const [cx, cz] = centre(e.points);
      if (!enDecor(cx, cz)) continue;
      const cPlace = SORTES_PLACES[e.sorte], cParc = SORTES_PARCS[e.sorte];
      if (e.sorte === 'jetee') {
        const bx = boiteMinimale(e.points);
        poser('box', bx.x, NIVEAU_EAU + 0.75, bx.z, 2 * bx.a, 0.3, 2 * bx.b, 0, lacetDe(bx.ux, bx.uz), 0, MAT.ECORCE, [0.55, 0.46, 0.36], true);
        continue;
      }
      if (!cPlace && !cParc) continue;
      if (cPlace) places.push({ nom: e.nom, sorte: e.sorte, polygone: e.points });
      else parcs.push({ nom: e.nom, sorte: e.sorte, polygone: e.points });
      if (e.sorte === 'arret') arrets.push(boiteMinimale(e.points));
      const A = aire(e.points);
      if (A < 20) continue;
      const liste = e.trous.length ? decomposerTrame(e.points, e.trous, 6) : decomposer(e.points, A > 3000 ? 6 : 4).map(boiteDe).filter(Boolean);
      const y = cParc ? Y_PLACE + 0.004 : Y_PLACE;
      for (const bx of liste) {
        const m = poser('box', bx.x, y - 0.015, bx.z, 2 * bx.a, 0.03, 2 * bx.b, 0, lacetDe(bx.ux, bx.uz), 0, cParc ? MAT.HERBE : MAT.PAVE, cParc || cPlace);
        if (options.clipWater && e.sorte !== 'pont') {
          const triangles = decouperDalleEau(m, eaux);
          if (triangles !== null) options.clipWater(m, triangles, objets.length - 1);
        }
      }
    }
    marquer('places');
    // Pontons du port : des passerelles de bois sur l'eau.
    const pontons = [];
    for (const rue of P.rues) {
      if (rue.classe !== 'jetee') continue;
      const p = rue.points;
      for (let k = 2; k < p.length; k += 2) {
        const ax = p[k - 2], az = p[k - 1], bx = p[k], bz = p[k + 1];
        if (!enDecor(ax, az) && !enDecor(bx, bz)) continue;
        const L = longueur(bx - ax, bz - az);
        if (L < 0.5) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L;
        poser('box', (ax + bx) / 2, NIVEAU_EAU + 0.7, (az + bz) / 2, L + 2.2, 0.28, 2.2, 0, lacetDe(ux, uz), 0, MAT.ECORCE, [0.58, 0.49, 0.38], true);
        pontons.push([ax, az, bx, bz, L, ux, uz]);
      }
    }
    marquer('pontons');
    chrono('sol');

    // ---- 9. Les bâtiments : corps, toits de tuiles canal à deux pans, génoises ; terrasses ; zinc sur les grands axes. ----
    // Pignons et génoises ne sont posés que là où on les voit : pas contre un mur mitoyen.
    const ouvertEn = (x, z) => { const k = caseDe(TD, x, z); return k >= 0 && bati[k] === 0; };
    let nbCorps = 0, nbPans = 0, nbPignons = 0, nbGenoises = 0, nbAcroteres = 0;
    const GENOISE = [0.93, 0.89, 0.79];
    (() => { for (const bat of bats) {
      for (const bx of bat.boites) {
        let { a, b, ux, uz } = bx;
        if (b > a) { const t = a; a = b; b = t; const wx = -uz; uz = ux; ux = wx; }
        const lacet = lacetDe(ux, uz), y0 = bat.base, h = bat.h, vx = -uz, vz = ux;
        poser('box', bx.x, (y0 + h) / 2, bx.z, 2 * a, h - y0, 2 * b, 0, lacet, 0, bat.mat, bat.couleur);
        nbCorps++;
        const detail = enDetail(bx.x, bx.z);
        if (bat.toit === 'terrasse' || b < 1.6) {
          if (detail && a * b > 30) { poser('box', bx.x, h + 0.25, bx.z, 2 * a + 0.12, 0.5, 2 * b + 0.12, 0, lacet, 0, MAT.MAT, fois(bat.couleur, 0.86), true); nbAcroteres++; }
          continue;
        }
        const zinc = bat.toit === 'zinc', th = zinc ? 0.42 : PENTE, st = zinc ? sinus(th) : SIN_P, ct = zinc ? cosinus(th) : COS_P, tt = st / ct;
        const e = detail ? 0.35 : 0.25, ep = 0.16, couleur = zinc ? ZINC : bat.tuile;
        const vu = (px, pz, dx, dz, ex, ez) => ouvertEn(px + dx, pz + dz) || ouvertEn(px + dx + ex, pz + dz + ez) || ouvertEn(px + dx - ex, pz + dz - ez);
        for (const s of [-1, 1]) {
          const vm = s * (b + e) / 2 - s * st * ep / 2, ym = h + (b - e) / 2 * tt - ct * ep / 2;
          poser('box', bx.x + vm * vx, ym, bx.z + vm * vz, 2 * a + (detail ? 0.5 : 0.3), ep, (b + e) / ct, s * th, lacet, 0, MAT.MAT, couleur, true);
          nbPans++;
          if (detail && !zinc && a > 2.5 && vu(bx.x, bx.z, s * (b + 1.3) * vx, s * (b + 1.3) * vz, ux * a * 0.6, uz * a * 0.6)) {
            poser('box', bx.x + s * (b + 0.1) * vx, h - 0.17, bx.z + s * (b + 0.1) * vz, 2 * a, 0.34, 0.34, 0, lacet, 0, MAT.MAT, GENOISE, true);
            nbGenoises++;
          }
        }
        // Pignons : la moitié haute d'un octaèdre mince ferme le triangle sous les pans.
        if (!detail) continue;
        for (const s of [-1, 1]) {
          if (!vu(bx.x, bx.z, s * (a + 1.3) * ux, s * (a + 1.3) * uz, vx * b * 0.5, vz * b * 0.5)) continue;
          poser('octa', bx.x + s * (a - 0.16) * ux, h, bx.z + s * (a - 0.16) * uz, 0.3, 2 * Math.max(0.05, b * tt - 0.03), 2 * b, 0, lacet, 0, MAT.MAT, fois(bat.couleur, 0.96), true);
          nbPignons++;
        }
      }
    } })();
    // L'Ombrière du quai des Belges : un miroir sur de fins poteaux.
    if (ombriere && enDecor(ombriere.x, ombriere.z)) {
      const o = ombriere, lacet = lacetDe(o.ux, o.uz), vx = -o.uz, vz = o.ux;
      poser('box', o.x, 6.1, o.z, 2 * o.a, 0.3, 2 * o.b, 0, lacet, 0, MAT.METAL, [1.0, 1.0, 1.0]);
      for (const su of [-0.82, -0.27, 0.27, 0.82]) for (const sv of [-0.6, 0.6]) {
        poser('box', o.x + su * o.a * o.ux + sv * o.b * vx, 3.0, o.z + su * o.a * o.uz + sv * o.b * vz, 0.22, 6.0, 0.22, 0, lacet, 0, MAT.METAL, [0.9, 0.9, 0.92], true);
      }
    }
    // ---- 9 bis. Les monuments du carré : chaque modèle de STYLES habille son bâtiment hôte (la plus grande boîte). ----
    let nbMonuments = 0;
    for (const m of monuments) {
      const bat = m.bat;
      if (!bat || !bat.boites.length || !enDecor(m.x, m.z)) continue;
      let bx = bat.boites[0];
      for (const c of bat.boites) if (c.a * c.b > bx.a * bx.b) bx = c;
      let { a, b, ux, uz } = bx;
      if (b > a) { const t = a; a = b; b = t; const wx = -uz; uz = ux; ux = wx; }
      const vx = -uz, vz = ux, h = bat.h, lacet = lacetDe(ux, uz), p = repere(bx.x, bx.z, lacet), st = STYLES[m.modele];
      const clair = fois(st.couleur, 1.06), sombre = fois(st.couleur, 0.82);
      // Le côté qui regarde « face » (ou la rue la plus proche) : su, sv ∈ {-1, 0, 1}, demi-largeur de ce côté.
      const f = m.face || accrocher(bx.x, bx.z, 1);
      const du = (f[0] - bx.x) * ux + (f[1] - bx.z) * uz, dv = (f[0] - bx.x) * vx + (f[1] - bx.z) * vz;
      const longSide = Math.abs(dv) / b >= Math.abs(du) / a;           // la façade est un grand côté
      const sgn = longSide ? (dv >= 0 ? 1 : -1) : (du >= 0 ? 1 : -1);
      const enFace = (t, d) => (longSide ? [t, sgn * (b + d)] : [sgn * (a + d), t]);   // (u, v) d'un point devant la façade
      const largeurFace = longSide ? a : b;
      if (m.modele === 'hotel-de-ville') {
        // Rez-de-chaussée à refends, corniche, balustrade, avant-corps central couronné d'un fronton.
        objets.push(p('box', 0, 0, 0, 2 * a + 0.3, 4.6, 2 * b + 0.3, sombre, MAT.BETON, null, false));
        objets.push(p('box', 0, 0, h - 1.4, 2 * a + 0.6, 0.5, 2 * b + 0.6, clair, MAT.BETON, null, false));
        objets.push(p('box', 0, 0, h, 2 * a - 0.4, 0.9, 2 * b - 0.4, clair, MAT.BETON, null, false));
        const [cu, cv] = enFace(0, -0.3);
        objets.push(p('box', cu, cv, 0, longSide ? largeurFace * 0.36 : 1.4, h + 1.2, longSide ? 1.4 : largeurFace * 0.36, st.couleur, MAT.FACADE + 0.1, null, false));
        objets.push(p('cone', cu, cv, h + 1.2, longSide ? largeurFace * 0.38 : 1.2, 1.6, longSide ? 1.2 : largeurFace * 0.38, clair, MAT.BETON));
        nbMonuments++;
      } else if (m.modele === 'eglise') {
        // Le clocher : une tour carrée sur la façade, une flèche de pierre.
        const cote = Math.min(2 * b, 7.5), hc = h * (1 + (m.clocher || 0.75)), [cu, cv] = enFace(0, -cote / 2);
        objets.push(p('box', cu, cv, 0, cote, hc, cote, st.couleur, MAT.PAVE, null, false));
        objets.push(p('box', cu, cv, hc, cote + 0.5, 0.5, cote + 0.5, sombre, MAT.BETON, null, false));
        objets.push(p('cone', cu, cv, hc + 0.5, cote * 0.92, cote * 1.3, cote * 0.92, sombre, MAT.BETON));
        // La nef : un toit plus sombre, une rosace.
        const [ru, rv] = enFace(0, 0.08);
        objets.push(p('cylinder', ru, rv, h * 0.55, 2.4, 0.15, 2.4, [0.20, 0.24, 0.34], MAT.LAQUE, longSide ? [DEMI_PI, 0, 0] : [0, 0, DEMI_PI]));
        nbMonuments++;
      } else if (m.modele === 'clocher') {
        // Le clocher des Accoules : une flèche de pierre sur la tour, à pans, et sa galerie.
        objets.push(p('box', 0, 0, h, 2 * a + 0.6, 0.7, 2 * b + 0.6, sombre, MAT.BETON, null, false));
        objets.push(p('cone', 0, 0, h + 0.7, 2 * a * 0.95, 2 * Math.max(a, b) * 1.9, 2 * b * 0.95, st.couleur, MAT.BETON));
        nbMonuments++;
      } else if (m.modele === 'halle') {
        // La halle Puget : un lanternon le long du faîtage.
        objets.push(p('box', 0, 0, h + b * TAN_P - 0.2, 2 * a * 0.7, 1.4, Math.min(2 * b * 0.3, 3), [0.82, 0.80, 0.74], MAT.FACADE, null, false));
        objets.push(p('box', 0, 0, h + b * TAN_P + 1.2, 2 * a * 0.72, 0.18, Math.min(2 * b * 0.36, 3.6), bat.tuile, MAT.MAT));
        nbMonuments++;
      } else if (m.modele === 'palais') {
        // Colonnade sur la façade (le palais de la Bourse : fronton ; l'Opéra : cage de scène derrière).
        const nb = Math.max(4, Math.min(12, Math.floor(largeurFace * 1.4 / 3.2))), pas = largeurFace * 1.4 / nb, hc = Math.min(h * 0.72, 15);
        for (let k = 0; k < nb; k++) {
          const [cu, cv] = enFace((k - (nb - 1) / 2) * pas, 1.8);
          objets.push(p('cylinder', cu, cv, 1.2, 1.05, hc, 1.05, clair, MAT.BETON, null, false));
        }
        const [eu, ev] = enFace(0, 1.8), lf = largeurFace * 1.4 + 2.4;
        objets.push(p('box', eu, ev, 0, longSide ? lf : 4.6, 1.2, longSide ? 4.6 : lf, sombre, MAT.BETON, null, false));
        objets.push(p('box', eu, ev, 1.2 + hc, longSide ? lf : 4.4, 1.8, longSide ? 4.4 : lf, clair, MAT.BETON, null, false));
        if (m.scene) {
          const [su, sv] = enFace(0, -(longSide ? b : a) * 1.25);
          objets.push(p('box', su, sv, 0, longSide ? a * 1.1 : b * 0.9, h + 7, longSide ? b * 0.9 : a * 1.1, st.couleur, MAT.FACADE, null, false));
        } else objets.push(p('cone', eu, ev, 3 + hc, longSide ? lf * 0.6 : 4.4, 2.6, longSide ? 4.4 : lf * 0.6, clair, MAT.BETON));
        nbMonuments++;
      } else if (m.modele === 'charite') {
        // La chapelle de la Vieille Charité : coupole ovale sur un tambour, lanterne.
        const r0 = Math.min(a, b) * 0.85;
        objets.push(p('cylinder', 0, 0, h, 2 * r0, 3.2, 2 * r0 * 1.3, st.couleur, MAT.FACADE - 0.3, null, false));
        objets.push(p('sphere', 0, 0, h + 3.2 - r0 * 0.15, 2 * r0, 2 * r0 * 0.9, 2 * r0 * 1.3, fois(st.couleur, 0.95), MAT.BETON, null, false));
        objets.push(p('cylinder', 0, 0, h + 3.2 + r0 * 0.7, 2.2, 3.2, 2.2, clair, MAT.BETON, null, false));
        nbMonuments++;
      }
    }
    marquer('batis');
    chrono('batis');

    // ---- Arbres (platanes) : tronc clair et deux houppiers. ----
    let nbArbres = 0;
    function arbre(x, z, taille = 1, platane = true) {
      const h = r.entre(4.6, 6.2) * taille, tronc = r.entre(0.3, 0.42) * taille;
      const bois = platane ? nuance(r, [0.62, 0.58, 0.48], 0.03) : nuance(r, [0.36, 0.29, 0.20], 0.03);
      objets.push(mesh('cylinder', x, h * 0.36, z, tronc, h * 0.72, tronc, 0, 0, 0, MAT.ECORCE, bois));
      const vert = r.choix(VERTS), a = r() * DEUX_PI;
      objets.push(mesh('foliage', x + cosinus(a) * 0.7 * taille, h * 0.78, z + sinus(a) * 0.7 * taille, 4.25 * taille, 3.4 * taille, 4.08 * taille,
        0, r() * DEUX_PI, 0, MAT.FEUILLAGE, nuance(r, vert, 0.035)));
      objets.push(mesh('foliage', x - cosinus(a) * 0.5 * taille, h * 0.98, z - sinus(a) * 0.5 * taille, 3.75 * taille, 3.0 * taille, 3.6 * taille,
        0, r() * DEUX_PI, 0, MAT.FEUILLAGE, nuance(r, vert, 0.035)));
      nbArbres++;
    }

    options.decorate?.({ objets, repere, mesh, Y_PLACE, largeurLibre, arbre, marquer, chrono });

    // Les éléments de mobilier restent groupés par objet pour les hôtes.
    const mobilier = [];
    const grouper = (sorte, x, z, lacet, pieces) => mobilier.push({ id: mobilier.length, sorte, x, z, lacet, pieces });
    const banc = (x, z, lacet) => {
      const p = repere(x, z, lacet), bois = nuance(rc, [0.52, 0.36, 0.22], 0.04), fer = [0.25, 0.27, 0.28];
      grouper('banc', x, z, lacet, [p('box', 0, 0, 0.42, 1.8, 0.08, 0.46, bois, MAT.ECORCE), p('box', 0, -0.22, 0.5, 1.8, 0.42, 0.06, bois, MAT.ECORCE),
        p('box', -0.75, 0, 0, 0.08, 0.42, 0.42, fer, MAT.METAL), p('box', 0.75, 0, 0, 0.08, 0.42, 0.42, fer, MAT.METAL)]);
    };
    const poubelle = (x, z) => {
      const c = rc() < 0.5 ? [0.20, 0.36, 0.24] : [0.36, 0.38, 0.40];
      grouper('poubelle', x, z, 0, [piece('cylinder', x, 0, z, 0.55, 0.9, 0.55, c, MAT.LAQUE, 0, true),
        piece('cylinder', x, 0.9, z, 0.62, 0.06, 0.62, [0.12, 0.12, 0.13], MAT.MAT, 0, true)]);
    };
    const barriere = (x, z, lacet) => {
      const p = repere(x, z, lacet), fer = [0.72, 0.74, 0.76];
      const pieces = [p('box', 0, 0, 1.0, 2.2, 0.06, 0.05, fer, MAT.METAL), p('box', 0, 0, 0.18, 2.2, 0.05, 0.05, fer, MAT.METAL),
        p('box', -1.05, 0, 0, 0.06, 1.06, 0.06, fer, MAT.METAL), p('box', 1.05, 0, 0, 0.06, 1.06, 0.06, fer, MAT.METAL),
        p('box', -1.05, 0, 0, 0.06, 0.04, 0.6, fer, MAT.METAL), p('box', 1.05, 0, 0, 0.06, 0.04, 0.6, fer, MAT.METAL)];
      for (let k = -3; k <= 3; k++) pieces.push(p('box', k * 0.28, 0, 0.2, 0.03, 0.8, 0.03, fer, MAT.METAL));
      grouper('barriere', x, z, lacet, pieces);
    };
    const reverbere = (x, z, dx, dz) => {
      // Un fût et une lanterne, penchée vers la chaussée (dx, dz).
      poser('box', x, 3.1, z, 0.16, 6.2, 0.16, 0, 0, 0, MAT.METAL, [0.30, 0.31, 0.33], true);
      poser('octa', x + dx * 0.55, 6.0, z + dz * 0.55, 0.55, 0.8, 0.55, 0, 0, 0, MAT.LAQUE, [0.95, 0.92, 0.80], true);
    };
    options.street?.({ praticable, barriere });
    // Lieux : un dallage clair, des bancs tournés vers le centre, deux réverbères.
    for (const l of lieux) {
      poser('cylinder', l.x, Y_PLACE + 0.012, l.z, 2 * l.rayon, 0.03, 2 * l.rayon, 0, 0, 0, MAT.PAVE, [0.86, 0.82, 0.73]);
      poser('cylinder', l.x, Y_PLACE + 0.018, l.z, 4.2, 0.03, 4.2, 0, 0, 0, MAT.PAVE, [0.66, 0.60, 0.52]);
      for (let k = 0; k < 6; k++) {
        const a = k * PI / 3 + 0.3, d = l.rayon * 0.62, x = l.x + cosinus(a) * d, z = l.z + sinus(a) * d;
        if (largeurLibre(x, z) > 1.5) banc(x, z, lacetDe(-sinus(a), cosinus(a)));
      }
      for (const s of [-1, 1]) {
        const x = l.x + s * l.rayon * 0.35, z = l.z + s * l.rayon * 0.2;
        if (largeurLibre(x, z) > 1) reverbere(x, z, 0, 0);
      }
    }
    // Marchés : un sol de pierre, des étals sous auvents en couronne (bâches bleues et caisses de glace au marché aux poissons).
    markets.forEach(g => {
      const poissons = !!g.poissons;
      poser('cylinder', g.x, Y_PLACE + 0.012, g.z, 2 * g.rayon + 4, 0.03, 2 * g.rayon + 4, 0, 0, 0, MAT.PAVE, [0.76, 0.72, 0.64]);
      for (let e = 0; e < 8; e++) {
        const a = e * PI / 4 + PI / 8, sx = g.x + sinus(a) * 7.4, sz = g.z + cosinus(a) * 7.4;
        if (largeurLibre(sx, sz) < 0.8) continue;
        const p = repere(sx, sz, a + PI), toile = poissons ? (e % 2 ? [0.18, 0.42, 0.66] : [0.90, 0.90, 0.88]) : r.choix(AUVENTS);
        objets.push(p('box', 0, 0, 0, 2.4, 0.85, 1.1, poissons ? [0.80, 0.80, 0.78] : [0.55, 0.40, 0.26], poissons ? MAT.METAL : MAT.ECORCE));
        for (const [u, v] of [[-1.25, -0.6], [1.25, -0.6], [-1.25, 0.6], [1.25, 0.6]]) objets.push(p('cylinder', u, v, 0, 0.07, 2.35, 0.07, [0.35, 0.36, 0.38], MAT.METAL));
        objets.push(p('box', 0, 0, 2.35, 2.9, 0.07, 1.8, toile, MAT.TISSU, [0.16, 0, 0]));
        if (poissons) for (const u of [-0.7, 0, 0.7]) objets.push(p('box', u, 0.1, 0.85, 0.6, 0.18, 0.45, [0.70, 0.78, 0.82], MAT.LAQUE));
      }
    });
    // Chantiers : terrain vague clos de palissades, tas de sable, palettes, une grue un chantier sur deux.
    let nbGrues = 0;
    works.forEach(c => {
      const R0 = c.rayon - 1;
      poser('box', c.x, Y_PLACE + 0.012 - 0.015, c.z, 2 * R0, 0.03, 2 * R0, 0, 0, 0, MAT.ROCHE, [0.62, 0.56, 0.45]);
      const panneau = [0.86, 0.87, 0.85];
      for (let q = 0; q < 4; q++) {
        const ax = [[1, 0], [0, 1], [-1, 0], [0, -1]][q];
        for (let u = -R0 + 1.6; u <= R0 - 1.6; u += 3.1) {
          if (Math.abs(u) < 4.5) continue;                 // l'entrée du chantier
          const x = c.x + ax[0] * R0 - ax[1] * u, z = c.z + ax[1] * R0 + ax[0] * u;
          if (!surTerre(x, z) || !ouvertEn(x, z)) continue;
          pose('box', x, 0, z, 0.06, 2.0, 3.0, panneau, MAT.METAL, lacetDe(ax[0], ax[1]), true);
        }
      }
      for (let q = 0; q < 3; q++) {
        const a = q * 2.1 + 0.4, x = c.x + cosinus(a) * R0 * 0.55, z = c.z + sinus(a) * R0 * 0.55;
        pose('cone', x, Y_PLACE, z, 3.4, 1.3, 3.4, [0.84, 0.74, 0.52], MAT.ROCHE);
        pose('box', x + 2.6, Y_PLACE, z, 1.2, 0.5, 1.0, [0.62, 0.50, 0.34], MAT.ECORCE, a, true);
      }
      if (nbGrues++ % 2 === 0) {
        const jaune = [0.92, 0.72, 0.16], gx = c.x + R0 * 0.5, gz = c.z - R0 * 0.5;
        pose('box', gx, 0, gz, 1.6, 26, 1.6, jaune, MAT.METAL, 0, true);
        pose('box', gx - 6, 26, gz, 26, 1.1, 1.1, jaune, MAT.METAL, 0, true);
        pose('box', gx + 8.4, 24.6, gz, 2.6, 1.4, 1.8, [0.42, 0.42, 0.42], MAT.BETON);
        pose('box', gx, 27.1, gz, 0.6, 3.2, 0.6, jaune, MAT.METAL, 0, true);
      }
    });
    marquer('sites');
    chrono('sites-decor');

    // ---- 12. Le port : des bateaux amarrés en rangs le long des pontons (coque, cabine, mât, voile ferlée). ----
    const occupe = new Uint8Array(TD.N);
    const libreEau = (x, z, ux, uz, a, b) => {
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [1, 0], [-1, 0]]) {
        const px = x + su * a * ux - sv * b * uz, pz = z + su * a * uz + sv * b * ux, k = caseDe(TD, px, pz);
        if (k < 0 || terre[k] || occupe[k]) return false;
      }
      return true;
    };
    let nbBateaux = 0;
    const maxBateaux = ilots <= 9 ? 420 : ilots <= 13 ? 620 : 760;
    for (const [ax, az, , , L, ux, uz] of pontons) {
      const vx = -uz, vz = ux;
      for (const s of [-1, 1]) {
        let t = 1.5 + r() * 2;
        while (t < L - 1.5 && nbBateaux < maxBateaux) {
          // Un bateau sur cinq est une barque (le pointu marseillais) : courte, peinte, sans cabine ni mât.
          const barque = r() < 0.2, lb = barque ? r.entre(4.5, 6) : r.entre(6.5, 11.5), bb = lb * (barque ? 0.36 : r.entre(0.30, 0.36)), voile = !barque && r() < 0.6;
          const d = 1.3 + lb / 2 + 0.3, x = ax + ux * t + s * vx * d, z = az + uz * t + s * vz * d;
          if (!enDecor(x, z) || !libreEau(x, z, vx * s, vz * s, lb / 2, bb / 2)) { t += 2; continue; }
          if (r() < 0.12) { t += bb + 1; continue; }
          remplirBoite(TD, occupe, x, z, vx, vz, lb / 2 + 0.2, bb / 2 + 0.2, 1);
          const lacet = lacetDe(vx * s, vz * s), coque = r.choix(COQUES), loin = !enDetail(x, z);
          poser('bevel', x, NIVEAU_EAU + 0.3, z, lb, 1.1, bb, 0, lacet, 0, MAT.LAQUE, nuance(r, coque, 0.03), true);
          if (barque) {
            if (!loin) poser('box', x, NIVEAU_EAU + 0.88, z, lb * 0.9, 0.12, bb * 1.02, 0, lacet, 0, MAT.LAQUE, r.choix(BANDES_BARQUE), true);
            nbBateaux++;
            t += bb + r.entre(0.5, 1.2);
            continue;
          }
          if (!loin || r() < 0.5) poser('box', x + s * vx * lb * 0.08, NIVEAU_EAU + 1.05, z + s * vz * lb * 0.08, lb * 0.38, 0.75, bb * 0.62, 0, lacet, 0, MAT.MAT, [0.94, 0.94, 0.92], true);
          if (voile) {
            const hm = lb * 1.35;
            poser('box', x - s * vx * lb * 0.05, NIVEAU_EAU + 0.8 + hm / 2, z - s * vz * lb * 0.05, 0.12, hm, 0.12, 0, lacet, 0, MAT.METAL, [0.85, 0.86, 0.88], true);
            if (!loin) poser('box', x - s * vx * lb * 0.25, NIVEAU_EAU + 2.1, z - s * vz * lb * 0.25, lb * 0.42, 0.26, 0.26, 0, lacet, 0, MAT.TISSU, r() < 0.5 ? [0.16, 0.30, 0.55] : [0.92, 0.92, 0.90], true);
          }
          nbBateaux++;
          t += bb + r.entre(0.5, 1.2);
        }
      }
    }
    marquer('port');
    chrono('port');

    // ---- 13. Les rues : réverbères, platanes des cours, voitures garées, poubelles, vitrines, abribus. ----
    const rv = hasard(0xB0A7 + ilots);
    let nbReverberes = 0;
    const COURS = /^(Cours |Allées? |Boulevard |La Canebière|Place du Général de Gaulle|Quai du Port|Quai de Rive-Neuve|Quai des Belges)/;
    (() => { for (const [ax, az, bx, bz, w, sorte, rue, loin] of segmentsVoies) {
      if (loin) continue;
      const L = longueur(bx - ax, bz - az);
      if (L < 6) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L, vx = -uz, vz = ux, lacet = lacetDe(ux, uz);
      const route = VOIES[sorte][2] === 'asphalte';
      // Réverbères en quinconce sur les voies nommées.
      if ((route && sorte !== 'desserte') || rue.nom) {
        for (let t = 8 + rv() * 6, cote = 1; t < L - 4; t += 28, cote = -cote) {
          const d = w / 2 + 0.8, x = ax + ux * t + cote * vx * d, z = az + uz * t + cote * vz * d;
          if (!surTerre(x, z) || largeurLibre(x, z) < 0.6) continue;
          reverbere(x, z, -cote * vx, -cote * vz);
          nbReverberes++;
        }
      }
      // Platanes le long des cours et des quais.
      if (COURS.test(rue.nom || '')) {
        for (let t = 5 + rv() * 3; t < L - 3; t += 9.5) {
          for (const cote of [-1, 1]) {
            const d = w / 2 + 2.2, x = ax + ux * t + cote * vx * d, z = az + uz * t + cote * vz * d;
            if (!surTerre(x, z) || largeurLibre(x, z) < 1.8) continue;
            arbre(x, z, rv.entre(0.95, 1.2));
          }
        }
      }
      // Voitures garées le long des rues (mobiles).
      if (route && w >= 5.8 && sorte !== 'voie-express' && sorte !== 'voie-bus') {
        for (const cote of [-1, 1]) {
          if (rc() > (sorte === 'rue' || sorte === 'tertiaire' ? 0.8 : 0.55)) continue;
          let t = 7 + rc() * 4;
          while (t < L - 8) {
            const v = cote * (w / 2 - 1.1), x = ax + ux * (t + 2.1) + vx * v, z = az + uz * (t + 2.1) + vz * v;
            let place = true;
            for (const [du, dv] of [[-2.2, -0.95], [2.2, -0.95], [2.2, 0.95], [-2.2, 0.95]]) {
              if (!praticable(x + ux * du + vx * dv, z + uz * du + vz * dv)) { place = false; break; }
            }
            if (place) {
              const c = nuance(rc, rc.choix(VOITURES), 0.03), p = repere(x, z, lacet);
              grouper('voiture', x, z, lacet, [p('box', 0, 0, 0, 3.6, 0.32, 1.6, [0.07, 0.07, 0.08], MAT.MAT),
                p('box', 0, 0, 0.3, 4.2, 0.72, 1.8, c, MAT.LAQUE), p('box', -0.2, 0, 1.02, 2.2, 0.55, 1.6, fois(c, 0.45), MAT.LAQUE)]);
            }
            t += 4.2 + rc.entre(0.8, 3.5);
            if (rc() < 0.18) t += rc.entre(5, 12);
          }
        }
      }
      // Poubelles sur les trottoirs, une tous les 40 m environ.
      for (let t = 6 + rc() * 20; t < L - 4; t += 32 + rc() * 16) {
        const cote = rc() < 0.5 ? -1 : 1, d = w / 2 + 0.9;
        const x = ax + ux * t + cote * vx * d, z = az + uz * t + cote * vz * d;
        if (praticable(x, z) && largeurLibre(x, z) > 0.5) poubelle(x, z);
      }
      // Vitrines des rues commerçantes : un rez-de-chaussée vitré sous un store, contre la façade.
      if (GRANDS.test(rue.nom || '') || sorte === 'pietonne' || (sorte === 'rue' && rc() < 0.35)) {
        for (let t = 4 + rc() * 6; t < L - 4; t += 9 + rc() * 9) {
          const cote = rc() < 0.5 ? -1 : 1;
          let x = ax + ux * t, z = az + uz * t, d = 0, trouve = false;
          for (let s = w / 2; s < w / 2 + 9; s += 0.5) {
            const k = caseDe(TP, x + cote * vx * s, z + cote * vz * s);
            if (k < 0) break;
            if (!libre[k]) { d = s - 0.6; trouve = true; break; }
          }
          if (!trouve) continue;
          x += cote * vx * d; z += cote * vz * d;
          if (!praticable(x - cote * vx * 0.8, z - cote * vz * 0.8)) continue;
          const wv = rc.entre(3, 5), p = repere(x, z, lacet), verre = nuance(rc, [0.20, 0.27, 0.32], 0.03), toile = rc.choix(AUVENTS), sens = cote > 0 ? -1 : 1;
          grouper('vitrine', x, z, lacet, [p('box', 0, 0, 0.35, wv, 2.5, 0.08, verre, MAT.LAQUE),
            p('box', 0, 0, 2.85, wv + 0.2, 0.16, 0.14, [0.16, 0.16, 0.17], MAT.MAT),
            p('box', 0, sens * 0.55, 2.95, wv + 0.3, 0.06, 1.1, toile, MAT.TISSU, [sens * 0.22, 0, 0])]);
        }
      }
    } })();
    // Abribus aux arrêts de bus et de tram du plan.
    const abribus = (x, z, lacet) => {
      const p = repere(x, z, lacet), verre = [0.30, 0.38, 0.42], fer2 = [0.34, 0.35, 0.37];
      grouper('abribus', x, z, lacet, [p('box', 0, 0, 2.45, 4.4, 0.1, 1.8, fer2, MAT.METAL), p('box', 0, 0.75, 0.2, 4.2, 2.2, 0.06, verre, MAT.LAQUE),
        p('box', -2.1, 0.1, 0.2, 0.06, 2.2, 1.3, verre, MAT.LAQUE), p('cylinder', -2.15, 0.8, 0, 0.1, 2.45, 0.1, fer2, MAT.METAL),
        p('cylinder', 2.15, 0.8, 0, 0.1, 2.45, 0.1, fer2, MAT.METAL), p('box', 0.3, 0.45, 0.45, 2.6, 0.08, 0.42, fer2, MAT.METAL)]);
    };
    const abris = [];
    for (const a of arrets) {
      if (!dedans(a.x, a.z, -3)) continue;
      const lacet = lacetDe(a.ux, a.uz);
      for (const s of a.a > 9 ? [-0.5, 0.5] : [0]) {
        const x = a.x + a.ux * a.a * s, z = a.z + a.uz * a.a * s;
        if (!praticable(x, z) || abris.some(([u, w]) => longueur(u - x, w - z) < 8)) continue;
        abribus(x, z, lacet);
        abris.push([x, z]);
      }
    }
    for (const q of P.reperes) {
      if ((q.sorte !== 'tram' && q.sorte !== 'metro') || !dedans(q.x, q.z, -5)) continue;
      const [x, z] = accrocher(q.x + 3, q.z, 1.5);
      if (abris.some(([u, w]) => longueur(u - x, w - z) < 15)) continue;
      abribus(x, z, 0);
      abris.push([x, z]);
    }
    // Bancs le long des quais, face à l'eau.
    for (const e of eaux) {
      if (e.sorte !== 'port') continue;
      const p = e.points, m = p.length / 2;
      for (let k = 0; k < m; k++) {
        const q = (k + 1) % m, ax = p[2 * k], az = p[2 * k + 1], bx = p[2 * q], bz = p[2 * q + 1], L = longueur(bx - ax, bz - az);
        if (L < 10) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L, tx = uz, tz = -ux;
        for (let t = 6; t < L - 4; t += 22) {
          const x = ax + ux * t + tx * 4, z = az + uz * t + tz * 4;
          if (praticable(x, z) && largeurLibre(x, z) > 1.5) banc(x, z, lacetDe(ux, uz) + PI);
        }
      }
    }
    // Le mobilier d'OpenStreetMap (P.mobilier) : chaque point est ramené sur le praticable le plus proche (12 m au plus).
    const conteneur = (x, z, lacet) => {
      const p = repere(x, z, lacet), c = rc() < 0.6 ? [0.22, 0.36, 0.26] : rc() < 0.5 ? [0.40, 0.42, 0.44] : [0.62, 0.50, 0.20];
      grouper('conteneur', x, z, lacet, [p('box', 0, 0, 0.12, 1.36, 1.05, 1.0, c, MAT.LAQUE), p('box', 0, 0, 1.17, 1.42, 0.08, 1.06, fois(c, 0.7), MAT.MAT),
        p('box', 0, 0, 0, 1.2, 0.12, 0.9, [0.12, 0.12, 0.13], MAT.MAT)]);
    };
    const kiosque = (x, z, lacet) => {
      const p = repere(x, z, lacet), vert = [0.16, 0.32, 0.24];
      grouper('kiosque', x, z, lacet, [p('box', 0, 0, 0, 3.0, 2.5, 2.1, vert, MAT.LAQUE), p('box', 0, 0, 2.5, 3.6, 0.22, 2.7, fois(vert, 0.8), MAT.LAQUE),
        p('box', 0, 1.15, 0.9, 2.6, 0.9, 0.3, [0.86, 0.80, 0.62], MAT.TISSU), p('box', 0, 0, 2.72, 1.6, 0.5, 0.12, [0.90, 0.88, 0.80], MAT.LAQUE)]);
    };
    const TOILES = [[0.92, 0.90, 0.84], [0.80, 0.22, 0.18], [0.20, 0.30, 0.42], [0.86, 0.76, 0.52], [0.30, 0.42, 0.30]];
    const terrasse = (x, z, lacet) => {
      const p = repere(x, z, lacet), bois = rc() < 0.5 ? [0.40, 0.30, 0.20] : [0.30, 0.31, 0.33], toile = rc.choix(TOILES), pieces = [];
      // Trois guéridons en ligne le long de la façade, deux chaises chacun, deux parasols.
      for (const u of [-1.9, 0, 1.9]) {
        pieces.push(p('cylinder', u, 0, 0.72, 0.75, 0.04, 0.75, [0.86, 0.85, 0.82], MAT.LAQUE), p('cylinder', u, 0, 0, 0.07, 0.72, 0.07, [0.2, 0.2, 0.21], MAT.METAL));
        for (const v of [-0.62, 0.62]) pieces.push(p('box', u, v, 0, 0.42, 0.88, 0.40, bois, MAT.ECORCE));
      }
      for (const u of [-1.0, 1.0]) pieces.push(p('cylinder', u, 0, 0, 0.07, 2.35, 0.07, [0.85, 0.85, 0.82], MAT.METAL), p('cone', u, 0, 2.05, 2.6, 0.5, 2.4, toile, MAT.TISSU));
      grouper('terrasse', x, z, lacet, pieces);
    };
    const COULEURS_2R = [[0.12, 0.12, 0.13], [0.85, 0.85, 0.83], [0.55, 0.08, 0.08], [0.18, 0.28, 0.48], [0.62, 0.62, 0.64], [0.80, 0.62, 0.18]];
    const deuxRoues = (x, z, lacet) => {
      const p = repere(x, z, lacet), c = rc.choix(COULEURS_2R), noir = [0.08, 0.08, 0.09];
      grouper('deux-roues', x, z, lacet, [p('box', 0, 0, 0.3, 1.25, 0.42, 0.42, c, MAT.LAQUE), p('box', -0.62, 0, 0, 0.5, 0.5, 0.12, noir, MAT.MAT),
        p('box', 0.66, 0, 0, 0.5, 0.5, 0.12, noir, MAT.MAT), p('box', 0.42, 0, 0.75, 0.12, 0.42, 0.62, fois(c, 0.6), MAT.METAL)]);
    };
    const corbeilles = [], places2R = [];
    const ancrer = (x, z, marge) => {
      const q = accrocher(x, z, marge);
      return longueur(q[0] - x, q[1] - z) <= 12 ? q : null;
    };
    /** Lacet d'un objet posé le long de la façade la plus proche (8 directions, 10 m au plus) ; sinon, celui donné. */
    const leLongDeLaFacade = (x, z, sinon) => {
      let best = 11, lacet = sinon;
      for (let d = 0; d < 8; d++) {
        const a = d * PI / 4, cx = cosinus(a), sz = sinus(a);
        for (let t = 1; t < best; t += 1) if (!ouvertEn(x + cx * t, z + sz * t)) { best = t; lacet = lacetDe(-sz, cx); break; }
      }
      return lacet;
    };
    let nbMobilier = 0;
    (() => { for (let k = 0; k < P.mobilier.length; k++) {
      const m = P.mobilier[k], dans = dedans(m.x, m.z, -2);
      if (!dans && !enDetail(m.x, m.z)) continue;
      const lacet = hacher(k, 71) * PI, s = m.sorte;
      if (dans && (s === 'terrasse' || s === 'conteneur' || s === 'kiosque' || s === 'corbeille' || s === 'abri' || s === 'motos')) {
        const q = ancrer(m.x, m.z, s === 'terrasse' || s === 'kiosque' ? 2.2 : 1.2);
        if (!q || !praticable(q[0], q[1])) continue;
        const [x, z] = q;
        if (s === 'terrasse') terrasse(x, z, leLongDeLaFacade(x, z, lacet));
        else if (s === 'conteneur') conteneur(x, z, lacet);
        else if (s === 'kiosque') kiosque(x, z, lacet);
        else if (s === 'corbeille') { if (corbeilles.some(([u, w]) => longueur(u - x, w - z) < 3)) continue; corbeilles.push([x, z]); poubelle(x, z); }
        else if (s === 'abri') { if (abris.some(([u, w]) => longueur(u - x, w - z) < 8)) continue; abribus(x, z, lacet); abris.push([x, z]); }
        else for (let j = -1; j <= 1; j++) {
          const ca = cosinus(lacet), sa = sinus(lacet), px = x - j * 0.95 * sa, pz = z - j * 0.95 * ca;
          if (praticable(px, pz)) deuxRoues(px, pz, lacet + DEMI_PI);
        }
        nbMobilier++;
        continue;
      }
      if (!enDetail(m.x, m.z)) continue;
      const q = ancrer(m.x, m.z, 0.8);
      if (!q) continue;
      const [x, z] = q, gris = [0.24, 0.25, 0.26];
      if (s === 'potelet') pose('cylinder', x, Y_VOIE, z, 0.13, 0.9, 0.13, gris, MAT.METAL, 0, true);
      else if (s === 'boite-lettres') { pose('box', x, Y_VOIE, z, 0.08, 0.9, 0.08, gris, MAT.METAL, lacet, true); pose('box', x, 0.9, z, 0.46, 0.62, 0.34, [0.95, 0.78, 0.12], MAT.LAQUE, lacet, true); }
      else if (s === 'fontaine-a-boire') pose('cylinder', x, Y_VOIE, z, 0.4, 1.05, 0.4, [0.18, 0.30, 0.24], MAT.LAQUE, 0, true);
      else if (s === 'toilettes') pose('box', x, Y_VOIE, z, 2.6, 2.6, 1.7, [0.70, 0.70, 0.66], MAT.LAQUE, lacet, true);
      else if (s === 'oeuvre') { pose('box', x, Y_VOIE, z, 1.3, 1.5, 1.3, [0.86, 0.83, 0.76], MAT.BETON, lacet, true); pose('cone', x, 1.5, z, 0.8, 1.3, 0.8, [0.32, 0.30, 0.24], MAT.METAL, lacet); }
      else if (s === 'panneau') { pose('box', x, Y_VOIE, z, 0.1, 2.2, 0.1, gris, MAT.METAL, lacet, true); pose('box', x, 1.1, z, 1.2, 1.6, 0.1, [0.20, 0.30, 0.40], MAT.LAQUE, lacet, true); }
      else if (s === 'arret-bus') { pose('box', x, Y_VOIE, z, 0.1, 2.7, 0.1, gris, MAT.METAL, lacet, true); pose('box', x, 2.3, z, 0.6, 0.45, 0.08, [0.12, 0.40, 0.62], MAT.LAQUE, lacet, true); }
      else if (s === 'velos' || s === 'velos-partage') {
        const ca = cosinus(lacet), sa = sinus(lacet), n = s === 'velos' ? 3 : 4;
        for (let j = 0; j < n; j++) {
          const u = (j - (n - 1) / 2) * 0.8, px = x + u * ca, pz = z - u * sa;
          pose('box', px, Y_VOIE, pz, 0.06, 0.8, 0.7, gris, MAT.METAL, lacet, true);
          if (s === 'velos-partage' || hacher(k, 80 + j) < 0.5) pose('box', px + 0.1 * ca, 0.3, pz - 0.1 * sa, 0.06, 0.55, 1.7, s === 'velos-partage' ? [0.85, 0.85, 0.82] : r.choix(COULEURS_2R), MAT.LAQUE, lacet, true);
        }
        if (s === 'velos-partage') pose('box', x - ((n + 1) / 2) * 0.8 * ca, Y_VOIE, z + ((n + 1) / 2) * 0.8 * sa, 0.35, 1.6, 0.3, [0.85, 0.85, 0.82], MAT.LAQUE, lacet, true);
      } else continue;
      nbMobilier++;
    } })();
    // Deux-roues garés en épi au bord des trottoirs, par petits groupes : Marseille en est pleine.
    (() => { for (const [ax, az, bx, bz, w, sorte, , loin] of segmentsVoies) {
      if (loin || VOIES[sorte][2] !== 'asphalte' || w < 5 || sorte === 'voie-express') continue;
      const L = longueur(bx - ax, bz - az);
      if (L < 14) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L, vx = -uz, vz = ux, lacet = lacetDe(vx, vz);
      for (const cote of [-1, 1]) {
        if (rc() > 0.16) continue;
        const t0 = 4 + rc() * (L - 10), n = 2 + Math.floor(rc() * 4), d = w / 2 + 0.75;
        for (let j = 0; j < n; j++) {
          const t = t0 + j * 0.95, x = ax + ux * t + cote * vx * d, z = az + uz * t + cote * vz * d;
          if (!dedans(x, z, -2) || !praticable(x, z) || largeurLibre(x, z) < 0.9) continue;
          if (places2R.length && places2R.some(([u, q]) => longueur(u - x, q - z) < 0.8)) continue;
          places2R.push([x, z]);
          deuxRoues(x, z, lacet);
        }
      }
    } })();
    marquer('mobilier-osm');
    // Parcs et jardins : des arbres.
    for (const pq of parcs) {
      const p = pq.polygone, A = aire(p);
      if (A < 150) continue;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let q = 0; q < p.length; q += 2) { x0 = Math.min(x0, p[q]); x1 = Math.max(x1, p[q]); z0 = Math.min(z0, p[q + 1]); z1 = Math.max(z1, p[q + 1]); }
      const nb = Math.min(30, Math.floor(A / 140));
      for (let k = 0, essais = 0; k < nb && essais < nb * 4; essais++) {
        const x = r.entre(x0, x1), z = r.entre(z0, z1);
        if (!dansAnneau(p, x, z) || !enDetail(x, z) || !surTerre(x, z) || !ouvertEn(x, z)) continue;
        arbre(x, z, r.entre(0.9, 1.3), r() < 0.7);
        k++;
      }
    }
    marquer('mobilier');
    chrono('mobilier');

    // ---- 14. Le lointain : ce que l'on voit des bords du carré sans pouvoir y aller (P.lointain). ----
    // Le sol au-delà du décor, troué par la mer et les bassins ; le bâti du plan entre le décor et le bord des données
    // (9 îlots) ; les boîtes du bâti lointain avec un toit de tuiles ; les grands espaces verts et les grandes voies ;
    // la colline de la Garde et les monuments nommés, habillés selon leur modèle.
    let nbLointain = 0;
    (() => {
      const LZ = P.lointain, zone = LZ ? LZ.zone : P.etendue;
      // Hauteur de la colline de la Garde (demi-ellipsoïde posé sur le sommet du plan) : le lointain s'y pose.
      const som = LZ && LZ.sommets.length ? LZ.sommets[0] : null;
      const HA = 430, HB = 380;   // demi-axes de la colline (m) : est-ouest, nord-sud ; ses pentes portent le bâti
      const colline = (x, z) => {
        if (!som) return 0;
        const u = (x - som.x) / HA, w = (z - som.z) / HB, q = 1 - u * u - w * w;
        return q > 0 ? som.altitude * Math.sqrt(q) : 0;
      };
      // Le sol : cases de 5 m de -R à R, alignées sur le bord du décor ; l'eau du lointain (et du plan) les troue.
      const R = 1500, C = 5, nG = (2 * R) / C, eauG = new Uint8Array(nG * nG);
      const remplir = anneaux => {
        // Balayage par rangée : une case est d'eau si son centre est dedans (pair-impair sur les anneaux du polygone).
        let z0 = Infinity, z1 = -Infinity;
        for (const a of anneaux) for (let k = 1; k < a.length; k += 2) { if (a[k] < z0) z0 = a[k]; if (a[k] > z1) z1 = a[k]; }
        const j0 = Math.max(0, Math.floor((z0 + R) / C)), j1 = Math.min(nG - 1, Math.floor((z1 + R) / C));
        const xs = [];
        for (let j = j0; j <= j1; j++) {
          const zc = -R + (j + 0.5) * C;
          xs.length = 0;
          for (const a of anneaux) {
            const m = a.length / 2;
            for (let k = 0; k < m; k++) {
              const q = (k + 1) % m, az = a[2 * k + 1], bz = a[2 * q + 1];
              if ((az <= zc) !== (bz <= zc)) xs.push(a[2 * k] + (zc - az) * (a[2 * q] - a[2 * k]) / (bz - az));
            }
          }
          xs.sort((u, v) => u - v);
          for (let k = 0; k + 1 < xs.length; k += 2) {
            const i0 = Math.max(0, Math.ceil((xs[k] + R) / C - 0.5)), i1 = Math.min(nG - 1, Math.floor((xs[k + 1] + R) / C - 0.5));
            for (let i = i0; i <= i1; i++) eauG[i + j * nG] ^= 1;
          }
        }
      };
      const tampon = new Uint8Array(nG * nG);
      const eauxLoin = LZ ? LZ.eau : P.eau;
      for (const e of [...eauxLoin, ...(LZ ? P.eau : [])]) {
        if (e.sorte === 'piscine') continue;
        tampon.set(eauG); eauG.fill(0);
        remplir([e.points, ...e.trous]);
        for (let c = 0; c < eauG.length; c++) eauG[c] |= tampon[c];
      }
      const merLoin = AM.merLoin || [];
      const plein = new Uint8Array(nG * nG), dansDecor = (x, z) => x > -D && x < D && z > -D && z < D;
      for (let j = 0; j < nG; j++) for (let i = 0; i < nG; i++) {
        const x = -R + (i + 0.5) * C, z = -R + (j + 0.5) * C, c = i + j * nG;
        if (dansDecor(x, z) || eauG[c]) continue;
        if (merLoin.some(([a0, b0, a1, b1]) => x >= a0 && x <= a1 && z >= b0 && z <= b1)) continue;
        plein[c] = 1;
      }
      const SOL_LOIN = [0.68, 0.64, 0.57];
      for (const q of rectangles(plein, nG, 0, nG - 1, 0, nG - 1, 1 << 15)) {
        const x0 = -R + q.i0 * C, x1 = -R + (q.i1 + 1) * C, z0 = -R + q.j0 * C, z1 = -R + (q.j1 + 1) * C;
        poser('box', (x0 + x1) / 2, -0.015, (z0 + z1) / 2, x1 - x0, 0.03, z1 - z0, 0, 0, 0, MAT.PAVE, SOL_LOIN);
      }
      // Au-delà : de grandes bandes, sauf sur la mer.
      const B = 4000;
      const bandes = [[R + B / 2, 0, B, 2 * R + 2 * B], [0, R + B / 2, 2 * R, B], [0, -R - B / 2, 2 * R, B], [-R - B / 2, 0, B, 2 * R + 2 * B]];
      for (const [x, z, lx, lz] of bandes) {
        // Une bande touchée par la mer est coupée là où la mer commence (côté ouest à Marseille).
        let x0 = x - lx / 2, x1 = x + lx / 2;
        for (const [a0, b0, a1, b1] of merLoin) if (z - lz / 2 >= b0 - 1 && z + lz / 2 <= b1 + 1 && a0 <= x0) x0 = Math.max(x0, a1);
        if (x1 - x0 > 1) poser('box', (x0 + x1) / 2, -0.03, z, x1 - x0, 0.03, lz, 0, 0, 0, MAT.PAVE, fois(SOL_LOIN, 0.95));
      }
      if (!LZ) return;

      const dansZone = (x, z) => x >= zone.x0 && x <= zone.x1 && z >= zone.z0 && z <= zone.z1;
      // Les grands espaces verts et les rochers.
      const VERTS_LOIN = { parc: [0.36, 0.48, 0.26], jardin: [0.38, 0.50, 0.26], pelouse: [0.42, 0.53, 0.28], bois: [0.28, 0.40, 0.22],
        terrain: [0.42, 0.54, 0.32], cimetiere: [0.44, 0.48, 0.36], roche: [0.66, 0.63, 0.56], sable: [0.86, 0.80, 0.64], plage: [0.86, 0.80, 0.64] };
      for (const e of LZ.espaces) {
        const c = VERTS_LOIN[e.sorte];
        if (!c) continue;
        const A = aire(e.points);
        for (const bx of decomposer(e.points, A > 20000 ? 6 : 3).map(boiteDe).filter(Boolean)) {
          if (dansDecor(bx.x, bx.z) || colline(bx.x, bx.z) > 0.5) continue;
          poser('box', bx.x, 0.005, bx.z, 2 * bx.a, 0.03, 2 * bx.b, 0, lacetDe(bx.ux, bx.uz), 0, e.sorte === 'roche' ? MAT.ROCHE : MAT.HERBE, c);
          nbLointain++;
        }
      }
      // Les grandes voies : des bandes d'asphalte (pas sur l'eau ni sur la colline).
      const LARGEUR_LOIN = { autoroute: 16, 'voie-express': 13, primaire: 11, secondaire: 10, tertiaire: 8 };
      for (const v of LZ.voies) {
        const w = LARGEUR_LOIN[v.classe] || 8, p = v.points;
        for (let k = 2; k < p.length; k += 2) {
          const ax = p[k - 2], az = p[k - 1], bx = p[k], bz = p[k + 1], L = longueur(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2;
          if (L < 2 || dansDecor(mx, mz) || colline(mx, mz) > 0.5) continue;
          const i = Math.floor((mx + R) / C), j = Math.floor((mz + R) / C);
          if (i >= 0 && j >= 0 && i < nG && j < nG && !plein[i + j * nG]) continue;
          poser('box', mx, 0.012, mz, L + w * 0.4, 0.03, w, 0, lacetDe((bx - ax) / L, (bz - az) / L), 0, MAT.ASPHALTE, [0.30, 0.30, 0.31]);
          nbLointain++;
        }
      }
      // Un bloc du lointain : corps enduit et, s'il n'est ni trop haut ni trop grand, un toit de tuiles.
      const bloc = (x, z, a, b, lacet, h, y0, k, couleur, mat) => {
        poser('box', x, y0 + h / 2, z, 2 * a, h, 2 * b, 0, lacet, 0, mat, couleur);
        nbLointain++;
        if (h < 32 && Math.max(a, b) < 45 && Math.min(a, b) > 2.5) {
          const pente = Math.min(Math.min(a, b) * TAN_P, 3.2);
          poser('box', x, y0 + h + pente / 2, z, 2 * a + 0.4, pente, 2 * b + 0.4, 0, lacet, 0, MAT.MAT, fois(TUILES[Math.floor(hacher(k, 47) * TUILES.length)], 0.95));
          nbLointain++;
        }
      };
      const hauteurPlausible = (k, x, z) => {
        // De quatre à sept étages près du port et du centre, plus bas sur les collines du sud et de l'est.
        const loin = longueur(x, z), et = 3 + Math.floor(hacher(k, 13) * (loin > 1100 ? 3 : 4.6));
        return 4.4 + (et - 1) * 3.15 + (hacher(k, 17) - 0.5) * 1.2;
      };
      const couleurDe = k => fois(ENDUITS[Math.floor(hacher(k, 23) * ENDUITS.length)], 0.97);
      // Le bâti du plan entre le bord du décor et celui des données : à 9 îlots, l'anneau de 480 à 610 m.
      if (D < LIMITE - 1) {
        for (let k = 0; k < P.batiments.length; k++) {
          const b = P.batiments[k];
          if (b.contour) continue;
          const p = b.points;
          let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
          for (let q = 0; q < p.length; q += 2) { if (p[q] < x0) x0 = p[q]; if (p[q] > x1) x1 = p[q]; if (p[q + 1] < z0) z0 = p[q + 1]; if (p[q + 1] > z1) z1 = p[q + 1]; }
          if (!(x1 < -D || x0 > D || z1 < -D || z0 > D)) continue;
          if (aire(p) < 12) continue;
          const bx = boiteMinimale(p);
          if (!bx) continue;
          const h = b.connue ? b.hauteur : hauteurPlausible(k, bx.x, bx.z);
          bloc(bx.x, bx.z, bx.a, bx.b, lacetDe(bx.ux, bx.uz), Math.max(3, h - (b.connue ? b.base : 0)), b.connue ? b.base : 0, k, b.couleur || couleurDe(k), MAT.FACADE - 0.45 + hacher(k, 53) * 0.9);
        }
      }
      // Les boîtes du bâti lointain (centre, demi-côtés a ≥ b, angle de l'axe a, hauteur ; 0 si OSM ne la dit pas).
      const Bx = LZ.boites;
      for (let k = 0, o = 0; o < Bx.length; k++, o += 6) {
        const x = Bx[o], z = Bx[o + 1], a = Bx[o + 2], b = Bx[o + 3], ang = Bx[o + 4];
        if (a < 1 || b < 1 || !dansZone(x, z)) continue;
        const h = Bx[o + 5] > 0 ? Bx[o + 5] : hauteurPlausible(k + 7000, x, z);
        bloc(x, z, a, b, -ang, h, colline(x, z), k + 7000, couleurDe(k + 7000), MAT.FACADE - 0.45 + hacher(k, 59) * 0.9);
      }
      // La colline de la Garde : roche et garrigue.
      if (som) {
        poser('sphere', som.x, 0, som.z, 2 * HA, 2 * som.altitude, 2 * HB, 0, 0, 0, MAT.ROCHE, [0.58, 0.56, 0.48]);
        poser('sphere', som.x + 60, -6, som.z + 40, 2 * HA * 0.55, 2 * som.altitude * 0.96, 2 * HB * 0.5, 0, -0.3, 0, MAT.HERBE, [0.40, 0.44, 0.30]);
        poser('sphere', som.x - 70, -6, som.z - 30, 2 * HA * 0.45, 2 * som.altitude * 0.94, 2 * HB * 0.45, 0, 0.4, 0, MAT.HERBE, [0.38, 0.42, 0.29]);
        nbLointain += 3;
      }
      // Les monuments nommés du lointain : leurs bâtiments gardent leur emprise ; le modèle les habille.
      const MODELES = {
        major: { couleur: [0.86, 0.82, 0.72], bande: [0.36, 0.44, 0.38], h: 22, coupoles: 5 },
        'fort-saint-jean': { couleur: PIERRE_FORT, h: 14, merlons: true },
        'fort-saint-nicolas': { couleur: PIERRE_FORT, h: 12, merlons: true },
        'saint-laurent': { couleur: PIERRE_BLONDE, h: 11, fleche: 1 },
        'saint-victor': { couleur: [0.80, 0.70, 0.58], h: 16, merlons: true },
        garde: { couleur: [0.88, 0.85, 0.78], bande: [0.40, 0.46, 0.40], h: 8, statue: true },
        'villa-mediterranee': { couleur: [0.92, 0.92, 0.90], h: 19 },
        mucem: { couleur: [0.30, 0.30, 0.31], h: 18, toit: [0.66, 0.66, 0.64] },
        'porte-aix': { couleur: [0.90, 0.84, 0.72], h: 18, arc: true },
        reformes: { couleur: [0.80, 0.78, 0.74], h: 18, fleche: 2 },
      };
      const parRepere = LZ.reperes.map(() => []);
      for (const b of LZ.batiments) if (!b.contour && b.repere >= 0 && b.repere < parRepere.length) parRepere[b.repere].push(b);
      LZ.reperes.forEach((rp, ir) => {
        const md = MODELES[rp.modele] || { couleur: PIERRE_BLONDE, h: 12 };
        let haut = null;            // la boîte la plus haute : le clocher, la tour, la statue
        for (const b of parRepere[ir]) {
          const p = b.points, A = aire(p);
          if (A < 6) continue;
          const liste = A > 600 ? decomposer(p, 4).map(boiteDe).filter(Boolean) : [boiteMinimale(p)].filter(Boolean);
          const h = b.connue ? b.hauteur : md.h, y0 = (b.connue ? b.base : 0) + colline(rp.x, rp.z);
          for (const bx of liste) {
            let { a, b: bb, ux, uz } = bx;
            if (bb > a) { const t = a; a = bb; bb = t; const wx = -uz; uz = ux; ux = wx; }
            const lacet = lacetDe(ux, uz), hh = Math.max(2.5, h - (b.connue ? b.base : 0));
            if (md.arc) {
              // La porte d'Aix : deux piles, l'arc, l'attique.
              const p2 = repere(bx.x, bx.z, lacet);
              for (const s of [-1, 1]) objets.push(p2('box', s * a * 0.68, 0, y0, a * 0.64, hh * 0.72, 2 * bb, md.couleur, MAT.BETON, null, false));
              objets.push(p2('box', 0, 0, y0 + hh * 0.56, 2 * a * 0.4, hh * 0.16, 2 * bb, md.couleur, MAT.BETON, null, false));
              objets.push(p2('box', 0, 0, y0 + hh * 0.72, 2 * a + 0.4, hh * 0.28, 2 * bb + 0.4, fois(md.couleur, 0.96), MAT.BETON, null, false));
              nbLointain += 4;
              continue;
            }
            poser('box', bx.x, y0 + hh / 2, bx.z, 2 * a, hh, 2 * bb, 0, lacet, 0, MAT.PAVE, b.couleur || md.couleur);
            nbLointain++;
            if (md.bande && hh > 8) for (const t of [0.42, 0.74]) {
              poser('box', bx.x, y0 + hh * t, bx.z, 2 * a + 0.3, Math.min(1.4, hh * 0.06), 2 * bb + 0.3, 0, lacet, 0, MAT.MAT, md.bande);
              nbLointain++;
            }
            if (md.toit) { poser('box', bx.x, y0 + hh + 0.3, bx.z, 2 * a - 1, 0.6, 2 * bb - 1, 0, lacet, 0, MAT.MAT, md.toit); nbLointain++; }
            if (md.merlons && hh > 6) {
              // Créneaux : un merlon tous les 4 m sur les deux grands côtés.
              const p2 = repere(bx.x, bx.z, lacet), n = Math.min(14, Math.floor(2 * a / 4));
              for (let q = 0; q < n; q++) for (const s of [-1, 1]) objets.push(p2('box', -a + 2 + q * 4, s * (bb - 0.5), y0 + hh, 1.8, 1.4, 1.0, fois(md.couleur, 0.9), MAT.BETON));
              nbLointain += 2 * n;
            }
            if (!haut || y0 + hh > haut.y) haut = { x: bx.x, z: bx.z, a, b: bb, lacet, y: y0 + hh, aire: a * bb };
          }
        }
        if (!haut) return;
        const p2 = repere(haut.x, haut.z, haut.lacet);
        if (md.coupoles) {
          // La Major : coupoles sur les plus grandes boîtes, avec leur lanterne.
          const boites = [];
          for (const b of parRepere[ir]) if (aire(b.points) > 150) { const bx = boiteMinimale(b.points); if (bx) boites.push([bx, b]); }
          boites.sort((u, v) => v[0].a * v[0].b - u[0].a * u[0].b);
          for (const [bx, b] of boites.slice(0, md.coupoles)) {
            const r0 = Math.min(bx.a, bx.b) * 0.8, y = (b.connue ? b.hauteur : md.h);
            poser('cylinder', bx.x, y + 1.5, bx.z, 2 * r0, 3, 2 * r0, 0, 0, 0, MAT.PAVE, md.couleur);
            poser('sphere', bx.x, y + 3 + r0 * 0.1, bx.z, 2 * r0, 2 * r0 * 1.05, 2 * r0, 0, 0, 0, MAT.BETON, [0.42, 0.50, 0.44]);
            poser('cylinder', bx.x, y + 3 + r0 * 1.15, bx.z, 1.8, 3.2, 1.8, 0, 0, 0, MAT.PAVE, md.couleur);
            nbLointain += 3;
          }
        }
        if (md.fleche) {
          // Clochers à flèche : un (Saint-Laurent) ou deux (les Réformés) sur la plus haute boîte.
          const cote = Math.min(2 * haut.b, 6);
          for (let q = 0; q < md.fleche; q++) {
            const u = md.fleche === 2 ? (q ? 1 : -1) * Math.max(haut.a - cote / 2, 0) : 0;
            objets.push(p2('box', u, 0, haut.y, cote, md.fleche === 2 ? 12 : 6, cote, md.couleur, MAT.PAVE, null, false));
            objets.push(p2('cone', u, 0, haut.y + (md.fleche === 2 ? 12 : 6), cote * 0.95, md.fleche === 2 ? 22 : 9, cote * 0.95, fois(md.couleur, 0.85), MAT.BETON));
            nbLointain += 2;
          }
        }
        if (md.statue) {
          // Notre-Dame de la Garde : la Bonne Mère dorée au sommet du clocher, sur son socle.
          objets.push(p2('cylinder', 0, 0, haut.y, 4.4, 5, 4.4, md.couleur, MAT.PAVE, null, false));
          objets.push(p2('cone', 0, 0, haut.y + 5 + 5.5, 2.6, 5.5, 2.6, [1.0, 0.80, 0.34], MAT.METAL));
          objets.push(p2('sphere', 0, 0, haut.y + 5 + 10.2, 1.7, 2.2, 1.7, [1.0, 0.82, 0.38], MAT.METAL));
          nbLointain += 3;
        }
      });
    })();
    marquer('lointain');

    // ---- 15. Circulation : points au hasard, itinéraires, carrefours ; grille praticable. ----
    function pointAuHasard(rd, x, z, rayon) {
      for (let essai = 0; essai < 64; essai++) {
        const a = rd() * DEUX_PI, d = Math.sqrt(rd()) * rayon;
        const p = accrocher(x + cosinus(a) * d, z + sinus(a) * d, 1);
        if (praticable(p[0], p[1])) return p;
      }
      return accrocher(x, z, 1);
    }
    /** Étapes d'un trajet praticable (cases de 4 m, plus court chemin, puis lignes droites) ; arrivée comprise. */
    function itineraire(x0, z0, x1, z1) {
      [x0, z0] = accrocher(x0, z0);
      [x1, z1] = accrocher(x1, z1);
      const caseNav = (x, z) => {
        const i = borner(Math.floor((x - navX0) / 4), 0, nnx - 1), j = borner(Math.floor((z - navZ0) / 4), 0, nnz - 1);
        const c = i + j * nnx;
        if (navPiece.masque[c]) return c;
        let best = -1, dmin = Infinity;
        for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= nnx || b >= nnz || !navPiece.masque[a + b * nnx]) continue;
          if (di * di + dj * dj < dmin) { dmin = di * di + dj * dj; best = a + b * nnx; }
        }
        return best;
      };
      const ca = caseNav(x0, z0), cb = caseNav(x1, z1);
      if (ca < 0 || cb < 0 || ca === cb) return [[x1, z1]];
      const N2 = nnx * nnz, prec = new Int32Array(N2).fill(-1), file = new Int32Array(N2);
      let tete = 0, queue = 0;
      file[queue++] = ca; prec[ca] = ca;
      while (tete < queue && prec[cb] < 0) {
        const c = file[tete++], i = c % nnx, j = (c / nnx) | 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= nnx || b >= nnz) continue;
          const v = a + b * nnx;
          if (prec[v] >= 0 || !navPiece.masque[v]) continue;
          prec[v] = c; file[queue++] = v;
        }
      }
      if (prec[cb] < 0) return [[x1, z1]];
      const chemin = [];
      for (let c = cb; c !== ca; c = prec[c]) chemin.push(c);
      chemin.push(ca);
      chemin.reverse();
      const centreNav = c => [navX0 + (c % nnx) * 4 + 2, navZ0 + ((c / nnx) | 0) * 4 + 2];
      const voit = (a, b) => {
        const L = longueur(b[0] - a[0], b[1] - a[1]), nb = Math.max(1, Math.ceil(L));
        for (let k = 0; k <= nb; k++) if (!praticable(a[0] + (b[0] - a[0]) * k / nb, a[1] + (b[1] - a[1]) * k / nb)) return false;
        return true;
      };
      const etapes = [];
      let ici = [x0, z0], k = 0;
      while (k < chemin.length) {
        let loin2 = k;
        for (let q = chemin.length - 1; q > k; q--) if (voit(ici, centreNav(chemin[q]))) { loin2 = q; break; }
        if (loin2 === k) loin2 = k + 1;
        if (loin2 >= chemin.length) break;
        ici = centreNav(chemin[loin2]);
        if (loin2 === chemin.length - 1) break;
        etapes.push(ici);
        k = loin2;
      }
      etapes.push([x1, z1]);
      return etapes;
    }
    /** Carrefours tirés au hasard, hors des zones réservées. */
    const listeCarrefours = [];
    {
      const degre = new Map();
      for (const a of aretes) { degre.set(a.a, (degre.get(a.a) || 0) + 1); degre.set(a.b, (degre.get(a.b) || 0) + 1); }
      for (const [id, d] of degre) {
        if (d < 3) continue;
        const [x, z] = noeuds[id];
        if (!dedans(x, z, -10) || !surChaussee(x, z)) continue;
        if (options.excludeIntersection?.(x, z)) continue;
        listeCarrefours.push([x, z]);
      }
    }
    function carrefours(rd, nb) {
      const choix = [];
      for (let essai = 0; choix.length < nb && essai < 500 && listeCarrefours.length; essai++) {
        const c = listeCarrefours[Math.floor(rd() * listeCarrefours.length)];
        if (choix.some(([x, z]) => longueur(x - c[0], z - c[1]) < 120)) continue;
        choix.push(c.slice());
      }
      return choix;
    }
    /** Grille de cases (cellule m) : 1 si le centre de la case est praticable ; chaussee : 1 s'il est sur une chaussée. */
    function grillePraticable(cellule = 4) {
      const nx = Math.ceil((etendue.x1 - etendue.x0) / cellule), nz = Math.ceil((etendue.z1 - etendue.z0) / cellule);
      const cases = new Uint8Array(nx * nz), surVoie = new Uint8Array(nx * nz);
      for (let j = 0; j < nz; j++) {
        const z = etendue.z0 + (j + 0.5) * cellule;
        for (let i = 0; i < nx; i++) {
          const k = caseDe(TP, etendue.x0 + (i + 0.5) * cellule, z);
          if (k >= 0 && prat[k]) { cases[i + j * nx] = 1; surVoie[i + j * nx] = chaussee[k]; }
        }
      }
      return { nx, nz, x0: etendue.x0, z0: etendue.z0, cellule, cases, chaussee: surVoie };
    }
    const sol = () => 0;
    const placeCentre = accrocher(AM.place[0], AM.place[1], 4);

    const emprises = [];
    for (const bat of bats) {
      if (bat.souleve) continue;
      for (const bx of bat.boites) {
        if (!dedans(bx.x, bx.z, 40)) continue;
        emprises.push({ x: Math.round(bx.x * 100) / 100, z: Math.round(bx.z * 100) / 100, lx: Math.round(2 * bx.a * 100) / 100, lz: Math.round(2 * bx.b * 100) / 100,
          lacet: lacetDe(bx.ux, bx.uz), h: bat.h });
      }
    }
    chrono('fin');
    const nbPrat = prat.reduce((s, v) => s + v, 0);
    const comptes = { batiments: bats.length, boites: boites.length, retaillees, otees, corps: nbCorps, pans: nbPans, pignons: nbPignons, genoises: nbGenoises,
      acroteres: nbAcroteres, bateaux: nbBateaux, reverberes: nbReverberes, mobilier: nbMobilier, deuxRoues: places2R.length, monuments: nbMonuments, lointain: nbLointain, arbres: nbArbres, abribus: abris.length, objets: objets.length,
      mobiles: mobilier.length, navLibres: navPiece.taille, praticable: nbPrat, parSection };
    ms.total = Math.round((maintenant() - t00) * 10) / 10;

    const ville = {
      type: 'reelle', nom, ville: P.nom, ilots, N: ilots, attribution: P.attribution, licence: P.licence, etendue, objets, MAT,
      mobilier, immeubles, obstacles,
      accrocher, praticable, surChaussee, sol, itineraire, pointAuHasard, carrefours, hasard, grillePraticable,
      place: placeCentre, rues: { noeuds, aretes }, eau: eaux.map(e => e.points), places, parcs, emprises,
      mesures: { ms, comptes },
    };
    if (options.buildings) ville.batiments = bats.filter(b => !b.souleve && b.boites.length).map(b => ({
      id: String(b.k), h: b.h, public: b.hote || b.monument >= 0,
      boites: b.boites.map(q => ({ x: q.x, z: q.z, lx: q.a * 2, lz: q.b * 2, lacet: lacetDe(q.ux, q.uz) }))
    }));
    // Les trames internes, pour les vérifications seulement (options.trames).
    if (options.trames) ville.trames = { L: W, n, libre, ouvert, piece1, coeur, prat, chaussee, d2, terre, bati, TD };
    return ville;
  }

  /** Carte Canvas 2D indépendante du rendu 3D. width et height utilisent les unités
   * du contexte. center est un couple [x,z] en mètres, zoom un facteur ≥ 1.
   * Renvoie les deux projections pour le survol et les annotations de l'hôte. */
  function draw(ctx, plan = load(), {
    width = ctx.canvas.width, height = ctx.canvas.height, center = [0, 0], zoom = 1, labels = true
  } = {}) {
    if (![width, height, zoom, center[0], center[1]].every(Number.isFinite) || width <= 0 || height <= 0 || zoom < 1)
      throw new RangeError('Dimensions ou cadrage hors limites');
    const { x0, x1, z0, z1 } = plan.etendue;
    const footer = width >= 430 ? 23 : 36;
    const visible = Math.max(1, height - footer);
    const scale = Math.max(width / (x1 - x0), visible / (z1 - z0)) * zoom;
    const ox = borner(width / 2 - center[0] * scale, width - x1 * scale, -x0 * scale);
    const oy = borner(visible / 2 - center[1] * scale, visible - z1 * scale, -z0 * scale);
    const project = (x, z) => [ox + x * scale, oy + z * scale];
    const unproject = (x, y) => [(x - ox) / scale, (y - oy) / scale];

    ctx.save();
    try {
      ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
      ctx.fillStyle = '#ede7d7'; ctx.fillRect(0, 0, width, height);
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.save();
      ctx.translate(ox, oy); ctx.scale(scale, scale);
      function path(p, close) {
        ctx.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i+1]);
        if (close) ctx.closePath();
      }
      function area(p, color) {
        ctx.beginPath();
        path(p.points, true);
        for (const hole of p.trous) path(hole, true);
        ctx.fillStyle = color; ctx.fill('evenodd');
      }
      for (const p of plan.espaces) {
        const park = ['parc', 'bois', 'jardin', 'terrain', 'pelouse'].includes(p.sorte);
        area(p, park ? '#a4bf9e' : '#f7f3e7');
      }
      function line(p, w, color) {
        ctx.beginPath(); path(p.points, false);
        ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke();
      }
      for (const r of plan.rues) {
        const type = sorteVoie(r);
        if (!type || r.pont) continue;
        line(r, VOIES[type][0], '#fffdf6');
      }
      for (const e of plan.eau) {
        area(e, '#508e94'); ctx.strokeStyle = '#386d73'; ctx.lineWidth = 2; ctx.stroke();
      }
      for (const r of plan.rues) {
        if (r.classe === 'jetee') line(r, 2.3, '#d6e0cb');
        if (r.pont) line(r, 5, '#fffdf6');
      }
      // Les hauteurs déclarées assombrissent les grands immeubles. Les contours
      // en doublon sont ignorés comme dans le volume procédural.
      ctx.lineWidth = .58 / scale; ctx.strokeStyle = '#f9f2df';
      for (const b of plan.batiments) {
        if (b.contour) continue;
        area(b, !b.connue ? '#c8bda8' : b.hauteur > 20 ? '#988d7c' : '#b4a58e');
        ctx.stroke();
      }
      ctx.restore();

      const ink = '#163f42', paper = '#fffdf4', rust = '#90351c';
      const reserved = [[width-52, 0, width, 65], [0, visible-46, 135, visible]];
      const unit = borner(Math.round(Math.min(width, visible) / 37), 11, 16);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      function label(r) {
        const water = r.sorte === 'port', district = r.sorte === 'quartier', text = r.nom;
        const [px, py] = project(r.x, r.z);
        const size = water ? unit + 5 : district ? unit + 2 : unit;
        ctx.font = water || district ? 'italic bold ' + size + 'px Georgia, serif' : '600 ' + size + 'px system-ui, sans-serif';
        const w = ctx.measureText(text).width + 11, h = size + 8;
        const x = px, y = water || district ? py : py - h * .5 - 8;
        const xA = x - w / 2, xB = x + w / 2, yA = y - h / 2, yB = Math.max(y + h / 2, py+5);
        if (xA < 7 || xB > width-7 || yA < 7 || yB > visible-6) return;
        if (reserved.some(([a,b,c,d]) => !(xA > c+6 || xB < a-6 || yA > d+5 || yB < b-5))) return;
        reserved.push([xA,yA,xB,yB]);
        if (water || district) {
          ctx.lineWidth = 4; ctx.strokeStyle = water ? '#326c74' : paper;
          ctx.strokeText(text, x, y); ctx.fillStyle = water ? paper : ink;
        } else {
          ctx.fillStyle = paper; ctx.fillRect(xA, yA, w, h);
          ctx.beginPath(); ctx.arc(px, py, 4, 0, DEUX_PI);
          ctx.lineWidth = 2; ctx.strokeStyle = paper; ctx.stroke(); ctx.fillStyle = rust; ctx.fill();
        }
        ctx.fillText(text, x, y);
      }
      if (labels) {
        for (const [sorte, name] of [['port','Vieux-Port'], ['quartier','Le Panier'], ['quartier','Belsunce'],
          ['mairie','Hôtel de ville'], ['theatre','Opéra de Marseille'], ['marche','Marché aux Poissons'],
          ['monument','Port antique'], ['quartier','Noailles'], ['theatre','La Criée'], ['musee','Musée Cantini'],
          ['jardin','Jardin Velten'], ['quartier','Les Grands Carmes']]) {
          const r = plan.reperes.find(p => p.sorte === sorte && p.nom === name);
          if (r) label(r);
        }
      }
      ctx.fillStyle = paper; ctx.fillRect(width-43, 10, 32, 46);
      ctx.fillStyle = ink; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.fillText('N', width-27, 21);
      ctx.beginPath(); ctx.moveTo(width-27, 29); ctx.lineTo(width-19, 50); ctx.lineTo(width-27, 45);
      ctx.lineTo(width-35, 50); ctx.closePath(); ctx.fill();
      const metres = [500, 200, 100, 50, 20, 10, 5, 2, 1].find(m => m * scale <= 103) || 1;
      const bar = metres * scale;
      ctx.fillStyle = paper; ctx.fillRect(11, visible-43, bar+18, 33);
      ctx.fillStyle = ink; ctx.fillText(metres + ' m', 20+bar/2, visible-32);
      ctx.fillRect(20, visible-24, bar, 2);
      for (const x of [20, 20+bar]) ctx.fillRect(x-1, visible-27, 2, 7);
      ctx.fillStyle = '#f6f5ee'; ctx.fillRect(0, visible, width, footer);
      ctx.fillStyle = ink; ctx.font = '11px system-ui, sans-serif';
      const rights = '© OpenStreetMap · ODbL 1.0', source = 'OpenFreeMap · OpenMapTiles';
      if (footer === 23) ctx.fillText(rights + '   /   ' + source, width/2, visible+11, width-6);
      else {
        ctx.fillText(rights, width/2, visible+10, width-6);
        ctx.fillText(source, width/2, visible+25, width-6);
      }
    } finally { ctx.restore(); }
    return { scale, project, unproject };
  }

  const api = Object.freeze({ version, index, load, compose, geometry, draw, landmarks, materials: MAT });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else host.FerroAtlas = api;
})(globalThis);
