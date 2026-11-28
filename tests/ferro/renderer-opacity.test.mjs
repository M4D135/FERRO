import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const source=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(source.replace('globalThis.FRender=',
  'globalThis.probe={splitPacker,VERT,FRAG,DEPTH_FRAG,FX_VERT,FX_FRAG};globalThis.FRender='),context);
const R=context.FRender,S=R.shared,P=context.probe;
const mesh=(opacity,color=[.32,.19,.08])=>({shape:'box',p:[2,1,-4],s:[1,2,3],r:[0,.2,0],
  color,mat:7,emissive:.25,surface:'object',outdoor:true,...(opacity===undefined?{}:{opacity})});
const bytes=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength);

test('opaque opacity keeps the 16-float layout, tint, material, emission and default bytes',()=>{
  for(const color of [[.32,.19,.08],null]){
    const ordinary=S.pack([mesh(undefined,color)],null,true).values;
    assert.equal(ordinary.length,16);assert.equal(ordinary[15],color?1:0);
    for(const opacity of [undefined,1,2,NaN,Infinity])
      assert.deepEqual(bytes(S.pack([mesh(opacity,color)],null,true).values),bytes(ordinary));
    for(const opacity of [0,.25,.5,.999925]){
      const packed=S.pack([mesh(opacity,color)],null,true).values;
      assert.deepEqual(bytes(packed.subarray(0,15)),bytes(ordinary.subarray(0,15)));
      assert(Math.abs(packed[15]-(color?2+opacity:-1-opacity))<2e-7);
    }
    assert.equal(S.pack([mesh(-1,color)]).values[15],color?2:-1);
  }
});

test('dynamic, shadow-split and static packers agree and reused pools restore opaque markers',()=>{
  const objects=[mesh(.5),mesh(0,null),mesh(1)],dynamic=S.instancePacker(),split=P.splitPacker();
  const expected=S.pack(objects,null,true).values;
  const a=dynamic(objects,null,true),storage=a.storage,b=split(objects,[],null),splitStorage=b.storage;
  assert.deepEqual(bytes(a.values),bytes(expected));assert.deepEqual(bytes(b.values),bytes(expected));
  const index=S.spatialIndex(objects,null);assert.deepEqual(bytes(S.packIndexed(index.entries).values),bytes(expected));
  const before=index.entries[0];objects[0].opacity=1;objects[1].opacity=1;
  S.spatialIndex(objects,null,index);assert.notEqual(index.entries[0],before);
  assert.equal(index.entries[0].row[15],1);assert.equal(index.entries[1].row[15],0);
  assert.equal(dynamic(objects,null,true).storage,storage);assert.equal(split(objects,[],null).storage,splitStorage);
  assert.deepEqual(bytes(dynamic(objects,null,true).values),bytes(S.pack(objects,null,true).values));
  const pooled=R.mesh('box',[0,0,0],[1,1,1],7);assert.equal(pooled.opacity,1);
});

test('opaque coverage never changes the translucent FX alpha contract',()=>{
  const effect={...mesh(0),fx:true,alpha:.35,fxPriority:'hazard'};
  const a=S.effectsPacker()([effect],null,[0,0,0]);
  assert.equal(a.length,16);assert.equal(a.values[3],16);
  assert(Math.abs(a.values[15]-.35)<1e-7);
});

test('generated WebGPU world and depth describe the exact production GLSL, FX the native fx.wgsl',()=>{
  const gpu=vm.createContext({});vm.runInContext(readFileSync(new URL('../../src/ferro/webgpu-shaders.js',import.meta.url),'utf8'),gpu);
  for(const [name,vertex,fragment]of [['world',P.VERT,P.FRAG],['depth',P.VERT,P.DEPTH_FRAG]]){
    const actual=gpu.FRenderWebGPUShaders.programs[name];
    assert.equal(actual.sourceSha256,createHash('sha256').update(vertex+fragment).digest('hex'),name+' must be regenerated with Naga');
  }
  // Since 0.3.37 the WebGPU effects are written in WGSL (src/ferro/wgsl/fx.wgsl), not translated from FX_VERT/FX_FRAG.
  const fx=gpu.FRenderWebGPUShaders.programs.fx,wgsl=readFileSync(new URL('../../src/ferro/wgsl/fx.wgsl',import.meta.url),'utf8');
  assert.equal(fx.source,'native');
  assert.equal(fx.sourceSha256,createHash('sha256').update(wgsl).digest('hex'),'fx must be regenerated: python3 tools/webgpu-shaders.py --only fx');
});
