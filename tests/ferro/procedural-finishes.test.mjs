import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import '../../src/ferro/finishes.js';
const f=globalThis.FFinishes;
test('gravure ancrée en coordonnées locales, sortie distincte selon le temps et filtrée au loin',()=>{
    const pixels=(time,options={})=>Array.from({length:16000},(_,i)=>
         f.inscription((i%160)*.015-.5,Math.floor(i/160)*.021-.4,{time,...options}).coverage);
    const fixe=pixels(2.1),suivi=pixels(2.55);
    assert.deepEqual(fixe,pixels(2.1));
    assert(fixe.filter(x=>x>.1).length>300);
    assert(suivi.filter((x,i)=>Math.abs(x-fixe[i])>.1).length>500);
    assert(pixels(2.1,{footprint:.27}).every(x=>x===0));
    assert(pixels(2.1,{amount:0}).every(x=>x===0));
    assert(pixels(2.1,{seed:7}).some((x,i)=>x!==fixe[i]));
    assert.throws(()=>f.inscription(0,0,{time:NaN}),RangeError);
});
test('fini PBR opt-in : témoin identique et émission locale sans albédo surexposé',()=>{
    const acier={base:[.10,.14,.18],roughness:.36};
    const normal=f.finiInscrit(acier,{coverage:0,tip:0});
    assert.deepEqual(normal,{...acier,emission:[0,0,0]});
    const empreinte=f.finiInscrit(acier,{coverage:.65,tip:.4});
    assert(empreinte.roughness<acier.roughness&&empreinte.roughness>.27);
    assert(empreinte.emission[1]>empreinte.emission[0]*2);
    assert(acier.base[0]===.10&&acier.roughness===.36);
});
test('atelier HDR de lat-long 2:1, borné, reproductible sur le même moteur',()=>{
    const img=f.atelier();
    assert.equal(img.format,'rgba32f');
    assert.equal(img.layout,'equirectangular');
    assert.equal(img.pixels.length,img.width*img.height*4);
    assert(img.pixels.every((x,i)=>Number.isFinite(x)&&(i%4===3?x===1:x>=0)));
    assert(img.pixels.some((x,i)=>i%4!==3&&x>3));
    assert.deepEqual(img.pixels,f.atelier().pixels);
    assert.throws(()=>f.atelier({width:8192,height:4096}),RangeError);
    assert.throws(()=>f.atelier({width:16,height:16}),RangeError);
});
test('manifeste et verrou incorporent le module comme option uniquement',()=>{
    const meta=JSON.parse(readFileSync(new URL('../../FERRO.json',import.meta.url)));
    const lock=JSON.parse(readFileSync(new URL('../../FERRO.lock.json',import.meta.url)));
    const source=readFileSync(new URL('../../src/ferro/finishes.js',import.meta.url));
    assert(!meta.modules.some(m=>m.id==='finishes'));
    assert.equal(meta.optionalModules.filter(m=>m.id==='finishes').length,1);
    assert.equal(lock.version,meta.version);
    assert.equal(lock.modules.find(m=>m.id==='finishes').sha256,createHash('sha256').update(source).digest('hex'));
});
