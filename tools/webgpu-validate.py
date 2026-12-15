#!/usr/bin/env python3
"""Compile the generated WGSL and real pipelines on native WebGPU, CDP pipe only."""
from pathlib import Path
import sys,json,hashlib
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tests'))
from browser_support import Browser
WORK=ROOT/'work/webgpu-shaders';WORK.mkdir(parents=True,exist_ok=True)
source=(ROOT/'src/ferro/webgpu-shaders.js').read_text();html=WORK/'compile.html';html.write_text('<!doctype html><meta charset="utf-8"><title>FERRO WGSL validation</title><script>'+source+'</script>')
with Browser() as browser:
 browser.cmd('Page.navigate',{'url':html.as_uri()});browser.wait('!!globalThis.FRenderWebGPUShaders')
 result=browser.ev('''(async()=>{
 const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});if(!adapter)throw Error('No native WebGPU adapter');const rg11=adapter.features.has('rg11b10ufloat-renderable');const device=await adapter.requestDevice({requiredFeatures:rg11?['rg11b10ufloat-renderable']:[]});
 // LOT 0.3 (0.3.39) : la scène est en rgba16float (reflets) ou rg11b10ufloat ; seule la composition de post vise le canvas.
 const formats=['rgba16float',...(rg11?['rg11b10ufloat']:[])],canvasFormat=navigator.gpu.getPreferredCanvasFormat();
 const report={adapter:{vendor:adapter.info.vendor,architecture:adapter.info.architecture,device:adapter.info.device,description:adapter.info.description},sceneFormats:formats,canvasFormat,programs:[],errors:[]};
 device.addEventListener('uncapturederror',e=>report.errors.push(e.error.message));
 const mainBuffers=[{arrayStride:24,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'}]},{arrayStride:64,stepMode:'instance',attributes:[2,3,4,5].map((l,i)=>({shaderLocation:l,offset:i*16,format:'float32x4'}))}];
 const crowdBuffers=[{arrayStride:36,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'},{shaderLocation:2,offset:24,format:'float32x2'},{shaderLocation:3,offset:32,format:'uint8x4'}]},{arrayStride:4,stepMode:'instance',attributes:[{shaderLocation:4,offset:0,format:'uint32'}]}];
 for(const [name,p]of Object.entries(FRenderWebGPUShaders.programs)){
  const row={name,messages:[],pipeline:false,stageSha256:{},discards:{}};report.programs.push(row);const modules={};
  // LOT 0.4 (0.3.40) : programme compute natif (boot_bake.wgsl), un pipeline par point d'entrée, `layout: 'auto'`.
  if(p.kind==='compute'){
   row.kind='compute';row.stageSha256.compute=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p.compute))),b=>b.toString(16).padStart(2,'0')).join('');
   const module=device.createShaderModule({label:name+' compute',code:p.compute}),info=await module.getCompilationInfo();
   row.messages.push(...info.messages.map(m=>({stage:'compute',type:m.type,line:m.lineNum,message:m.message})));
   if(row.messages.some(m=>m.type==='error'))continue;
   row.pipeline=true;row.entryPoints=[];
   for(const e of p.entryPoints){let ok=true;try{await device.createComputePipelineAsync({label:name+' '+e.name,layout:'auto',compute:{module,entryPoint:e.name}});}catch(error){ok=false;row.messages.push({type:'error',stage:'pipeline '+e.name,message:error.message});}row.entryPoints.push({name:e.name,workgroupSize:e.workgroupSize,pipeline:ok});row.pipeline=row.pipeline&&ok;}
   continue;
  }
  // LOT 0.2 : fragment null = pipeline sans étage fragment (profondeur opaque) ; fragmentMasked = second pipeline.
  const stages=['vertex','fragment','fragmentMasked','fragmentCoverage'].filter(stage=>typeof p[stage]==='string');
  for(const stage of stages){row.stageSha256[stage]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p[stage]))),b=>b.toString(16).padStart(2,'0')).join('');row.discards[stage]=(p[stage].match(/\\bdiscard\\b/g)||[]).length;if(stage!=='vertex'&&p[stage]===p.vertex){modules[stage]=modules.vertex;continue;}modules[stage]=device.createShaderModule({label:name+' '+stage,code:p[stage]});const info=await modules[stage].getCompilationInfo();row.messages.push(...info.messages.map(m=>({stage,type:m.type,line:m.lineNum,message:m.message})));}
  if(row.messages.some(m=>m.type==='error'))continue;
  const entries=[{binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{type:'uniform',minBindingSize:p.uniforms.byteLength}}];
  for(const t of p.textures){entries.push({binding:t.binding,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,texture:{sampleType:t.sampleType,viewDimension:t.dimension}});entries.push({binding:t.samplerBinding,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,sampler:{type:t.samplerType}});}
  const layout=device.createPipelineLayout({bindGroupLayouts:[device.createBindGroupLayout({entries})]}),depth=name==='depth'||name==='crowdShadow';
  // Effets : mélange alpha sur la scène HDR ; halo : élargissement additif qui garde l'alpha des tuiles de reflet.
  const fxBlend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha',operation:'add'},alpha:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha',operation:'add'}};
  const additive={color:{srcFactor:'one',dstFactor:'one',operation:'add'},alpha:{srcFactor:'zero',dstFactor:'one',operation:'add'}};
  const make=async(fragment,format,samples,blend)=>{
   const desc={label:name+(fragment==='fragmentMasked'?' masked':'')+' '+format,layout,vertex:{module:modules.vertex,entryPoint:p.vertexEntryPoint||'main',buffers:['world','worldPhoto','exterior','landscape','depth','fx'].includes(name)?mainBuffers:['crowd','crowdShadow'].includes(name)?crowdBuffers:[]},primitive:{topology:'triangle-list'},multisample:{count:samples}};
   if(modules[fragment])desc.fragment={module:modules[fragment],entryPoint:p.fragmentEntryPoint||'main',targets:depth?[]:[{format,...(blend?{blend}:{})}]};
   if(['world','worldPhoto','exterior','landscape','depth','fx','crowd','crowdShadow','crowdPoint'].includes(name))desc.depthStencil={format:'depth32float',depthWriteEnabled:true,depthCompare:'less-equal'};
   if(fragment==='fragmentCoverage'){
    desc.vertex.entryPoint=p.coverageEntryPoint;
    desc.fragment.targets[0].writeMask=0;
   }
   try{
    await device.createRenderPipelineAsync(desc);
    if(p.groundGrouped?.includes(fragment)){
     desc.fragment.constants={ferro_ground_grouped:1};
     await device.createRenderPipelineAsync(desc);
     row.groupedPipelines=(row.groupedPipelines||0)+1;
    }return true;}catch(e){row.messages.push({type:'error',stage:'pipeline '+fragment+' '+format,message:e.message});return false;}
  };
  const variants=depth?[['depth32float',1,null]]:name==='post'?[...formats.flatMap(f=>[[f,1,null],[f,1,additive]]),[canvasFormat,1,null]]:name==='ssr'?formats.map(f=>[f,1,null]):formats.map(f=>[f,4,name==='fx'?fxBlend:null]);
  row.targets=variants.map(([format,samples,blend])=>format+(samples>1?' x'+samples:'')+(blend===additive?' additive':blend?' blend':''));
  row.pipeline=true;for(const [format,samples,blend] of variants)row.pipeline=(await make('fragment',format,samples,blend))&&row.pipeline;
  if(modules.fragmentCoverage)for(const [format,samples,blend] of variants)row.pipeline=(await make('fragmentCoverage',format,samples,blend))&&row.pipeline;
  if(modules.fragmentMasked){row.maskedPipeline=true;for(const [format,samples,blend] of variants)row.maskedPipeline=(await make('fragmentMasked',format,samples,blend))&&row.maskedPipeline;}
 }
 device.destroy();return report;
})()''')
result['shaderFileSha256']=hashlib.sha256(source.encode()).hexdigest();result['compiler']='Naga 30.0.1; Dawn native validation via Chrome';result['programCount']=len(result['programs'])
out=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'docs/webgpu-shaders-validation.json';out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(result,ensure_ascii=False,indent=2),flush=True)
assert not result['errors'] and all(p['pipeline'] and p.get('maskedPipeline',True) for p in result['programs'])
