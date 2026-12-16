/* FERRO World · mono contact sounds. No audio context or voice until requested. */
(function(host){
'use strict';
// Bed bandwidth, resonance, ringing time, loose particle count, grain, duration.
const profile=Object.freeze({
 wood:[1200,154,.055,3,.12,.33], stone:[2350,289,.031,5,.24,.28],
 soil:[580,82,.027,7,.13,.25], metal:[3300,437,.094,2,.07,.46],
 gravel:[2900,175,.022,31,.56,.34], water:[1250,92,.044,25,.45,.43],
 leaves:[4900,110,.023,38,.51,.36], sand:[1570,76,.022,13,.17,.29]
});
const kinds=Object.freeze(Object.keys(profile));
const clamp=(x,a,b,d)=>Number.isFinite(x)?Math.max(a,Math.min(b,x)):d;
function sample(kind,{seed=0,rate=44100,wet=0,speed=1.5}={}){
 if(!kinds.includes(kind))throw new RangeError('Unknown contact surface');
 if(!Number.isInteger(rate)||rate<8000||rate>384000)throw new RangeError('Invalid sample rate');
 let state=(seed>>>0)^0xa5bc129f;
 function random(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
 const [band,hz,decay,count,grain,duration]=profile[kind],tau=2*Math.PI;
 wet=kind==='water'?1:clamp(wet,0,1,0);
 const run=clamp(speed,0,8,1.5)/8,roll=.093-run*.052+random()*.01;
 const out=new Float32Array(Math.ceil((duration+wet*.06)*rate));
 const tone=tau*hz*(.96+random()*.08),k=1-Math.exp(-tau*band/rate);
 let low=0;
 for(let i=0;i<out.length;i++){
  const t=i/rate,u=Math.max(0,t-roll);
  low+=k*(random()*2-1-low);
  const attack=Math.min(1,t/.002),toe=Math.min(1,u/.008)*Math.exp(-u/.043);
  const body=.52*Math.sin(tau*(69+39*Math.exp(-t*36))*t)*Math.exp(-t/.033);
  const ring=(Math.sin(tone*t)+.35*Math.sin(2.61*tone*t))*Math.exp(-t/decay);
  const crack=low*(1.25*Math.exp(-t/.021)+.52*toe);
  out[i]=attack*(body+crack+ring*(kind==='metal'?.28:.15)*(1-.55*wet));
 }
 // Scatter grains and short rising droplets over heel and toe contacts.
 for(let j=0;j<count+Math.round(wet*18);j++){
  const drop=j>=count||kind==='water',start=Math.floor((j%3?roll:.003)*rate+random()*random()*.115*rate);
  const span=.004+random()*(drop?.028:.014),pitch=tau*(430+1400*random());
  const amplitude=(drop?.26*wet:grain)*(.23+.77*random());
  for(let i=0;i<span*rate&&start+i<out.length;i++){
   const t=i/rate,x=t/span;
   out[start+i]+=amplitude*Math.sin(Math.PI*x)*(drop?Math.sin(pitch*t*(1+.62*x)):random()*2-1);
  }
 }
 let peak=.2,dc=0;
 const dcRate=1-Math.exp(-tau*28/rate);
 for(let i=0;i<out.length;i++){
  dc+=(out[i]-dc)*dcRate;
  out[i]=(out[i]-dc)*Math.min(1,(out.length-i-1)/(.02*rate));
  peak=Math.max(peak,Math.abs(out[i]));
 }
 for(let i=0;i<out.length;i++)out[i]*=.85/peak;
 return out;
}
function createPlayer(ac,destination=ac.destination){
 const cache=new Map();
 function buffer(kind,{seed=0,wet=0,speed=1.5}={}){
  const v=seed&3,w=kind==='water'?1:Math.round(clamp(wet,0,1,0)*2)/2,s=speed>=3?4:1.5;
  const key=[kind,v,w,s].join('/');
  let b=cache.get(key);
  if(b)cache.delete(key);
  else{
   const pcm=sample(kind,{seed:v,wet:w,speed:s,rate:ac.sampleRate});
   b=ac.createBuffer(1,pcm.length,ac.sampleRate);
   b.getChannelData(0).set(pcm);
   if(cache.size>=24)cache.delete(cache.keys().next().value);
  }
  cache.set(key,b);
  return b;
 }
 function play(kind,opts={}){
  const clip=buffer(kind,opts),source=ac.createBufferSource(),gain=ac.createGain();
  const pan=ac.createStereoPanner?.();
  gain.gain.value=clamp(opts.gain,0,1,.14);
  source.playbackRate.value=.965+clamp(opts.speed,0,8,1.5)*.021;
  source.buffer=clip;
  source.connect(gain);
  if(pan){pan.pan.value=clamp(opts.pan,-1,1,0);gain.connect(pan);pan.connect(destination)}
  else gain.connect(destination);
  source.onended=()=>{source.disconnect();gain.disconnect();pan?.disconnect()};
  source.start();
  return source;
 }
 return Object.freeze({play,buffer});
}
const api=Object.freeze({version:'0.3.0',kinds,sample,createPlayer});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else host.FerroSound=api;
})(globalThis);
