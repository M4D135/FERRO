// Contrôle de FERRO 0.3.10 dans une copie de BITUME (page-essai.mjs). Compte et regarde, ne chronomètre rien :
// les champs de durée du rapport de prewarm ne sont pas renvoyés.
(async () => {
  const J = BITUME_JEU, R = J.rendu, gl = R.gl, canvas = gl.canvas;
  const sortie = { moteur: window.FERRO ? FERRO.version : null, signatures: { prewarm: typeof R.prewarm, retain: typeof R.retain, resetStats: typeof R.resetStats, creations: typeof R.stats.creations }, scenes: [] };
  if (typeof R.prewarm !== 'function') return sortie;
  const vraiRAF = window.requestAnimationFrame.bind(window), image = () => new Promise(r => vraiRAF(r));
  // Gel de la boucle du jeu seulement (sa fonction s'appelle image) : les autres rappels, dont l'attente de prewarm, passent.
  let gel = false; const file = [];
  window.requestAnimationFrame = cb => (gel && cb.name === 'image') ? (file.push(cb), 0) : vraiRAF(cb);
  const geler = async () => { gel = true; await image(); await image(); };
  const degeler = () => { gel = false; for (const cb of file.splice(0)) vraiRAF(cb); };
  const vraiDraw = R.draw; let dernier = null, tracesJeu = 0;
  R.draw = function (c, d, f) { dernier = [c, d, f]; tracesJeu++; return vraiDraw(c, d, f); };
  const attendre = async n => { for (let i = 0; i < n; i++) await image(); };
  // Lecture du tampon d'image dans la tâche du rendu (preserveDrawingBuffer faux), cadre GL rendu tel quel.
  const lire = () => {
    const w = canvas.width, h = canvas.height, px = new Uint8Array(w * h * 4), fb = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    return { w, h, px };
  };
  const empreinte = async ({ w, h, px }) => {
    let nonNoirs = 0; for (let i = 0; i < px.length; i += 4) if (px[i] | px[i + 1] | px[i + 2]) nonNoirs++;
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', px));
    return { taille: w + 'x' + h, sha256: Array.from(d, b => b.toString(16).padStart(2, '0')).join(''), pixelsNonNoirs: nonNoirs };
  };
  const etat = () => { const s = R.stats; return { msaa: s.msaa, bloom: s.bloom, shadows: s.shadows, shadowMapSize: s.shadowMapSize, reflections: s.reflections, drawCalls: s.drawCalls, lotsVisibles: s.lotsVisibles, creations: s.creations }; };
  const resume = r => ({ variants: r.variants, draws: r.draws, drawCalls: r.drawCalls, triangles: r.triangles, lots: r.lots, nappes: r.nappes, subsets: r.subsets, creations: r.creations, bytes: r.bytes, keys: r.keys, fallback: r.fallback });

  async function scene(nom, options, imagesAvant, imagesApres, captures) {
    const r = { nom, options };
    R.resetStats(); J.reference(options); await attendre(imagesAvant);
    r.creationsAvantPrewarm = R.stats.creations; r.imagesAvant = imagesAvant;
    await geler(); r.tracesPendantGel = 0; const tracesGel = tracesJeu;
    const [cam, dyn, fx] = dernier;
    r.fx = { msaa: fx.msaa, bloom: fx.bloom, shadows: fx.shadows, shadowMapScale: fx.shadowMapScale, reflections: fx.reflections, sunOnly: fx.sunOnly, torch: fx.torch, adaptive: fx.adaptive };
    vraiDraw(cam, dyn, fx); const a = lire(), pngSans = captures ? canvas.toDataURL('image/png') : null; r.image = etat();
    vraiDraw(cam, dyn, fx); const b = lire();
    // prewarm puis l'image du jeu dans la même tâche : aucune image vide présentée.
    const promesse = R.prewarm(cam, dyn, fx); r.creationsJusteApresPrewarm = R.stats.creations; r.retainApresPrewarm = R.retain();
    vraiDraw(cam, dyn, fx); const c = lire(), pngApres = captures ? canvas.toDataURL('image/png') : null; r.creationsPremiereImage = R.stats.creations;
    r.prewarm = resume(await promesse);
    r.empreintes = { sans: await empreinte(a), sansBis: await empreinte(b), apres: await empreinte(c) };
    // Rendus explicites, chaque fonction coupée puis rallumée : aucune création attendue (cibles retenues).
    r.bascules = [];
    for (const v of [{ shadows: false }, { msaa: false }, { bloom: false }, { reflections: false }, { msaa: false, bloom: false }, { shadows: false, msaa: false, bloom: false, reflections: false }, {}]) {
      vraiDraw(cam, dyn, { ...fx, ...v }); r.bascules.push({ coupe: Object.keys(v).join('+') || 'aucune', ...etat() });
    }
    vraiDraw(cam, dyn, fx); r.empreintes.apresBascules = await empreinte(lire());
    r.tracesPendantGel = tracesJeu - tracesGel;
    r.identiques = { sansBis: r.empreintes.sans.sha256 === r.empreintes.sansBis.sha256, apres: r.empreintes.sans.sha256 === r.empreintes.apres.sha256, apresBascules: r.empreintes.sans.sha256 === r.empreintes.apresBascules.sha256 };
    if (captures) r.png = { sans: pngSans, apres: pngApres };
    degeler(); await attendre(imagesApres);
    r.creationsJeuApres = R.stats.creations; r.imagesApres = imagesApres; r.retainFin = R.retain(); r.imageJeu = etat();
    return r;
  }
  // Soleil : ombres, MSAA et halo ; 180 images de jeu ensuite, au-delà des 120 rendus de la libération à l'inactivité.
  sortie.scenes.push(await scene('soleil', { circuit: 0, qualite: 'high' }, 30, 180, false));
  // Pluie (reflets) d'abord sans nouveau prewarm : les cibles retenues par le premier doivent suffire.
  R.resetStats(); J.reference({ circuit: 2, qualite: 'high', meteo: 'pluie' }); await attendre(60);
  sortie.pluieSansNouveauPrewarm = { creations: R.stats.creations, images: 60, ...etat() };
  sortie.scenes.push(await scene('pluie', { circuit: 2, qualite: 'high', meteo: 'pluie' }, 30, 180, true));
  // Image figée finale (capture de page-essai) : la pluie après prewarm.
  await geler(); const [cam, dyn, fx] = dernier; vraiDraw(cam, dyn, fx);
  sortie.tracesJeu = tracesJeu;
  return sortie;
})()
