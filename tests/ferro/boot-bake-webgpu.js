// LOT 0.4 de FERRO 0.4 (0.3.40) : boot_bake.wgsl sur le vrai moteur WebGPU de Chrome. Page de banc chargée par
// tests/ferro/boot-bake-webgpu.py, avec les modules de référence (0.3.39) ou ceux du dépôt.
//   gpuTest.bake()    : cuisson seule, relue texel par texel contre les canvas de FMaterials, des mips de référence,
//                       la périodicité des motifs et une LUT de BRDF calculée en double précision ; temps GPU et CPU.
//   gpuTest.capture() : image entière d'une scène où les matériaux 3 et 14 lisent les couches PBR (A/B 0.3.39).
'use strict';
globalThis.errors=[];
globalThis.gpuTest={ready:false};
addEventListener('error',e=>errors.push(String(e.message)));
addEventListener('unhandledrejection',e=>errors.push(String(e.reason?.message||e.reason)));
const params=new URLSearchParams(location.hash.slice(1));
const median=a=>{const s=a.slice().sort((x,y)=>x-y);return s.length?s[s.length>>1]:null;};
const quantile=(a,q)=>{const s=a.slice().sort((x,y)=>x-y);return s.length?s[Math.min(s.length-1,Math.floor(s.length*q))]:null;};
const toBase64=bytes=>{let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);};
function fromHalf(h){const s=h&0x8000?-1:1,e=(h>>10)&31,m=h&1023;return e===0?s*m*2**-24:e===31?(m?NaN:s*Infinity):s*(1+m/1024)*2**(e-15);}

// Relit chaque niveau et chaque couche d'une texture : levels[niveau][couche] = octets serrés.
async function readTexture(device,texture,{size,layers,levels,texel}){
  const encoder=device.createCommandEncoder(),jobs=[];
  for(let level=0;level<levels;level++){
    const w=Math.max(1,size>>level),row=Math.ceil(w*texel/256)*256;
    const buffer=device.createBuffer({size:row*w*layers,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    encoder.copyTextureToBuffer({texture,mipLevel:level},{buffer,bytesPerRow:row,rowsPerImage:w},[w,w,layers]);jobs.push({buffer,w,row});
  }
  device.queue.submit([encoder.finish()]);
  const out=[];
  for(const {buffer,w,row} of jobs){
    await buffer.mapAsync(GPUMapMode.READ);const raw=new Uint8Array(buffer.getMappedRange()),level=[];
    for(let l=0;l<layers;l++){const tight=new Uint8Array(w*w*texel);for(let y=0;y<w;y++)tight.set(raw.subarray((l*w+y)*row,(l*w+y)*row+w*texel),y*w*texel);level.push(tight);}
    buffer.unmap();buffer.destroy();out.push(level);
  }
  return out;
}

const toLinear=c=>c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);
const toSrgb=c=>c<=.0031308?c*12.92:1.055*Math.pow(c,1/2.4)-.055;
// Niveau L calculé en double précision depuis le niveau L-1 relu sur le GPU (moyenne 2×2, en linéaire pour une couleur sRGB).
function mipReference(previous,w,srgb){
  const out=new Uint8Array(w*w*4),src=w*2;
  for(let y=0;y<w;y++)for(let x=0;x<w;x++)for(let c=0;c<4;c++){
    const taps=[[0,0],[1,0],[0,1],[1,1]].map(([dx,dy])=>previous[((y*2+dy)*src+x*2+dx)*4+c]/255);
    const v=srgb&&c<3?toSrgb(taps.reduce((s,t)=>s+toLinear(t),0)/4):taps.reduce((s,t)=>s+t,0)/4;
    out[(y*w+x)*4+c]=Math.round(Math.max(0,Math.min(1,v))*255);
  }
  return out;
}
function byteDiff(a,b){let max=0,changed=0;for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);if(d){changed++;if(d>max)max=d;}}return {max,changed,total:a.length};}

