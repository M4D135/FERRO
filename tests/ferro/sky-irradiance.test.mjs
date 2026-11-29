import assert from 'node:assert/strict';
import test from 'node:test';
import '../../src/ferro/render-shared.js';

const {skyIrradiance} = globalThis.FRender.shared;
const luma = c => .2126*c[0] + .7152*c[1] + .0722*c[2];
const weather = () => ({
  skyTop: Float32Array.of(.13,.32,.68),
  skyBottom: Float32Array.of(.75,.52,.38),
  ambient: Float32Array.of(.30,.32,.36)
});

test('ordre 2 proche de l’intégrale du vrai ciel diffus et du sol sur cinq orientations', () => {
  const w=weather(), sh=skyIrradiance(w);
  const exposure=luma(w.ambient)/(luma(w.skyBottom)+(luma(w.skyTop)-luma(w.skyBottom))*2/2.55);
  for (const y of [-1,-.6,0,.6,1]) {
    const horizontal=Math.sqrt(1-y*y), reference=[0,0,0], samples=8192;
    for (let k=0;k<samples;k++) {
      const mu=2*(k+.5)/samples-1, angle=k*Math.PI*(3-Math.sqrt(5));
      const cosine=Math.max(0,y*mu+horizontal*Math.sqrt(1-mu*mu)*Math.cos(angle));
      for(let i=0;i<3;i++) {
        const sky=mu>=0 ? exposure*(w.skyBottom[i]+(w.skyTop[i]-w.skyBottom[i])*mu**.55) : w.ambient[i]*[.44,.39,.33][i];
        reference[i]+=4/samples*sky*cosine;
      }
    }
    for(let i=0;i<3;i++) {
      const value=sh.c0[i]+y*sh.c1[i]+(.5*(3*y*y-1))*sh.c2[i];
      assert.ok(Math.abs(value-reference[i])<.012, 'normale '+y+' canal '+i+' : '+value+' / '+reference[i]);
    }
  }
});

test('changement de météo et nuit noire sans nouvelle allocation des coefficients', () => {
  const w=weather(), sh=skyIrradiance(w), c1=sh.c1, initial=Array.from(c1);
  assert.equal(skyIrradiance(w),sh);
  w.skyTop[2]*=.5;
  assert.equal(skyIrradiance(w).c1,c1);
  assert.notDeepEqual(Array.from(c1),initial);
  for (const v of [w.skyTop,w.skyBottom,w.ambient]) v.fill(0);
  skyIrradiance(w);
  assert.deepEqual([...sh.c0,...sh.c1,...sh.c2],[0,0,0,1,0,0,0,0,0,0]);
});
