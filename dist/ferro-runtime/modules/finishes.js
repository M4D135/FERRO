/* FERRO — finitions à fabriquer hors rendu, sans jeu ni fichiers externes. */
(function(G){'use strict';
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const finite=(v,label)=>{if(!Number.isFinite(v))throw new RangeError(label);return v;};
const fract=x=>x-Math.floor(x);
const lissage=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u);};
const alphabet=Object.freeze([0x006f254e,0x004b2b64,0x01a38e2b,0x0053d560,
                             0x006457c9,0x01b4294d,0x008f254b,0x01c2ab60]);
function melanger(i){i^=i>>>16;i=Math.imul(i,0x7feb352d);i^=i>>>15;return (i^(i>>>12))>>>0;}
const zero=Object.freeze({coverage:0,tip:0});
// Coordonnées du support local (m), espace linéaire et temps monotone,
// indépendants de la caméra, du jeu, et de toute animation automatique.
function inscription(u,v,{time=0,amount=1,beat=0,beatAmount=0,footprint=0,seed=91}={}){
    [u,v,time,amount,beat,beatAmount,footprint,seed].forEach(x=>finite(x,'Coordonnée ou option non finie'));
    if(time<0||footprint<0||!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw new RangeError('Échantillon hors domaine');
    const attenuation=(1-lissage(.095,.27,footprint))*clamp(amount);
    if(attenuation<=.001)return zero;
    const colonne=u/.38,rangee=v/.30,id=melanger(Math.floor(colonne)+seed);
    const ligne=rangee-time*(2.3+(id&7)*.23);
    const x=(fract(colonne)-.18)*7.85,y=(fract(ligne)-.12)*6.6;
    if(x<0||y<0||x>=5||y>=5)return zero;
    const index=melanger(id^Math.floor(ligne));
    if((alphabet[index&7]>>>(Math.floor(x)+5*Math.floor(y))&1)===0)return zero;
    const plein=1-lissage(.26,.49,Math.max(Math.abs(fract(x)-.5),Math.abs(fract(y)-.5)));
    const queue=fract((ligne+((id>>>8)&15))*.1124);
    const train=lissage(.10,.29,queue)*(1-lissage(.81,.99,queue));
    const signal=.95+.05*clamp(beatAmount)*Math.cos(2*Math.PI*fract(beat));
    const coverage=plein*train*attenuation*signal;
    return {coverage,tip:coverage*lissage(.73,.90,queue)};
}
function finiInscrit({base,roughness},sample){
    if(!Array.isArray(base)||base.length!==3||!base.every(Number.isFinite)||
        base.some(x=>x<0)||!Number.isFinite(roughness)||roughness<0||roughness>1||
        !sample||!Number.isFinite(sample.coverage)||!Number.isFinite(sample.tip))
        throw new RangeError('Matériau linéaire invalide');
    const couverture=clamp(sample.coverage),pointe=clamp(sample.tip,0,couverture);
    // Les facteurs d'incidence/reflets sont du ressort du moteur hôte.
    return {base:base.map((value,i)=>value*(1+[-.28,.04,-.16][i]*couverture*.66)),
        roughness:roughness*(1-.22*couverture),
        emission:[.035*couverture+.065*pointe,.46*couverture+.27*pointe,.19*couverture+.10*pointe]};
}
const lampes=[
    [.063,.485,.021,.036,.54,2.25,2.84],[.183,.513,.039,.043,.48,1.57,2.71],
    [.286,.459,.014,.051,1.32,2.06,3.13],[.399,.505,.031,.039,.77,1.42,2.18],
    [.539,.546,.025,.049,2.27,.61,2.40],[.653,.483,.032,.044,2.95,1.05,2.52],
    [.784,.511,.041,.030,1.82,.58,2.82],[.903,.466,.021,.051,2.34,1.35,3.04]
];
const douce=(d,r)=>Math.exp(-.72*(d/r)**4);
function colonne(u){
    const a=2*Math.PI*u;
    return [.5+.5*Math.cos(a-4.49),.96+.042*Math.cos(5*a+.77)+.032*Math.sin(9*a-.14),
        ...lampes.map(l=>douce(Math.abs(fract(u-l[0]+.5)-.5),l[2]))];
}
function ligne(v){return [.33+.67*(1-v),Math.exp(-(((v-.5)/.109)**4)),...lampes.map(l=>douce(v-l[1],l[3]))];}
function ecrireAtelier(image,index,c,l){
    const [chaud,frange]=c,[ciel,liseres]=l;
    let r=.106*ciel+liseres*(.058+.43*chaud)*frange,
        g=.055*ciel+liseres*(.117+.27*(1-chaud))*frange,
        b=.226*ciel+liseres*(.63+.14*(1-chaud))*frange;
    for(let i=0;i<lampes.length;i++){
        const s=c[2+i]*l[2+i],m=lampes[i];r+=s*m[4];g+=s*m[5];b+=s*m[6];
    }
    image[index]=r;image[index+1]=g;image[index+2]=b;image[index+3]=1;
}
function atelier({width=256,height=128}={}){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<4||height<2||width>1024||height>512||width!==2*height)
        throw new RangeError('Dimensions entières 2:1, maximum 1024 × 512');
    const pixels=new Float32Array(width*height*4),col=Array.from({length:width},(_,x)=>colonne((x+.5)/width));
    for(let y=0;y<height;y++){
        const l=ligne((y+.5)/height);
        for(let x=0;x<width;x++)ecrireAtelier(pixels,(y*width+x)*4,col[x],l);
    }
    return {width,height,format:'rgba32f',layout:'equirectangular',pixels};
}
G.FFinishes=Object.freeze({version:1,inscription,finiInscrit,atelier});
})(globalThis);
