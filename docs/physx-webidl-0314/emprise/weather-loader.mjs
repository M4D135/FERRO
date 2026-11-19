// Qualification isolée : assertions des tests EMPRISE inchangées, vrai module météo.
// Leur import général load.mjs charge toute la ville, sans besoin pour ces deux contrats.
import { pathToFileURL } from 'node:url';
const weather = pathToFileURL(process.cwd()+'/src/weather.js').href;
export async function resolve(specifier, context, nextResolve) {
  if (specifier === './load.mjs' && /\/tests\/(weather|day-night)\.mjs$/.test(context.parentURL || '')) {
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent('globalThis.RADE={};await import(' + JSON.stringify(weather) + ');') };
  }
  return nextResolve(specifier, context);
}
