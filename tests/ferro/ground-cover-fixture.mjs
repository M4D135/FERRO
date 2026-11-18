// Small procedural fixture obeying the public 32x32/rank/root contract.
export function groundCoverFixture(renderer){
  const near=[],far=[];
  function triangle(out,a,b,c){const n=[0,0,1],back=[0,0,-1];out.push([a,b,c,n,n,n],[c,b,a,back,back,back]);}
  for(let z=0;z<8;z++){
    const x=16,rank=(x*13+z*7)%8,cx=(x+.5)/32-.5,cz=(z+.5)/32-.5;
    const a=[cx-.008,-.5,cz],b=[cx+.008,-.5,cz],c=[cx,.5,cz];
    const mid=v=>v.map((n,k)=>n+(c[k]-n)*.53),am=mid(a),bm=mid(b);
    triangle(near,a,b,bm);triangle(near,a,bm,am);triangle(near,am,bm,c);
    if(rank===0)triangle(far,a,b,c);
  }
  renderer.forme('qa-cover-near',near);renderer.forme('qa-cover-far',far);
  renderer.forme('qa-cover-invalid',[[[-.5,-.5,-.5],[.5,-.5,-.5],[0,.5,.5],[0,0,1],[0,0,1],[0,0,1]]]);
  const mesh=(distance=0)=>({shape:'qa-cover-near',p:[0,.18,-distance],s:[1,.36,1],mat:27,outdoor:true,windResponsive:true,groundCover:true});
  return {near,far,mesh};
}
