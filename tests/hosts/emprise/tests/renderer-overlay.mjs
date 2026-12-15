import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const code=fs.readFileSync(new URL('../src/ferro/renderer.js',import.meta.url),'utf8'),context=vm.createContext({});
vm.runInContext(code,context);
function section(first,next){
 const a=code.indexOf(first),b=code.indexOf(next,a);
 assert(a>0 && b>a,'Missing overlay section '+first);
 return code.slice(a,b);
}
const clip=section('function overlayProjectionFor(', 'function renderOverlayDepth(');
const select=section('const avecOverlay=', 'const prepass=prepassOverlayEnabled');
const draw=section('if(avecOverlay) {','if(msaa){');
const run=vm.runInContext(`(function(camera,near,far,colourOverlay,overlayParticles){
 const projection=new Float32Array(16),view=new Float32Array(16),vp=new Float32Array(16);
 const overlayProjection=new Float32Array(16),overlayVP=new Float32Array(16),multiply=FRender.shared.multiply;
 projection[0]=projection[5]=1;projection[10]=(far+near)/(near-far);projection[11]=-1;projection[14]=2*far*near/(near-far);
 view[0]=view[5]=view[10]=view[15]=1;multiply(projection,view,vp);
 const original=Array.from(vp),projectionBefore=Array.from(projection),draws=[],effects=[],uniforms={uViewProjection:'vp'};
 const blackout=false,environment=null,overlayBuffer={},eye=[0,0,0],t=0,drawOrigin=null,photoOverlay=null,prepass=false;
 const packOverlay=a=>a,streamUpload=()=>{},overlayStream={};
 let active=Array.from(vp);
 const gl={DEPTH_BUFFER_BIT:1,clear(){},uniformMatrix4fv(location,transpose,value){active=Array.from(value);}};
 const renderBatch=()=>draws.push(active.slice()),renderEffects=(meshes,eye,t,clip)=>effects.push(Array.from(clip));
 ${clip}
 ${select}
 ${draw}
 return {draws,effects,original,world:Array.from(vp),projectionBefore,projectionAfter:Array.from(projection),active};
})`,context);
const visible=(m,z)=>{const clipZ=m[10]*z+m[14],w=-z;return clipZ>=-w&&clipZ<=w;};
for(const [meshes,particles]of [[[1],[]],[[],[1]],[[1],[1]]]){const r=run({overlayNear:.035},.15,26000,meshes,particles);assert.equal(r.draws.length,meshes.length);assert.equal(r.effects.length,particles.length);assert.deepEqual(r.world,r.original);assert.deepEqual(r.projectionAfter,r.projectionBefore);assert.deepEqual(r.active,r.original);assert(!visible(r.world,-.08),'World keeps its increased near plane');for(const matrix of [...r.draws,...r.effects]){assert(visible(matrix,-.08),'Close weapon and muzzle flash remain visible');assert(!visible(matrix,-.02),'Actual near plane still clips');assert(visible(matrix,-1));}}
const fallback=run({},.15,26000,[1],[1]);assert.deepEqual(fallback.draws[0],fallback.original);assert.deepEqual(fallback.effects[0],fallback.original);
console.log('PASS: world/SSR matrices unchanged; close weapon and muzzle flash use their own projection; absent option preserves existing renderer behavior.');
