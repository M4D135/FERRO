'use strict';
// LOT 0.3 de FERRO 0.4 (0.3.39) : scène HDR linéaire et post.wgsl sur le vrai moteur WebGPU de Chrome.
// La même page est chargée avec les modules de référence (0.3.38) puis avec les modules candidats. Le banc Python
// compare les pixels (courbe historique, sans halo ni tramage), lit les captures AgX et mesure les temps GPU.
// gpuTest.numeric() exécute post.wgsl seul contre des références JavaScript en double précision.
globalThis.errors=[];
globalThis.gpuTest={ready:false};
addEventListener('error',e=>errors.push(e.message));
addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
const params=new URLSearchParams(location.hash.slice(1));

// Références des tonemaps de post.wgsl, en double précision.
const ref={
  ferro:c=>c.map(v=>Math.pow(Math.max(v/(v+.76),0),.4545)),
  agx(c){
    const IN=[[.842479062253094,.0423282422610123,.0423756549057051],[.0784335999999992,.878468636469772,.0784336],[.0792237451477643,.0791661274605434,.879142973793104]];
    const OUT=[[1.19687900512017,-.0528968517574562,-.0529716355144438],[-.0980208811401368,1.15190312990417,-.0980434501171241],[-.0990297440797205,-.0989611768448433,1.15107367264116]];
    const mul=(m,v)=>[0,1,2].map(r=>m[0][r]*v[0]+m[1][r]*v[1]+m[2][r]*v[2]);
    const lo=-12.47393,hi=4.026069;
    const s=mul(IN,c.map(v=>Math.max(v,0))).map(v=>{let x=Math.min(Math.max(Math.log2(Math.max(v,1e-10)),lo),hi);x=(x-lo)/(hi-lo);const x2=x*x,x4=x2*x2;
      return 15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;});
    return mul(OUT,s).map(v=>Math.min(Math.max(v,0),1));
  },
  aces(c){
    const IN=[[.59719,.07600,.02840],[.35458,.90834,.13383],[.04823,.01566,.83777]],OUT=[[1.60475,-.10208,-.00327],[-.53108,1.10813,-.07276],[-.07367,-.00605,1.07602]];
    const mul=(m,v)=>[0,1,2].map(r=>m[0][r]*v[0]+m[1][r]*v[1]+m[2][r]*v[2]);
    const v=mul(IN,c.map(x=>Math.max(x,0))).map(x=>(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081));
    return mul(OUT,v).map(x=>Math.pow(Math.min(Math.max(x,0),1),1/2.2));
  },
};
function toHalf(value){
  const f=new Float32Array([value]),x=new Uint32Array(f.buffer)[0],sign=(x>>>16)&0x8000;let e=((x>>>23)&0xff)-112,m=x&0x7fffff;
  if(e<=0){if(e<-10)return sign;m=(m|0x800000)>>(1-e);return sign|((m+0x1000)>>13);}
  if(e>=31)return sign|0x7c00;
  return sign|((e<<10)+((m+0x1000)>>13));
}
function fromHalf(h){const s=h&0x8000?-1:1,e=(h>>10)&31,m=h&1023;return e===0?s*m*2**-24:e===31?(m?NaN:s*Infinity):s*(1+m/1024)*2**(e-15);}

