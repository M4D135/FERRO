// Les colonnes décrivent les scripts présents dans le HTML qualifié.
// La caméra réduit réellement sa distance dans la coupe de profil.
function mountProfiles(catalogue,select){
 const $=id=>document.getElementById(id);
 const api=FERRO.library();
 const rig=api.get('camera');
 const model={heavy:rig.rigs.heavy,light:rig.rigs.light,desert:{distance:5.4,height:0,shoulder:0}};
 let camera,previous,raf,clearance=0;
 function draw(t){
  raf=0;
  if($('plan').hidden)return;
  const profile=model[$('rig').value],wall=Number($('wall').value);
  const dt=previous?Math.min(.1,(t-previous)/1000):.016;previous=t;
  const query=(o,d,max)=>d[2]>0?Math.min(max,(wall-o[2])/d[2]):max;
  const f=camera.frame({x:0,z:0,pitch:0,yaw:0},query,dt);
  const x=z=>55+z*106;
  const vx=x(f.pos[2]),vy=137-f.pos[1]*52;
  $('wall-line').setAttribute('transform','translate('+x(wall)+' 0)');
  $('eye').setAttribute('transform','translate('+vx+' '+vy+')');
  $('target').setAttribute('cx',x(profile.distance));
  $('target').setAttribute('cy',137-(1.62+profile.height)*52);
  $('ray').setAttribute('d','M55 53 L'+vx+' '+vy);
  $('view-mode').textContent=f.thirdPerson?'Vue extérieure':'Vue subjective';
  $('distance').textContent=f.clearance.toFixed(2).replace('.',',')+' m';
  $('wall-m').textContent=wall.toFixed(2).replace('.',',')+' m';
  $('lateral').textContent=f.pos[0].toFixed(2).replace('.',',')+' m';
  if(Math.abs(clearance-f.clearance)>1e-5)request();
  clearance=f.clearance;
 }
 function request(){if(!raf)raf=requestAnimationFrame(draw)}
 function set(){
  camera=rig.create(model[$('rig').value]);camera.reset(true);
  previous=0;request();
 }
 $('wall').oninput=request;$('rig').onchange=set;
 $('plan').addEventListener('click',e=>{
  const b=e.target.closest('button[data-browse]');
  if(!b)return;
  if(b.dataset.browse==='camera'){
   $('rig').value=b.dataset.host==='desert'?'desert':'heavy';
   set();$('wall').focus();return;
  }
  select(+b.dataset.browse,0);
  window.scrollTo(0,0);
 });
 $('entries').textContent=api.index.length;
 $('title-arch').textContent=catalogue.collection?'Jeux et architecture':'Architecture';
 set();
 return request;
}
