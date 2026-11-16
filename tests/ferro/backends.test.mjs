import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../../src/ferro/backends.js',import.meta.url),'utf8');
const MAC='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15';
const IPHONE='Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const IPAD=IPHONE.replace('iPhone; CPU iPhone','iPad; CPU');
const OTHER={
 chrome:MAC.replace('Version/27.2','Chrome/143.0.0.0'),
 chromium:MAC.replace('Version/27.2','Chromium/143.0.0.0'),
 chromeIOS:IPHONE.replace('Version/27.2','CriOS/143.0.0.0'),
 firefox:MAC.replace('Version/27.2','Firefox/145.0'),
 firefoxIOS:IPHONE.replace('Version/27.2','FxiOS/145.0'),
 edge:MAC+' Edg/143.0.0.0',
 edgeIOS:IPHONE+' EdgiOS/143.0.0.0',
 opera:MAC+' OPR/125.0.0.0',
 operaIOS:IPHONE+' OPiOS/125.0.0.0',
 operaLegacy:MAC+' Opera/12.0',
 android:MAC.replace('Macintosh; Intel Mac OS X 10_15_7','Linux; Android 16'),
 windows:MAC.replace('Macintosh; Intel Mac OS X 10_15_7','Windows NT 10.0; Win64; x64'),
 webview:IPHONE.replace('Version/27.2 ','').replace(' Safari/604.1',''),
};
function fixture(userAgent=MAC){
 const context=vm.createContext({navigator:{userAgent,gpu:{}},setTimeout,clearTimeout});vm.runInContext(source,context);
 const calls=[],canvas={},replacement={};
 const providers={supported:true,
  webgpu:async(c,o)=>{calls.push(['gpu',c,o]);return {stats:{backend:'webgpu'},dispose(){calls.push(['disposeGPU']);}};},
  webgl2:(c,o)=>{calls.push(['gl',c,o]);return {gl:{},stats:{backend:'webgl2'}};},
  replaceCanvas:c=>{calls.push(['replace',c]);return replacement;},
 };
 return {api:context.FRenderBackends,calls,canvas,replacement,providers};
}
const message='WebGL2 privilégié pour la fluidité dans Safari.';

test('Safari detection accepts Apple Safari and excludes other browser tokens',()=>{
 const {api}=fixture();for(const ua of [MAC,IPHONE,IPAD,MAC.replace('Macintosh','Macintosh; Apple M5')])assert(api.isSafariOnApple(ua),ua);
 for(const [name,ua] of Object.entries(OTHER))assert.equal(api.isSafariOnApple(ua),false,name);
 // Exclusion is required even when another browser preserves Version/Safari.
 for(const token of ['Chrome/1','Chromium/1','CriOS/1','Firefox/1','FxiOS/1','Edg/1','EdgA/1','EdgiOS/1','OPR/1','Opera/1','OPiOS/1','Android 16'])assert.equal(api.isSafariOnApple(MAC+' '+token),false,token);
 for(const ua of [undefined,null,{},'',MAC.replace('AppleWebKit/','Other/'),MAC.replace('Safari/','Other/'),MAC.replace('Version/','Other/')])assert.equal(api.isSafariOnApple(ua),false);
});

test('opted-in auto Safari selects GL before creating a GPU or replacing the canvas',async()=>{
 for(const ua of [MAC,IPHONE,IPAD])for(const backend of [undefined,'auto']){
  const f=fixture(ua),options={backend,preferWebGL2OnSafari:true,msaa:4,shadowMapScale:1};
  const r=await f.api.create(f.canvas,options,f.providers);
  assert.equal(r.backend,'webgl2');assert.equal(r.requested,'auto');assert.equal(r.renderer.stats.requestedBackend,'auto');
  assert.equal(r.fallbackReason,message);assert.equal(r.renderer.stats.fallbackReason,message);assert.equal(r.canvas,f.canvas);
  assert.equal(f.calls.length,1);assert.equal(f.calls[0][0],'gl');assert.equal(f.calls[0][2],options);assert.equal(r.activate(),undefined);
 }
});

