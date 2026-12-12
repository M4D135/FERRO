// Lot A de la mission « arbres sans saut de LOD » (12/12/2026) : hystérésis de la bascule des lots
// (entrée près à seuil − 8 %, sortie à seuil + 8 %) et poids de fondu trame (0..1, lissé sur ± 16 %
// du seuil) produits par resolve() de lotViewState. La dissolution entre niveaux côté dessin
// consommera entry.fondu (diff GLSL consigné au dossier lots-abc-20261212) ; ce gel garde les
// seuils et la monotonie du fondu pour qu'un refactor ne les déplace pas en silence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(source.replace('globalThis.FRender=','globalThis.shaders={VERT,FRAG,DEPTH_FRAG,POST_VERT,SKY_FRAG};globalThis.FRender='),context);
vm.runInContext(readFileSync(new URL('../../src/ferro/webgpu-shaders.js',import.meta.url),'utf8'),context);
const S=context.FRender.shared,tangent=Math.tan(Math.PI/6);

// Lot de référence : bascule 240 m, rayon 10 m → distance = z de l'œil − 10 ; seuil 240 (fov et
// hauteur de référence), entrée près 220,8, sortie 259,2, fondu plein ≤ 201,6, vide ≥ 278,4.
const lot={centre:[0,0,0],rayon:10,bascule:240,lodReferenceFov:60,lodReferenceHeight:1080};
// Chaque test a son banc : le tableau de lots garde son identité entre les images (comme dans le
// jeu) — sans cela prepare() reconstruit les entrées et l'hystérésis ne voit jamais d'historique —
// et l'état d'un test ne fuit pas dans le suivant.
function banc(){
  const state=S.lotViewState();
  const lots=[lot];
  return d=>state.prepare(lots,[0,0,d+10],tangent,1080)[0];
}

test('approche : la bascule ne se fait qu\'en dessous de seuil − 8 %, le fondu monte à 1',()=>{
  const aDistance=banc();
  const loin=aDistance(390);
  assert.equal(loin.near,false,'loin : pas de niveau proche');
  assert.equal(loin.fondu,0,'loin : fondu nul');
  const bande=aDistance(240);
  assert.equal(bande.near,false,'dans la bande d\'hystérésis venant de loin : toujours loin');
  assert(bande.fondu>0&&bande.fondu<1,'dans la bande : fondu intermédiaire');
  const pres=aDistance(190);
  assert.equal(pres.near,true,'dessous de 220,8 : niveau proche');
  assert.equal(pres.fondu,1,'dessous de 201,6 : fondu plein');
});

test('retrait : la bascule ne se défait qu\'au-dessus de seuil + 8 % — pas d\'oscillation sur le seuil',()=>{
  const aDistance=banc();
  aDistance(100);
  const dedans=aDistance(240);
  assert.equal(dedans.near,true,'dans la bande venant de près : reste près (hystérésis)');
  assert(dedans.fondu>0&&dedans.fondu<1,'dans la bande au retrait : fondu intermédiaire');
  const dehors=aDistance(290);
  assert.equal(dehors.near,false,'au-dessus de 259,2 : niveau lointain');
  assert.equal(dehors.fondu,0,'au-dessus de 278,4 : fondu nul');
  const retour=aDistance(240);
  assert.equal(retour.near,false,'retour dans la bande venant de loin : reste loin');
  const presDeNouveau=aDistance(210);
  assert.equal(presDeNouveau.near,true,'dessous de 220,8 : niveau proche de nouveau');
});

test('fondu monotone décroissant avec la distance et bornes exactes aux deux extrémités',()=>{
  const aDistance=banc();
  aDistance(100);
  let precedent=Infinity;
  for(let d=180;d<=300;d+=5){
    const f=aDistance(d).fondu;
    assert(f<=precedent+1e-12,`fondu monotone au ${d} : ${f} > ${precedent}`);
    precedent=f;
  }
  assert.equal(aDistance(191).fondu,1,'fondu plein sous la fenêtre (201,6)');
  assert.equal(aDistance(280).fondu,0,'fondu nul au-dessus de la fenêtre (278,4)');
});

test('un état stationnaire ne oscille pas : même distance, même niveau, image après image',()=>{
  const aDistance=banc();
  aDistance(300);
  for(let i=0;i<5;i++)assert.equal(aDistance(240).near,false,'station loin : stable');
  aDistance(100);
  for(let i=0;i<5;i++)assert.equal(aDistance(240).near,true,'station près : stable');
});