// Périodicité d'un motif : la pente stockée (G, B) doit égaler, au bord comme ailleurs, la différence des hauteurs
// stockées de part et d'autre, repliées sur la tuile. Une couture se lit comme un écart plus grand au bord.
function motifStats(bytes,size=128,gain=4){
  const R=(x,y)=>bytes[(((y+size)%size)*size+(x+size)%size)*4]/255,enc=s=>.5+.5*Math.max(-1,Math.min(1,s*gain));
  const seam={max:0,sum:0,n:0},inner={max:0,sum:0,n:0},add=(acc,e)=>{acc.max=Math.max(acc.max,e);acc.sum+=e;acc.n++;};
  let sum=0,sum2=0,min=1,max=-1,alpha=0,alpha2=0,saturated=0;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4,h=bytes[i]/255*2-1,a=bytes[i+3]/255;sum+=h;sum2+=h*h;min=Math.min(min,h);max=Math.max(max,h);alpha+=a;alpha2+=a*a;
    const g=bytes[i+1]/255,b=bytes[i+2]/255;if(g<=1/255||g>=254/255||b<=1/255||b>=254/255)saturated++;
    // Pente par texel en unités de h : (h(x+1) - h(x-1)) / 2 = R(x+1) - R(x-1).
    const ex=Math.abs(enc(R(x+1,y)-R(x-1,y))-g)*255,ey=Math.abs(enc(R(x,y+1)-R(x,y-1))-b)*255;
    add(x===0||x===size-1?seam:inner,ex);add(y===0||y===size-1?seam:inner,ey);
  }
  const n=size*size,mean=sum/n,alphaMean=alpha/n;
  return {mean,std:Math.sqrt(Math.max(0,sum2/n-mean*mean)),min,max,alphaMean,alphaStd:Math.sqrt(Math.max(0,alpha2/n-alphaMean*alphaMean)),saturatedSlopes:saturated/n,
    seam:{max:seam.max,mean:seam.sum/seam.n},inner:{max:inner.max,mean:inner.sum/inner.n}};
}

// LUT de référence en double précision, mêmes échantillons de Hammersley que brdf_lut.
function lutReference(size=64,samples=256){
  const rev=i=>{let x=i>>>0;x=((x>>>1)&0x55555555)|((x&0x55555555)<<1);x=((x>>>2)&0x33333333)|((x&0x33333333)<<2);x=((x>>>4)&0x0f0f0f0f)|((x&0x0f0f0f0f)<<4);x=((x>>>8)&0x00ff00ff)|((x&0x00ff00ff)<<8);x=(x>>>16)|(x<<16);return (x>>>0)/4294967296;};
  const out=new Float64Array(size*size*3);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const nv=(x+.5)/size,r=(y+.5)/size,a=r*r,a2=a*a,k=a/2,v=[Math.sqrt(1-nv*nv),0,nv];let sa=0,sb=0,sd=0;
    for(let i=0;i<samples;i++){
      const ex=(i+.5)/samples,ey=rev(i),phi=2*Math.PI*ey,c=Math.cos(phi),s=Math.sin(phi);
      const cosT=Math.sqrt((1-ex)/(1+(a2-1)*ex)),sinT=Math.sqrt(Math.max(0,1-cosT*cosT)),h=[sinT*c,sinT*s,cosT];
      const vh=v[0]*h[0]+v[2]*h[2],lz=2*vh*h[2]-v[2];
      if(lz>0&&vh>0){const g=(nv/(nv*(1-k)+k))*(lz/(lz*(1-k)+k)),w=g*vh/(h[2]*nv),fc=Math.pow(Math.max(1-vh,0),5);sa+=(1-fc)*w;sb+=fc*w;}
      const rd=Math.sqrt(ex),ld=[rd*c,rd*s,Math.sqrt(1-ex)],hv=[v[0]+ld[0],v[1]+ld[1],v[2]+ld[2]],hl=Math.hypot(...hv),lh=(ld[0]*hv[0]+ld[1]*hv[1]+ld[2]*hv[2])/hl,f90=.5+2*a*lh*lh;
      sd+=(1+(f90-1)*Math.pow(Math.max(1-ld[2],0),5))*(1+(f90-1)*Math.pow(1-nv,5));
    }
    out.set([sa/samples,sb/samples,sd/samples],(y*size+x)*3);
  }
  return out;
}

