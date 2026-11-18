// Exercise production WebGPU create/draw and generated uniform layouts through
// an inert API boundary. This verifies submitted weather, not shader execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

async function fixture(){
  const winds=[],noop=()=>{};
  let context;
  const handle=descriptor=>({...descriptor,destroy:noop});
  const texture=descriptor=>({...handle(descriptor),createView:()=>({})});
  const pass=()=>({
    setPipeline:noop,setViewport:noop,setVertexBuffer:noop,setIndexBuffer:noop,
    draw:noop,drawIndexed:noop,end:noop,
    setBindGroup(index,group){
      if(!/^(depth:|world:main$)/.test(group.label||''))return;
      const kind=group.label.split(':')[0];
      const field=context.FRenderWebGPUShaders.programs[kind].uniforms.fields.find(f=>f.name==='uWindTime');
      const data=group.entries.find(e=>e.binding===0).resource.buffer.data;
      const values=new Float32Array(data);
      const fields=context.FRenderWebGPUShaders.programs[kind].uniforms.fields;
      const offset=name=>fields.find(f=>f.name===name)?.offset/4;
      const count=offset('uLocalWindCount'),position=offset('uLocalWindPosition'),motion=offset('uLocalWindMotion');
      winds.push({slot:group.label,wind:values[field.offset/4],time:values[field.offset/4+1],
        count:Number.isFinite(count)?new Int32Array(data)[count]:undefined,
        positions:Array.from(values.subarray(position,position+16)),motions:Array.from(values.subarray(motion,motion+16))});
    }
  });
  const device={
    lost:new Promise(()=>{}),addEventListener:noop,destroy:noop,pushErrorScope:noop,popErrorScope:async()=>null,
    createBuffer:d=>({...handle(d),data:new ArrayBuffer(d.size)}),createTexture:texture,
    createSampler:handle,createBindGroupLayout:handle,createPipelineLayout:handle,createBindGroup:handle,
    createRenderPipeline:d=>({...handle(d),getBindGroupLayout:()=>({})}),
    createShaderModule:d=>({...handle(d),getCompilationInfo:async()=>({messages:[]})}),
    createCommandEncoder:()=>({beginRenderPass:pass,finish:()=>({}),copyTextureToTexture:noop}),
    queue:{submit:noop,writeTexture:noop,
      writeBuffer(buffer,offset,input){
        const data=ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input);
        new Uint8Array(buffer.data).set(data,offset);
      }
    }
  };
  const adapter={features:new Set(),requestDevice:async()=>device};
  const gpuContext={configure:noop,unconfigure:noop,getCurrentTexture:()=>texture({})};
  const canvas={width:640,height:360,clientWidth:640,clientHeight:360,
    getContext(kind){assert.equal(kind,'webgpu');return gpuContext;}};
  context=vm.createContext({devicePixelRatio:1,navigator:{gpu:{requestAdapter:async()=>adapter,getPreferredCanvasFormat:()=> 'bgra8unorm'}},
    GPUBufferUsage:{COPY_DST:1,VERTEX:2,INDEX:4,UNIFORM:8},
    GPUTextureUsage:{RENDER_ATTACHMENT:1,TEXTURE_BINDING:2,COPY_SRC:4,COPY_DST:8},
    GPUShaderStage:{VERTEX:1,FRAGMENT:2}});
  for(const file of ['renderer.js','webgpu-shaders.js','webgpu-renderer.js'])
    vm.runInContext(readFileSync(new URL('../../src/ferro/'+file,import.meta.url),'utf8'),context);
  const renderer=await context.FRenderWebGPU.create(canvas,{msaa:0,reflections:false});
  renderer.resize('high');
  renderer.setWorld([{shape:'box',p:[0,0,-8],s:[1,2,1],mat:27}],
    [{p:[0,4,-5],color:[1,1,1],power:8,range:20}],{wind:.2});
  return {renderer,winds};
}

test('WebGPU submits the current weather to all depth and colour uniform blocks',async()=>{
  const {renderer,winds}=await fixture();
  const camera={pos:[0,1,0],yaw:0,pitch:0,fov:60,far:100};
  for(const [time,weather,expected] of [
    [7,{pluie:1,ventX:4,ventZ:3},.76],
    [8,{pluie:0,ventX:0,ventZ:0},.2],
    [9,[0,0,0,0],.2]
  ]){
    winds.length=0;
    renderer.draw(camera,[],{time,weather,adaptive:false,shadows:true,torch:true,bloom:false});
    assert.deepEqual(winds.map(u=>u.slot),['depth:lamp0','depth:sun','depth:lamp2','world:main']);
    for(const uniform of winds){
      assert.ok(Math.abs(uniform.wind-expected)<1e-6,JSON.stringify(uniform));
      assert.equal(uniform.time,time,'same frame time in every generated uniform block');
    }
  }
  renderer.dispose();
});

test('WebGPU writes identical local wind to every generated depth and colour block, with stable multi-view time',async()=>{
  const {renderer,winds}=await fixture(),camera={pos:[0,1,0],yaw:0,pitch:0,fov:60,far:100};
  const windSources=[{id:'car',p:[0,.35,-8],velocity:[60,0,0],radius:8,wake:30}];
  renderer.draw(camera,[],{time:1,windSources,shadows:true,torch:true,bloom:false});
  assert.equal(winds.length,4);const frame=winds.map(({count,positions,motions})=>({count,positions,motions}));
  assert.equal(frame[0].count,1);for(const state of frame)assert.deepEqual(state,frame[0]);
  const gpuBuffers=renderer.stats.gpuBuffers;winds.length=0;
  renderer.draw({...camera,pos:[1,1,0]},[],{time:1,windSources,shadows:true,torch:true,bloom:false});
  assert.equal(renderer.stats.windUpdates,1);assert.equal(renderer.stats.gpuBuffers,gpuBuffers);
  for(const {count,positions,motions} of winds)assert.deepEqual({count,positions,motions},frame[0]);
  renderer.setWorld([],[],null);winds.length=0;renderer.draw(camera,[],{time:2,shadows:false,bloom:false});
  assert.equal(winds.at(-1).count,0);assert(winds.at(-1).positions.every(x=>x===0));assert(winds.at(-1).motions.every(x=>x===0));
  renderer.dispose();
});
