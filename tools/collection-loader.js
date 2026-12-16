/* Chargement local, sans serveur. Les pages sont recomposées avant leur
   interprétation pour préserver les sources de workers et leurs attributs. */
(async()=>{
 'use strict';
 async function unpack(base64){
  if(typeof base64!=='string')throw Error('Dossier commun manquant ou incomplet.');
  const bytes=typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(base64):
    Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
 }
 try {
  if(typeof DecompressionStream!=='function')throw Error('Ouvrez la collection avec une version récente de Chrome.');
  const recipe=JSON.parse(document.getElementById('ferro-page').textContent);
  const chunks=globalThis.ferroPieces;
  delete globalThis.ferroPieces;
  const [rest,...sources]=await Promise.all([unpack(recipe.body),...recipe.spans.map(([,id])=>unpack(chunks[id]))]);
  const out=new Uint8Array(recipe.bytes);
  let cursor=0,start=0;
  for(const [i,[at]] of recipe.spans.entries()){
   out.set(rest.subarray(start,at),cursor);
   cursor+=at-start;
   out.set(sources[i],cursor);
   cursor+=sources[i].length;
   start=at;
  }
  out.set(rest.subarray(start),cursor);
  if(cursor+rest.length-start!==out.length)throw Error('Taille incorrecte.');
  if(globalThis.crypto?.subtle){
   const sum=new Uint8Array(await crypto.subtle.digest('SHA-256',out));
   if(Array.from(sum,x=>x.toString(16).padStart(2,'0')).join('')!==recipe.sha256)
    throw Error('Empreinte incohérente. Extrayez à nouveau la collection.');
  }
  const html=new TextDecoder('utf-8',{fatal:true}).decode(out);
  // Seul le document figé par le constructeur est transmis à l’analyseur.
  document.open();
  document.write(html);
  document.close();
 }catch(error){
  const status=document.getElementById('ferro-status');
  if(status)status.textContent='Ouverture impossible. '+error.message;
  console.error(error);
 }
})();