// Planche des 16 motifs, chacun répété 2 × 2 (une couture s'y verrait) : relief éclairé par ses pentes, teinté par la hauteur.
function contactSheet(levels,gain=4){
  const tile=128,cell=256,side=4*cell,rgb=new Uint8Array(side*side*3),light=[-.55,-.6,.58],ln=Math.hypot(...light);
  for(let m=0;m<16;m++){const bytes=levels[0][m],ox=(m%4)*cell,oy=Math.floor(m/4)*cell;
    for(let y=0;y<cell;y++)for(let x=0;x<cell;x++){
      const i=((y%tile)*tile+x%tile)*4,h=bytes[i]/255,sx=(bytes[i+1]/255-.5)*2/gain,sy=(bytes[i+2]/255-.5)*2/gain,k=10;
      const n=[-sx*k,-sy*k,1],nl=Math.hypot(...n),shade=Math.max(0,(n[0]*light[0]+n[1]*light[1]+n[2]*light[2])/(nl*ln));
      const v=Math.round(255*Math.min(1,.16+.62*shade*(.55+.45*h)+.22*h)),o=((oy+y)*side+ox+x)*3;rgb[o]=rgb[o+1]=rgb[o+2]=v;
      if(x===0||y===0){rgb[o]=200;rgb[o+1]=60;rgb[o+2]=40;}
    }}
  return {width:side,height:side,pixels:toBase64(rgb)};
}

