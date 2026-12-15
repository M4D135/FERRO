(function(B){
  'use strict';
  B.poste=B.poste||{};

  // Sous-bois autonome. Mètres, y vertical, couleurs linéaires ; aucune texture.
  // Les feuilles sont des limbes découpés avec deux peaux opposées. Les volumes
  // de bois sont fermés ; les normales sont moyennées sur chaque peau continue.
  const PI=Math.PI, TAU=2*PI;
  const VERT=[0.075,0.095,0.022], ROUX=[0.24,0.115,0.026];
  const BOIS=[0.060,0.045,0.033], MOUSSE=[0.060,0.075,0.020];
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>{const n=Math.hypot(a[0],a[1],a[2]);return n>1e-16?mul(a,1/n):[0,1,0];};
  const lerp=(a,b,t)=>add(mul(a,1-t),mul(b,t));

  function hasard(graine,sel){
    let s=(graine^Math.imul(sel+1,0x9e3779b9))>>>0;
    return function(){
      s=(s+0x6d2b79f5)>>>0;
      let t=Math.imul(s^(s>>>15),1|s);
      t^=t+Math.imul(t^(t>>>7),61|t);
      return ((t^(t>>>14))>>>0)/4294967296;
    };
  }

  function piece(pieces,nom,mat,couleur){
    const p={nom:'poste-fougeres-'+nom,tri:[],mat,couleur:couleur.slice(),groupe:'fougeres'};
    pieces.push(p);return p;
  }

  function face(v,f,a,b,c,dehors){
    if(dot(cross(sub(v[b],v[a]),sub(v[c],v[a])),dehors)<0)f.push([a,c,b]);
    else f.push([a,b,c]);
  }

  function peau(p,v,f){
    const n=v.map(()=>[0,0,0]);
    for(const [a,b,c] of f){
      const q=cross(sub(v[b],v[a]),sub(v[c],v[a]));
      for(const i of [a,b,c])n[i]=add(n[i],q);
    }
    const normales=n.map(unit);
    for(const [a,b,c] of f)p.tri.push([v[a],v[b],v[c],normales[a],normales[b],normales[c]]);
  }

  function doublePeau(p,v,f,n){
    const dessus=[];
    for(const [a,b,c] of f)face(v,dessus,a,b,c,n);
    peau(p,v,dessus);
    // Deux peaux séparées de 0,12 mm : pas de faces coplanaires ni de scintillement.
    peau(p,v.map(q=>sub(q,mul(n,0.00012))),dessus.map(([a,b,c])=>[a,c,b]));
  }

  function tube(p,chemin,rayon,segments,cotes,echantillons){
    const centres=[],tangentes=[],v=[],f=[];
    let axe=null,precedente=null;
    for(let i=0;i<=segments;i++){
      const t=echantillons?echantillons[i]:i/segments,c=chemin(t);
      const tangent=unit(sub(chemin(Math.min(1,t+0.001)),chemin(Math.max(0,t-0.001))));
      if(axe){
        // Transport par rotation minimale : pas de vrille au sommet des arceaux.
        const q=cross(precedente,tangent),c=dot(precedente,tangent);
        if(c>-0.999999)axe=unit(add(axe,add(cross(q,axe),mul(cross(q,cross(q,axe)),1/(1+c)))));
      }else axe=unit(cross(tangent,Math.abs(tangent[1])<0.9?[0,1,0]:[1,0,0]));
      precedente=tangent;
      const autre=cross(tangent,axe),r=rayon(t);
      centres.push(c);tangentes.push(tangent);
      for(let j=0;j<cotes;j++){
        const a=TAU*j/cotes;
        v.push(add(c,add(mul(axe,r*Math.cos(a)),mul(autre,r*Math.sin(a)))));
      }
    }
    for(let i=0;i<segments;i++)for(let j=0;j<cotes;j++){
      const a=i*cotes+j,b=i*cotes+(j+1)%cotes,c=b+cotes,d=a+cotes;
      const dehors=sub(mul(add(add(v[a],v[b]),add(v[c],v[d])),0.25),lerp(centres[i],centres[i+1],0.5));
      face(v,f,a,b,c,dehors);face(v,f,a,c,d,dehors);
    }
    peau(p,v,f);
    for(const i of [0,segments]){
      const w=[centres[i],...v.slice(i*cotes,(i+1)*cotes)],g=[];
      for(let j=0;j<cotes;j++)face(w,g,0,1+j,1+(j+1)%cotes,mul(tangentes[i],i?1:-1));
      peau(p,w,g);
    }
  }

  function lame(p,base,direction,longueur,largeur,n,detail){
    const d=unit(direction),s=unit(cross(n,d));
    const point=(t,w,bombe=0)=>add(base,add(mul(d,t*longueur),add(mul(s,w*largeur),mul(n,bombe))));
    if(!detail){
      const v=[point(0,0),point(0.42,-1),point(1,0,largeur*0.10),point(0.42,1)];
      doublePeau(p,v,[[0,1,2],[0,2,3]],n);return;
    }
    // Deux dents franches sur chaque bord ; nervure bombée, pointe retombante.
    const contour=[[0,0],[0.20,-0.64],[0.32,-0.43],[0.49,-1],[0.68,-0.56],
      [1,0],[0.68,0.56],[0.49,1],[0.32,0.43],[0.20,0.64]];
    const v=contour.map(([t,w])=>point(t,w,-0.07*largeur*t*t));
    v.push(point(0.45,0,largeur*0.16));
    const f=[];
    for(let j=0;j<contour.length;j++)f.push([10,j,(j+1)%10]);
    doublePeau(p,v,f,n);
  }

  function penne(p,base,direction,longueur,n,detail){
    const d=unit(direction),s=unit(cross(n,d));
    if(!detail){lame(p,base,d,longueur,longueur*0.16,n,false);return;}
    lame(p,base,d,longueur,longueur*0.035,n,false);
    // Trois paires de pinnules distinctes, ajours réels entre les dents.
    for(let k=0;k<3;k++)for(const signe of [-1,1]){
      const t=0.15+k*0.23,r=add(base,mul(d,longueur*t));
      const pointe=add(r,add(mul(d,longueur*(0.34-k*0.025)),mul(s,signe*longueur*(0.24-k*0.035))));
      const pied=add(r,mul(d,longueur*0.24));
      doublePeau(p,[r,pied,pointe],[[0,1,2]],n);
    }
  }

  function plaque(p,surface,n,r,cotes){
    // Couche de mousse millimétrique, contour irrégulier épousant le bois.
    const v=[surface(0,0,0.004)],contour=[];
    for(let j=0;j<cotes;j++){
      const a=TAU*j/cotes,rayon=0.70+0.30*r();
      contour.push([Math.cos(a)*rayon,Math.sin(a)*rayon]);
    }
    for(const [u,w] of contour)v.push(surface(u,w,0.002));
    const f=[];
    for(let j=0;j<cotes;j++)face(v,f,0,1+j,1+(j+1)%cotes,n);
    peau(p,v,f);
    const bas=[surface(0,0,-0.002),...contour.map(([u,w])=>surface(u,w,-0.002))],g=[];
    for(let j=0;j<cotes;j++)face(bas,g,0,1+j,1+(j+1)%cotes,mul(n,-1));
    peau(p,bas,g);
    for(let j=0;j<cotes;j++){
      const k=(j+1)%cotes,w=[v[1+j],v[1+k],bas[1+k],bas[1+j]],h=[];
      const bord=sub(mul(add(w[0],w[1]),0.5),v[0]);
      face(w,h,0,1,2,bord);face(w,h,0,2,3,bord);peau(p,w,h);
    }
  }

  function surEcorce(v,n,segments,t,angle){
    // Interpolation dans le triangle réellement livré, pour plaquer la mousse.
    const u=Math.max(0,Math.min(0.999999999,t))*segments,i=Math.floor(u),s=u-i;
    const tour=((angle/TAU)%1+1)%1*n,j=Math.floor(tour),q=tour-j;
    const a=v[i*n+j],b=v[i*n+(j+1)%n],c=v[(i+1)*n+(j+1)%n],d=v[(i+1)*n+j];
    return q>=s?add(add(mul(a,1-q),mul(b,q-s)),mul(c,s)):
      add(add(mul(a,1-s),mul(c,q)),mul(d,s-q));
  }

  function eclat(p,base,direction,longueur,largeur){
    const d=unit(direction),u=unit(cross(d,Math.abs(d[1])<0.9?[0,1,0]:[1,0,0])),w=cross(d,u);
    const v=[add(base,mul(u,largeur)),add(base,add(mul(u,-largeur*0.6),mul(w,largeur))),
      add(base,add(mul(u,-largeur*0.6),mul(w,-largeur))),add(base,mul(d,longueur))];
    const centre=mul(v.reduce(add,[0,0,0]),0.25),f=[];
    for(const [a,b,c] of [[0,1,2],[0,1,3],[1,2,3],[2,0,3]])
      face(v,f,a,b,c,sub(mul(add(add(v[a],v[b]),v[c]),1/3),centre));
    // Les arêtes de cassure restent nettes.
    for(const q of f)peau(p,q.map(i=>v[i]),[[0,1,2]]);
  }

  function fougere(pieces,graine,loin){
    const vert=piece(pieces,'frondes-vertes',27.25,VERT),roux=piece(pieces,'frondes-rousses',27.25,ROUX);
    const rachis=piece(pieces,'rachis',26.25,BOIS);
    const indices=loin?[0,2,5,7]:[0,1,2,4,5,7];
    for(const i of indices){
      const r=hasard(graine,10+i),interieur=i>=5;
      const angle=(interieur?(i-5)*TAU/3+0.6:i*TAU/5)+(r()-0.5)*0.45;
      const radial=[Math.cos(angle),0,Math.sin(angle)],lateral=[-Math.sin(angle),0,Math.cos(angle)];
      const portee=(interieur?0.44:0.76)*(0.86+r()*0.26),hauteur=(interieur?0.92:0.71)*(0.94+r()*0.12);
      const origine=mul(radial,0.022),vrille=(r()-0.5)*0.14;
      const chemin=t=>add(origine,add(mul(radial,portee*Math.pow(t,1.65)),
        add([0,hauteur*Math.sin(PI*0.88*t),0],mul(lateral,vrille*t*t))));
      // Les anneaux distants se resserrent au sommet pour préserver la courbure.
      tube(rachis,chemin,t=>0.0048*(1-t*0.83),loin?5:6,loin?3:4,
        loin?[0,0.32,0.50,0.64,0.80,1]:null);
      const paires=loin?3:11;
      for(let j=0;j<paires;j++){
        const t=0.14+j*(0.80/(paires-1)),centre=chemin(t);
        const tangent=unit(sub(chemin(t+0.003),chemin(t-0.003)));
        const n0=unit(cross(lateral,tangent)),vrilleLocale=0.22*Math.sin(i*1.7+t*3.1);
        const cote=unit(add(mul(lateral,Math.cos(vrilleLocale)),mul(n0,Math.sin(vrilleLocale))));
        const n=unit(cross(cote,tangent));
        const longueur=(0.26+0.04*r())*Math.pow(Math.sin(PI*(t+0.02)),0.85);
        for(const signe of [-1,1]){
          const d=unit(add(mul(cote,signe),mul(tangent,0.30)));
          const p=(i%3===0||j===paires-1&&i%2===0)?roux:vert;
          penne(p,centre,d,longueur*(0.92+r()*0.14),n,!loin);
        }
      }
      const t=0.91,d=unit(sub(chemin(1),chemin(t))),n=unit(cross(lateral,d));
      lame(i%3===0?roux:vert,chemin(t),d,Math.hypot(...sub(chemin(1),chemin(t))),0.012,n,false);
    }
  }

  function ronce(pieces,graine,loin){
    const bois=piece(pieces,'ronce-tiges',26.25,BOIS),vert=piece(pieces,'ronce-feuilles-vertes',27.25,VERT);
    const roux=piece(pieces,'ronce-feuilles-rousses',27.25,ROUX);
    for(const i of (loin?[0,2,4]:[0,1,2,3,4])){
      const r=hasard(graine,100+i),angle=i*TAU/5+(r()-0.5)*0.50;
      const radial=[Math.cos(angle),0,Math.sin(angle)],lateral=[-Math.sin(angle),0,Math.cos(angle)];
      const portee=0.90+r()*0.35,h=0.98+r()*0.34,derivation=(r()-0.5)*0.42;
      const origine=add(mul(radial,0.06),mul(lateral,(r()-0.5)*0.12));
      const chemin=t=>add(origine,add(mul(radial,portee*t),add([0,h*Math.sin(PI*t)+0.05*t,0],mul(lateral,derivation*t*t))));
      tube(bois,chemin,t=>0.0095*(1-0.82*t),loin?6:10,loin?3:5);
      const touffes=loin?(i===4?1:2):5;
      for(let j=0;j<touffes;j++){
        const t=0.20+j*(0.62/Math.max(1,touffes-1)),base=chemin(t),signe=j%2?1:-1;
        const d=unit(add(mul(lateral,signe),add(mul(radial,0.35),[0,0.38,0])));
        const bout=add(base,mul(d,0.08));
        tube(bois,u=>lerp(base,bout,u),u=>0.0025*(1-0.45*u),1,3);
        for(let k=0;k<3;k++){
          const direction=unit(add(d,add(mul(radial,(k-1)*0.9),[0,-0.20*Math.abs(k-1),0])));
          const n=unit(add([0,1,0],add(mul(radial,-0.35+0.6*r()),mul(lateral,(r()-0.5)*0.8))));
          lame((i+j+k)%4===0?roux:vert,bout,direction,k===1?0.24:0.18,k===1?0.082:0.062,n,!loin);
        }
      }
      if(!loin)for(let j=0;j<7;j++){
        const t=0.12+j*0.10,base=chemin(t),signe=j%2?1:-1;
        eclat(bois,base,add(mul(lateral,signe),[0,-0.42,0]),0.021,0.0034);
      }
    }
  }

  function souche(pieces,graine,loin){
    const bois=piece(pieces,'souche-bois-fendu',26.25,BOIS),mousse=piece(pieces,'souche-mousse',27.25,MOUSSE);
    const r=hasard(graine,210),phase=r()*TAU,n=loin?12:64,etages=loin?3:7;
    const taille=0.62,irregularite=Array.from({length:16},()=>r());
    const bruit=a=>{
      const t=((a/TAU)%1+1)%1*16,i=Math.floor(t),u=t-i;
      return irregularite[i]*(1-u)+irregularite[(i+1)%16]*u;
    };
    const haut=a=>taille+0.040*Math.sin(3*a+phase)+0.025*Math.sin(7*a-0.4)+0.04*(bruit(a)-0.5);
    const rayon=(a,t)=> (0.25+0.11*Math.pow(1-t,3)+0.055*Math.pow(Math.max(0,Math.cos(5*a+phase)),4)*(1-t))
      *(0.94+0.10*bruit(a)+0.012*Math.sin(27*a+11*t))
      *(1-(0.045+0.055*bruit(a+1.4))*Math.pow((1+Math.cos(13*a+phase+0.65*Math.sin(3*a)+0.24*Math.sin(12*t+4*a)))/2,6));
    const v=[],f=[];
    for(let i=0;i<=etages;i++)for(let j=0;j<n;j++){
      const a=TAU*j/n,t=i/etages,rad=rayon(a,t);
      v.push([rad*Math.cos(a)+0.020*t,haut(a)*t,rad*Math.sin(a)]);
    }
    for(let i=0;i<etages;i++)for(let j=0;j<n;j++){
      const a=i*n+j,b=i*n+(j+1)%n,c=b+n,d=a+n,angle=TAU*(j+0.5)/n;
      face(v,f,a,b,c,[Math.cos(angle),0,Math.sin(angle)]);face(v,f,a,c,d,[Math.cos(angle),0,Math.sin(angle)]);
    }
    peau(bois,v,f);
    const dessous=[[0,0,0],...v.slice(0,n)],fd=[];
    for(let j=0;j<n;j++)face(dessous,fd,0,j+1,(j+1)%n+1,[0,-1,0]);
    peau(bois,dessous,fd);
    const bord=v.slice(etages*n),creux=[],fond=[];
    for(let j=0;j<n;j++){
      const a=TAU*j/n;
      creux.push([0.020+0.13*Math.cos(a),haut(a)-0.055,0.13*Math.sin(a)]);
      fond.push([0.020+0.10*Math.cos(a),0.34+0.012*Math.sin(3*a),0.10*Math.sin(a)]);
    }
    for(const [anneau1,anneau2,interieur] of [[bord,creux,false],[creux,fond,true]]){
      const w=[...anneau1,...anneau2],g=[];
      for(let j=0;j<n;j++){
        const k=(j+1)%n,a=TAU*(j+0.5)/n,dehors=interieur?[-Math.cos(a),0,-Math.sin(a)]:[0,1,0];
        face(w,g,j,k,n+k,dehors);face(w,g,j,n+k,n+j,dehors);
      }
      peau(bois,w,g);
    }
    const w=[[0.020,0.33,0],...fond],g=[];
    for(let j=0;j<n;j++)face(w,g,0,1+j,1+(j+1)%n,[0,1,0]);
    peau(bois,w,g);
    const racines=loin?3:5;
    for(let j=0;j<racines;j++){
      const a=j*TAU/racines+phase+(r()-0.5)*0.35,radial=[Math.cos(a),0,Math.sin(a)];
      tube(bois,t=>add(mul(radial,0.22+t*0.29),[0,0.16*Math.pow(1-t,2)+0.022,0]),
        t=>0.073*(1-0.83*t),loin?2:4,loin?3:5);
    }
    for(let j=0;j<(loin?3:8);j++){
      const a=phase+j*2.39996323,t=0.19+0.58*r(),largeur=0.19+0.12*r(),longueur=0.12+0.08*r();
      plaque(mousse,(u,w,e)=>{
        const angle=a+u*largeur,niveau=t+w*longueur;
        return add(surEcorce(v,n,etages,niveau,angle),[e*Math.cos(angle),0,e*Math.sin(angle)]);
      },[Math.cos(a),0,Math.sin(a)],r,loin?4:10);
    }
    for(let j=0;j<(loin?3:8);j++){
      const a=phase+j*TAU/(loin?3:8),rad=rayon(a,1)*0.88;
      eclat(bois,[0.020+rad*Math.cos(a),haut(a)-0.065,rad*Math.sin(a)],
        [0.20*Math.cos(a),1,0.20*Math.sin(a)],0.07+0.06*r(),0.012);
    }
  }

  function tronc(pieces,graine,loin){
    const bois=piece(pieces,'tronc-ecorce-fendue',26.25,BOIS),mousse=piece(pieces,'tronc-mousse',27.25,MOUSSE);
    const r=hasard(graine,310),phase=r()*TAU,n=loin?12:48,segments=loin?4:10;
    const centre=t=>[-1.45+2.90*t,0.23+0.020*Math.sin(PI*t),0.035*Math.sin(PI*1.6*t)];
    const rayon=(a,t)=>0.22*(1-0.22*t)*(1+0.05*Math.cos(3*a+phase)+0.012*Math.sin(19*a+13*t))
      *(1-0.11*Math.pow((1+Math.cos(11*a+phase+0.55*Math.sin(3*a)+0.27*Math.sin(8*t+a)))/2,8));
    const v=[],f=[];
    for(let i=0;i<=segments;i++)for(let j=0;j<n;j++){
      const t=i/segments,a=TAU*j/n,c=centre(t),rad=rayon(a,t);
      const cassure=(i===0?-1:i===segments?1:0)*(0.035+0.028*Math.sin(5*a+phase)+0.018*Math.cos(11*a));
      v.push([c[0]+cassure,c[1]+rad*Math.cos(a),c[2]+rad*Math.sin(a)]);
    }
    for(let i=0;i<segments;i++)for(let j=0;j<n;j++){
      const a=i*n+j,b=i*n+(j+1)%n,c=b+n,d=a+n,theta=TAU*(j+0.5)/n;
      const dehors=[0,Math.cos(theta),Math.sin(theta)];
      face(v,f,a,b,c,dehors);face(v,f,a,c,d,dehors);
    }
    peau(bois,v,f);
    for(const bout of [0,1]){
      const c=centre(bout),ring=v.slice(bout*segments*n,(bout*segments+1)*n);
      const anneaux=loin?1:3,w=ring.slice(),g=[],sens=bout?1:-1;
      for(let k=1;k<anneaux;k++)for(let j=0;j<n;j++){
        const q=lerp(c,ring[j],1-k/anneaux);
        q[0]=c[0]+sens*(0.010+0.006*Math.sin(5*TAU*j/n+k));w.push(q);
      }
      for(let k=0;k<anneaux-1;k++)for(let j=0;j<n;j++){
        const a=k*n+j,b=k*n+(j+1)%n;
        face(w,g,a,b,b+n,[sens,0,0]);face(w,g,a,b+n,a+n,[sens,0,0]);
      }
      const milieu=w.length;w.push(c);
      for(let j=0;j<n;j++)face(w,g,milieu,(anneaux-1)*n+j,(anneaux-1)*n+(j+1)%n,[sens,0,0]);
      peau(bois,w,g);
    }
    for(let j=0;j<(loin?1:2);j++){
      const t=0.32+0.40*j,c=centre(t),a=phase+0.8+j*1.1;
      const direction=unit([0.35,Math.abs(Math.cos(a))*0.7,Math.sin(a)]);
      const base=add(c,mul(direction,0.14));
      tube(bois,u=>add(base,mul(direction,0.20*u)),u=>0.050*(1-0.60*u),loin?2:4,loin?4:6);
    }
    for(let j=0;j<(loin?4:8);j++){
      const t=0.10+0.80*r(),a=(r()-0.5)*1.6,longueur=0.04+0.035*r(),largeur=0.27+0.16*r();
      plaque(mousse,(u,w,e)=>{
        const position=t+u*longueur,angle=a+w*largeur;
        return add(surEcorce(v,n,segments,position,angle),[0,e*Math.cos(angle),e*Math.sin(angle)]);
      },[0,Math.cos(a),Math.sin(a)],r,loin?4:10);
    }
    if(!loin)for(let j=0;j<6;j++){
      const a=phase+j*TAU/6,c=centre(j%2),rad=rayon(a,j%2)*0.85;
      eclat(bois,add(c,[0,rad*Math.cos(a),rad*Math.sin(a)]),[j%2?1:-1,0.12*Math.cos(a),0.12*Math.sin(a)],0.06,0.015);
    }
  }

  function cadrer(pieces,type){
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],sommets=new Set();
    for(const p of pieces)for(const t of p.tri)for(let k=0;k<3;k++)sommets.add(t[k]);
    for(const v of sommets)for(let k=0;k<3;k++){min[k]=Math.min(min[k],v[k]);max[k]=Math.max(max[k],v[k]);}
    const axe=type==='tronc-mort'?0:1,cote=type==='fougere'?0.9:type==='ronce'?1.4:type==='souche'?0.7:3;
    const echelle=cote/(max[axe]-min[axe]),cx=(min[0]+max[0])/2,cz=(min[2]+max[2])/2;
    // Échelle uniforme : proportions et normales conservées, instances indépendantes.
    for(const v of sommets){v[0]=(v[0]-cx)*echelle;v[1]=(v[1]-min[1])*echelle;v[2]=(v[2]-cz)*echelle;}
  }

  B.poste['fougeres']={creer(options){
    const o=options&&typeof options==='object'?options:{};
    const type=['fougere','ronce','souche','tronc-mort'].includes(o.type)?o.type:'fougere';
    const graine=Number.isFinite(o.graine)?o.graine>>>0:1,loin=o.niveau===1,pieces=[];
    if(type==='fougere')fougere(pieces,graine,loin);
    else if(type==='ronce')ronce(pieces,graine,loin);
    else if(type==='souche')souche(pieces,graine,loin);
    else tronc(pieces,graine,loin);
    const resultat=pieces.filter(p=>p.tri.length);
    cadrer(resultat,type);return resultat;
  }};
})(globalThis.BITUME=globalThis.BITUME||{});
