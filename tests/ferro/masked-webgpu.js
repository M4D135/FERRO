'use strict';
// LOT 0.2 de FERRO 0.4 : scènes de qualification du monde opaque / masqué sur le vrai moteur WebGPU.
// La même page est chargée avec les modules de référence (0.3.37) puis avec les modules candidats ; le banc Python
// compare les pixels lus hors boucle de jeu et les temps GPU mesurés par les requêtes d'horodatage du moteur.
globalThis.errors=[];
globalThis.gpuTest={ready:false};
addEventListener('error',e=>errors.push(e.message));
addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
(async()=>{
  const canvas=document.getElementById('scene');
  const renderer=await FRenderWebGPU.create(canvas,{msaa:1,reflections:false,onError:e=>errors.push(String(e)),onDeviceLost:e=>errors.push('Device lost: '+e.reason)});
  const environment={sunDirection:[.45,.8,.35],sunColor:[1,.95,.85],ambient:[.2,.22,.24],skyTop:[.22,.37,.52],skyBottom:[.66,.73,.75],
    fog:[.5,.58,.6],fogDensity:.002,wind:0,outdoorZones:[{x:0,z:0,w:100000,d:100000}]};
  const box=(p,s,mat,extra)=>({shape:'box',p,s,r:[0,0,0],mat,color:[.62,.6,.56],...extra});
  // Les plans de mer à ancre négative descendent au niveau -1,25 m : le sol (dessus à -2 m) reste visible dans leur trou.
  renderer.setWorld([box([0,-2.5,-10],[80,1,80],8,{color:[.42,.46,.36]})],[],environment);
  const frame={time:1,bloom:false,shadows:true,sunOnly:true,reflections:false,torch:false,adaptive:false,msaa:false,
    groundCover:{distance:[10,40]},sea:{origin:[5,-9,1.6,0],motion:[0,0,-1.25,1]}};
  const camera={pos:[0,2.5,4],yaw:0,pitch:-.3,fov:60,near:.1,far:400};
  async function read(){
    const device=renderer.gpu.device,bytesPerRow=Math.ceil(canvas.width*4/256)*256;
    const buffer=device.createBuffer({size:bytesPerRow*canvas.height,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    const encoder=device.createCommandEncoder();
    encoder.copyTextureToBuffer({texture:renderer.gpu.context.getCurrentTexture()},{buffer,bytesPerRow},[canvas.width,canvas.height]);
    device.queue.submit([encoder.finish()]);await buffer.mapAsync(GPUMapMode.READ);
    const raw=new Uint8Array(buffer.getMappedRange()),bgra=renderer.gpu.canvasFormat.startsWith('bgra'),rgb=new Uint8Array(canvas.width*canvas.height*3);
    for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){const at=y*bytesPerRow+x*4,o=(y*canvas.width+x)*3;rgb[o]=raw[at+(bgra?2:0)];rgb[o+1]=raw[at+1];rgb[o+2]=raw[at+(bgra?0:2)];}
    buffer.unmap();buffer.destroy();
    let text='';for(let i=0;i<rgb.length;i+=8192)text+=String.fromCharCode(...rgb.subarray(i,i+8192));
    return btoa(text);
  }
  gpuTest.cases={
    // Opaques, fondus d'opacité (couleur et ombre), brins de prairie à couverture partielle, plan de mer troué,
    // océan lointain 12,05 rejeté sous 4 km et mer animée 12,2 exclue de la carte d'ombre.
    // variant 'sansTrou' coupe le trou de la mer, 'sansCouverture' la couverture des brins : leurs écarts avec la scène
    // complète prouvent que ces rejets sont exercés.
    async mixed(variant='complet'){
      const dynamic=[];
      [0,1,3,5,7,9].forEach((mat,i)=>dynamic.push(box([-5+i*2,-1.2,-12],[1.4,1.6,1.4],mat,{color:[.3+.1*i,.5,.7-.08*i]})));
      dynamic.push(box([-1.2,-.8,-6],[1.5,1.5,1.5],2,{opacity:.45,color:[.8,.3,.2]}));
      dynamic.push({shape:'sphere',p:[1.6,-.6,-6.5],s:[1.4,1.4,1.4],r:[0,0,0],mat:3,opacity:.7,color:[.2,.5,.9]});
      for(let i=0;i<24;i++)dynamic.push(box([-4+(i%8)*.35,-1.6,-7.5-Math.floor(i/8)*.4],[.08,.8,.08],10,{groundCover:true,color:[.2,.55,.15]}));
      dynamic.push(box([5,-.5,-9],[8,.1,8],12,{color:[.1,.3,.4]}));
      dynamic.push(box([-5,-.5,-9],[6,.1,6],12.05,{color:[.1,.3,.4]}));
      dynamic.push(box([0,.4,-9],[1,.2,1],12.2,{color:[.1,.3,.4]}));
      await new Promise(requestAnimationFrame);
      const sea={origin:frame.sea.origin,motion:[0,0,-1.25,variant==='sansTrou'?0:1]};
      renderer.draw(camera,dynamic,{...frame,sea,groundCover:variant==='sansCouverture'?undefined:frame.groundCover});
      const stats={drawCalls:renderer.stats.drawCalls,maskedDrawCalls:renderer.stats.maskedDrawCalls,instances:renderer.stats.instances,errors:[...renderer.stats.errorEvents]};
      return {pixels:await read(),width:canvas.width,height:canvas.height,stats};
    },
    // Recouvrement : 64 panneaux opaques dessinés de l'arrière vers l'avant (pire cas sans élimination des surfaces
    // cachées). Temps GPU de l'image entière, médiane après chauffe.
    async overdraw(layers=64,frames=90){
      const dynamic=[];
      for(let i=0;i<layers;i++)dynamic.push(box([0,1,-40+i*.45],[14,9,.05],i%6,{color:[.5,.5,.5]}));
      const still={...frame,shadows:false,groundCover:undefined,sea:undefined};
      for(let i=0;i<20;i++){await new Promise(requestAnimationFrame);renderer.draw(camera,dynamic,still);}
      const profile=await renderer.setProfiling(true);
      if(!profile.available)return {available:false};
      for(let i=0;i<frames;i++){await new Promise(requestAnimationFrame);renderer.draw(camera,dynamic,still);}
      const result=await renderer.setProfiling(false),samples=result.samples.slice().sort((a,b)=>a-b);
      return {available:true,samples:samples.length,medianMs:samples[samples.length>>1],p10Ms:samples[Math.floor(samples.length*.1)],p90Ms:samples[Math.floor(samples.length*.9)],
        maskedDrawCalls:renderer.stats.maskedDrawCalls,drawCalls:renderer.stats.drawCalls};
    },
  };
  gpuTest.renderer=renderer;gpuTest.ready=true;
})().catch(e=>errors.push(String(e&&e.stack||e)));