test('auto still selects WebGPU on every excluded browser and unknown UA',async()=>{
 for(const ua of [...Object.values(OTHER),'']){
  const f=fixture(ua),r=await f.api.create(f.canvas,{preferWebGL2OnSafari:true},f.providers);
  assert.equal(r.backend,'webgpu',ua);assert.equal(r.requested,'auto');assert.equal(r.fallbackReason,null);assert.equal(f.calls.length,1);assert.equal(f.calls[0][0],'gpu');r.activate();
 }
});

test('Safari hosts without explicit boolean opt-in retain WebGPU by default',async()=>{
 for(const options of [{},{preferWebGL2OnSafari:false},{preferWebGL2OnSafari:'true'}]){
  const f=fixture(),r=await f.api.create(f.canvas,options,f.providers);assert.equal(r.backend,'webgpu');assert.equal(r.fallbackReason,null);r.activate();
 }
});

test('explicit WebGPU and WebGL2 override the Safari auto preference',async()=>{
 for(const backend of ['webgpu','webgl2']){
  const f=fixture(),r=await f.api.create(f.canvas,{backend,preferWebGL2OnSafari:true},f.providers);
  assert.equal(r.backend,backend);assert.equal(r.requested,backend);assert.equal(r.renderer.stats.requestedBackend,backend);assert.equal(r.fallbackReason,null);
  assert.equal(f.calls.length,1);assert.equal(f.calls[0][0],backend==='webgpu'?'gpu':'gl');r.activate();
 }
});

test('advanced GL-only profiles retain their prior precedence and reason',async()=>{
 for(const profile of [{sceneReflections:true},{advancedSky:true},{resolution:'native'}])for(const backend of ['auto','webgpu']){
  const f=fixture(),r=await f.api.create(f.canvas,{...profile,backend,preferWebGL2OnSafari:true},f.providers);
  assert.equal(r.backend,'webgl2');assert.equal(r.requested,backend);assert.equal(r.fallbackReason,'Profil de rendu avancé disponible en WebGL2.');assert.equal(f.calls.length,1);assert.equal(f.calls[0][0],'gl');
 }
});

test('provider UA overrides navigator UA for deterministic host tests',async()=>{
 const safari=fixture(OTHER.chrome);let r=await safari.api.create(safari.canvas,{preferWebGL2OnSafari:true},{...safari.providers,userAgent:MAC});assert.equal(r.backend,'webgl2');
 const chrome=fixture(MAC);r=await chrome.api.create(chrome.canvas,{preferWebGL2OnSafari:true},{...chrome.providers,userAgent:OTHER.chrome});assert.equal(r.backend,'webgpu');r.activate();
});

test('forced Safari GPU still performs normal failure recovery',async()=>{
 const f=fixture(),r=await f.api.create(f.canvas,{backend:'webgpu',preferWebGL2OnSafari:true},{...f.providers,webgpu:async()=>{throw Error('Adapter refused');}});
 assert.equal(r.backend,'webgl2');assert.equal(r.requested,'webgpu');assert.equal(r.canvas,f.replacement);assert.equal(r.fallbackReason,'Adapter refused');assert.equal(f.calls[0][0],'replace');
});

test('forced Safari GPU retains buffered device-loss handoff exactly once',async()=>{
 const f=fixture(),events=[],recovery=Promise.resolve('recovered');let lost;
 const r=await f.api.create(f.canvas,{backend:'webgpu',preferWebGL2OnSafari:true,onDeviceLost:info=>{events.push(info);return recovery;}},{...f.providers,webgpu:async(c,o)=>{lost=o.onDeviceLost;return {stats:{backend:'webgpu'}};}});
 lost({reason:'unknown'});assert.equal(events.length,0);assert.equal(r.activate(),recovery);assert.equal(await r.activate(),'recovered');lost({reason:'duplicate'});assert.equal(events.length,1);
});
