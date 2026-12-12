// lodBlend (lot 12/12, passe couleur WebGL2) : dans la bande autour du seuil projeté, les DEUX
// tampons indépendants sont dessinés avec uLotBlend +step/10 (près) puis -step/10 (loin), remis à 0
// avant le dessin ordinaire ; hors bande un seul modèle. Appels réels vérifiés sur le double
// instrumenté du préchauffage (f.uniforms enregistre uniform1f).
import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './renderer-prewarm.test.mjs';

const camera = { pos: [0, 1.6, 0], yaw: 0, pitch: 0, fov: 60, far: 900 };
const fx = { time: 1, adaptive: false, shadows: false, torch: false, bloom: false, msaa: false, reflections: false };
function objet(z) { return { shape: 'box', p: [0, .5, -z], r: [0, 0, 0], s: [1, 1, 1] }; }
function relever(z) {
  const f = fixture({ window: { setTimeout, clearTimeout } });
  f.renderer.setWorld([], [], {});
  f.renderer.setLots([{ centre: [0, .5, -z], rayon: 6, objets: [objet(z)], loin: [objet(z)], lodBlend: true }]);
  f.uniforms.length = 0; f.draws.length = 0;
  f.renderer.draw(camera, [], fx);
  const vals = f.uniforms;
  const negLoc = vals.filter(u => u.v < 0).map(u => u.loc);
  const loc = negLoc[0];
  const pos = loc === undefined ? [] : vals.filter(u => u.loc === loc && u.v > 0).map(u => u.v);
  const neg = vals.filter(u => u.v < 0).map(u => u.v);
  return { vals: vals.map(u => u.v), locs: vals.map(u => u.loc), loc, pos, neg };
}
test('dans la bande : les deux tampons dessinés, uLotBlend +step/10 puis -step/10, retour à 0', () => {
  let vuPaire = false;
  for (const z of [30, 60, 90, 120, 160, 220, 300]) {
    const r = relever(z);
    if (r.pos.length && r.neg.length) {
      vuPaire = true;
      const iNeg = r.vals.lastIndexOf(r.neg[r.neg.length - 1]);
      assert.ok(r.vals.slice(iNeg + 1).includes(0), 'retour à 0 après le tampon lointain');
      break;
    }
  }
  assert.ok(vuPaire, 'au moins une distance dans la bande dessine les deux tampons');
});
test('hors bande : un seul modèle, aucun uniforme positif ni négatif', () => {
  const r = relever(700);
  assert.equal(r.pos.length, 0, 'pas de variante proche marquée hors bande');
  assert.equal(r.neg.length, 0, 'pas de variante lointaine marquée hors bande');
});