(async()=>{
  const canvas=document.getElementById('scene');
  const creation={msaa:1,reflections:params.get('reflections')==='1',onError:e=>errors.push(String(e)),onDeviceLost:e=>errors.push('Device lost: '+e.reason)};
  for(const key of ['tonemap'])if(params.has(key))creation[key]=params.get(key);
  if(params.has('dither'))creation.dither=params.get('dither')==='1';
  for(const key of ['bloomStrength','exposure'])if(params.has(key))creation[key]=Number(params.get(key));
  const renderer=await FRenderWebGPU.create(canvas,creation);
  const environment={sunDirection:[.45,.8,.35],sunColor:[1,.95,.85],ambient:[.2,.22,.24],skyTop:[.22,.37,.52],skyBottom:[.66,.73,.75],
    fog:[.5,.58,.6],fogDensity:.002,wind:0,outdoorZones:[{x:0,z:0,w:100000,d:100000}]};
  const box=(p,s,mat,extra)=>({shape:'box',p,s,r:[0,0,0],mat,color:[.62,.6,.56],...extra});
  const frame={time:1,bloom:false,shadows:true,sunOnly:true,reflections:false,torch:false,adaptive:false,msaa:false,
    groundCover:{distance:[10,40]},sea:{origin:[5,-9,1.6,0],motion:[0,0,-1.25,1]}};
  const outdoor=()=>{
    const dynamic=[];
    [0,1,3,5,7,9].forEach((mat,i)=>dynamic.push(box([-5+i*2,-1.2,-12],[1.4,1.6,1.4],mat,{color:[.3+.1*i,.5,.7-.08*i]})));
    dynamic.push(box([-1.2,-.8,-6],[1.5,1.5,1.5],2,{opacity:.45,color:[.8,.3,.2]}));
    dynamic.push({shape:'sphere',p:[1.6,-.6,-6.5],s:[1.4,1.4,1.4],r:[0,0,0],mat:3,opacity:.7,color:[.2,.5,.9]});
    for(let i=0;i<24;i++)dynamic.push(box([-4+(i%8)*.35,-1.6,-7.5-Math.floor(i/8)*.4],[.08,.8,.08],10,{groundCover:true,color:[.2,.55,.15]}));
    dynamic.push(box([5,-.5,-9],[8,.1,8],12,{color:[.1,.3,.4]}));
    dynamic.push(box([0,.4,-9],[1,.2,1],12.2,{color:[.1,.3,.4]}));
    // Sources très lumineuses : hautes lumières du tonemap et du halo.
    dynamic.push({...box([3.2,.6,-8],[.5,.5,.5],1,{color:[1,.85,.6]}),emissive:3});
    dynamic.push({...box([-3.4,.3,-7],[.3,.3,.3],1,{color:[.3,.6,1]}),emissive:6});
    return dynamic;
  };
  const indoor=()=>{
    const dynamic=[box([0,-1.05,-6],[10,.1,10],8,{color:[.5,.48,.44]}),box([0,2,-11],[10,6,.2],1,{color:[.7,.66,.6]}),box([-5,2,-6],[.2,6,10],3,{color:[.4,.45,.5]})];
    [0,1,2,3,4,5,6,7,9].forEach((mat,i)=>dynamic.push(box([-3.2+(i%5)*1.6,-.4+Math.floor(i/5)*1.3,-8+Math.floor(i/5)*1.5],[.9,1.1,.9],mat,{color:[.25+.08*i,.55-.03*i,.35+.05*i]})));
    dynamic.push({shape:'sphere',p:[2.6,-.2,-5.5],s:[1.2,1.2,1.2],r:[0,0,0],mat:6,color:[.85,.82,.78]});
    dynamic.push({...box([0,2.6,-8],[.6,.12,.6],1,{color:[1,.9,.75]}),emissive:2.5});
    return dynamic;
  };
  const scenes={
    exterieur:{world:[box([0,-2.5,-10],[80,1,80],8,{color:[.42,.46,.36]})],lights:[],environment,dynamic:outdoor,camera:{pos:[0,2.5,4],yaw:0,pitch:-.3,fov:60,near:.1,far:400},fx:frame},
    ciel:{world:[box([0,-2.5,-10],[80,1,80],8,{color:[.42,.46,.36]})],lights:[],environment,dynamic:()=>[],camera:{pos:[0,2.5,4],yaw:.6,pitch:.75,fov:60,near:.1,far:400},fx:{...frame,groundCover:undefined}},
    interieur:{world:[],lights:[{p:[-2,2.4,-6],color:[1,.86,.7],power:9,range:14},{p:[3,1.8,-4],color:[.6,.75,1],power:6,range:10}],environment:null,dynamic:indoor,
      camera:{pos:[0,1.2,1.5],yaw:0,pitch:-.12,fov:65,near:.1,far:80},fx:{time:1,bloom:false,shadows:true,sunOnly:false,reflections:false,torch:false,adaptive:false,msaa:false}},
  };
  let current=null;
  function use(name){if(current===name)return;const s=scenes[name];renderer.setWorld(s.world,s.lights,s.environment);current=name;}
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
  const statsOf=()=>({drawCalls:renderer.stats.drawCalls,sceneFormat:renderer.stats.sceneFormat||'rgba8unorm',tonemap:renderer.stats.tonemap||'ferro',
    bloom:renderer.stats.bloom,bloomLevels:renderer.stats.bloomLevels||0,errors:[...renderer.stats.errorEvents]});
  gpuTest.cases={
    async capture(name,extra={}){
      use(name);const s=scenes[name];await new Promise(requestAnimationFrame);
      renderer.draw(s.camera,s.dynamic(),{...s.fx,...extra});
      return {pixels:await read(),width:canvas.width,height:canvas.height,stats:statsOf()};
    },
    // Temps GPU de l'image entière (requêtes d'horodatage du moteur), médiane après chauffe.
    async timing(name,extra={},frames=90){
      use(name);const s=scenes[name],dynamic=s.dynamic(),fx={...s.fx,...extra};
      for(let i=0;i<20;i++){await new Promise(requestAnimationFrame);renderer.draw(s.camera,dynamic,fx);}
      const profile=await renderer.setProfiling(true);if(!profile.available)return {available:false};
      for(let i=0;i<frames;i++){await new Promise(requestAnimationFrame);renderer.draw(s.camera,dynamic,fx);}
      const result=await renderer.setProfiling(false),samples=result.samples.slice().sort((a,b)=>a-b);
      return {available:true,samples:samples.length,medianMs:samples[samples.length>>1],p10Ms:samples[Math.floor(samples.length*.1)],p90Ms:samples[Math.floor(samples.length*.9)],
        width:canvas.width,height:canvas.height,stats:statsOf()};
    },
  };

  // post.wgsl seul, sur le périphérique du moteur : chaque passe contre sa référence en double précision.
  gpuTest.numeric=async()=>{
    const device=renderer.gpu.device,d=FRenderWebGPUShaders.programs.post,U=GPUTextureUsage;
    const module=device.createShaderModule({label:'post numeric',code:d.vertex});
    const entries=[{binding:0,visibility:GPUShaderStage.FRAGMENT|GPUShaderStage.VERTEX,buffer:{type:'uniform'}}];
    for(const t of d.textures){entries.push({binding:t.binding,visibility:GPUShaderStage.FRAGMENT|GPUShaderStage.VERTEX,texture:{sampleType:'float'}});entries.push({binding:t.samplerBinding,visibility:GPUShaderStage.FRAGMENT|GPUShaderStage.VERTEX,sampler:{type:'filtering'}});}
    const bgl=device.createBindGroupLayout({entries}),layout=device.createPipelineLayout({bindGroupLayouts:[bgl]});
    const additive={color:{srcFactor:'one',dstFactor:'one',operation:'add'},alpha:{srcFactor:'zero',dstFactor:'one',operation:'add'}};
    const pipelines=new Map(),pipe=(format,blend)=>{const key=format+(blend?'+':'');if(!pipelines.has(key))pipelines.set(key,device.createRenderPipeline({layout,vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format,...(blend?{blend}:{})}]},primitive:{topology:'triangle-list'}}));return pipelines.get(key);};
    const sampler=device.createSampler({magFilter:'linear',minFilter:'linear'});
    // Texture rgba16float remplie par une fonction (x, y) -> [r, g, b, a] ; renvoie aussi les valeurs quantifiées.
    function halfTexture(width,height,fill){
      const data=new Uint16Array(width*height*4),values=[];
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){const v=fill(x,y);for(let k=0;k<4;k++){data[(y*width+x)*4+k]=toHalf(v[k]);}values.push(Array.from(data.subarray((y*width+x)*4,(y*width+x)*4+4),fromHalf));}
      const texture=device.createTexture({size:[width,height],format:'rgba16float',usage:U.TEXTURE_BINDING|U.COPY_DST|U.RENDER_ATTACHMENT|U.COPY_SRC});
      device.queue.writeTexture({texture},data,{bytesPerRow:width*8},[width,height]);return {texture,values,width,height};
    }
    const dummy=halfTexture(1,1,()=>[0,0,0,0]);
    async function run({format='rgba32float',width,height,values,scene=dummy,bloom=dummy,blend=null,initial=null}){
      const target=initial?initial.texture:device.createTexture({size:[width,height],format,usage:U.RENDER_ATTACHMENT|U.COPY_SRC});
      const data=new ArrayBuffer(d.uniforms.byteLength);FRenderWebGPU.uniformWriter(data,d.uniforms.fields)(values);
      const uniform=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});device.queue.writeBuffer(uniform,0,data);
      const group=device.createBindGroup({layout:bgl,entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:scene.texture.createView()},{binding:2,resource:sampler},
        {binding:3,resource:bloom.texture.createView()},{binding:4,resource:sampler},{binding:5,resource:dummy.texture.createView()},{binding:6,resource:sampler}]});
      const encoder=device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{view:target.createView(),loadOp:initial?'load':'clear',clearValue:[0,0,0,0],storeOp:'store'}]});
      pass.setPipeline(pipe(format,blend));pass.setBindGroup(0,group);pass.draw(3);pass.end();
      const bpp=format==='rgba32float'?16:8,bytesPerRow=Math.ceil(width*bpp/256)*256;
      const buffer=device.createBuffer({size:bytesPerRow*height,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
      encoder.copyTextureToBuffer({texture:target},{buffer,bytesPerRow},[width,height]);device.queue.submit([encoder.finish()]);await buffer.mapAsync(GPUMapMode.READ);
      const raw=buffer.getMappedRange(),out=[];
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){const at=y*bytesPerRow+x*bpp;out.push(format==='rgba32float'?Array.from(new Float32Array(raw,at,4)):Array.from(new Uint16Array(raw,at,4),fromHalf));}
      buffer.unmap();buffer.destroy();uniform.destroy();if(!initial)target.destroy();return out;
    }
    const report={};
    const worst=(rows,expected,channels=3)=>{let max=0,at=null;rows.forEach((v,i)=>{const e=expected(i);for(let k=0;k<channels;k++){const delta=Math.abs(v[k]-e[k]);if(!(delta<=max)){max=delta;at={i,k,got:v[k],want:e[k]};}}});return {maxAbs:max,at};};
    const composite={uPass:3,uExposure:1,uTonemap:0,uReflections:0,uBloomStrength:0,uVignette:1,uScreenEffects:[0,0,1,0],uResolution:[64,3]};
    // 1. Tonemaps sur trois rampes (gris, chaude, froide) de 2^-12 à 2^6, plus le noir.
    const ramp=halfTexture(64,3,(x,y)=>{const v=x===0?0:2**(-12+18*(x-1)/62);return y===0?[v,v,v,1]:y===1?[v,.4*v,.1*v,1]:[.1*v,.3*v,v,1];});
    for(const [index,name] of [[0,'ferro'],[1,'agx'],[2,'aces']]){
      const out=await run({width:64,height:3,values:{...composite,uTonemap:index},scene:ramp});
      report['tonemap_'+name]=worst(out,i=>ref[name](ramp.values[i].slice(0,3)));
    }
    const exposure=.870119,out=await run({width:64,height:3,values:{...composite,uTonemap:1,uExposure:exposure},scene:ramp});
    report.tonemap_agx_exposed=worst(out,i=>ref.agx(ramp.values[i].slice(0,3).map(v=>v*exposure)));
    report.agxMidGrey={input:.18,expected:ref.ferro([.18,.18,.18])[0]};
    { // Gris moyen exact : une texture de 0,18.
      const g=halfTexture(4,4,()=>[.18,.18,.18,1]),o=await run({width:4,height:4,values:{...composite,uTonemap:1,uExposure:exposure,uResolution:[4,4]},scene:g});
      report.agxMidGrey.got=o[5][0];report.agxMidGrey.ferroAt18=(await run({width:4,height:4,values:{...composite,uResolution:[4,4]},scene:g}))[5][0];
      const a=await run({width:4,height:4,values:{...composite,uTonemap:2,uExposure:1.532848,uResolution:[4,4]},scene:g});report.agxMidGrey.acesAt18=a[5][0];
    }
    // 2. Vignettage, blessure, onde et luminosité de 0.3.38 sur une scène uniforme.
    const flat=halfTexture(64,64,()=>[.18,.18,.18,1]),base=ref.ferro([flat.values[0][0],flat.values[0][1],flat.values[0][2]]);
    const effects={...composite,uVignette:.59,uScreenEffects:[.5,.6,1.2,0],uResolution:[64,64]};
    const screenRef=i=>{const x=(i%64+.5)/64,y=(Math.floor(i/64)+.5)/64,v=Math.pow(Math.max(0,16*x*y*(1-x)*(1-y)),.13);
      let d=base.map(c=>c*(.59+.41*v));const hurt=.5*(1-v*.65),h=Math.min(Math.max(hurt*.68,0),.6);d=d.map((c,k)=>c+([.64,.035,.015][k]-c)*h);
      const radius=(1-.6)*.8,wave=Math.exp(-Math.abs(Math.hypot(x-.5,y-.5)-radius)*85)*.6;d=d.map((c,k)=>(c+[.03,.27,.23][k]*wave)*1.2);return d;};
    const fxOut=await run({width:64,height:64,values:effects,scene:flat});report.screenEffects=worst(fxOut,screenRef);
    // 3. Tramage : ±1 pas de 8 bits, centré, présent.
    const dithered=await run({width:64,height:64,values:{...effects,uScreenEffects:[.5,.6,1.2,1]},scene:flat});
    let maxDither=0,sum=0,nonzero=0;dithered.forEach((v,i)=>{const delta=v[0]-fxOut[i][0];maxDither=Math.max(maxDither,Math.abs(delta));sum+=delta;if(Math.abs(delta)>1e-6)nonzero++;});
    report.dither={maxLsb:maxDither*255,meanLsb:sum/dithered.length*255,nonzero,pixels:dithered.length};
    // 4. Préfiltre : exposition, seuil doux, borne, occupation des tuiles de reflet.
    const knee=[.294476,1.931441],smooth=(a,b,x)=>{const t=Math.min(Math.max((x-a)/(b-a),0),1);return t*t*(3-2*t);};
    const prefilter=async(c,alpha)=>{const t=halfTexture(64,64,()=>[...c,alpha]);const o=await run({width:16,height:16,values:{uPass:0,uTexel:[1/64,1/64],uBloomKnee:knee,uExposure:exposure},scene:t});
      const q=t.values[0].slice(0,3).map(v=>Math.min(v*exposure,64)),m=Math.max(...q),want=[...q.map(v=>v*smooth(knee[0],knee[1],m)),alpha>.001?1:0];return worst(o,()=>want,4);};
    report.prefilter={bright:await prefilter([2,1,.5],.3),knee:await prefilter([.6,.3,.2],0),clamp:await prefilter([1000,0,0],1)};
    // 5. Dual-Kawase sur un champ uniforme : la réduction et l'élargissement conservent la valeur.
    const field=halfTexture(64,64,()=>[.7,.35,.1,1]),fv=field.values[0];
    report.kawaseDown=worst(await run({width:32,height:32,values:{uPass:1,uTexel:[1/64,1/64]},bloom:field}),()=>fv);
    report.kawaseUp=worst(await run({width:64,height:64,values:{uPass:2,uTexel:[1/32,1/32]},bloom:halfTexture(32,32,()=>[.7,.35,.1,1])}),()=>fv);
    // 6. Élargissement additif sur un niveau déjà rempli : la couleur s'ajoute, l'alpha (tuiles de reflet) reste.
    const level=halfTexture(64,64,()=>[.25,.5,1,.75]),added=await run({format:'rgba16float',width:64,height:64,values:{uPass:2,uTexel:[1/32,1/32]},bloom:halfTexture(32,32,()=>[.7,.35,.1,1]),blend:additive,initial:level});
    report.additive=worst(added,()=>[level.values[0][0]+fv[0],level.values[0][1]+fv[1],level.values[0][2]+fv[2],level.values[0][3]],4);
    // 7. Composition avec halo : force × tente du niveau 1/4 ajoutée avant le tonemap.
    const bloomLevel=halfTexture(16,16,()=>[.4,.2,.1,1]),bloomed=await run({width:64,height:64,values:{...composite,uBloomStrength:.125,uBloomTexel:[1/16,1/16],uResolution:[64,64]},scene:flat,bloom:bloomLevel});
    report.compositeBloom=worst(bloomed,()=>ref.ferro(flat.values[0].slice(0,3).map((v,k)=>v+.125*bloomLevel.values[0][k])));
    for(const p of [ramp,flat,field,level,dummy,bloomLevel])p.texture.destroy();
    return report;
  };
  gpuTest.renderer=renderer;gpuTest.ready=true;
})().catch(e=>errors.push(String(e&&e.stack||e)));
