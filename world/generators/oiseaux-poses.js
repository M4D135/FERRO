(function (B) {
  'use strict';
  B.poste = B.poste || {};
  const TAU = 2 * Math.PI;
  const add = (a,b) => a.map((v,i)=>v+b[i]);
  const sub = (a,b) => a.map((v,i)=>v-b[i]);
  const mul = (a,s) => a.map(v=>v*s);
  const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit = a => mul(a,1/Math.hypot(...a));
  const mix = (a,b,t) => add(a,mul(sub(b,a),t));
  const palette = {
    corneille:[7,[.022,.025,.030]], reflets:[7,[.036,.041,.052]],
    remiges:[7,[.010,.012,.016]], blanc:[7,[.72,.73,.69]],
    gris:[7,[.27,.31,.34]], jaune:[18.125,[.62,.39,.066]],
    becnoir:[7,[.021,.020,.017]], oeil:[17,[.005,.004,.003]],
    brun:[7,[.18,.096,.045]], creme:[7,[.52,.40,.25]],
    sombre:[7,[.069,.037,.023]], ocre:[18.125,[.40,.23,.060]],
    pointes:[7,[.86,.84,.76]]
  };
  const oiseaux = [
    {s:.48, sol:.41, envergure:1.04, corps:'corneille', aile:'reflets', bout:'remiges', tete:'corneille', bec:'becnoir', pied:'becnoir', largeur:.157, queue:.66},
    {s:.57, sol:.41, envergure:1.34, corps:'blanc', aile:'gris', bout:'remiges', tete:'blanc', bec:'jaune', pied:'ocre', largeur:.172, queue:.54},
    {s:.55, sol:.36, envergure:1.24, corps:'brun', aile:'brun', bout:'sombre', tete:'brun', bec:'becnoir', pied:'ocre', largeur:.192, queue:.61}
  ];
  function seed(g) {
    if(typeof g==='number'&&Number.isFinite(g)) return g>>>0;
    if(typeof g==='string'){let h=2166136261;for(let i=0;i<g.length;i++)h=Math.imul(h^g.charCodeAt(i),16777619);return h>>>0;}
    return 129;
  }
  function rng(s){return ()=>{s=(s+0x6d2b79f5)>>>0;let t=Math.imul(s^(s>>>15),1|s);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
  // Coques fermées; normales pondérées par angle, indépendantes d'un volume à l'autre.
  function coque(piece,p,f,transform) {
    p=p.map(transform);
    const n=p.map(()=>[0,0,0]), ns=[], origine=p[0];
    const volume=f.reduce((v,t)=>v+dot(sub(p[t[0]],origine),cross(sub(p[t[1]],origine),sub(p[t[2]],origine))),0);
    for(const t of f){
      let v=cross(sub(p[t[1]],p[t[0]]),sub(p[t[2]],p[t[0]]));
      if(volume<0){[t[1],t[2]]=[t[2],t[1]];v=mul(v,-1);}
      v=unit(v);ns.push(v);
      for(let j=0;j<3;j++){const i=t[j],a=sub(p[t[(j+1)%3]],p[i]),b=sub(p[t[(j+2)%3]],p[i]);n[i]=add(n[i],mul(v,Math.atan2(Math.hypot(...cross(a,b)),dot(a,b))));}
    }
    const l=n.map(unit);
    f.forEach((t,i)=>piece.tri.push([...t.map(j=>p[j]),...t.map(j=>dot(l[j],ns[i])>1e-8?l[j]:ns[i])]));
  }
  // Fuseau à sections elliptiques; orientation de la largeur dans le plan de la plume.
  function fuseau(piece,a,b,sections,k,ref,T){
    const w=unit(sub(b,a));let u=sub(ref,mul(w,dot(w,ref)));
    if(Math.hypot(...u)<1e-7)u=cross(w,[0,0,1]);
    u=unit(u);const v=cross(w,u),p=[a,b],f=[];
    for(const [t,r,h] of sections){const c=mix(a,b,t);for(let i=0;i<k;i++){const phi=TAU*i/k;p.push(add(c,add(mul(u,r*Math.cos(phi)),mul(v,h*Math.sin(phi)))));}}
    const last=2+(sections.length-1)*k;
    for(let i=0;i<k;i++){
      const j=(i+1)%k;f.push([0,2+i,2+j],[1,last+j,last+i]);
      for(let r=0;r<sections.length-1;r++){const d=2+r*k;f.push([d+i,d+k+i,d+k+j],[d+i,d+k+j,d+j]);}
    }
    coque(piece,p,f,T);
  }
  // Profil continu cambré : sections portantes suivant les trois os de l'aile.
  function voilure(piece,shoulder,elbow,wrist,tip,largeur,loin,T){
    const p=[add(shoulder,[.015,0,0]),tip], f=[], k=loin?4:8;
    const stations=[[mix(shoulder,elbow,.14),.80,.045],[elbow,1,.047],[wrist,.70,.033]];
    if(!loin)stations.push([mix(wrist,tip,.72),.32,.017]);
    const w=unit(sub(tip,shoulder)), ref=[1,0,0], u=unit(sub(ref,mul(w,dot(w,ref)))), v=cross(w,u);
    for(const [a,facteur,h] of stations){
      const c=add(a,[-largeur*facteur*.37,0,0]);
      for(let j=0;j<k;j++){const phi=TAU*j/k;p.push(add(c,add(mul(u,largeur*facteur*Math.cos(phi)),mul(v,h*Math.sin(phi)))));}
    }
    const last=2+(stations.length-1)*k;
    for(let i=0;i<k;i++){const j=(i+1)%k;f.push([0,2+i,2+j],[1,last+j,last+i]);
      for(let r=0;r<stations.length-1;r++){const d=2+r*k;f.push([d+i,d+k+i,d+k+j],[d+i,d+k+j,d+j]);}}
    coque(piece,p,f,T);
  }
  function creer(options){
    const o=options&&typeof options==='object'?options:{},loin=o.niveau===1;
    const pose=o.pose, etat=typeof pose==='object'&&pose?pose.etat:pose;
    const phase=typeof pose==='number'?pose:typeof pose==='object'&&pose?pose.phase:undefined;
    const vol=etat==='vol'||etat==='envol'||etat==='flight'||etat==='plane'||(typeof etat==='number'&&Number.isFinite(etat)&&etat!==0);
    const decolle=etat==='envol', plan=etat==='plane';
    const pieces=[],index=Object.create(null);
    function piece(nom){if(!index[nom]){const [mat,couleur]=palette[nom];const p={nom:'poste-oiseaux-poses-'+nom,tri:[],mat,couleur:couleur.slice(),groupe:'oiseaux-poses'};index[nom]=p;pieces.push(p);}return index[nom];}
    oiseaux.forEach((d,i)=>{
      const r=rng(seed(o.graine)^Math.imul(i+1,0x9e3779b1)),s=d.s*(.96+.08*r());
      const az=(i-1)*.21+(r()-.5)*.24, ca=Math.cos(az),sa=Math.sin(az);
      const x=[-.38,.35,-.28][i],z=(i-1)*1.48;
      const y=vol?(decolle?.62:1.55+i*.19):s*d.sol;
      const T=p=>[x+s*(p[0]*ca-p[2]*sa),y+s*p[1],z+s*(p[0]*sa+p[2]*ca)];
      const F=(nom,a,b,sec,k,ref=[0,0,1])=>fuseau(piece(nom),a,b,sec,k,ref,T);
      const ell=(nom,a,b,w,h,k=loin?6:12)=>F(nom,a,b,loin?[[.27,w*.82,h*.82],[.66,w,h]]:[[.12,w*.61,h*.61],[.34,w*.94,h*.94],[.59,w,h],[.82,w*.70,h*.70]],k);
      const plume=(nom,a,b,w,h,ref=[1,0,0])=>F(nom,a,b,loin?[[.48,w,h]]:[[.28,w*.82,h],[.65,w,h*.64]],loin?4:5,ref);
      const tige=(nom,a,b,w)=>F(nom,a,b,loin?[[.48,w,w]]:[[.12,w,w],[.77,w*.78,w*.78]],loin?3:6,[1,0,0]);
      // Poitrail, dos et tête profilés; le cou se rétracte en vol.
      ell(d.corps,[-.39,-.02,0],[.30,.025,0],d.largeur,.195);
      const hy=vol?.10:(i===1?.285:i===0?.255:.208),hx=vol?.26:.205;
      if(!loin)ell(d.corps,[.015,.035,0],[hx+.055,hy+.02,0],i===1?.103:.122,.129,12);
      ell(d.tete,[hx-(i===0?.165:.145),hy-.012,0],[hx+.142,hy-.018,0],i===2?.119:i===0?.092:.101,i===1?.096:i===2?.108:.105,loin?5:12);
      // Bec droit et massif de corneille, comprimé de mouette, crochu de buse.
      const b0=[hx+.108,hy-.026,0], bt=[hx+(i===2?.245:i===1?.32:.30),hy-(i===2?.101:.05),0];
      F(d.bec,b0,bt,loin?[[.31,.043,.039]]:[[.16,.045,.045],[.52,.030,.026]],loin?4:8);
      if(i===2&&!loin){F('ocre',[hx+.097,hy-.024,0],[hx+.164,hy-.040,0],[[.47,.039,.030]],8);plume('becnoir',[hx+.195,hy-.036,0],[hx+.212,hy-.119,0],.024,.018,[0,0,1]);}
      for(const sign of [-1,1]){
        const e=[hx+.037,hy+.022,sign*(i===2?.101:i===0?.078:.084)];
        F('oeil',add(e,[0,0,-sign*.009]),add(e,[0,0,sign*.017]),[[.5,.018,.018]],loin?3:8,[1,0,0]);
        if(!loin)F('pointes',add(e,[.004,.006,sign*.013]),add(e,[.004,.006,sign*.019]),[[.5,.004,.004]],4,[1,0,0]);
      }
      // Queue en éventail: arrondie chez la buse, plus longue chez la corneille.
      const tail=vol?-.045:-.095, nt=loin?2:8;
      for(let j=0;j<nt;j++){
        const q=2*j/(nt-1)-1, spread=vol?(i===2?.19:.115):.068;
        plume(i===1?'blanc':d.bout,[-.26,-.005,q*.035],[-d.queue+.055*q*q,tail,q*spread],(loin?.093:.045),.011,[0,0,1]);
      }
      for(const sign of [-1,1]){
        const shoulder=[.12,.07,sign*.12];
        if(vol){
          // Chaîne articulée: rotation de l'humérus, flexion du coude puis du poignet.
          const p=Number.isFinite(phase)?phase%1: .18+.14*i+.06*r();
          const flap=plan?0:Math.sin(TAU*p), a=plan?.08:.22+.55*flap+(decolle?.21:0);
          const b=a-.12-.25*flap, c=b-.12-.20*flap;
          const span=d.envergure/(2*s)-.12;
          const seg=(from,dx,len,angle)=>add(from,[dx,len*Math.sin(angle),sign*len*Math.cos(angle)]);
          const elbow=seg(shoulder,-.075,span*.37,a), wrist=seg(elbow,.055,span*.34,b), tip=seg(wrist,i===1?-.10:-.24,span*.29,c);
          // Les volumes des couvertures suivent les os, les rémiges suivent le poignet.
          const inner=i===2?.26:i===1?.16:.20;
          voilure(piece(d.aile),shoulder,elbow,wrist,tip,inner,loin,T);
          const n=loin?2:8;
          for(let j=0;j<n;j++){
            const t=(j+.35)/n, root=t<.52?mix(shoulder,elbow,t/.52):mix(elbow,wrist,(t-.52)/.48);
            const length=(i===2?.44:i===1?.30:.37)*(1-.24*t);
            plume(j%4===0&&i!==1?d.bout:d.aile,add(root,[-.10,-.009,0]),add(root,[-length,-.024,sign*.035]),loin?.13:.063,.012,[0,0,1]);
          }
          const m=loin?2:(i===2?8:9);
          for(let j=0;j<m;j++){
            const t=(j+.2)/m, root=mix(wrist,tip,t*.78);
            const fin=add(mix(wrist,tip,.30+.70*t),[-(.36*(1-t)+.065),-.018,sign*(i===1?.012:.065)*(1-t)]);
            plume(d.bout,root,fin,loin?.09:(i===2?.048:.043),.012,[1,0,0]);
            if(!loin&&i===1&&j>m-3)plume('pointes',mix(root,fin,.78),fin,.019,.009,[1,0,0]);
          }
          if(!loin)for(let j=0;j<5;j++){
            const t=(j+.5)/5, root=t<.52?mix(shoulder,elbow,t/.52):mix(elbow,wrist,(t-.52)/.48);
            plume(i===2&&j%2===0?'creme':d.aile,add(root,[-.025,.027,0]),add(root,[-.18,.019,sign*.03]),.038,.009,[0,0,1]);
          }
        }else{
          // Ailes repliées sur le flanc, rémiges convergeant vers le croupion.
          const a=[.17,.075,sign*.117],b=[-.48,-.005,sign*.09];
          ell(d.aile,a,b,i===2?.14:.112,.075,loin?5:12);
          const n=loin?2:8;
          for(let j=0;j<n;j++){
            const t=(j+.5)/n;
            const root=[.11-.32*t,.09-.19*t,sign*(d.largeur+.005-.025*t)];
            const end=[-.48+.12*t,-.014-.09*t,sign*(.10+.035*t)];
            plume(i===1&&j<n*.6?'gris':d.bout,root,end,loin?.065:.038,.014,[0,1,0]);
          }
          if(!loin)for(let j=0;j<5;j++){
            const t=j/5;plume(i===2&&j%2===0?'creme':d.aile,[.12-.21*t,.095-.14*t,sign*(d.largeur+.018)],[-.19-.11*t,.065-.16*t,sign*(d.largeur+.012)],.035,.013,[0,1,0]);
          }
        }
        // Tarses, doigts et palmure. Les serres se replient sous le ventre en vol.
        const root=[-.055,-.15,sign*.076], joint=vol?[-.19,-.19,sign*.075]:[-.11,-d.sol*.73,sign*.079];
        const foot=vol?[-.255,-.205,sign*.076]:[.015,-d.sol+.014,sign*.080];
        if(!loin)tige(d.pied,root,joint,.018);
        tige(d.pied,loin?root:joint,foot,i===2?.022:.015);
        const end=add(foot,[vol?-.09:.115,0,0]);
        F(d.pied,foot,end,[[.5,i===1?.054:.029,.014]],loin?4:8,[0,0,1]);
        if(!loin&&i!==1)for(let j=-1;j<=1;j++){
          const fin=add(end,[j===0?.032:0,0,j*.029]);tige(d.pied,foot,fin,.008);
          plume('becnoir',fin,add(fin,[.025,.004,0]),.006,.006,[0,0,1]);
        }
      }
      if(i===2&&loin)F('creme',[.27,.05,0],[-.10,-.18,0],[[.5,.12,.08]],4,[0,0,1]);
      if(i===2&&!loin){ // Plastron clair et mèches brun crème orientées vers la queue.
        ell('creme',[.272,.052,0],[-.10,-.180,0],.123,.081,10);
        for(let j=0;j<12;j++){const a=j*2.39996323, q=.78+.22*r();const p=[.172+.065*Math.cos(a),-.115-.018*Math.sin(a),.074*Math.sin(a)];plume('sombre',p,add(p,[-.043*q,-.007,0]),.010,.004,[0,0,1]);}
      }
    });
    return pieces;
  }
  // pose: 'pose' (défaut), 'vol', 'plane', 'envol', ou {etat:'vol',phase:0..1}.
  // Phase numérique non nulle = fraction du battement; 0 = posé.
  B.poste['oiseaux-poses']={placement:{recul:[4,15],pas:35,souplesse:0,rayon:2.5,raccord:0},creer};
})(globalThis.BITUME=globalThis.BITUME||{});
