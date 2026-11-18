// Séquence déterministe de BITUME pour comparer deux builds image par image (empreinte SHA-256 de la toile 3D lue
// dans la tâche même du rendu). La boucle du jeu est gelée puis menée pas à pas avec des instants commandés ; le hasard
// est réamorcé avant chaque référence. Compte et regarde seulement : aucune durée n'est relevée.
(async () => {
  const PRECHAUFFER = true, OPTIONS = { reserve: { effects: 2048 } }, PAS = 1000 / 30, IMAGES = 60;
  const J = BITUME_JEU, R = J.rendu, gl = R.gl, canvas = gl.canvas;
  if (window.FPhysX && FPhysX.init) { try { await FPhysX.init(); } catch (e) { /* pièces en parabole, des deux côtés */ } }
  const vraiRAF = window.requestAnimationFrame.bind(window), image = () => new Promise(r => vraiRAF(r));
  let gel = true; const file = [];
  window.requestAnimationFrame = cb => (gel && cb.name === 'image') ? (file.push(cb), 0) : vraiRAF(cb);
  await image(); await image(); await image();
  const vraiDraw = R.draw; let dernier = null; R.draw = function (c, d, f) { dernier = [c, d, f]; return vraiDraw(c, d, f); };
  const lire = () => { const w = canvas.width, h = canvas.height, px = new Uint8Array(w * h * 4), fb = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); return px; };
  const empreinte = async px => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', px)), b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  const sortie = { moteur: window.FERRO ? FERRO.version : null, prechauffer: PRECHAUFFER, file: file.length, scenes: {} };
  for (const [nom, options] of [['soleil', { circuit: 0, qualite: 'high' }], ['pluie', { circuit: 2, qualite: 'high', meteo: 'pluie' }]]) {
    let graine = 17017; Math.random = () => { graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0; return graine / 4294967296; };
    J.reference(options);
    const r = { empreintes: [], prewarm: null, creations: [] }; let t = 1000;
    for (let k = 0; k < IMAGES; k++) {
      t += PAS;
      // Après la première image du niveau : prewarm, puis l'image suivante du jeu dans la même tâche.
      if (PRECHAUFFER && k === 1 && R.prewarm) { const [c, d, f] = dernier; const p = R.prewarm(c, d, f, OPTIONS); p.then(rep => { r.prewarm = { variants: rep.variants, creations: rep.creations, fallback: rep.fallback }; }); }
      for (const cb of file.splice(0)) cb(t);
      const px = lire(); r.empreintes.push(await empreinte(px)); if (R.stats.creations !== undefined) r.creations.push(R.stats.creations);
    }
    for (let i = 0; i < 20 && PRECHAUFFER && !r.prewarm; i++) await image();
    r.taille = canvas.width + 'x' + canvas.height; r.phase = J.session.course.phase; r.s = +J.session.course.joueur.etat.s.toFixed(3);
    sortie.scenes[nom] = r;
  }
  return sortie;
})()
