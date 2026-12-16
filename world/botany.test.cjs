'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const botany=require('./ferro-botany.js');

test('Le chargement est inerte en navigateur comme en CommonJS',()=>{
  const context=vm.createContext({FRender:{forme(){throw Error('Enregistrement prématuré');}}});
  vm.runInContext(fs.readFileSync(require.resolve('./ferro-botany.js'),'utf8'),context);
  assert.deepEqual(Object.keys(context).sort(),['FRender','FerroBotany']);
  assert.equal(context.FerroBotany.version,'0.4.0');
  assert.equal(JSON.stringify(context.FerroBotany.index),JSON.stringify(botany.index));
  const game={flag:1};
  assert.equal(context.FerroBotany.install(game),game);
  assert.equal(game.flag,1);
  assert.deepEqual([...game.botanique.ESSENCES],['feuillu','pin','conifere']);
  assert.equal(game.botanique.matiere('ecorce','bouleau'),26);
  assert.equal(game.botanique.matiere('ecorce','pin'),26.375);
  const a=game.botanique.forme('feuillu',false,'low','bois',1);
  assert.equal(a,game.botanique.forme('feuillu',false,'low','bois',1));
  assert.equal(game.botanique.nomForme('feuillu',false,'low','bois',1),'arbre-feuillu-proche-low-v1-bois');
});

function control(t){
  if(t.length!==6)return false;
  for(let j=0;j<6;j++){
    const p=t[j];
    if(p.length!==3||!Number.isFinite(p[0]+p[1]+p[2]))return false;
    if(j<3){if(Math.max(Math.abs(p[0]),Math.abs(p[1]),Math.abs(p[2]))>.500001)return false;}
    else if(Math.abs(Math.hypot(...p)-1)>1e-6)return false;
  }
  const [a,b,c,n]=t;
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],i=c[0]-a[0],j=c[1]-a[1],k=c[2]-a[2];
  return (y*k-z*j)*n[0]+(z*i-x*k)*n[1]+(x*j-y*i)*n[2]>1e-14;
}

test('Toutes les combinaisons ont trois budgets décroissants, des faces orientées et une silhouette stable',()=>{
  assert.equal(new Set(botany.index.map(s=>s.id)).size,botany.index.length);
  assert.ok(botany.index.length>=21);
  const names=new Set();
  for(const species of botany.index){
    const variations=new Set();
    assert.deepEqual(species.levels,[0,1,2]);
    for(let variant=0;variant<species.variants;variant++){
      let width=0,previous=Infinity;
      for(const lod of species.levels){
        const m=botany.generate(species.id,{variant,lod,height:2,origin:[3,7,-4]});
        assert.ok(m.triangles<previous&&m.triangles>0&&m.triangles<30000,species.id);
        previous=m.triangles;
        assert.equal(m.bounds.min[1],7);
        assert.equal(m.bounds.max[1],9);
        if(!lod){width=m.bounds.size[0];variations.add(width);}
        else assert.ok(m.bounds.size[0]>.6*width&&m.bounds.size[0]<1.4*width,species.id);
        assert.equal(m.shapes.length,m.meshes.length);
        assert.equal(m.triangles,m.shapes.reduce((a,s)=>a+s.triangles.length,0));
        m.shapes.forEach((shape,i)=>{
          assert.equal(m.meshes[i].shape,shape.name);
          assert.ok(!names.has(shape.name));names.add(shape.name);
          assert.ok(shape.triangles.length&&shape.triangles.every(control),shape.name);
        });
      }
    }
    assert.equal(variations.size,species.variants,species.id);
  }
});

test('Les instances gardent leur pose et leur couleur, le registre ne paie chaque groupe qu’une fois',()=>{
  const seen=new Set(),render={forme(name){assert.ok(!seen.has(name));seen.add(name);},materials:{fibrousBark:51,botanicalFoliage:52}};
  const pose={seed:124,origin:[3,.4,-1],yaw:1.04,height:3,lod:1};
  const a=botany.generate('botany.bouleau',pose,render);
  const b=botany.generate('botany.bouleau',pose,render);
  assert.equal(a.variant,1);
  assert.equal(seen.size,a.meshes.length);
  assert.deepEqual(a.meshes,b.meshes);
  assert.deepEqual(a.meshes.map(o=>o.mat),[51,52,52]);
  a.meshes[0].p[0]+=2;a.meshes[0].color[1]=0;
  assert.notDeepEqual(a.meshes[0].p,b.meshes[0].p);
  assert.notDeepEqual(a.meshes[0].color,b.meshes[0].color);
  for(const [index,s] of b.shapes.entries()){
    const o=b.meshes[index],c=Math.cos(pose.yaw),r=Math.sin(pose.yaw);
    for(const t of s.triangles)for(const [x,y,z] of t.slice(0,3)){
      const world=[o.p[0]+(c*x+r*z)*o.s[0],o.p[1]+y*o.s[1],o.p[2]+(c*z-r*x)*o.s[2]];
      assert.ok(world.every((x,k)=>x>=b.bounds.min[k]-1e-8&&x<=b.bounds.max[k]+1e-8));
    }
  }
  const winter=botany.generate('botany.bouleau',{...pose,season:'winter'},render);
  assert.deepEqual(winter.meshes,[b.meshes[0]]);
  const palm=botany.generate('botany.cocotier',{...pose,season:'winter'},render);
  assert.ok(palm.meshes.length>1);
});

test('Entrées non finies et espèces absentes signalées avant enregistrement',()=>{
  assert.throws(()=>botany.generate('botany.inconnu'),RangeError);
  for(const options of [{seed:-1},{seed:2**32},{origin:[0,0]},{origin:[0,NaN,0]},{height:0},
    {yaw:Infinity},{variant:.5},{lod:3},{season:'unknown'}])assert.throws(()=>botany.generate('botany.pin',options));
});