async function bakeChecks(runs){
  const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
  const timestamps=adapter.features.has('timestamp-query'),device=await adapter.requestDevice({requiredFeatures:timestamps?['timestamp-query']:[]});
  device.addEventListener('uncapturederror',e=>errors.push('uncaptured: '+e.error.message));
  const B=FRenderWebGPU.bake,report={adapter:{vendor:adapter.info.vendor,architecture:adapter.info.architecture},timestamps};
  device.pushErrorScope('validation');
  const t0=performance.now(),first=await FRenderWebGPU.bootBake(device,{pbr:true,timestamps});report.first={cpuMs:performance.now()-t0,gpuMs:await first.gpuMs};
  const validation=await device.popErrorScope();report.validation=validation?validation.message:null;
  report.dispatches=first.dispatches;report.bytes=first.bytes;report.entryPoints=first.entryPoints;
  // Couches PBR : niveau 0 contre les canvas de FMaterials, chaque niveau suivant contre la moyenne de son prédécesseur.
  const bank=FMaterials.create();await bank.load();
  const pbr={},kinds=['diff','nor_gl','rough'];
  for(const [index,kind] of kinds.entries()){
    const levels=await readTexture(device,first.pbr[index],{size:B.pbrSize,layers:B.pbrLayers,levels:B.pbrLevels,texel:4}),row={level0:[],mips:[]};
    for(let layer=0;layer<B.pbrLayers;layer++){
      const canvas=bank.layers[layer][kind],data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      row.level0.push(byteDiff(levels[0][layer],data));
      for(let level=1;level<B.pbrLevels;level++)row.mips.push({layer,level,...byteDiff(levels[level][layer],mipReference(levels[level-1][layer],Math.max(1,B.pbrSize>>level),index===0))});
    }
    row.mipsMax=Math.max(...row.mips.map(m=>m.max));pbr[kind]=row;
  }
  report.pbr=pbr;
  // Motifs-mères : statistiques, périodicité, mips.
  const motifs=await readTexture(device,first.motifs,{size:B.motifSize,layers:B.motifs,levels:B.motifLevels,texel:4});
  report.motifs=motifs[0].map((bytes,m)=>({motif:m,...motifStats(bytes,B.motifSize,4)}));
  let motifMips=0;for(let level=1;level<B.motifLevels;level++)for(let m=0;m<B.motifs;m++)motifMips=Math.max(motifMips,byteDiff(motifs[level][m],mipReference(motifs[level-1][m],Math.max(1,B.motifSize>>level),false)).max);
  report.motifMipsMax=motifMips;report.sheet=contactSheet(motifs);
  // LUT de BRDF contre la référence en double précision.
  const lutBytes=(await readTexture(device,first.lut,{size:B.lutSize,layers:1,levels:1,texel:8}))[0][0],halves=new Uint16Array(lutBytes.buffer,lutBytes.byteOffset,lutBytes.byteLength/2);
  const ref=lutReference(B.lutSize),lut={maxError:[0,0,0],alphaOne:true,energyMax:0,smoothRow:{min:9,max:0}};
  for(let i=0;i<B.lutSize*B.lutSize;i++){
    for(let c=0;c<3;c++)lut.maxError[c]=Math.max(lut.maxError[c],Math.abs(fromHalf(halves[i*4+c])-ref[i*3+c]));
    if(fromHalf(halves[i*4+3])!==1)lut.alphaOne=false;
    const e=fromHalf(halves[i*4])+fromHalf(halves[i*4+1]);lut.energyMax=Math.max(lut.energyMax,e);
    if(i<B.lutSize&&i%B.lutSize>=B.lutSize/4){lut.smoothRow.min=Math.min(lut.smoothRow.min,e);lut.smoothRow.max=Math.max(lut.smoothRow.max,e);}
  }
  const at=(x,y)=>[0,1,2].map(c=>fromHalf(halves[(y*B.lutSize+x)*4+c]));
  lut.samples={'nv=.99,r=.01':at(63,0),'nv=.5,r=.5':at(31,31),'nv=.1,r=.9':at(6,57),'nv=.99,r=.99':at(63,63)};
  report.lut=lut;
  for(const t of first.textures)t.destroy();
  // Temps. Sur Apple, le GPU baisse sa fréquence dès qu'il attend : une cuisson isolée, entre deux attentes du CPU, se
  // mesure à une fréquence qui change d'un passage à l'autre (médianes de 0,21 à 0,31 ms pour le même code). Chaque mesure
  // « à chaud » est donc précédée d'un chauffage, 30 répartitions de motif_base, attendu jusqu'à sa fin : le GPU a monté
  // sa fréquence et n'exécute rien d'autre pendant la mesure. Sans cette attente, la passe mesurée démarre pendant la fin du
  // chauffage et le chevauchement compte dans sa durée (0,7 à 1,25 ms mesurés ainsi). La mesure « isolée » garde l'attente
  // du CPU ; le premier appel, GPU au repos, est rapporté à part.
  const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null,step=65536e-6;
  const stat=a=>({medianMs:median(a),meanMs:mean(a),p90Ms:quantile(a,.9),minMs:Math.min(...a)});
  const program=FRenderWebGPUShaders.programs.bootBake,module=device.createShaderModule({code:program.compute}),pipes={};
  for(const e of first.entryPoints)pipes[e]=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:e}});
  const wg=Object.fromEntries(program.entryPoints.map(e=>[e.name,e.workgroupSize]));
  const n=(entry,size,count)=>[Math.ceil(size/wg[entry][0]),Math.ceil(size/wg[entry][1]),Math.ceil(count/wg[entry][2])];
  const tex=(size,layers,format,levels)=>device.createTexture({size:[size,size,layers],format,mipLevelCount:levels,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING});
  const motifsT=tex(B.motifSize,B.motifs,'rgba8unorm',B.motifLevels),lutT=tex(B.lutSize,1,'rgba16float',1),pbrT=[0,1,2].map(()=>tex(B.pbrSize,B.pbrLayers,'rgba8unorm',B.pbrLevels));
  const heatT=tex(B.motifSize,B.motifs,'rgba8unorm',1);
  const lvl=(t,m)=>t.createView({dimension:'2d-array',baseMipLevel:m,mipLevelCount:1});
  const heatGroup=device.createBindGroup({layout:pipes.motif_base.getBindGroupLayout(0),entries:[{binding:0,resource:lvl(heatT,0)}]});
  const heat=async()=>{if(!timestamps)return;const enc=device.createCommandEncoder(),p=enc.beginComputePass();p.setPipeline(pipes.motif_base);p.setBindGroup(0,heatGroup);for(let i=0;i<30;i++)p.dispatchWorkgroups(...n('motif_base',B.motifSize,B.motifs));p.end();device.queue.submit([enc.finish()]);await device.queue.onSubmittedWorkDone();};
  // Cuissons complètes et motifs + LUT seuls, `runs` fois chacune (pipelines repris du cache de Chrome).
  const sample=async(pbr,loaded)=>{if(loaded)await heat();const s=performance.now(),b=await FRenderWebGPU.bootBake(device,{pbr,timestamps});const cpuMs=performance.now()-s,gpuMs=await b.gpuMs;for(const t of b.textures)t.destroy();return {cpuMs,gpuMs};};
  const isolated=[],loaded=[],cpu=[],motifIsolated=[],motifLoaded=[];
  for(let i=0;i<runs;i++){const r=await sample(true,false);isolated.push(r.gpuMs);cpu.push(r.cpuMs);}
  for(let i=0;i<runs;i++)loaded.push((await sample(true,true)).gpuMs);
  for(let i=0;i<runs;i++)motifIsolated.push((await sample(false,false)).gpuMs);
  for(let i=0;i<runs;i++)motifLoaded.push((await sample(false,true)).gpuMs);
  const legacy=[];for(let i=0;i<5;i++){const s=performance.now(),b=FMaterials.create();await b.load();legacy.push(performance.now()-s);}
  // La copie de diff vers sa texture sRGB finale suit la passe chronométrée : on la mesure à part, à chaud, entre le
  // début d'une passe témoin et la fin d'une seconde, avec et sans les 9 copies (textures déjà initialisées, mêmes formats).
  const probe=device.createComputePipeline({layout:'auto',compute:{module:device.createShaderModule({code:'@compute @workgroup_size(1) fn main(){}'}),entryPoint:'main'}});
  const size=[B.pbrSize,B.pbrSize,B.pbrLayers],src=device.createTexture({size,format:'rgba8unorm',mipLevelCount:B.pbrLevels,usage:GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST|GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING});
  const dst=device.createTexture({size,format:'rgba8unorm-srgb',mipLevelCount:B.pbrLevels,usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC|GPUTextureUsage.TEXTURE_BINDING});
  const timed=async record=>{
    const q=device.createQuerySet({type:'timestamp',count:2}),res=device.createBuffer({size:16,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC}),rd=device.createBuffer({size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    await heat();const enc=device.createCommandEncoder();record(enc,q);enc.resolveQuerySet(q,0,2,res,0);enc.copyBufferToBuffer(res,0,rd,0,16);device.queue.submit([enc.finish()]);
    await rd.mapAsync(GPUMapMode.READ);const [a,b]=new BigUint64Array(rd.getMappedRange());rd.unmap();for(const o of [q,res,rd])o.destroy();
    return b>a?Number(b-a)/1e6:0;};
  const bracket=copy=>timed((enc,q)=>{
    let p=enc.beginComputePass({timestampWrites:{querySet:q,beginningOfPassWriteIndex:0}});p.setPipeline(probe);p.dispatchWorkgroups(1);p.end();
    if(copy)for(let mip=0;mip<B.pbrLevels;mip++){const s=Math.max(1,B.pbrSize>>mip);enc.copyTextureToTexture({texture:src,mipLevel:mip},{texture:dst,mipLevel:mip},[s,s,B.pbrLayers]);}
    p=enc.beginComputePass({timestampWrites:{querySet:q,endOfPassWriteIndex:1}});p.setPipeline(probe);p.dispatchWorkgroups(1);p.end();});
  const withCopy=[],without=[];
  if(timestamps){await bracket(true);for(let i=0;i<runs;i++){without.push(await bracket(false));withCopy.push(await bracket(true));}}
  src.destroy();dst.destroy();
  // Répartition, à chaud : chaque groupe d'étapes de boot_bake rejoué seul dans une passe chronométrée (mêmes points
  // d'entrée, mêmes tailles, mêmes liaisons que bootBake).
  const breakdown={};
  if(timestamps){
    const chainSteps=(t,entry,size,levels,count)=>Array.from({length:levels-1},(_,i)=>[entry,[{binding:4,resource:lvl(t,i)},{binding:5,resource:lvl(t,i+1)}],n(entry,Math.max(1,size>>(i+1)),count)]);
    const groups={
      material_base:[['material_base',pbrT.map((t,i)=>({binding:i+1,resource:lvl(t,0)})),n('material_base',B.pbrSize,B.pbrLayers)]],
      motif_base:[['motif_base',[{binding:0,resource:lvl(motifsT,0)}],n('motif_base',B.motifSize,B.motifs)]],
      brdf_lut:[['brdf_lut',[{binding:6,resource:lutT.createView({dimension:'2d'})}],n('brdf_lut',B.lutSize,1)]],
      mipsPbr:[...chainSteps(pbrT[0],'mip_srgb',B.pbrSize,B.pbrLevels,B.pbrLayers),...chainSteps(pbrT[1],'mip_average',B.pbrSize,B.pbrLevels,B.pbrLayers),...chainSteps(pbrT[2],'mip_average',B.pbrSize,B.pbrLevels,B.pbrLayers)],
      mipsMotifs:chainSteps(motifsT,'mip_average',B.motifSize,B.motifLevels,B.motifs)};
    const timeGroup=steps=>timed((enc,q)=>{const p=enc.beginComputePass({timestampWrites:{querySet:q,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1}});
      for(const [entry,entries,[x,y,z]] of steps){p.setPipeline(pipes[entry]);p.setBindGroup(0,device.createBindGroup({layout:pipes[entry].getBindGroupLayout(0),entries}));p.dispatchWorkgroups(x,y,z);}p.end();});
    for(const [name,steps] of Object.entries(groups)){await timeGroup(steps);const v=[];for(let i=0;i<runs;i++)v.push(await timeGroup(steps));breakdown[name]={medianMs:median(v),minMs:Math.min(...v),dispatches:steps.length};}
  }
  for(const t of [motifsT,lutT,heatT,...pbrT])t.destroy();
  const diffCopy=timestamps?{medianMs:median(withCopy)-median(without),meanMs:mean(withCopy)-mean(without),withMedianMs:median(withCopy),withoutMedianMs:median(without)}:null;
  report.timing={runs,heater:'30 répartitions de motif_base, attendues jusqu’à leur fin, juste avant chaque mesure à chaud',
    gpuMedianMs:median(loaded),loaded:stat(loaded),isolated:stat(isolated),
    // Horodatages arrondis par Chrome (pas de 65,536 µs) ou exacts (fonctions de développement WebGPU actives).
    quantized:[...loaded,...isolated].every(v=>Math.abs(v/step-Math.round(v/step))<1e-6),
    diffCopy,breakdown,bakeTotalMedianMs:diffCopy?median(loaded)+Math.max(0,diffCopy.medianMs):null,cpuMedianMs:median(cpu),
    motifsAndLutMedianMs:median(motifLoaded),motifsAndLutIsolatedMedianMs:median(motifIsolated),
    legacyCanvasMedianMs:median(legacy),legacyCanvasMs:legacy,samples:{loaded,isolated}};
  device.destroy();
  return report;
}

(async()=>{
  const canvas=document.getElementById('scene');
  gpuTest.bake=(runs=40)=>bakeChecks(runs);
  // Scène : sol d'asphalte (matériau 14, couche PBR 0), mur de béton (matériau 3, couche 1), lumière rasante.
  const environment={sunDirection:[.55,.45,.35],sunColor:[1,.95,.85],ambient:[.2,.22,.24],skyTop:[.22,.37,.52],skyBottom:[.66,.73,.75],
    fog:[.5,.58,.6],fogDensity:.002,wind:0,outdoorZones:[{x:0,z:0,w:100000,d:100000}]};
  const box=(p,s,mat,color)=>({shape:'box',p,s,r:[0,0,0],mat,color});
  const world=[box([0,-1.5,-30],[60,1,80],14,[.36,.36,.38]),box([0,1.5,-14],[30,5,.4],3,[.62,.6,.56]),box([-7,.5,-8],[.4,3,14],3,[.55,.55,.52])];
  const dynamic=[box([2.5,-.4,-6],[1.2,1.2,1.2],3,[.7,.68,.64]),box([-1.5,-.6,-4.5],[.8,.8,.8],14,[.3,.3,.32])];
  const camera={pos:[0,.6,3],yaw:.15,pitch:-.18,fov:62,near:.1,far:300};
  const fx={time:1,bloom:false,shadows:true,sunOnly:true,reflections:false,torch:false,adaptive:false,msaa:false};
  let renderer=null;
  gpuTest.capture=async()=>{
    const bank=FMaterials.create(),start=performance.now();
    // 0.3.39 envoie des canvas déjà dessinés ; 0.3.40 cuit la banque sur le GPU.
    if(!FRenderWebGPU.bootBake)await bank.load();
    const loadedMs=performance.now()-start;
    renderer=await FRenderWebGPU.create(canvas,{msaa:1,reflections:false,tonemap:'ferro',dither:false,materials:bank,onError:e=>errors.push(String(e)),onDeviceLost:e=>errors.push('Device lost: '+e.reason)});
    const createdMs=performance.now()-start;
    renderer.setWorld(world,[],environment);
    for(let i=0;i<3;i++){await new Promise(requestAnimationFrame);renderer.draw(camera,dynamic,fx);}
    const device=renderer.gpu.device,bytesPerRow=Math.ceil(canvas.width*4/256)*256;
    const buffer=device.createBuffer({size:bytesPerRow*canvas.height,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),encoder=device.createCommandEncoder();
    encoder.copyTextureToBuffer({texture:renderer.gpu.context.getCurrentTexture()},{buffer,bytesPerRow},[canvas.width,canvas.height]);
    device.queue.submit([encoder.finish()]);await buffer.mapAsync(GPUMapMode.READ);
    const raw=new Uint8Array(buffer.getMappedRange()),bgra=renderer.gpu.canvasFormat.startsWith('bgra'),rgb=new Uint8Array(canvas.width*canvas.height*3);
    for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){const at=y*bytesPerRow+x*4,o=(y*canvas.width+x)*3;rgb[o]=raw[at+(bgra?2:0)];rgb[o+1]=raw[at+1];rgb[o+2]=raw[at+(bgra?0:2)];}
    buffer.unmap();buffer.destroy();
    await new Promise(r=>setTimeout(r,50));
    return {pixels:toBase64(rgb),width:canvas.width,height:canvas.height,loadedMs,createdMs,bankLoaded:bank.layers.length,
      stats:{pbrLayers:renderer.stats.pbrLayers,bootBake:renderer.stats.bootBake||null,errors:[...renderer.stats.errorEvents]}};
  };
  gpuTest.dispose=()=>{renderer?.dispose();renderer=null;return true;};
  gpuTest.ready=true;
})().catch(e=>errors.push(String(e?.stack||e)));
