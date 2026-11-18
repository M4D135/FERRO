// Verdict de la détection graphique du premier lancement (profil retenu seulement : aucune durée n'est relevée).
(async () => {
  const r = await BITUME_JEU.detecterGraphismes(false);
  const refus = r && Array.isArray(r.mesures) ? r.mesures.map(m => ({ profil: m.profil ?? m.nom ?? null, accepte: m.accepte ?? m.ok ?? null })) : null;
  return { moteur: window.FERRO ? FERRO.version : null, statut: r && r.statut, selection: r && r.selection, motif: r && r.motif || null, profils: refus };
})()
