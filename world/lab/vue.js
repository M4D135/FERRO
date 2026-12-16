(()=>{
'use strict';
const $=id=>document.getElementById(id);
const {assets,surfaces,physical,hosts}=catalogue;
const names=surfaces.map(x=>x.label);
const phys=physical.map(x=>x.label);
const title={desert:'DESERT',bitume:'BITUME',metal:'METAL',emprise:'EMPRISE','point-de-rupture':'Point de rupture'};
const series=[assets,surfaces,physical,[],FerroObjects.index,preview.stances,preview.sounds,FerroBotany.index,FerroMotions.index,[...FerroAtlas.index,...explore.pins]];
const labels=series.map(group=>group.map(x=>x.label));
let running=!matchMedia('(prefers-reduced-motion: reduce)').matches,phase=0,lastTime=0,ac,player;
const opt=()=>({wet:+wet,speed:+$('speed').value,seed:0});
const fmt=(n,d=2)=>n.toLocaleString('fr-FR',{maximumFractionDigits:d});
const current=[0,Math.max(0,surfaces.findIndex(s=>s.name==='palmBark')),Math.max(0,physical.findIndex(m=>m.id==='world.wood')),0,0,0,0,0,0,0],instances=new Map();
let finish,mode=0,lod=0,wet=false,canvas=$('view'),r,backend,scene,center,extent,zoom=1,angle=.41,pitch=.12,queued=false;
const row=(k,v)=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>';
const cap=t=>'<div class="tag">'+t+'</div>';
const jump=(mode,id,name)=>'<button class="jump" data-go="'+mode+'" data-id="'+id+'">'+name+' ↗</button>';
function toSurface(s){const i=surfaces.findIndex(m=>m.name===s);return i<0?'<p>Teinte seule · choix de l’hôte</p>':jump(1,i,names[i]+' · '+s)}
function toPhysics(s){let i=physical.findIndex(m=>m.id===s);return i>=0?jump(2,i,phys[i]+' · '+s):''}
const hostRows=Object.entries(hosts);
$('version').textContent=catalogue.version+' / World '+catalogue.world.version;
document.querySelectorAll('nav small').forEach((el,i)=>el.textContent=String(series[+el.parentNode.dataset.mode].length).padStart(2,'0'));
const families=['nature','surfaces','world','camera','objects','human','sound','botany','motions','atlas'];
const legends=['Nature','Surfaces','Matières','Caméra','Objets','Corps','Pas','Flore','Captures','Atlas'];
const link=(key)=>catalogue.collection?'<a href="'+key+'.html">'+title[key]+' ↗</a>':title[key];
const showProfiles=mountProfiles(catalogue,select);
$('matrix').innerHTML=hostRows.map(([key,h])=>{
 const buttons=h.embedded.map(k=>{
  const i=families.indexOf(k);
  return '<button data-browse="'+(k==='camera'?k:i)+'" data-host="'+key+'">'+legends[i]+'</button>';
 });
 return '<tr><td><b>'+link(key)+'</b></td><td>'+h.version+'</td><td>'+h.modules+' + '+h.world+'</td><td>'+surfaces.length+'</td><td>'+buttons.join(' · ')+'</td></tr>';
}).join('');
$('audit').hidden=!hostRows.length;
function moduleLinks(){
 const available=hostRows.filter(([,h])=>h.embedded.includes(families[mode]));
 return available.length?cap('Jeux intégrant ce module')+'<div class="entry-links">'+available.map(([k])=>link(k)).join(' · ')+'</div>':'';
}
function compat(keys){
 if(!hostRows.length)return '';
 const known=keys.filter(k=>Object.hasOwn(FRender.materials,k));
 return cap('Surfaces déclarées')+'<p>'+known.length+' / '+keys.length+' dans la palette commune'+(keys.includes('pigment')?' · pigment choisi par le jeu':'')+'</p>';
}
function list(){
 const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const text=norm($('search').value.trim());let count=0;
 $('list').innerHTML=series[mode].map((x,i)=>{
   let name=labels[mode][i];
   if(!norm([name,x.name,x.id,x.surface,x.model,x.surfaces,x.family,x.capture,x.key].join(' ')).includes(text))return '';
   count++;
   return '<button aria-pressed="'+(current[mode]===i)+'" data-idx="'+i+'"><span class="num">'+String(i+1).padStart(2,'0')+'</span>'+name.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</button>';
 }).join('')||'<p class="foot">Aucun résultat</p>';
 $('count').textContent=count+' / '+series[mode].length+' éléments · '+['5 générateurs',new Set(surfaces.map(s=>s.layer).filter(Number.isInteger)).size+' couches WebGPU','FerroWorld '+catalogue.world.version,'','2 niveaux de détail','FerroHuman','FerroSound','4 saisons','CMU Graphics Lab','Marseille'][mode];
}
function sample(name,p,s,id,color){return Object.assign(FRender.mesh(name,p,s,id),{color,outdoor:true,surface:'object'})}
function sphere(){
 const tri=[],n=96,point=(i,j)=>{const a=i*2*Math.PI/n,b=j*2*Math.PI/n;return [Math.cos(a)*Math.sin(b),Math.cos(b),Math.sin(a)*Math.sin(b)]};
 const face=(...ns)=>tri.push([...ns.map(q=>q.map(v=>.5*v)),...ns]);
 for(let i=0;i<n;i++)for(let j=0;j<n/2;j++){
   let a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);
   if(j)face(a,b,c);if(j+1<n/2)face(a,c,d);
 }
 FRender.forme('ferro-sample',tri);
}
function color(s){
 if(s.tint)return s.tint;
 if(/skin|palm$/i.test(s.name))return [.51,.25,.159];
 if(/eaves|Foliage|Needles/.test(s.name))return [.129,.3,.05];
 if(/Bark|Wood|Soil|Leather|Litter/.test(s.name))return [.27,.15,.077];
 if(/Sand|coastal/.test(s.name))return [.72,.56,.339];
 if(/Brick|Clay|Tiles/.test(s.name))return [.51,.151,.062];
 if(/carbon|Rubber|Asphalt/i.test(s.name))return [.072,.079,.084];
 return [.39,.41,.42];
}
function update(reset=true){
 if(mode===3)return;
 const i=current[mode],entry=series[mode][i];
 $('name').textContent=labels[mode][i];$('kicker').textContent=entry.name||entry.id;
 $('seedbox').hidden=$('lodbox').hidden=![0,4,7].includes(mode);
 $('atlas').hidden=mode!==9;
 $('optionsAtlas').hidden=mode!==9;$('wet').hidden=mode===9;$('info').hidden=mode===9;
 $('seasons').hidden=mode!==7;$('tempo').hidden=mode!==8;
 document.querySelector('.hint').textContent=mode===9?'Glisser pour déplacer le plan · Molette pour zoomer':'Glisser pour tourner · Molette pour zoomer · Flèches et touches + / − au clavier';
 $('surfacebox').hidden=mode!==1&&mode!==2;
 $('motion').hidden=mode!==8&&(mode!==5||i!==0);$('pause').textContent=running?'Pause':'Lecture';
 $('listen').hidden=mode!==6;
 if(reset){lastTime=0;phase=0}
 let html='',minY=0;
 if(mode===0){
  const key=[entry.id,$('seed').value,lod].join('/'),{asset:a,create}=instances.get(key),b=a.bounds;
  $('lod').innerHTML=Array.from({length:entry.levels},(_,j)=>'<button data-lod="'+j+'" aria-pressed="'+(j===lod)+'">'+j+'</button>').join('');
  scene=create();center=b.center;extent=Math.max(...b.size);minY=b.min[1];
  html='<h2>Géométrie</h2><dl>'+row('Triangles',fmt(a.triangles))+row('Hauteur',fmt(b.size[1])+' m')+row('Largeur',fmt(b.size[0])+' m')+row('Profondeur',fmt(b.size[2])+' m')+row('Collision',!a.collision?'Aucune':a.collision.shape==='box'?'Boîte approchée':'Pied cylindrique')+'</dl>'+cap('Surfaces du modèle')+a.surfaces.map(toSurface).join('')+(a.physics?cap('Matière physique')+toPhysics(a.physics):'')+compat(a.surfaces)+cap('Source vérifiée')+'<code>BITUME · '+entry.origin.commit.slice(0,8)+'<br>'+entry.origin.source+'</code>';
 }else if(mode===7){
  const tree=explore.botanical(entry,{lod,seed:+$('seed').value,season:$('season').value});
  $('lod').innerHTML=entry.levels.map(j=>'<button data-lod="'+j+'" aria-pressed="'+(j===lod)+'">'+j+'</button>').join('');
  center=tree.bounds.center;extent=Math.max(...tree.bounds.size)*1.12;scene=tree.meshes;
  html='<h2>Port et ramure</h2><dl>'+row('Hauteur',fmt(tree.height)+' m')+row('Largeur',fmt(tree.bounds.size[0])+' m')+row('Triangles',fmt(tree.triangles))+row('Variante',(1+tree.variant)+' / '+entry.variants)+row('Feuillage',entry.evergreen?'Persistant':'Caduc')+'</dl>'+cap('Surfaces')+toSurface(entry.bark)+toSurface(entry.leaf)+cap('Saisons')+'<p>La graine détermine le port et la teinte. Les espèces caduques perdent leurs feuilles en hiver.</p>';
 }else if(mode===8){
  const swim=['breast','crawl'].includes(entry.key),jumping=['jump','leap'].includes(entry.key);
  scene=preview.actor(false,true);center=swim?[0,1.08,0]:[0,jumping?1.13:.94,.1];extent=swim?2.36:jumping?2.48:2.06;
  const channel=entry.channels===24?10:0,curve=FerroMotions.bank[entry.key].map(p=>p[channel]);
  const lo=Math.min(...curve),hi=Math.max(...curve);
  const pts=curve.map((v,k)=>(k*5)+','+(64-(v-lo)*54/Math.max(hi-lo,1))).join(' ');
  const metric=entry.channels===24?'Levée du pied droit':entry.key==='pivot'?'Rotation du bassin':entry.key==='pickup'?'Descente du bassin':'Hauteur du bassin';
  html='<h2>Prise '+entry.capture+'</h2><dl>'+row('Durée',fmt(entry.duration)+' s')+row('Lecture',entry.loop?'Boucle':'Geste isolé')+row('Canaux',entry.channels)+row('Position','<span id="cliptime"></span>')+'</dl>'+cap(metric)+'<div id="signal"><svg viewBox="0 0 235 74" preserveAspectRatio="none"><polyline fill="none" stroke="currentColor" stroke-width="2" points="'+pts+'"/></svg><i id="cursor"></i></div><p>Le curseur parcourt les 48 points de la prise. La pose est adaptée aux proportions du mannequin.'+(entry.channels<24?' Les articulations absentes de cette prise sont estimées.':'')+'</p>'+cap('Origine')+'<p>CMU Graphics Lab · CodePawl<br>NSF EIA-0196217 · trames '+entry.start+' à '+entry.end+'</p>'+jump(5,0,'Corps paramétrique');
 }else if(mode===9){
  const plan=explore.plan;
  html='<h2>Vieux-Port</h2><dl>'+row('Bâtiments',fmt(plan.batiments.length))+row('Voies',fmt(plan.rues.length))+row('Mobilier',fmt(plan.mobilier.length))+row('Repères',fmt(plan.reperes.length))+'</dl>'+cap('Données partagées')+'<p>EMPRISE et Point de rupture utilisent ce plan. Sélectionnez un lieu dans la liste pour le retrouver sur la carte.</p>'+jump(9,0,'Vue d’ensemble')+cap('Attribution')+'<p>© Les contributeurs d’OpenStreetMap · ODbL 1.0<br>OpenFreeMap · OpenMapTiles</p>';
  scene=[];explore.focus(entry);
 }else if(mode===4){
  const obj=FerroObjects.generate(entry.id,{seed:+$('seed').value,lod});
  $('lod').innerHTML=[0,1].map(j=>'<button data-lod="'+j+'" aria-pressed="'+(j===lod)+'">'+j+'</button>').join('');
  scene=obj.meshes;center=obj.bounds.center;extent=Math.max(...obj.size);
  html='<h2>Construction</h2><dl>'+row('Dimensions',obj.size.map(v=>fmt(v)).join(' × ')+' m')+row('Pièces',scene.length)+row('Collision','Boîte approchée')+'</dl>'+cap('Surfaces')+obj.surfaces.map(toSurface).join('')+cap('Matières')+obj.physics.map(toPhysics).join('');
 }else if(mode===5){
  scene=preview.actor(i===2);center=i===2?[0,.69,.15]:[0,.92,0];extent=i===2?1.56:1.79;minY=i===2?0:.005;
  html='<h2>Anatomie</h2><dl>'+row('Corps',fmt(preview.body.positions.length)+' sommets')+row('Tête',fmt(preview.head.positions.length)+' sommets')+row('Déformation','2 influences')+'</dl>';
  if(i===2)html+=cap('Appui')+jump(4,2,'Banc de promenade')+'<p>Hauteur de l’assise ajustée à 41 cm pour cette pose.</p>';
  if(i===0)html+=cap('Appuis')+'<p>Faites tourner le personnage de profil. Mettez en pause puis déplacez le curseur pour suivre le transfert de poids.</p>';
  html+=cap('Modèle commun')+'<p>Le cycle et les poses servent à BITUME et EMPRISE. DESERT utilise le visage et les pistes CMU du module Captures.</p>'+cap('Vêtements')+['cottonJersey','denim','grainedLeather'].map(toSurface).join('');
 }else if(mode===6){
  const wave=preview.trace(entry.kind,opt()),sur=surfaces.find(v=>v.name===entry.surface);
  center=[0,.05,0];extent=.94;
  scene=[sample('bevel',center,[.9,.1,.76],FRender.materials[sur.name],entry.kind==='water'?[.084,.35,.37]:color(sur))];
  html='<h2>Contact du pied</h2><div id="wave">'+wave.svg+'</div><dl>'+row('Durée',wave.ms+' ms')+row('Allure',$('speed').selectedOptions[0].text)+row('État',wet||entry.kind==='water'?'Mouillé':'Sec')+'</dl><p>Comparez les appuis à la marche et en course. Le bouton Mouillé ajoute le bruit des gouttelettes.</p>'+cap('Support illustratif')+toSurface(sur.name);
 }else{
  const isPhys=mode===2;
  const choices={
   wood:['woodPlanks','greyDeckWood','flakingPaintWood'],plank:['woodPlanks','greyDeckWood','flakingPaintWood'],
   branch:['fibrousBark','fissuredBark','palmBark'],cork:['fibrousBark','plateBark'],
   iron:['rustySteel','brushedStainless','polishedStainless'],stone:['limestoneRock','limestoneSlabs','ashlarStone'],
   clay:['limeStucco','ochreClay'],canvas:['linenCanvas','wovenFabric']
  };
  const options=isPhys?choices[entry.id.slice(6)]:null;
  const resolved=isPhys?FerroSurfaces.resolve(entry,FRender.materials,{finish,water:+wet}):null;
  const s=isPhys?surfaces.find(v=>v.name===resolved.finish):entry;
  const ball=$('shape').value==='sphere',size=.52;
  center=[0,size/2,0];extent=ball?size*1.14:size*1.37;
  scene=[sample(ball?'ferro-sample':'box',center,[size,size,size],isPhys?resolved.mat:FRender.materials[s.name],isPhys?resolved.color.slice():color(s))];
  const sharing=surfaces.filter(x=>x.layer!=null&&x.layer===s.layer&&x!==s);
  const related=physical.filter(x=>x.surface===s.name);
  const objects=assets.filter(x=>x.surfaces.includes(s.name));
  if(isPhys)html='<h2>Propriétés</h2><dl>'+row('Densité sèche',fmt(entry.density)+' kg/m³')+row('Résistance',fmt(entry.strength)+' MPa')+row('Rétention',fmt(entry.water*100)+' %')+row('Modèle',entry.model)+'</dl><p>Valeurs de simulation du jeu. L’aperçu montre la surface sur un support standard.</p>'+(options?'<label class="tag" for="finish">Finition</label><select style="width:100%;margin:6px 0" id="finish">'+options.map(k=>'<option value="'+k+'" '+(k===s.name?'selected':'')+'>'+names[surfaces.findIndex(x=>x.name===k)]+'</option>').join('')+'</select>':cap('Surface'))+toSurface(s.name);
  else html='<h2>Rendu</h2><dl>'+row('Recette',fmt(s.id,8))+row('Couche WebGPU',s.layer??'Analytique')+(s.layer?row('Échelle',fmt(s.tileMetres)+' m')+row('Projection',['Boîte','Tronc','Feuille','Face','Roche'][s.projection])+row('Relief','× '+fmt(s.relief))+row('Détail proche',s.near?'Renforcé':'Standard'):'')+'</dl>'+(sharing.length?cap('Même couche')+sharing.map(x=>toSurface(x.name)).join(''):'')+(related.length?cap('Matières physiques')+related.map(x=>toPhysics(x.id)).join(''):'')+(objects.length?cap('Modèles')+objects.map(x=>jump(0,assets.indexOf(x),x.label)).join(''):'');
  const trees=FerroBotany.index.filter(t=>t.bark===s.name||t.leaf===s.name);
  if(trees.length)html+=cap('Flore')+trees.map(t=>jump(7,FerroBotany.index.indexOf(t),t.label)).join('');
  const furniture=FerroObjects.index.filter(t=>t.surfaces.includes(s.name));
  if(furniture.length)html+=cap('Objets')+furniture.map(t=>jump(4,FerroObjects.index.indexOf(t),t.label)).join('');
  html+=compat([s.name])+cap('Aperçu de surface')+'<p>Support de 52 cm. La teinte et la projection en situation dépendent du jeu.</p>';
 }
 if(mode!==9)scene.push(sample('box',[center[0],minY-extent*.035-.001,center[2]],[extent*62,extent*.07,extent*62],7,[.388,.437,.405]));
 const pos=$('details').scrollTop;
 $('details').innerHTML=html+moduleLinks();$('details').scrollTop=reset?0:pos;
 if($('finish'))$('finish').onchange=e=>{finish=e.target.value;update(false);$('finish').focus({preventScroll:true})};
 if(reset)home();else request();
}
function home(){if(mode===9){explore.focus(series[9][current[9]]);return}zoom=1;angle=mode===8?1.13:mode===5?(current[5]===2?.75:.45):mode?.54:.41;pitch=mode===6?.75:mode===8?.13:mode===5?.065:mode?.21:.12;request()}
function select(m,i){
 const change=mode!==m;mode=m;
 if(i!==undefined)current[m]=i;
 if(change)$('search').value='';
 document.querySelectorAll('nav button').forEach((b,k)=>b.setAttribute('aria-pressed',+b.dataset.mode===m));
 document.querySelector('main').hidden=m===3;$('plan').hidden=m!==3;
 if(m===3){showProfiles();return}
 $('search').placeholder=m===9?'Trouver un lieu…':'Rechercher…';
 finish=undefined;lod=0;list();update();if(r)r.resize('high');
 const active=$('list').querySelector('[aria-pressed=true]');
 if(active){$('list').scrollTop=active.offsetTop-$('list').offsetTop-$('list').clientHeight*.4;$('list').scrollLeft=active.offsetLeft-9}
}
function fail(e){$('info').textContent='Aperçu indisponible · '+(e.message||e);console.error(e)}
function request(){if(r&&!queued&&mode!==3){queued=true;requestAnimationFrame(draw)}}
function draw(time){
 queued=false;if(!r||mode===3||mode===9||!canvas.clientWidth)return;
 const ratio=canvas.clientWidth/canvas.clientHeight,dist=extent*(mode?1.83:1.88)*zoom/Math.min(1,ratio),d=dist*Math.cos(pitch);
 const pos=[center[0]+Math.sin(angle)*d,center[1]+Math.sin(pitch)*dist,center[2]+Math.cos(angle)*d];
 const cam={pos,yaw:-angle,pitch:-pitch,fov:38,near:.008,far:Math.max(150,dist*16),thirdPerson:true,distance:dist,sun:{center,extent:extent*1.35,depth:Math.max(18,extent*5)}};
 try{
  if(mode===7)explore.upload(r);
  if(mode===8){
   const clip=series[8][current[8]];
   if(running&&lastTime){
    phase+=Math.min(70,time-lastTime)*Number($('tempo').value)/(1000*clip.duration);
    if(phase>=1){
     if(clip.loop)phase%=1;
     else{running=false;phase=1;$('pause').textContent='Rejouer'}
    }
   }
   lastTime=time;
   preview.capture(r,clip,phase);
   $('phase').value=Math.round(phase*1000);
   $('cursor').style.left=(phase*99.4)+'%';
   $('cliptime').textContent=fmt(phase*clip.duration)+' s';
  }
  if(mode===5){
   const advancing=current[5]===0&&running;
   if(advancing&&lastTime)phase=(phase+Math.min(70,time-lastTime)/1100)%1;
   lastTime=time;
   preview.pose(r,current[5],phase);
   $('phase').value=Math.round(phase*1000);
  }
  r.draw(cam,scene,{time:1,photo:1,weather:{nuage:.06,pluie:0,mouille:+wet,ventX:0,ventZ:0},lights:[],torch:false,sunOnly:true,shadows:true,msaa:true,adaptive:false});
  const badge=[0,4,7].includes(mode)?'LOD '+lod:mode===8?'CMU '+series[8][current[8]].capture:mode===5?'FerroHuman':mode===6?'FerroSound':'Échantillon';
  const info=backend+' · '+badge+' · '+(wet||mode===6&&current[6]===5?'Mouillé':'Sec');
  if($('info').textContent!==info)$('info').textContent=info;
  if((mode===8||mode===5&&current[5]===0)&&running)request();
 }catch(e){fail(e)}
}
function magnify(t){if(mode===9){explore.scale(t);return}zoom=Math.min(3,Math.max(.26,zoom*t));request()}
function rotate(x,y){angle-=x;pitch=Math.min(1.47,Math.max(-.015,pitch+y));request()}
function controls(){
 let drag;
 canvas.onpointerdown=e=>{drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)};
 canvas.onlostpointercapture=()=>drag=null;
 canvas.onpointermove=e=>{if(!drag)return;rotate((e.clientX-drag[0])*.009,(e.clientY-drag[1])*.007);drag=[e.clientX,e.clientY]};
 canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(e.deltaY*.001))};
 canvas.onkeydown=e=>{
  const a={ArrowLeft:()=>rotate(-.13,0),ArrowRight:()=>rotate(.13,0),ArrowUp:()=>rotate(0,.1),ArrowDown:()=>rotate(0,-.1),'+':()=>magnify(.86),'-':()=>magnify(1.16)}[e.key];if(a){e.preventDefault();a()}
 };
 new ResizeObserver(()=>{if(mode!==3&&canvas.clientWidth){r.resize('high');request()}}).observe($('stage'));
}
async function init(){
 sphere();preview.prepare();explore.prepare();explore.bind();
 $('season').onchange=()=>update(false);
 $('speed').onchange=()=>update(false);
 $('phase').oninput=e=>{running=false;phase=+e.target.value/1000;$('pause').textContent='Lecture';request()};
 $('pause').onclick=()=>{running=!running;if(phase>=1)phase=0;lastTime=0;$('pause').textContent=running?'Pause':'Lecture';request()};
 $('audition').onclick=async()=>{
  try{
   ac??=new AudioContext();player??=FerroSound.createPlayer(ac);
   await ac.resume();
   if(mode===6)player.play(series[6][current[6]].kind,{...opt(),gain:.3});
  }catch(e){$('info').textContent='Lecture audio indisponible'}
 };
 for(const a of assets)for(const option of $('seed').options)for(let l=0;l<a.levels;l++){
  const m=FerroNature.generate(a.id,{lod:l,seed:+option.value});
  const create=FerroNature.register(m,FRender,FGeometry,{...FRender.materials,pigment:7});
  instances.set([a.id,option.value,l].join('/'),{asset:{...m,parts:null},create});
 }
 document.querySelector('nav').onclick=e=>{let b=e.target.closest('button');if(b)select(+b.dataset.mode)};
 $('search').oninput=list;
 $('list').onclick=e=>{let b=e.target.closest('button');if(b)select(mode,+b.dataset.idx)};
 $('details').onclick=e=>{let b=e.target.closest('button');if(b)select(+b.dataset.go,+b.dataset.id)};
 $('seed').onchange=()=>update(false);$('shape').onchange=()=>update(false);
 $('lod').onclick=e=>{let b=e.target.closest('button');if(b){lod=+b.dataset.lod;update(false)}};
 $('reset').onclick=home;$('in').onclick=()=>magnify(.83);$('out').onclick=()=>magnify(1.2);
 $('wet').onclick=()=>{wet=!wet;$('wet').setAttribute('aria-pressed',wet);update(false)};
 select(0,0);
 const result=await FERRO.createRenderer(canvas,{backend:location.search.includes('webgl2')?'webgl2':'auto',naturalLighting:true,tonemap:'aces',exposure:1.04,bloomStrength:.09,vignette:.25,indexRegisteredShapes:true,skyIrradiance:true,msaa:4,maxPixels:4100000,materialDetail:true,materialAnisotropy:16,onError:fail,onDeviceLost:fail});
 canvas=result.canvas;r=result.renderer;backend=result.backend==='webgpu'?'WebGPU':'WebGL2 · repli';
 r.setWorld([],[],{skyTop:[.22,.42,.49],skyBottom:[.64,.77,.77],fog:[.69,.783,.772],sunDirection:[-.52,.81,.39],sunColor:[1.21,1.135,.986],ambient:[.354,.43,.469],night:0,wind:0,fogDensity:.0009,outdoorZones:[{x:0,z:0,w:6000,d:6000}]});
 if(mode!==3)r.resize('high');result.activate();controls();request();
}
init().catch(fail);
})();
