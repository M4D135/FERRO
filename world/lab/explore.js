// Adaptateurs d'affichage. Une seule espèce et une seule carte actives.
const explore=(()=>{
 const library=FERRO.library(),atlas=library.get('atlas'),$=id=>document.getElementById(id);
 const chunk=1024,capacity=36,slots=[],data=new Float32Array(chunk*18);
 const plan=library.generate('atlas.marseille');
 let plant,applied,mapView,center=[0,0],magnification=1,selected;
 const pins=plan.reperes.map((p,i)=>({label:p.nom,id:'poi.'+i,x:p.x,z:p.z}));
 function prepare(){
  // Les formes sont déclarées avant le démarrage du moteur. Seuls les blocs
  // du modèle sélectionné reçoivent des triangles lors du changement de vue.
  const z=[0,0,0],n=[0,1,0],initial=Array(chunk).fill([z,z,z,n,n,n]);
  for(let i=0;i<capacity;i++){
   const name='lab-plant-'+i;
   FRender.forme(name,initial);slots.push(name);
  }
 }
 function botanical(entry,opts){
  const adapter={materials:FRender.materials};
  const item=library.generate(entry.id,opts,adapter),list=[],parts=[];
  for(const [i,shape] of item.shapes.entries()){
   for(let j=0;j<shape.triangles.length;j+=chunk){
    const name=slots[list.length];
    if(!name)throw Error('Modèle hors capacité · '+entry.id);
    parts.push({name,tri:shape.triangles,start:j});
    const {p,s,r,mat,color}=item.meshes[i];
    list.push(Object.assign(FRender.mesh(name,p,s,mat,r),{color,outdoor:true,surface:'object'}));
   }
  }
  plant=parts;
  return {...item,meshes:list};
 }
 function upload(renderer){
  if(plant===applied)return;
  for(const {name,tri,start} of plant){
   let i=0;
   for(let j=start;j<Math.min(start+chunk,tri.length);j++){
    const t=tri[j];
    for(let k=0;k<3;k++){
     const a=t[k],n=t[k+3];
     data[i++]=a[0];data[i++]=a[1];data[i++]=a[2];
     data[i++]=n[0];data[i++]=n[1];data[i++]=n[2];
    }
   }
   for(;i<data.length;i+=6)data.set([0,0,0,0,1,0],i);
   renderer.updateShape(name,data);
  }
  applied=plant;
 }
 function map(){
  const c=$('atlas'),w=c.clientWidth,h=c.clientHeight;
  if(!w||!h||c.hidden)return;
  const dpr=Math.min(devicePixelRatio||1,2);
  if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){
   c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);
  }
  const ctx=c.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
  mapView=atlas.draw(ctx,plan,{width:w,height:h,zoom:magnification,center,labels:$('labels').checked});
  center=mapView.unproject(w/2,(h-(w>=430?23:36))/2);
  if(selected){
   const [x,y]=mapView.project(selected.x,selected.z);
   if(x>0&&x<w&&y>0&&y<h-36){
    ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fillStyle='#be4827';ctx.fill();
    ctx.strokeStyle='#fffef6';ctx.lineWidth=2;ctx.stroke();
   }
  }
 }
 function focus(item){
  selected=item?.id.startsWith('poi.')?item:null;
  center=selected?[item.x,item.z]:[0,0];magnification=selected?4:1;map();
 }
 function scale(t){magnification=Math.min(15,Math.max(1,magnification/t));map()}
 function bind(){
  let drag;
  const c=$('atlas');
  function pan(dx,dy){
   if(!mapView)return;
   center=[center[0]-dx/mapView.scale,center[1]-dy/mapView.scale];map();
  }
  c.onpointerdown=e=>{drag=[e.clientX,e.clientY];c.setPointerCapture(e.pointerId)};
  c.onlostpointercapture=()=>drag=null;
  c.onpointermove=e=>{if(!drag)return;pan(e.clientX-drag[0],e.clientY-drag[1]);drag=[e.clientX,e.clientY]};
  c.onwheel=e=>{e.preventDefault();scale(Math.exp(e.deltaY*.001))};
  c.onkeydown=e=>{
   const fn={ArrowLeft:()=>pan(45,0),ArrowRight:()=>pan(-45,0),ArrowUp:()=>pan(0,45),ArrowDown:()=>pan(0,-45),'+':()=>scale(.8),'-':()=>scale(1.25)}[e.key];
   if(fn){e.preventDefault();fn()}
  };
  $('labels').onchange=map;
  new ResizeObserver(map).observe(c);
 }
 return {library,plan,pins,focus,scale,bind,prepare,botanical,upload};
})();
