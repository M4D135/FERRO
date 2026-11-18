// Mutations du préchauffage FERRO 0.3.10 : chaque mutation retire une garantie de prewarm, de retain ou des flux
// d'instances ; tests/ferro/renderer-prewarm.test.mjs doit échouer pour chacune. Chaque mutation est appliquée seule,
// sur une copie de src/ferro et tests/ferro dans un dossier temporaire ; le dépôt n'est jamais modifié.
// Lancer depuis la racine du dépôt : node docs/prewarm-0310/mutations.mjs (code de sortie 1 si une mutation survit).
import {cpSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const R='src/ferro/renderer.js',W='src/ferro/webgpu-renderer.js';
// [nom, fichier, texte d'origine (présent une seule fois), texte muté]
const MUTATIONS=[
  ['gouverneur avancé par le préchauffage',R,'if(!warm){if(native){autoScale=1;','if(true){if(native){autoScale=1;'],
  ['vent local avancé par le préchauffage',R,'if(!warm)localWind.update(fx.windSources,t);','localWind.update(fx.windSources,t);'],
  ['suivi de caméra et cache de vue avancés',R,'if(!warm){cacheStats.viewFrames++;trackMotion(eye,axes.forward,t);stats.cache=cacheStats;}','{cacheStats.viewFrames++;trackMotion(eye,axes.forward,t);stats.cache=cacheStats;}'],
  ['chronomètre GPU actif pendant le préchauffage',R,'const prof=warm?null:profiler;','const prof=profiler;'],
  ['matrices d\'ombre non rendues',R,'lampCasters=savedCasters;shadowMatrices.set(savedMatrices);','lampCasters=savedCasters;'],
  ['projecteurs des lampes non rendus',R,'actorLightPlan=savedPlan;lampCasters=savedCasters;','actorLightPlan=savedPlan;'],
  ['plan de lumière non rendu',R,'shadowLight=savedLight;actorLightPlan=savedPlan;','shadowLight=savedLight;'],
  ['lampe d\'ombre non rendue',R,'shadowLight=savedLight;actorLightPlan=savedPlan;','actorLightPlan=savedPlan;'],
  ['caches statiques non rendus',R,'c.entries=s.entries;c.batch=s.batch;if(s.batch.groups.length)','if(s.batch.groups.length)'],
  ['ciseau non rendu',R,'if(scissor)gl.scissor(box[0],box[1],box[2],box[3]);else gl.disable(gl.SCISSOR_TEST);',''],
  ['statistiques non rendues',R,'const lost=stats.contextLost;Object.assign(stats,snapshot);','const lost=stats.contextLost;'],
  ['balayage complet dans chaque variante',R,"complet=!warm.balayes.has(cle)","complet=true"],
  ['une seule cible balayée en entier',R,"warm.cible='couleur '+(msaa?'msaa'+msaa.samples:(stats.bloom||composeScreen)?'scene':'ecran');","warm.cible='couleur';"],
  ['nappes toutes retracées',R,"warm.nappes++;if(seule)break;","warm.nappes++;"],
  ['balayage lointain retiré',R,'if(complet&&l.tamponLoin&&l.paquetLoin){','if(false){'],
  ['lots « ombre: false » dans la passe du soleil',R,'if(ombre&&l.ombre===false)continue;\n        if(!complet','if(false)continue;\n        if(!complet'],
  ['variantes forcées (WebGL 2)',R,'valeurs=v=>v===false?[false]:[false,v]','valeurs=v=>[false,true]'],
  ['variantes forcées (WebGPU)',W,'valeurs=v=>v===false?[false]:[false,v]','valeurs=v=>[false,true]'],
  ['flux : stockage vide à la capacité puis second envoi',R,'gl.bufferData(gl.ARRAY_BUFFER,batch.storage,gl.DYNAMIC_DRAW,0,floats);','gl.bufferData(gl.ARRAY_BUFFER,stream.capacity,gl.DYNAMIC_DRAW);gl.bufferSubData(gl.ARRAY_BUFFER,0,batch.storage,0,floats);'],
  ['flux : agrandissement non compté',R,'stream.capacity=Math.max(bytes,stream.capacity*2,16384);created(1);','stream.capacity=Math.max(bytes,stream.capacity*2,16384);'],
  ['réserve ignorée',R,'if(bytes>stream.capacity)stream.capacity=Math.ceil(bytes/16384)*16384;',''],
  ['contexte perdu dit non pris en charge',R,"if(disposed||stats.contextLost){finish('lost');return;}\n      if(typeof gl.fenceSync","if(typeof gl.fenceSync"],
  ['rétention gardée après une erreur',R,'if(failure){retain(retainedBefore);return Promise.reject(failure);}','if(failure)return Promise.reject(failure);'],
  ['créations non remises à zéro au repli',R,"report.fallback=warm?'busy':'lost';stats.creations=0;","report.fallback=warm?'busy':'lost';"],
  ['créations non remises à zéro après le préchauffage',R,'stats.contextLost=lost;stats.creations=0;','stats.contextLost=lost;'],
  ['première lecture de la barrière immédiate',R,'      later(poll);\n    }','      poll();\n    }'],
  ['rétention ignorée',R,'retained=!!value;shadowIdle=msaaIdle=0;','retained=false;shadowIdle=msaaIdle=0;'],
];

let survivors=0;
for(const [name,file,from,to] of MUTATIONS){
  const dir=mkdtempSync(path.join(tmpdir(),'ferro-mutation-'));
  try{
    cpSync(path.join(root,'src/ferro'),path.join(dir,'src/ferro'),{recursive:true});
    cpSync(path.join(root,'tests/ferro'),path.join(dir,'tests/ferro'),{recursive:true});
    const target=path.join(dir,file),text=readFileSync(target,'utf8'),count=text.split(from).length-1;
    if(count!==1){console.log(`INVALIDE  ${name} : texte d'origine trouvé ${count} fois`);survivors++;continue;}
    writeFileSync(target,text.replace(from,to));
    const run=spawnSync(process.execPath,['--test','tests/ferro/renderer-prewarm.test.mjs'],{cwd:dir,encoding:'utf8'});
    const caught=run.status!==0;if(!caught)survivors++;
    console.log(`${caught?'DÉTECTÉE ':'SURVIT   '} ${name}`);
  }finally{rmSync(dir,{recursive:true,force:true});}
}
console.log(`${MUTATIONS.length-survivors} / ${MUTATIONS.length} mutations détectées`);
process.exitCode=survivors?1:0;
