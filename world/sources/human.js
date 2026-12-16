/* FERRO World Library. Generated with tools/build-world.py.
   The game owns each set of vertices, bone transforms and animation curves. */
(function(host){
'use strict';
function install(target={}, {body=true}={}){
  if(!target||typeof target!=='object')throw new TypeError('Human host expected');
  if(!target.proceduralHuman||!target.humanData)head(target);
  if(body&&!target.bodyData)clothes(target);
  return target;
}
function head(target){
 const globalThis={RADE:target};
/*__HEAD__*/
}
function clothes(target){
 const globalThis={RADE:target};
/*__BODY__*/
}
/*__GAIT__*/
// Cubic, time-normalized channels. A clip lives with its game. Position and
// angle curves expressed in mm and mrad share a scale of 1/1000.
function readClip(rows,time,loop=true,output){
 if(!rows?.length||!Number.isFinite(time))throw new RangeError('Invalid motion clip or time');
 const n=rows.length,x=loop?(time-Math.floor(time))*n:Math.max(0,Math.min(1,time))*(n-1);
 const h=Math.floor(x),a=x-h,at=i=>rows[loop?(i+n)%n:Math.max(0,Math.min(n-1,i))];
 const p=at(h-1),q=at(h),r=at(h+1),s=at(h+2);
 const v=output??new Float64Array(q.length);
 if(!q.length||v.length!==q.length||p.length!==q.length||r.length!==q.length||s.length!==q.length)
  throw new RangeError('Inconsistent motion channels');
 for(let i=0;i<q.length;i++){
  const half=(r[i]-p[i])*.5,next=(s[i]-q[i])*.5;
  v[i]=(q[i]+a*(half+a*(3*(r[i]-q[i])-2*half-next+a*(half+next+2*(q[i]-r[i])))))*.001;
 }
 return v;
}
// Model-space skinning for previews. No pose is retained between independent actors.
function deform(body,pose,target){
 const n=body.positions.length;
 const out=target??new Float32Array(6*n);
 if(out.length!==6*n)throw new RangeError('Expected interleaved positions and normals');
 for(let i=0;i<n;i++){
  const p=body.positions[i],normal=body.normals[i],[a,b,w]=body.bones[i];
  const A=boneMatrix(a,pose),B=boneMatrix(b,pose),c=A[0]*(1-w)+B[0]*w,s=A[1]*(1-w)+B[1]*w;
  const ty=A[2]*(1-w)+B[2]*w,tz=A[3]*(1-w)+B[3]*w,k=i*6;
  out[k]=p[0];out[k+1]=c*p[1]+s*p[2]+ty+pose.bodyY;out[k+2]=-s*p[1]+c*p[2]+tz;
  const det=Math.max(.05,c*c+s*s),x=normal[0],y=(c*normal[1]+s*normal[2])/det,z=(-s*normal[1]+c*normal[2])/det;
  const inv=1/(Math.hypot(x,y,z)||1);
  out[k+3]=x*inv;out[k+4]=y*inv;out[k+5]=z*inv;
 }
 return out;
}
const api=Object.freeze({version:'0.3.0',install,legGait,gaitParameters,motion,boneMatrix,transformPoint,readClip,deform});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else host.FerroHuman=api;
})(globalThis);
