import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../../src/ferro/renderer.js',import.meta.url),'utf8');
const context=vm.createContext({});vm.runInContext(source,context);
const R=context.FRender,S=R.shared,environment={outdoorZones:[]};

test('leather and fabric are separate opt-in recipes with unchanged family policy',()=>{
  assert.equal(R.materials.fineLeather,28);assert.equal(R.materials.wovenFabric,29);
  for(const [id,legacy] of [[28,7],[29,18]]){
    assert.equal(S.materialFamily(id),legacy);
    for(const outdoor of [undefined,false,true])for(const surface of [undefined,'object','architecture']){
      const mesh={p:[0,0,0],mat:id,outdoor,surface};
      assert.equal(S.outdoorMesh(mesh,environment),S.outdoorMesh({...mesh,mat:legacy},environment));
      assert.equal(S.surfaceFlags(mesh,environment),S.surfaceFlags({...mesh,mat:legacy},environment));
    }
  }
  for(let i=0;i<=20;i++)assert.equal(S.materialFamily(i),i);
});

test('changing upholstery changes only the material slot of an existing instance batch',()=>{
  const old=[7,18].map((mat,i)=>({shape:'box',p:[i*3,1,-5],s:[2,.2,1],r:[.2,.3,.4],mat,
    color:[.4,.12,.07],surface:'object',outdoor:true}));
  const fresh=old.map((mesh,i)=>({...mesh,mat:[28,29][i]}));
  for(const pack of [S.pack,S.instancePacker()]){
    const a=pack(old,environment),b=pack(fresh,environment);
    assert.equal(a.groups.length,1);assert.equal(b.groups.length,1);
    assert.equal(a.groups[0].count,b.groups[0].count);
    assert.equal(a.values.length,b.values.length);
    for(let i=0;i<a.values.length;i++){
      if(i%16===3)assert.equal(b.values[i],[28,29][(i/16)|0]);
      else assert.equal(a.values[i],b.values[i],`geometry, tint or flags changed at ${i}`);
    }
  }
});

test('Canvas fallback keeps the dyed neutral surface without using the water palette',()=>{
  function draw(mat){
    const paints=[],noop=()=>{},gradient={addColorStop:noop};
    const ctx=new Proxy({fillStyle:'',fill(){paints.push(this.fillStyle);},createLinearGradient:()=>gradient,
      createRadialGradient:()=>gradient},{get:(target,key)=>key in target?target[key]:noop});
    const canvas={width:320,height:240,clientWidth:320,clientHeight:240,getContext:kind=>kind==='2d'?ctx:null};
    const c=vm.createContext({window:{devicePixelRatio:1}});vm.runInContext(source,c);
    const renderer=c.FRender.create(canvas),mesh={shape:'box',p:[0,1,-4],s:[2,2,1],mat,
      color:[.65,.12,.055],surface:'object',outdoor:true};
    renderer.setWorld([mesh],[],{skyTop:[.2,.4,.6],skyBottom:[.6,.7,.8],sunColor:[1,.9,.7],ambient:[.3,.35,.3]});
    renderer.draw({pos:[0,1,0],yaw:0,pitch:0,fov:60},[],{});
    assert.equal(renderer.stats.backend,'canvas2d');assert(paints.length>0);renderer.dispose();return paints;
  }
  const matte=draw(7);
  assert.deepEqual(draw(28),matte);assert.deepEqual(draw(29),matte);
});
