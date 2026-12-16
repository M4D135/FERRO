// Adaptateur du catalogue. Les modèles et la cinématique appartiennent à World.
const preview=(()=>{
 const stances=[['walk','Marche'],['rest','Debout'],['sit','Assis']].map(([key,label])=>({id:'human.'+key,label}));
 const sounds=FerroSound.kinds.map((kind,i)=>({
  kind,id:'sound.'+kind,label:['Planches','Pierre','Terre','Métal','Gravier','Eau','Feuilles','Sable'][i],
  surface:['woodPlanks','limestoneRock','organicSoil','galvanizedSteel','granitePavers','coastalGround','leafLitter','coralSand'][i]
 }));
 const human=FerroHuman.install(),body=human.bodyData,head=human.humanData;
 const skin=[.52,.244,.134],hair=[.047,.024,.016],pal={0:['bodySkin',skin],1:['cottonJersey',[.09,.275,.25]],2:['denim',[.079,.119,.193]],4:['grainedLeather',[.159,.083,.05]]};
 const groups=[],buffer=new Float32Array(body.positions.length*6);
 const shape=(key,p,s,f,c)=>Object.assign(FRender.mesh(key,p,s,FRender.materials[f]??7),{color:c,outdoor:true,surface:'object'});
 function register(data,key,ids){
  const tri=[];
  for(let i=0;i<ids.length;i+=3){
   const f=ids.slice(i,i+3);
   tri.push([...f.map(j=>data.positions[j]),...f.map(j=>data.normals[j])]);
  }
  FRender.forme(key,tri);
 }
 const headParts=[];
 function headPart(data,key,ids){
  register(data,key,ids);
  headParts.push({data,key,ids,vertices:new Float32Array(data.positions.length*6),values:new Float32Array(ids.length*6)});
 }
 function prepare(){
  for(const [m,[finish,color]] of Object.entries(pal)){
   const key='world-lab-body-'+m,ids=[];
   for(let i=0;i<body.indices.length;i+=3){
    const j=body.indices[i];
    if(body.materials[j]===+m)ids.push(j,body.indices[i+1],body.indices[i+2]);
   }
   register(body,key,ids);
   groups.push({mesh:shape(key,[0,0,0],[1,1,1],finish,color),ids,values:new Float32Array(ids.length*6)});
  }
  headPart(head,'lab-clip-head',head.indices);
  register(head,'world-lab-head',head.indices);
  const ids=[];
  for(let i=0;i<head.indices.length;i+=3){
   const f=head.indices.slice(i,i+3),[y,z]=[1,2].map(axis=>f.reduce((s,j)=>s+head.positions[j][axis]/3,0));
   if(y>1.752||y>1.65&&z<-.065)ids.push(...f);
  }
  const scalp={bones:head.bones,positions:head.positions.map(([x,y,z])=>[x*1.04,1.68+(y-1.68)*1.045,z*1.04]),normals:head.normals};
  register(scalp,'world-lab-hair',ids);headPart(scalp,'lab-clip-hair',ids);
 }
 let face=[];
 function actor(seated,clip=false){
  face=[shape('world-lab-head',[0,0,0],[1,1,1],'faceSkin',skin),shape('world-lab-hair',[0,0,0],[1,1,1],null,hair)];
  for(const [x,y,z] of head.eyes){
   face.push(shape('sphere',[x,y,z+.004],[.029,.011,.014],null,[.74,.65,.56]),
    shape('sphere',[x,y,z+.011],[.011,.011,.006],null,hair),
    shape('sphere',[x,y+.016,z+.005],[.042,.006,.011],null,hair));
  }
  if(clip){face[0].shape='lab-clip-head';face[1].shape='lab-clip-hair'}
  for(const m of face){m.base=m.p[1];m.rest=m.p.slice()}
  // The soles of the shared seated pose are 446 mm above its model origin.
  // Place its pelvis on the same seat that is generated for the street scene.
  const chair=seated?FerroObjects.generate('object.bench',{size:[.99,.775,.56],origin:[0,0,.017]}).meshes:[];
  for(const g of groups)g.mesh.p[1]=seated?-.446:0;
  return [...groups.map(g=>g.mesh),...face,...chair];
 }
 function pose(renderer,i,fraction){
  const pose=FerroHuman.motion({phase:fraction*2*Math.PI,walk:i===0?1:0,seated:i===2});
  if(i===2){pose.armLeft=pose.armRight=.16;pose.elbow=1.1}
  FerroHuman.deform(body,pose,buffer);
  for(const {mesh,ids,values} of groups){
   let at=0;
   for(const id of ids)for(let k=0;k<6;k++)values[at++]=buffer[id*6+k];
   renderer.updateShape(mesh.shape,values);
  }
  for(const m of face)m.p[1]=m.base+pose.bodyY+(i===2?-.446:0);
 }
 function capture(renderer,entry,phase){
  const p=FerroMotions.pose(entry.key,phase);
  FerroMotions.skin(body,p,buffer);
  function update(name,ids,values,source){
   let at=0;
   for(const id of ids)for(let k=0;k<6;k++)values[at++]=source[id*6+k];
   renderer.updateShape(name,values);
  }
  for(const g of groups)update(g.mesh.shape,g.ids,g.values,buffer);
  for(const h of headParts){
   FerroMotions.skin(h.data,p,h.vertices,true);
   update(h.key,h.ids,h.values,h.vertices);
  }
  for(let i=2;i<face.length;i++){
   const m=face[i],h=p.head;
   for(let k=0;k<3;k++)m.p[k]=h.origin[k]+m.rest[0]*h.x[k]+(m.rest[1]-1.535)*h.y[k]+m.rest[2]*h.z[k];
   m.r[0]=Math.atan2(h.y[2],h.y[1]);m.r[1]=Math.atan2(h.z[0],h.z[2]);
  }
 }
 function trace(kind,options){
  const pcm=FerroSound.sample(kind,options),n=112;
  let d='';
  for(let i=0;i<n;i++){
   let peak=0;
   for(let j=Math.floor(i*pcm.length/n);j<(i+1)*pcm.length/n;j++)peak=Math.max(peak,Math.abs(pcm[j]));
   const h=Math.round(peak*40)+1;
   d+='M'+(i*3+1)+' '+(40-h)+'v'+2*h;
  }
  return {ms:Math.round(1000*pcm.length/44100),svg:'<svg viewBox="0 0 336 80" role="img" aria-label="Amplitude du contact"><path stroke="currentColor" stroke-width="2" d="'+d+'"/></svg>'};
 }
 return {stances,sounds,prepare,pose,actor,capture,trace,body,head};
})();
