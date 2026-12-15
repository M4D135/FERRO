(function(B){'use strict';
  B.poste=B.poste||{};
  // Dicksonia : stipe de racines adventives, frondes pennées persistantes.
  // Métres, x avant, y haut, z droite. Les teintes sont en RGB linéaire.
  const TAU=2*Math.PI, NOM='fougere-arbre';
  const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]);
  const mul=(a,s)=>a.map(v=>v*s), dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>mul(a,1/Math.hypot(...a)), mix=(a,b,t)=>add(a,mul(sub(b,a),t));
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const UP=[0,1,0];
  function seed(g){
    if(typeof g==='number'&&Number.isFinite(g))return g>>>0;
    if(typeof g==='string'){let h=2166136261;for(let i=0;i<g.length;i++)h=Math.imul(h^g.charCodeAt(i),16777619);return h>>>0;}
    return 54;
  }
  function rng(s){return ()=>{s=(s+0x6d2b79f5)>>>0;let t=Math.imul(s^(s>>>15),1|s);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
  // Maillages fermés : normales par angle au sommet, indépendantes par organe.
  function mesh(p,v,f){
    const n=v.map(()=>[0,0,0]), fn=[];
    for(const ids of f){
      const a=v[ids[0]],b=v[ids[1]],c=v[ids[2]],d=unit(cross(sub(b,a),sub(c,a)));fn.push(d);
      for(let k=0;k<3;k++){
        const i=ids[k],u=sub(v[ids[(k+1)%3]],v[i]),w=sub(v[ids[(k+2)%3]],v[i]);
        n[i]=add(n[i],mul(d,Math.atan2(Math.hypot(...cross(u,w)),dot(u,w))));
      }
    }
    const ns=n.map(unit);
    f.forEach((ids,j)=>{
      const d=fn[j];
      // Aux plis concaves très minces, limite la normale au demi-espace visible.
      const normals=ids.map(i=>dot(ns[i],d)>1e-6?ns[i]:unit(add(ns[i],mul(d,1e-4-dot(ns[i],d)))));
      p.tri.push([...ids.map(i=>v[i]),...normals]);
    });
  }
  function tube(p,centres,rayons,cotes,ref,relief){
    const v=[],f=[],m=centres.length;
    for(let k=0;k<m;k++){
      const w=k===0&&centres[k][1]===0?UP:unit(sub(centres[Math.min(k+1,m-1)],centres[Math.max(0,k-1)]));
      const u=unit(cross(ref,w)),z=cross(w,u);
      for(let j=0;j<cotes;j++){
        const a=TAU*j/cotes,r=rayons[k]*(relief?relief(k,j):1);
        v.push(add(centres[k],add(mul(u,r*Math.cos(a)),mul(z,r*Math.sin(a)))));
      }
    }
    for(let k=0;k<m-1;k++)for(let j=0;j<cotes;j++){
      const a=k*cotes+j,b=k*cotes+(j+1)%cotes,c=b+cotes,d=a+cotes;
      f.push([a,b,c],[a,c,d]);
    }
    const bas=v.length;v.push(centres[0],centres[m-1]);
    for(let j=0;j<cotes;j++){
      const k=(j+1)%cotes,haut=(m-1)*cotes;
      f.push([bas,k,j],[bas+1,haut+j,haut+k]);
    }
    mesh(p,v,f);
  }
  // Fuseau pointu pour les fibres, les stipes desséchés et les extrémités.
  function fuseau(p,a,b,largeur,epaisseur,ref){
    const w=unit(sub(b,a)),u=unit(cross(ref,w)),z=cross(w,u),m=mix(a,b,.44);
    const v=[a,b,add(m,mul(u,largeur)),add(m,mul(z,epaisseur)),add(m,mul(u,-largeur)),add(m,mul(z,-epaisseur))],f=[];
    for(let j=0;j<4;j++){const i=2+j,k=2+(j+1)%4;f.push([0,k,i],[1,i,k]);}
    mesh(p,v,f);
  }
  // Penne charnue et festonnée : deux lobes de chaque côté, nervure bombée.
  function penne(p,a,b,largeur,epaisseur,roulis){
    const w=unit(sub(b,a)),u0=unit(cross(UP,w)),z0=cross(w,u0);
    const u=add(mul(u0,Math.cos(roulis)),mul(z0,Math.sin(roulis))),z=cross(w,u);
    const v=[a],f=[];
    for(const [t,l] of [[.23,.83],[.44,.63],[.65,1]])v.push(add(mix(a,b,t),mul(u,largeur*l)));
    v.push(b);
    for(const [t,l] of [[.70,.82],[.49,.56],[.28,1]])v.push(add(mix(a,b,t),mul(u,-largeur*l)));
    const m=mix(a,b,.48);v.push(add(m,mul(z,epaisseur)),add(m,mul(z,-epaisseur*.65)));
    for(let i=0;i<8;i++){const j=(i+1)%8;f.push([8,j,i],[9,i,j]);}
    mesh(p,v,f);
  }
  const saisons={
    printemps:[[.061,.158,.030],[.095,.233,.041],[.139,.291,.062],[.176,.330,.071]],
    ete:[[.037,.110,.023],[.064,.171,.035],[.099,.213,.043],[.121,.254,.050]],
    automne:[[.052,.110,.026],[.086,.164,.035],[.127,.211,.045],[.172,.237,.051]],
    hiver:[[.049,.079,.023],[.078,.124,.030],[.102,.155,.040],[.143,.178,.047]]
  };
  B.poste[NOM]={
    placement:{recul:[2.6,9],pas:6.5,souplesse:.52,rayon:2.25,raccord:0},
    creer(options){
      const o=options&&typeof options==='object'?options:{},g=seed(o.graine),loin=o.niveau===1;
      const saison=typeof o.saison==='string'&&Object.hasOwn(saisons,o.saison)?o.saison:'automne';
      const vent=Number.isFinite(o.vent)?clamp(o.vent,-1,1):0;
      const pieces=[],parNom=Object.create(null),palette=saisons[saison];
      function piece(nom,mat,couleur){
        if(!parNom[nom]){parNom[nom]={nom:'poste-'+NOM+'-'+nom,tri:[],mat,couleur:couleur.slice(),groupe:NOM};pieces.push(parNom[nom]);}
        return parNom[nom];
      }
      const tirage=(f,i)=>rng(g^Math.imul(f,0x9e3779b1)^Math.imul(i+1,0x85ebca6b));
      const r=tirage(1,0),phase=r()*TAU,h=2.96+.09*(r()-.5),incl=.16*(r()-.5),dev=.17*(r()-.5);
      const axe=t=>[incl*t*t,h*t,dev*t*t];
      const rayon=t=>.146+.105*Math.exp(-t*9)+.041*t*t*t;
      const tronc=piece('tronc',26,[.060,.035,.017]);
      const n=loin?3:11,centres=[],rayons=[];
      for(let i=0;i<=n;i++){const t=i/n;centres.push(axe(t));rayons.push(rayon(t));}
      tube(tronc,centres,rayons,loin?5:12,[0,0,1],(k,j)=>1+.06*Math.sin(j*2.7+phase+k*.48));
      if(!loin){
        // Mèches de racines verticales entrelacées, sans texture ni anneaux réguliers.
        for(let i=0;i<64;i++){
          const q=tirage(2,i),a=q()*TAU,t=.025+.92*q(),l=.18+.49*q(),d=[Math.cos(a),0,Math.sin(a)];
          const u=Math.min(.99,t+l/h),p=add(axe(t),mul(d,rayon(t)*1.01));
          const b=add(axe(u),mul([Math.cos(a+.13*(q()-.5)),0,Math.sin(a+.13*(q()-.5))],rayon(u)*1.015));
          fuseau(piece(i%3?'fibres':'fibres-claires',26,i%3?[.039,.021,.011]:[.112,.065,.028]),p,b,.008+.009*q(),.012+.012*q(),d);
        }
        for(let i=0;i<8;i++){
          const q=tirage(3,i),a=phase+i*TAU/8+.25*q(),d=[Math.cos(a),0,Math.sin(a)];
          fuseau(piece('fibres',26,[.039,.021,.011]),mul(d,.27+.055*q()),add(axe(.16+.09*q()),mul(d,.13)),.028,.052,d);
          const p=add(axe(.92+.045*q()),mul(d,.125));
          const b=add(axe(.82+.035*q()),mul(d,.26+.09*q()));
          fuseau(piece('stipes-secs',26,[.119,.067,.028]),p,b,.042,.034,d);
        }
      }
      const sommet=axe(1);
      // Huit frondes adultes et quatre plus dressées, décalées en azimut.
      for(let i=0;i<12;i++){
        const q=tirage(4,i),haut=i>=8,j=haut?i-8:i;
        const a=phase+j*TAU/(haut?4:8)+(haut?.36:0)+.21*(q()-.5);
        const d=[Math.cos(a),0,Math.sin(a)],c=[-d[2],0,d[0]];
        const l=(haut?1.19:1.76)+.14*(q()-.5),arc=(haut?.85:.62)+.22*(q()-.5),chute=haut?.32:-.43;
        const torsion=.20*(q()-.5),base=add(sommet,add(mul(d,.075),[0,-.045,0]));
        function courbe(t){
          return add(base,add(mul(d,l*t),add(mul(c,t*t*torsion),[.14*vent*t*t,arc*Math.sin(Math.PI*.93*t)+chute*t*t,.06*vent*t*t])));
        }
        if(loin){
          // Silhouette continue et découpée : cinq sections en losange suivent l'arc.
          const v=[courbe(0)],f=[],sections=[[.20,.60],[.37,1],[.48,.29],[.65,.85],[.82,.47]];
          for(const [t,k] of sections){
            const p=courbe(t),w=unit(sub(courbe(t+.01),courbe(t-.01))),u=unit(cross(c,w)),side=cross(w,u);
            const largeur=(haut?.34:.46)*k;
            v.push(add(p,mul(u,.014)),add(p,mul(side,largeur)),add(p,mul(u,-.010)),add(p,mul(side,-largeur)));
          }
          v.push(courbe(1));
          for(let j=0;j<4;j++){
            const k=(j+1)%4;f.push([0,1+k,1+j],[21,17+j,17+k]);
            for(let m=0;m<4;m++){
              const a=1+m*4+j,b=1+m*4+k;f.push([a,b,b+4],[a,b+4,a+4]);
            }
          }
          mesh(piece('pennes-'+i%4,27,palette[i%4]),v,f);continue;
        }
        const seg=7,pts=[],rs=[];
        for(let k=0;k<=seg;k++){const t=k/seg;pts.push(courbe(t));rs.push(.0035+.018*Math.pow(1-t,1.3));}
        tube(piece('rachis',27,[.105,.145,.032]),pts,rs,3,c);
        function ancrage(t){const u=t*seg,k=Math.min(seg-1,Math.floor(u));return mix(pts[k],pts[k+1],u-k);}
        const paires=haut?8:10;
        for(let k=0;k<paires;k++)for(const signe of [-1,1]){
          const t=.20+.72*(k+.12*(signe>0?1:0))/Math.max(1,paires-.83);
          const p=ancrage(t),enveloppe=Math.sin(Math.PI*(t-.07)/.98);
          const longueur=(haut?.35:.46)*Math.pow(Math.max(.10,enveloppe),.80)*(.90+.20*q());
          const b=add(p,add(mul(c,signe*longueur),add(mul(d,longueur*(.30+.25*t)),[0,.045-.17*t+.035*(q()-.5),0])));
          const teinte=(i+k+(signe>0?1:0))%3+(haut?1:0);
          const largeur=longueur*.23,roulis=(signe*.62+.48*(q()-.5));
          const folioles=piece('pennes-'+teinte,27,palette[teinte]);
          if(k>=paires-2)fuseau(folioles,p,b,largeur,.004,UP);
          else penne(folioles,p,b,largeur,.007,roulis);
        }
        {const a0=ancrage(.90),b=courbe(1);fuseau(piece('pennes-'+(haut?3:1),27,palette[haut?3:1]),a0,b,.030,.004,c);}
      }
      // Deux jeunes crosses circinées, chacune avec une spirale qui s'amenuise.
      const jeune=piece('crosses',27,saison==='printemps'?[.267,.354,.084]:[.198,.240,.052]);
      for(let i=0;i<2;i++){
        const q=tirage(5,i),a=phase+1.55+i*2.78+.2*q(),d=[Math.cos(a),0,Math.sin(a)],c=[-d[2],0,d[0]];
        const pts=[],rs=[],seg=loin?5:15,s=.86+.14*q();
        for(let k=0;k<=seg;k++){
          const t=k/seg;let x,y;
          if(t<=.27){const u=t/.27;x=.045+.25*u;y=.57*u;}
          else{const u=(t-.27)/.73,az=-Math.PI/2+TAU*1.12*u,rad=.195*(1-u)+.024*u;x=.295+rad*Math.cos(az);y=.765+rad*Math.sin(az);}
          pts.push(add(sommet,add(mul(d,x*s),[.055*vent*t,y*s,.018*vent*t])));rs.push(.007+.022*(1-t));
        }
        tube(jeune,pts,rs,3,c);
      }
      return pieces;
    }
  };
})(globalThis.BITUME=globalThis.BITUME||{});
