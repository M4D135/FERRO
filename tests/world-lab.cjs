// Browser exercises only. The output folder is supplied by the caller.
const folder=process.argv[3];
if(!folder)throw Error('node tests/world-lab.cjs test|gl DIRECTORY_WITH_FERRO_CATALOGUE');
process.chdir(folder);
require('node:fs').mkdirSync('references',{recursive:true});
const {chromium}=require('playwright'),{pathToFileURL}=require('url'),path=require('path'),assert=require('node:assert/strict');
const sharp=require('sharp');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
 try{
 const ctx=await browser.newContext({offline:true,viewport:{width:1376,height:866}});
 const page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.log(String(e.stack).slice(0,320))});
 page.on('console',m=>{if(['warning','error'].includes(m.type())){if(m.type()==='error')errors.push(m.text());if(errors.length<4)console.log(m.type(),m.text().slice(0,180))}});
 await page.goto(pathToFileURL(path.resolve('FERRO-Catalogue.html')).href+(process.argv[2]==='gl'?'?webgl2':''));
 const wait=async()=>{await page.evaluate(()=>new Promise(f=>requestAnimationFrame(()=>requestAnimationFrame(()=>f()))));await page.waitForTimeout(140)};
 const snap=async(name)=>{await wait();await sharp(await page.screenshot({fullPage:true})).resize(1030).jpeg({quality:90}).toFile(name+'.jpg')};
 await page.waitForFunction(()=>document.querySelector('#info').textContent!=='Initialisation de FERRO…',null,{timeout:22000}).catch(()=>{});
 console.log((await page.locator('#info').textContent()).slice(0,130));await snap('essai'+(process.argv[2]||''));
 if(!process.argv[2])return;
 assert.match(await page.locator('#info').textContent(),/^Web/);
 const click=s=>page.locator(s).click({timeout:3800});
 await click('[data-lod="2"]');await wait();assert.match(await page.locator('#details').textContent(),/148/);
 await page.selectOption('#seed','37');await click('#wet');await click('#in');await page.locator('#stage canvas:not(#atlas)').focus();await page.keyboard.press('ArrowRight');await wait();
 await click('#wet');await page.selectOption('#seed','1704');
 if(process.argv[2]==='test'){
  for(let i=0;i<8;i++){
   await click('[data-idx="'+i+'"]');await wait();
   await page.locator('#stage').screenshot({path:'references/nature-'+i+'.png'});
  }
 }
 await click('[data-idx="0"]');await click('#details [data-go="1"][data-id="33"]');await snap('ecorce');
 await page.fill('#search','sable');await click('[data-idx="8"]');await page.selectOption('#shape','box');await snap('sable');
 await click('[data-mode="2"]');await click('[data-idx="10"]');await snap('bois');
 const physics=await page.locator('#details dl').textContent();
 const sample=async()=>{await wait();return page.locator('#stage canvas:not(#atlas)').screenshot()};
 const dry=await sample();
 await page.selectOption('#finish','greyDeckWood');
 const gray=await sample();
 assert.ok(!dry.equals(gray),'le changement de finition doit être visible');
 await click('#wet');const after=await sample();
 assert.ok(!gray.equals(after),'l’humidité doit modifier le rendu');
 assert.equal(physics,await page.locator('#details dl').textContent());
 await click('#wet');
 await click('[data-mode="4"]');await snap('caisse');
 for(const [id,n] of [30,50,30,51].entries()){
  await click('[data-idx="'+id+'"]');await wait();
  assert.match(await page.locator('#details dl').textContent(),new RegExp('Pièces'+n+'Collision'));
  await click('[data-lod="1"]');await wait();
  assert.match(await page.locator('#details dl').textContent(),/Pièces[345]Collision/);
 }
 await click('[data-mode="5"]');await wait();await snap('marche');
 if(await page.locator('#pause').textContent()==='Pause')await click('#pause');
 await page.locator('#phase').fill('240');const stepA=await sample();
 await page.locator('#phase').fill('700');const stepB=await sample();
 assert.ok(!stepA.equals(stepB));await click('[data-idx="2"]');await snap('assise');
 await click('[data-mode="6"]');await snap('pas');
 const wavePath=page.locator('#wave path'),trace=await wavePath.getAttribute('d');
 await click('#wet');assert.notEqual(trace,await wavePath.getAttribute('d'));
 await page.selectOption('#speed','4');await click('#audition');await wait();
 assert.match(await page.locator('#info').textContent(),/FerroSound/);
 await click('#wet');
 await click('[data-mode="7"]');await snap('chene');
 assert.equal(await page.locator('#list button').count(),21);
 const summer=await sample();await page.selectOption('#season','winter');assert.ok(!summer.equals(await sample()));
 await page.selectOption('#season','summer');
 for(const id of [5,9,13,16,18,20]){
  await click('[data-idx="'+id+'"]');await wait();
  if(id===5||id===16)await snap('plante-'+id);
  await click('[data-lod="2"]');await wait();assert.match(await page.locator('#info').textContent(),/LOD 2/);
 }
 await click('[data-mode="8"]');
 assert.equal(await page.locator('#list button').count(),18);
 await page.selectOption('#tempo','.5');
 for(const id of [0,2,5,6,8,10,11,12,17]){
   await click('[data-idx="'+id+'"]');
   await page.locator('#phase').fill('470');await wait();
   if([0,8,11,12].includes(id))await snap('capture-'+id);
 }
 await click('[data-idx="0"]');const previous=await sample();
 await click('#pause');await wait();assert.ok(!previous.equals(await sample()));
 await click('[data-mode="9"]');await snap('marseille');
 assert.equal(await page.locator('#list button').count(),120);
 const city=await page.locator('#atlas').screenshot();
 await page.fill('#search','Panier');await page.locator('#list button').first().click();await wait();
 assert.ok(!city.equals(await page.locator('#atlas').screenshot()));
 await click('#labels');await click('#in');await page.locator('#atlas').focus();await page.keyboard.press('ArrowRight');
 await snap('panier');
 await click('[data-mode="3"]');await snap('architecture');
 assert.equal(await page.textContent('#entries'),'140');
 await page.locator('#wall').fill('0.55');
 await page.waitForFunction(()=>document.querySelector('#view-mode').textContent==='Vue subjective');
 await page.selectOption('#rig','heavy');await page.locator('#wall').fill('5.8');
 await page.waitForFunction(()=>document.querySelector('#distance').textContent==='3,20 m');
 assert.equal(await page.textContent('#lateral'),'0,80 m');
 if(await page.locator('#matrix tr').count()){
  await click('[data-host="desert"][data-browse="camera"]');await wait();
  assert.equal(await page.inputValue('#rig'),'desert');
  await click('[data-host="desert"][data-browse="8"]');
  assert.equal(await page.textContent('#name'),'Marche');
  await click('[data-mode="3"]');
 }
 const profiles=await page.locator('#matrix tr').count();
 assert.equal(profiles,await page.evaluate(()=>Object.keys(catalogue.hosts).length));
 assert.equal(await page.evaluate(()=>FerroSurfaces.compare(FRender).filter(k=>k.present&&k.sameParams).length),60);
 assert.deepEqual(await page.evaluate(()=>[FERRO.version,FerroWorld.version]),await page.evaluate(()=>[catalogue.version,catalogue.world.version]));
 await click('[data-mode="0"]');await page.setViewportSize({width:390,height:823});await snap('mobile');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 console.log('Navigation et contrôles OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(String(e.stack).slice(0,390));process.exitCode=1});
