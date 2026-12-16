/* node tests/collection.cjs DOSSIER_DE_LIVRAISON */
'use strict';
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]);
const compact=fs.existsSync(path.join(root,'mutualisation.json'));
const pages={
 index:async p=>{
  await p.waitForFunction(()=>document.querySelector('#info')?.textContent.startsWith('Web'));
  await p.click('[data-mode="3"]');
  const links=await p.locator('#matrix a').evaluateAll(as=>as.map(a=>a.getAttribute('href')).sort());
  if(links.length||fs.existsSync(path.join(root,'verification.json')))
   assert.deepEqual(links,Object.keys(pages).slice(1).map(k=>k+'.html').sort());
 },
 desert:async p=>{
  await p.waitForFunction(()=>window.DESERT?.frame>3);
  await p.click('#start');
  await p.waitForFunction(()=>DESERT.mode==='play');
 },
 'point-de-rupture':async p=>{
  await p.waitForFunction(()=>window.PDR?.page?.ui?.ecran==='titre');
  await p.click('#titre-jouer');await p.click('#prep-lancer');
  await p.waitForFunction(()=>PDR.page.ui.ecran==='partie'&&PDR.page.jeu?.decor?.lots.some(l=>l.nom==='bancs'&&l.instances>0));
 },
 bitume:async p=>p.waitForFunction(()=>!!window.BITUME_JEU?.rendu),
 emprise:async p=>{
  await p.waitForFunction(()=>window.RADE?.game?.ready);
  await p.click('#start');await p.waitForFunction(()=>RADE.game.renderer?.stats?.drawCalls>0);
 },
 metal:async p=>{
  await p.click('#start');await p.waitForFunction(()=>document.body.innerText.includes('MONDE 01 / 18'));
 }
};
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--mute-audio']});
 try{
  for(const [name,check] of Object.entries(pages)){
   const errors=[],requested=[];
   const page=await browser.newPage({offline:true,viewport:{width:1366,height:800}});
   page.setDefaultTimeout(75000);
   page.on('pageerror',e=>errors.push(e.message.slice(0,200)));
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
   page.on('request',req=>{
    if(/^https?:/.test(req.url()))errors.push('réseau');
    if(req.url().includes('/commun/'))requested.push(path.basename(req.url(),'.js'));
   });
   try{
    await page.goto(pathToFileURL(path.join(root,name+'.html')).href,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>!!globalThis.FerroWorld||document.querySelector('#ferro-status')?.textContent.includes('impossible'));
    assert.equal(await page.locator('#ferro-status').count(),0);
    await check(page);
    if(compact){
     const shared=require(path.join(root,'mutualisation.json')).sharedModules;
     const expected=Object.values(shared).filter(m=>m.pages.includes(name+'.html')).map(m=>m.sha256);
     assert.deepEqual(requested.sort(),expected.sort());
    }
    const versions=await page.evaluate(()=>[FERRO.version,FerroWorld.version]);
    assert.deepEqual(versions,[require('../FERRO.json').version,require('../WORLD.lock.json').version]);
    assert.deepEqual(errors,[]);
    console.log(name,versions.join(' + '),requested.length,'fichiers communs · OK');
   }catch(e){console.error(name,errors.slice(0,3));throw e}
   finally{await page.close()}
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack.slice(0,600));process.exitCode=1});
