/* FERRO World · Mobilier et ouvrages en mètres. L'origine est au sol, au centre
   de l'emprise. Les jeux décident de la portée, de l'usure et des collisions. */
(function(host){
'use strict';
const version='0.4.0', tau=2*Math.PI;
const finishes={
  board:['plank','woodPlanks',[.48,.275,.128]],
  timber:['wood','woodPlanks',[.33,.16,.068]],
  deck:['plank','greyDeckWood',[.42,.337,.256]],
  post:['wood','greyDeckWood',[.245,.19,.145]],
  iron:['iron','rustySteel',[.129,.124,.113]],
  zinc:['iron','galvanizedSteel',[.327,.344,.34]],
  enamel:['iron','chippedPaintSheet',[.079,.144,.139]],
  brass:['bronze','weatheredBrass',[.55,.341,.118]]
};
function entry(key,label,size,keys){
  const list=f=>Object.freeze([...new Set(keys.map(k=>f(...finishes[k])))]);
  return Object.freeze({id:'object.'+key,key,label,size:Object.freeze(size),levels:2,
    surfaces:list((type,name)=>name),physics:list(type=>'world.'+type)});
}
const index=Object.freeze([
  entry('crate','Caisse de transport',[1.12,.84,.86],['board','timber','zinc']),
  entry('barrel','Tonneau de chêne',[.7,1,.7],['timber','board','iron','brass']),
  entry('bench','Banc de promenade',[1.95,.9,.61],['board','enamel','brass']),
  entry('pier','Ponton sur pilotis',[2.4,.62,5.6],['post','deck','zinc'])
]);

// Tirages adressés par pièce. L'allègement d'un modèle ne change pas sa patine.
function grain(seed,n){
  let x=seed+Math.imul(n+1,0x9e3779b9);
  x=Math.imul(x^(x>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return ((x^(x>>>16))>>>0)/4294967296;
}

function crate({w,h,d,far,box,bevel,peg,rand}){
  // Deux feuillards qui reviennent sous la caisse, flancs lattés et raidisseurs.
  const skew=rand(7)<.5?-1:1;
  if(far){
    box('board',0,.5*h,0,.98*w,.97*h,.98*d);
  }else{
    const rows=Math.max(3,Math.min(7,Math.round(h/.17)));
    for(let i=0;i<rows;i++){
      box('board',0,(.063+.814*(i+.5)/rows)*h,0,.976*w,.805*h/rows,.866*d,20+i);
    }
    for(let i=0;i<4;i++)box('board',0,.93*h,(i-1.5)*.216*d,.98*w,.108*h,.211*d,50+i);
    box('timber',0,.04*h,0,.98*w,.058*h,.868*d);
    for(const z of [-1,1]){
      for(const y of [.073,.922])box('timber',0,y*h,z*.46*d,.972*w,.116*h,.057*d,4);
      // Rx puis Ry(π/2) place la diagonale dans le plan de la face.
      const rise=.654*h,run=.699*w;
      bevel('board',0,.498*h,.455*d*z,.053*d,Math.hypot(run,rise),Math.min(w,h)*.085,12,
        skew*z*Math.atan2(run,rise),tau/4);
      for(const x of [-1,1]){
        box('board',x*.411*w,.498*h,.459*d*z,.104*w,.737*h,.056*d,6);
        for(const y of [.16,.835])peg('zinc',x*.411*w,y*h,.489*d*z,.019*w,.021*d,.02*h,4,tau/4);
      }
    }
  }
  for(const x of [-1,1])box('zinc',x*.284*w,h*.5,0,.038*w,h,d,1);
}

function barrel({w,h,d,far,box,peg,rand}){
  if(far){
    peg('timber',0,.5*h,0,.928*w,h,.928*d);
    for(const y of [.265,.735])peg('iron',0,y*h,0,w,.065*h,d,1);
    return;
  }
  // Les douelles se resserrent au col et au pied. Une âme sombre ferme
  // les interstices, même avec une section ovale.
  peg('timber',0,.48*h,0,.765*w,.96*h,.765*d,5);
  const count=14, step=tau/count, c=Math.cos(step/2), s=Math.sin(step/2);
  for(let i=0;i<count;i++){
    const a=step*(i+.5),nx=Math.sin(a),nz=Math.cos(a);
    const arc=Math.hypot(w*nz,d*nx),yaw=Math.atan2(d*nx,w*nz);
    const depth=Math.min(.075*Math.min(w,d),.062*h);
    for(const end of [-1,0,1]){
      const r=end?.429:.456, climb=(end?.254:.472)*h;
      const taper=-end*.054*w*d*c/arc;
      const pitch=Math.atan2(taper,climb);
      box('board',nx*w*c*r,(.5+end*.36)*h,nz*d*c*r,2*s*arc*r*.993,
        Math.hypot(climb,taper),Math.min(depth,.025*h/(Math.abs(Math.sin(pitch))||.01)),i+11,pitch,yaw);
    }
  }
  for(const side of [-1,1]){
    peg('iron',0,(.5+side*.231)*h,0,w,.056*h,d,1);
    peg('iron',0,(.5+side*.453)*h,0,.91*w,.049*h,.91*d,1);
  }
  peg('board',0,.967*h,0,.792*w,.031*h,.792*d,9);
  const x=(rand(29)<.5?-1:1)*.183*w;
  peg('brass',x,.987*h,0,.122*w,.014*h,.122*d);
  peg('timber',x,.995*h,0,.079*w,.01*h,.079*d,12);
}

function bench({w,h,d,far,box,bevel,peg}){
  // Le dossier est du côté -Z. Piétements en fonte et accoudoirs ouverts.
  if(far){
    box('board',0,.488*h,.071*d,w,.084*h,.858*d);
    box('board',0,.757*h,-.4*d,w,.486*h,.105*d,5);
    for(const x of [-.38,.38])box('enamel',x*w,.227*h,0,.043*w,.454*h,.784*d);
    return;
  }
  const pitch=-Math.min(Math.atan2(.096*d,.45*h),.095*h/d);
  const legTilt=Math.min(.1,.33*h/d,.44*d/h);
  for(let i=0;i<4;i++)bevel('board',0,.49*h,(.392-i*.212)*d,w,.08*h,.204*d,i+2);
  for(let i=0;i<3;i++){
    const z=(-.303-i*.033)*d,y=(.61+i*.149)*h;
    bevel('board',0,y,z,w,.135*h,.082*d,6+i,pitch);
    for(const x of [-.38,.38])peg('brass',x*w,y,z+.042*d,.013*w,.025*d,.025*h,2,tau/4+pitch);
  }
  for(const x of [-.38,.38]){
    bevel('enamel',x*w,.42*h,0,.045*w,.07*h,.914*d);
    for(const side of [-1,1]){
      bevel('enamel',x*w,.21*h,.296*side*d,.035*w,.38*h,.101*d,0,-side*legTilt);
      bevel('enamel',x*w,.023*h,.317*side*d,.065*w,.046*h,.175*d);
    }
    bevel('enamel',x*w,.672*h,-.392*d,.036*w,.564*h,.091*d,0,pitch);
    bevel('enamel',x*w,.633*h,.325*d,.025*w,.218*h,.074*d);
    bevel('enamel',x*w,.742*h,.033*d,.041*w,.053*h,.79*d);
  }
  box('enamel',0,.262*h,-.292*d,.762*w,.055*h,.055*d);
}

function pier({w,h,d,far,box,peg,rand}){
  // Les extrémités se raccordent en série. Les têtes des fixations affleurent.
  for(const x of [-.365,.365]){
    if(!far)box('post',x*w,.66*h,0,.091*w,.34*h,d);
    for(const z of (far?[-.395,.395]:[-.395,0,.395])){
      peg('post',x*w,.347*h,z*d,w*.097,.694*h,Math.min(w*.097,d*.188));
      if(!far)peg('zinc',x*w,.433*h,z*d,.105*w,.071*h,Math.min(w*.105,d*.206));
    }
  }
  if(far){
    box('deck',0,.839*h,0,w,.322*h,d);
    return;
  }
  const n=Math.max(4,Math.min(32,Math.round(d/.246))),step=d/n;
  for(let i=0;i<n;i++){
    const length=i===0?w:w*(.978+.022*rand(i));
    box('deck',0,.909*h,(i+.5)*step-d/2,length,.164*h,step*.978,3+i);
    if(i===0||i===n-1||i%4===0){
      for(const x of [-.365,.365])peg('zinc',x*w,.993*h,(i+.5)*step-d/2,.016*w,.014*h,.115*step);
    }
  }
}

const makers={crate,barrel,bench,pier};
function generate(id,{seed=1704,lod=0,origin=[0,0,0],yaw=0,size}={},render=host.FRender){
  const asset=index.find(a=>a.id===id);
  if(!asset)throw new RangeError('Objet inconnu · '+id);
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw new RangeError('Graine hors limites');
  if(lod!==0&&lod!==1)throw new RangeError('Niveau de détail hors limites');
  const triple=a=>Array.isArray(a)&&a.length===3&&Number.isFinite(a[0])&&Number.isFinite(a[1])&&Number.isFinite(a[2]);
  if(size===undefined)size=asset.size;
  if(!triple(size)||size.some(x=>x<=0))throw new RangeError('Dimensions positives attendues');
  if(!triple(origin)||!Number.isFinite(yaw))throw new TypeError('Pose non finie');
  if(!render?.materials||typeof render.mesh!=='function')throw new TypeError('Adaptateur FRender attendu');
  const cjs=typeof module!=='undefined'&&module.exports;
  if(!host.FerroWorld&&cjs)require('./ferro-world.js');
  const S=host.FerroSurfaces||(cjs&&require('./ferro-surfaces.js'));
  if(!host.FerroWorld||!S)throw new TypeError('FerroWorld et FerroSurfaces attendus');
  const [w,h,d]=size,[x,y,z]=origin,ca=Math.cos(yaw),sa=Math.sin(yaw);
  const rand=n=>grain(seed,n),patina=.86+.23*rand(918);
  const meshes=[],use=new Map();
  function piece(shape){
    return function(key,u,v,t,a,b,c,n=0,pitch=0,turn=0){
      if(!use.has(key)){
        const [type,finish,tint]=finishes[key];
        use.set(key,S.resolve(host.FerroWorld.materials[type],render.materials,{finish,tint}));
      }
      const m=use.get(key),lum=patina*(.89+.22*rand(n));
      const p=[x+u*ca+t*sa,y+v,z+t*ca-u*sa];
      const out=render.mesh(shape,p,[a,b,c],m.mat,[pitch,yaw+turn,0]);
      out.color=m.color.map(q=>q*lum);out.outdoor=true;out.surface='object';
      meshes.push(out);
    };
  }
  makers[asset.key]({w,h,d,far:lod===1,box:piece('box'),bevel:piece('bevel'),peg:piece('cylinder'),rand});
  const center=[x,y+h/2,z],ext=[Math.abs(ca)*w+Math.abs(sa)*d,h,Math.abs(sa)*w+Math.abs(ca)*d];
  const bounds={center,size:ext,min:center.map((q,i)=>q-ext[i]/2),max:center.map((q,i)=>q+ext[i]/2)};
  const collision={shape:'box',center:center.slice(),size:size.slice(),yaw,approximate:true};
  return {id,version,unit:'m',seed,lod,origin:origin.slice(),yaw,size:size.slice(),bounds,collision,meshes,
    surfaces:[...new Set([...use.values()].map(m=>m.finish))],physics:[...new Set([...use.values()].map(m=>m.physics.id))]};
}
const api=Object.freeze({version,index,generate});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else host.FerroObjects=api;
})(globalThis);
