// Diagnostic : d'où viennent les créations comptées pendant les images du jeu (stats.creations) ?
// Enveloppe les créations d'objets GL et les tailles passées à bufferData, avec la pile d'appel, et les appels à
// resize. Les tailles sont suivies dès l'écran titre ; seuls les événements survenus pendant R.draw sont notés.
(async () => {
  const J = BITUME_JEU, R = J.rendu, gl = R.gl;
  const vraiRAF = window.requestAnimationFrame.bind(window), image = () => new Promise(r => vraiRAF(r));
  const attendre = async n => { for (let i = 0; i < n; i++) await image(); };
  let dans = false; const journal = new Map(), redimensions = [];
  const noter = genre => { if (!dans) return; const pile = (new Error().stack || '').split('\n').slice(3, 6).map(l => l.trim().replace(/^at /, '').replace(/ \(.*\)$/, '')).join(' < ');
    const cle = genre + ' :: ' + pile; journal.set(cle, (journal.get(cle) || 0) + 1); };
  for (const nom of ['createBuffer', 'createTexture', 'createFramebuffer', 'createRenderbuffer', 'createProgram', 'createShader', 'createVertexArray']) {
    const vrai = gl[nom].bind(gl); gl[nom] = (...a) => { noter(nom); return vrai(...a); };
  }
  const tailles = new WeakMap(), vraiData = gl.bufferData.bind(gl);
  gl.bufferData = (cible, donnees, usage, ...reste) => {
    if (typeof donnees === 'number') { const b = gl.getParameter(cible === gl.ARRAY_BUFFER ? gl.ARRAY_BUFFER_BINDING : gl.ELEMENT_ARRAY_BUFFER_BINDING), avant = b && tailles.get(b);
      if (b && avant !== undefined && donnees > avant) noter('agrandissement ' + avant + ' -> ' + donnees); if (b) tailles.set(b, donnees); }
    return vraiData(cible, donnees, usage, ...reste);
  };
  const vraiResize = R.resize; R.resize = (...a) => { redimensions.push(JSON.stringify(a)); return vraiResize(...a); };
  const vraiDraw = R.draw; let dernier = null; R.draw = function (c, d, f) { dernier = [c, d, f]; dans = true; try { return vraiDraw(c, d, f); } finally { dans = false; } };
  await attendre(10);
  const sortie = {};
  const lot = async (nom, options, avant, apres, prechauffer) => {
    R.resetStats(); journal.clear(); redimensions.length = 0; J.reference(options); const resizeReference = redimensions.splice(0);
    await attendre(avant); const r = { creationsAvant: R.stats.creations, origineAvant: Object.fromEntries(journal), resizeReference, cible: gl.canvas.width + 'x' + gl.canvas.height };
    journal.clear();
    if (prechauffer) { const [c, d, f] = dernier; const p = R.prewarm(c, d, f, prechauffer); vraiDraw(c, d, f); const rep = await p; r.prewarm = { variants: rep.variants, creations: rep.creations, bytes: rep.bytes, fallback: rep.fallback }; }
    R.resetStats(); journal.clear(); await attendre(apres);
    Object.assign(r, { creationsApres: R.stats.creations, images: apres, origineApres: Object.fromEntries(journal), resizePendant: redimensions.splice(0) });
    sortie[nom] = r;
  };
  // PLAN : null = sans prewarm, sinon les options de prewarm (une page neuve par plan).
  const PLAN = { reserve: { effects: 4096 } };
  await lot('soleil', { circuit: 0, qualite: 'high' }, PLAN ? 2 : 30, 240, PLAN);
  await lot('pluie', { circuit: 2, qualite: 'high', meteo: 'pluie' }, PLAN ? 2 : 30, 240, PLAN);
  return sortie;
})()
