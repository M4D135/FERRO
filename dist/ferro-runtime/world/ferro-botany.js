/* FERRO World · Bibliothèque portable de botanique, géométries déterministes.
   Profils historiques partagés par les parcours routiers et la forêt insulaire.
   Un plan commun fournit le bois, les feuilles proches et les bouquets éloignés.
   Les hôtes restent maîtres du placement, des collisions, du vent et de la saison. */
(function(host){
  'use strict';
  const PI2 = 2 * Math.PI, OR = 2.399963229728653;
  const ESSENCES = Object.freeze(['feuillu', 'pin', 'conifere']);
  const BOULEAU = 'bouleau';
  const QUALITES = Object.freeze(['low', 'medium', 'high']);
  // Le bouleau conserve une écorce claire et lisse, les trois autres profils une écorce crevassée.
  const MATIERES = Object.freeze({ ecorce: 26.375, feuillage: 27 }), ECORCE_BOULEAU = 26;
  const matiere = (partie, essence) => partie === 'ecorce' && essence === 'bouleau' ? ECORCE_BOULEAU : MATIERES[partie];
  const VARIANTES = 3;
  const BUDGETS = Object.freeze({
    low: Object.freeze({ segments: Object.freeze({proche:2,loin:1}),
      feuillu: Object.freeze({branches:5,secondaires:2,rameaux:2,feuilles:6}),
      pin: Object.freeze({branches:5,secondaires:2,rameaux:2,feuilles:6}),
      conifere: Object.freeze({etages:4,branches:3,rameaux:1,feuilles:7}),
      bouleau: Object.freeze({branches:5,secondaires:2,rameaux:2,feuilles:6}) }),
    medium: Object.freeze({ segments: Object.freeze({proche:3,loin:1}),
      feuillu: Object.freeze({branches:7,secondaires:3,rameaux:4,feuilles:13}),
      pin: Object.freeze({branches:7,secondaires:3,rameaux:3,feuilles:11}),
      conifere: Object.freeze({etages:6,branches:4,rameaux:2,feuilles:9}),
      bouleau: Object.freeze({branches:6,secondaires:3,rameaux:3,feuilles:11}) }),
    high: Object.freeze({ segments: Object.freeze({proche:4,loin:1}),
      feuillu: Object.freeze({branches:9,secondaires:4,rameaux:5,feuilles:14}),
      pin: Object.freeze({branches:9,secondaires:3,rameaux:4,feuilles:18}),
      conifere: Object.freeze({etages:9,branches:6,rameaux:3,feuilles:12}),
      bouleau: Object.freeze({branches:7,secondaires:3,rameaux:4,feuilles:12}) }),
  });
  const SILHOUETTE = Object.freeze({facesBranche:3,feuillesParRameau:2});
  function hasard(g) {
    let n=g>>>0;
    return () => { n=(n+0x6D2B79F5)>>>0; let v=Math.imul(n^(n>>>15),n|1);
      v^=v+Math.imul(v^(v>>>7),v|61); return ((v^(v>>>14))>>>0)/4294967296; };
  }
  const unite=v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l);};
  const moins=(a,b)=>a.map((v,i)=>v-b[i]);
  const croix=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const plus=(a,b,f=1)=>a.map((v,k)=>v+b[k]*f);
  function triangle(l,a,b,c,dos=false,normales=null) {
    const n=croix(moins(b,a),moins(c,a)), aire=Math.hypot(...n);
    if(aire<1e-12)return;
    const nn=n.map(v=>v/aire); l.push([a,b,c,...(normales||[nn,nn,nn])]);
    if(dos){const inv=nn.map(v=>-v);l.push([a,c,b,inv,inv,inv]);}
  }
  const point=(br,t)=>br.a.map((v,k)=>v+(br.b[k]-v)*t+br.c[k]*4*t*(1-t));
  function tube(l,br,N,F) {
    const anneaux=[],normales=[];
    const direction=unite(moins(br.b,br.a)),reference=unite(croix(direction,Math.abs(direction[1])<.9?[0,1,0]:[1,0,0]));
    for(let i=0;i<=N;i++) {
      const t=i/N, p=point(br,t), axe=unite(moins(point(br,Math.min(1,t+.001)),point(br,Math.max(0,t-.001))));
      // Même repère transporté sur toute la branche, sans saut de 90° à la verticale.
      const u=unite(plus(reference,axe,-reference.reduce((s,x,k)=>s+x*axe[k],0))),v=croix(axe,u);
      const r=br.r0*(1-t)+br.r1*t;
      const directions=Array.from({length:F},(_,j)=>plus(u.map(x=>x*Math.cos(j*PI2/F)),v,Math.sin(j*PI2/F)));
      anneaux.push(directions.map((d,j)=>{
        const a=j*PI2/F;
        const rainure=br.ecorce && F>=8 ? .08*Math.cos(5*a+br.ecorce+.9*t)+.035*Math.sin(3*a-.7*t) : 0;
        const pied=1+rainure+(br.empattement && F>=8?(1-t)**4*(.28+.18*Math.cos(3*a+br.empattement)):0);
        const sommet=plus(p,d,r*pied);
        if(br.empattement && i===0)sommet[1]=br.a[1];
        return sommet;
      }));
      const pente=(br.r0-br.r1)/Math.max(.001,Math.hypot(...moins(br.b,br.a)));
      normales.push(directions.map((d,j)=>{
        if(!br.ecorce || F<8)return unite(plus(d,axe,pente));
        const a=j*PI2/F, tangente=plus(u.map(x=>-x*Math.sin(a)),v,Math.cos(a));
        const sillon=.18*Math.sin(5*a+br.ecorce+.9*t)-.08*Math.cos(3*a-.7*t);
        return unite(plus(plus(d,tangente,sillon),axe,pente));
      }));
    }
    for(let i=0;i<N;i++)for(let j=0;j<F;j++) {
      const k=(j+1)%F, a=anneaux[i][j],b=anneaux[i][k],c=anneaux[i+1][j],d=anneaux[i+1][k];
      const doux=br.niveau<=1, n0=normales[i],n1=normales[i+1];
      triangle(l,a,d,c,false,doux?[n0[j],n1[k],n1[j]]:null);
      triangle(l,a,b,d,false,doux?[n0[j],n0[k],n1[k]]:null);
    }
    if(br.pointeFine)return; // Extrémité minuscule, dissimulée dans les feuilles.
    for(let j=0;j<F;j++)triangle(l,br.b,anneaux[N][j],anneaux[N][(j+1)%F]);
  }
  // Un limbe plié autour de sa nervure, attaché au rameau par son point de départ.
  // Aucune face ne ferme les trous entre les feuilles. Les deux faces sont nécessaires dans les glaces et ombres.
  function feuille(l,f,loin,regroupement=2) {
    const facteur=loin?(f.br.feuillu ? .92 : f.br.aiguillesLarges ? .95 : 1)*Math.sqrt((f.br.feuilles[1]-f.br.feuilles[0])/regroupement):1;
    const longueur=f.longueur*facteur, largeur=f.largeur*facteur;
    const axe=f.axe, cote=unite(croix(axe,f.normale)), n=unite(croix(cote,axe));
    const a=f.a, b=plus(plus(a,axe,longueur),n,f.br.feuillu ? -largeur*.34 : 0);
    // Deux aiguilles en V, chacune avec sa propre pointe orientée dans le volume du rameau.
    if(!f.br.feuillu&&!loin) {
      for(const signe of [-1,1]) {
        const pointe=plus(plus(a,axe,longueur*.92),cote,signe*largeur*.93);
        const talon=plus(plus(a,cote,signe*largeur*.92),n,largeur*(signe>0?.39:-.46));
        for(const sommet of [pointe,talon])for(let k=0;k<3;k++)sommet[k]=Math.max(-.5,Math.min(.5,sommet[k]));
        if(signe>0)triangle(l,a,talon,pointe,true);
        else triangle(l,a,pointe,talon,true);
      }
      return;
    }
    function bord(t,largeurRelative,pli) {
      return plus(plus(plus(a,axe,longueur*t),cote,largeur*largeurRelative),n,largeur*pli);
    }
    const ovale=f.br.feuillu&&!loin;
    const g=bord(ovale?.25:.42,ovale?.86:1,-.38),d=bord(ovale?.29:.54,ovale?-.94:-1,-.44);
    const c=ovale?bord(.68,.85,-.56):null,e=ovale?bord(.73,-.73,-.64):null;
    const contour=ovale?[b,g,d,c,e]:[b,g,d];
    let echelle=1;
    for(const p of contour)for(let k=0;k<3;k++) {
      const delta=p[k]-a[k];
      if(delta>0)echelle=Math.min(echelle,(.5-a[k])/delta);
      else if(delta<0)echelle=Math.min(echelle,(-.5-a[k])/delta);
    }
    if(echelle<1)for(const p of contour)for(let k=0;k<3;k++)p[k]=a[k]+(p[k]-a[k])*echelle;
    triangle(l,a,g,b,true);triangle(l,a,b,d,true);
    if(ovale) {
      triangle(l,g,c,b,true);triangle(l,d,b,e,true);
    }
  }
  // À toutes distances, préserver le bord de couronne avant de densifier l'intérieur.
  // Chaque plan connaît son enveloppe : 64 directions autour du centre des
  // pointes de feuilles, le rayon extrême de chaque direction, lissé par ses six voisines réelles. Les modèles
  // réduits prennent d'abord les feuilles qui portent ce contour, puis l'intérieur.
  const DIRECTIONS_CONTOUR=Array.from({length:64},(_,i)=>{
    const y=1-2*(i+.5)/64,r=Math.sqrt(Math.max(0,1-y*y)),a=i*2.399963229728653;
    return [r*Math.cos(a),y,r*Math.sin(a)];
  });
  const scalaire=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const VOISINES_CONTOUR=DIRECTIONS_CONTOUR.map((d,b)=>DIRECTIONS_CONTOUR.map((e,k)=>[scalaire(d,e),k])
    .filter(([,k])=>k!==b).sort((x,y)=>y[0]-x[0]).slice(0,6).map(([,k])=>k));
  function caseContour(u) {
    let meilleure=0,m=-Infinity;
    for(let b=0;b<64;b++){const d=scalaire(DIRECTIONS_CONTOUR[b],u);if(d>m){m=d;meilleure=b;}}
    return meilleure;
  }
  function contour(p) {
    if(p.contour)return p.contour;
    const F=p.feuilles,N=F.length,pointes=F.map(f=>plus(f.a,f.axe,f.longueur));
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(const t of pointes)for(let k=0;k<3;k++){min[k]=Math.min(min[k],t[k]);max[k]=Math.max(max[k],t[k]);}
    const centre=min.map((v,k)=>(v+max[k])/2),R=new Float64Array(64),extreme=new Int32Array(64).fill(-1);
    const cases=new Int32Array(N),rayons=new Float64Array(N);
    for(let i=0;i<N;i++){
      const v=moins(pointes[i],centre),l=Math.hypot(...v)||1e-9,b=caseContour(v.map(x=>x/l));
      cases[i]=b;rayons[i]=l;if(l>R[b]){R[b]=l;extreme[b]=i;}
    }
    const lisse=Array.from(R,(r,b)=>Math.max(r,.92*Math.max(...VOISINES_CONTOUR[b].map(k=>R[k]))));
    const scores=Float64Array.from(rayons,(r,i)=>r/(lisse[cases[i]]||1e-9));
    const index=new Map(F.map((f,i)=>[f,i]));
    function enveloppe(point) {
      const v=moins(point,centre),l=Math.hypot(...v)||1e-9,u=v.map(x=>x/l);
      const proches=[[-1,0],[-1,0],[-1,0]];
      for(let b=0;b<64;b++){
        const w=Math.max(0,scalaire(DIRECTIONS_CONTOUR[b],u))**4;
        if(w>proches[2][0]){proches[2]=[w,b];proches.sort((x,y)=>y[0]-x[0]);}
      }
      let somme=0,poids=0;for(const [w,b] of proches)if(b>=0){somme+=w*lisse[b];poids+=w;}
      return poids>0?somme/poids:Math.max(...lisse);
    }
    return p.contour={pointes,centre,lisse,scores,extreme,index,enveloppe};
  }
  function ordreContour(p) {
    if(p.ordreContour)return p.ordreContour;
    const co=contour(p),F=p.feuilles,pris=new Uint8Array(F.length),ordre=[];
    const prendre=i=>{if(!pris[i]){pris[i]=1;ordre.push(i);}};
    // 1. Une feuille extrême par direction, les directions les plus écartées d'abord.
    const cases=[];for(let b=0;b<64;b++)if(co.extreme[b]>=0)cases.push(b);
    if(cases.length){
      const prises=[cases.reduce((h,b)=>DIRECTIONS_CONTOUR[b][1]>DIRECTIONS_CONTOUR[h][1]?b:h,cases[0])];
      const proximite=new Float64Array(64).fill(-Infinity);
      for(;;){
        const derniere=prises[prises.length-1];prendre(co.extreme[derniere]);
        for(const b of cases)proximite[b]=Math.max(proximite[b],scalaire(DIRECTIONS_CONTOUR[b],DIRECTIONS_CONTOUR[derniere]));
        let suivante=-1;for(const b of cases)if(!prises.includes(b)&&(suivante<0||proximite[b]<proximite[suivante]))suivante=b;
        if(suivante<0)break;prises.push(suivante);
      }
    }
    // 2. Les autres feuilles du contour, par score décroissant, une pousse après l'autre.
    // 3. L'intérieur, au rang stratifié historique de chaque pousse, une pousse après l'autre.
    const groupes=(filtre,cle)=>{
      const m=new Map();
      F.forEach((f,i)=>{if(!pris[i]&&filtre(i)){if(!m.has(f.br))m.set(f.br,[]);m.get(f.br).push(i);}});
      const listes=[...m.values()];for(const l of listes)l.sort((a,b)=>cle(a)-cle(b)||a-b);
      for(let k=0,encore=true;encore;k++){encore=false;for(const l of listes)if(k<l.length){prendre(l[k]);encore=true;}}
    };
    groupes(i=>co.scores[i]>=.8,i=>-co.scores[i]);
    groupes(()=>true,i=>(F[i].rang*.61803398875)%1);
    return p.ordreContour=ordre;
  }
  // Bouquet d'un modèle réduit : mêmes quatre triangles que feuille(…,true). Une feuille du contour garde sa vraie
  // pointe et grandit vers l'intérieur ; aucun sommet ne dépasse 98 % de l'enveloppe ni le cube de la forme.
  const MARGE_CONTOUR=.5;
  function bouquet(l,f,facteur,p) {
    const co=contour(p),i=co.index.get(f),contourFeuille=i!==undefined&&co.scores[i]>=.8;
    let axe=f.axe,a=f.a;
    const longueur=f.longueur*facteur,largeur=f.largeur*facteur;
    if(contourFeuille){const T=co.pointes[i];axe=unite(plus(f.axe,unite(moins(T,co.centre))));a=plus(T,axe,-longueur);}
    const cote=unite(croix(axe,f.normale)),n=unite(croix(cote,axe));
    const b=plus(plus(a,axe,longueur),n,f.br.feuillu?-largeur*.34:0);
    const bord=(t,lr,pli)=>plus(plus(plus(a,axe,longueur*t),cote,largeur*lr),n,largeur*pli);
    const g=bord(.42,1,-.38),d=bord(.54,-1,-.44),sommets=[b,g,d],marge=MARGE_CONTOUR*f.largeur;
    const tient=k=>sommets.every(q=>{
      const v=q.map((x,t)=>a[t]+(x-a[t])*k);
      return v.every(x=>x>=-.5&&x<=.5)&&Math.hypot(...moins(v,co.centre))<=co.enveloppe(v)+marge;
    });
    let echelle=1;
    if(!tient(1)){let bas=0,haut=1;for(let it=0;it<7;it++){const m=(bas+haut)/2;if(tient(m))bas=m;else haut=m;}echelle=Math.max(.25,bas);}
    for(const q of sommets)for(let t=0;t<3;t++)q[t]=a[t]+(q[t]-a[t])*echelle;
    triangle(l,a,g,b,true);triangle(l,a,b,d,true);
  }
  // Sur un feuillu les limbes d'une pousse se déploient alternativement de chaque côté.
  // Une inclinaison commune par pousse donne des plages de lumière dans la couronne.
  function garnirFeuillu(br,nb,r,feuilles,qualite,facteur=1) {
    const debut=feuilles.length, tangent=unite(moins(br.b,br.a));
    br.feuillu=true;
    const az=Math.atan2(tangent[2],tangent[0]), roulis=(r()-.5)*1.3, pente=(r()-.5)*.8;
    const taille=(qualite==='high'?.0299:qualite==='medium'?.035:.073)*facteur;
    for(let j=0;j<nb;j++) {
      const t=.04+.93*(j+.15+.65*r())/nb, a=point(br,t);
      const cote=j%2?1:-1, angle=az+cote*(.72+.65*r())+(t-.5)*roulis;
      const axe=unite([Math.cos(angle),pente+cote*roulis+.46*t-.42+.46*(r()-.5),Math.sin(angle)]);
      const rotation=az+roulis+cote*.8+(r()-.5)*1.5;
      const normale=unite([Math.cos(rotation),.22+.58*r(),Math.sin(rotation)]);
      const longueur=taille*(.78+.38*r()), largeur=longueur*((qualite==='high'?.475:.455)+.14*r());
      const exposition=Math.hypot(a[0],a[2])*2.4+a[1]*.85;
      feuilles.push({a,axe,normale,longueur,largeur,br,t,rang:j,clair:exposition+.30*r()>.79});
    }
    br.feuilles=[debut,feuilles.length];
  }

  function ramifierFeuillu(fut,budget,variante,qualite,r,ajouter,feuilles) {
    const phase=.65+variante*OR, penche=[Math.cos(phase),0,Math.sin(phase)];
    fut.b=plus([0,.30,0],penche,.045+.012*variante);
    fut.c=plus([0,0,0],penche,-.038);
    fut.r0=.033;fut.r1=.0022;fut.empattement=phase;fut.ecorce=phase;
    const charpentieres=[];
    for(let i=0;i<budget.branches;i++) {
      const niveau=(i+.25)/budget.branches, az=phase+i*OR+(r()-.5)*.62;
      const t=.34+.59*niveau+.033*(r()-.5), a=point(fut,t);
      // Charpentières étalées sur les flancs et plus dressées en haut.
      // Les premières forment des fourches, puis les rameaux reviennent vers la lumière.
      const portee=(.267+.085*Math.sin(niveau*Math.PI))*(.83+.24*r())*(1-.80*niveau**2);
      const haut=.067+.286*niveau+.065*(r()-.5)+.027*Math.cos(az-phase);
      const b=[a[0]+portee*Math.cos(az),haut,a[2]+portee*Math.sin(az)];
      const arc=.17*portee;
      const br=ajouter(a,b,[arc*Math.cos(az+.8),-.20*portee,arc*Math.sin(az+.8)],
        .022*(1-.68*niveau),.0032,1,fut,t);
      charpentieres.push(br);
      for(let k=0;k<budget.secondaires;k++) {
        const u=k===budget.secondaires-1?1:.24+.62*(k+.3+.38*r())/(budget.secondaires-1), base=point(br,u);
        const az2=az+(k%2?1:-1)*(u===1?.36:.75)*(.74+.86*r()), L=(u===1?.077:.105)+.032*r();
        const montee=-.12+1.18*r();
        const secondaire=ajouter(base,plus(base,[Math.cos(az2),montee,Math.sin(az2)],L),
          [0,-.013,0],.006*(1-.40*u),.0011,2,br,u);
        for(let j=0;j<budget.rameaux;j++) {
          const v=.12+.80*(j+.3+.38*r())/budget.rameaux, depart=point(secondaire,v);
          const angle=az2+j*OR+.8*(r()-.5), elevation=1.1*(1-2*(j+.45)/budget.rameaux)+.3*(r()-.5);
          const pousse=ajouter(depart,plus(depart,[Math.cos(angle),elevation,Math.sin(angle)],.068+.039*r()),
            [0,.009,0],.0018,.00025,3,secondaire,v);
          if(pousse.b[1]>.40)pousse.b[1]=.40+.25*(pousse.b[1]-.40);
          pousse.pointeFine=true;
          pousse.bouquetUnique=qualite==='high';
          garnirFeuillu(pousse,budget.feuilles,r,feuilles,qualite);
        }
        garnirFeuillu(secondaire,Math.max(3,budget.feuilles-4),r,feuilles,qualite);
      }
    }
    // Reparamétrer le tronc courbe jusqu'à la dernière fourche conserve
    // exactement les attaches des branches et supprime la flèche nue.
    const fin=charpentieres[charpentieres.length-1].t;
    fut.b=point(fut,fin);
    fut.c=fut.c.map(x=>x*fin*fin);
    for(const br of charpentieres)br.t/=fin;
  }

  // Bouleau : fût mince presque dressé, charpentières courtes et montantes, couronne ovale étroite.
  // Même squelette replié que le feuillu (dernière fourche au sommet du tronc), mêmes limbes
  // ovales plus petits, attaches tirées par la même graine variante.
  function ramifierBouleau(fut,budget,variante,qualite,r,ajouter,feuilles) {
    const phase=2.1+variante*OR, penche=[Math.cos(phase),0,Math.sin(phase)];
    fut.b=plus([0,.32,0],penche,.028+.009*variante);
    fut.c=plus([0,0,0],penche,-.030);
    fut.r0=.026;fut.r1=.002;fut.empattement=phase+.4;fut.ecorce=phase+.4;
    const charpentieres=[];
    for(let i=0;i<budget.branches;i++) {
      const niveau=(i+.25)/budget.branches, az=phase+i*OR+.5+(r()-.5)*.5;
      const t=.28+.62*niveau+.03*(r()-.5), a=point(fut,t);
      // Port étroit : les charpentières s'ouvrent peu et restent hautes, la couronne
      // du bouleau domine le fût au lieu de l'envelopper.
      const portee=(.185+.058*Math.sin(niveau*Math.PI))*(.85+.22*r())*(1-.72*niveau**2);
      const haut=.10+.295*niveau+.05*(r()-.5)+.02*Math.cos(az-phase);
      const b=[a[0]+portee*Math.cos(az),haut,a[2]+portee*Math.sin(az)];
      const arc=.13*portee;
      const br=ajouter(a,b,[arc*Math.cos(az+.8),-.14*portee,arc*Math.sin(az+.8)],
        .017*(1-.62*niveau),.0026,1,fut,t);
      charpentieres.push(br);
      for(let k=0;k<budget.secondaires;k++) {
        const u=k===budget.secondaires-1?1:.26+.64*(k+.3+.38*r())/(budget.secondaires-1), base=point(br,u);
        const az2=az+(k%2?1:-1)*(u===1?.30:.62)*(.70+.80*r()), L=(u===1?.065:.09)+.026*r();
        const montee=.05+1.25*r();
        const secondaire=ajouter(base,plus(base,[Math.cos(az2),montee,Math.sin(az2)],L),
          [0,-.011,0],.005*(1-.36*u),.0009,2,br,u);
        for(let j=0;j<budget.rameaux;j++) {
          const v=.14+.78*(j+.3+.38*r())/budget.rameaux, depart=point(secondaire,v);
          const angle=az2+j*OR+.7*(r()-.5), elevation=1.25*(1-2*(j+.45)/budget.rameaux)+.28*(r()-.5);
          const pousse=ajouter(depart,plus(depart,[Math.cos(angle),elevation,Math.sin(angle)],.058+.032*r()),
            [0,.008,0],.0015,.0002,3,secondaire,v);
          if(pousse.b[1]>.42)pousse.b[1]=.42+.23*(pousse.b[1]-.42);
          pousse.pointeFine=true;
          pousse.bouquetUnique=qualite==='high';
          garnirFeuillu(pousse,budget.feuilles,r,feuilles,qualite,.80);
        }
        garnirFeuillu(secondaire,Math.max(3,budget.feuilles-5),r,feuilles,qualite,.85);
      }
    }
    const fin=charpentieres[charpentieres.length-1].t;
    fut.b=point(fut,fin);
    fut.c=fut.c.map(x=>x*fin*fin);
    for(const br of charpentieres)br.t/=fin;
  }

  const PLANS=new Map();
  function plan(essence,qualite,variante=0) {
    const cle=essence+'|'+qualite+'|'+variante;
    if(PLANS.has(cle))return PLANS.get(cle);
    const graine={feuillu:0xB01A,pin:0xA11E,conifere:0xC005,bouleau:0xD15E}[essence], r=hasard(graine+variante*9049);
    const budget=BUDGETS[qualite][essence], branches=[],feuilles=[];
    const ajouter=(a,b,c,r0,r1,niveau,parent=null,t=0)=>{
      const br={a,b,c,r0,r1,niveau,parent,t};branches.push(br);return br;
    };
    // Le squelette se déploie dans plusieurs couronnes qui se recouvrent en trois dimensions.
    // Les pousses terminales tournent autour de leur axe, au lieu de faire des rangées de feuilles plates.
    // Chez le pin parasol, la flèche aboutit à la dernière fourche portant des aiguilles.
    const hauteurFut=essence==='conifere'?.45:essence==='pin'?-.02+.22*(budget.branches-.75)/budget.branches:.23;
    const fut=ajouter([0,-.5,0],[0,hauteurFut,0],[0,0,0],essence==='conifere'?.032:.025,.0012,0);
    if(essence==='pin'||essence==='conifere') {
      const phase=.8+variante*OR, penche=essence==='pin'?.052:.012;
      fut.b[0]=penche*Math.cos(phase);fut.b[2]=penche*Math.sin(phase);
      fut.c=[-fut.b[2]*.55,0,fut.b[0]*.55];
      fut.empattement=phase;fut.ecorce=phase;
    }
    function garnir(br,az,nb) {
      br.aiguillesLarges=qualite==='low';
      const debut=feuilles.length, tangent=unite(moins(br.b,br.a));
      const u=unite(croix(tangent,Math.abs(tangent[1])<.9?[0,1,0]:[1,0,0])),v=croix(tangent,u);
      for(let j=0;j<nb;j++) {
        const t=.08+.90*(j+.25)/nb, a=point(br,t), angle=az+j*OR+r()*.4;
        const radial=plus(u.map(x=>x*Math.cos(angle)),v,Math.sin(angle));
        const axe=unite(plus(radial,tangent,.20+r()*.45));
        // Roulis varié : la canopée garde de la surface vue depuis le siège, sans uniformiser l'éclairage.
        const normale=unite([r()-.5,r()-.5,r()-.5]);
        const facteur=qualite==='high'?1:qualite==='medium'?1.45:2.55;
        const longueur=(essence==='conifere'?.029:essence==='pin'?.029:.026)*(.8+.4*r())*facteur;
        feuilles.push({a,axe,normale,longueur,largeur:longueur*(essence==='conifere'?.34:essence==='pin'?.39:.48),
          br,t,rang:j,clair:r()>.64});
      }
      br.feuilles=[debut,feuilles.length];
    }
    if(essence==='feuillu') {
      ramifierFeuillu(fut,budget,variante,qualite,r,ajouter,feuilles);
    } else if(essence===BOULEAU) {
      ramifierBouleau(fut,budget,variante,qualite,r,ajouter,feuilles);
    } else if(essence==='conifere') {
      for(let e=0;e<budget.etages;e++) {
        const niveau=e/Math.max(1,budget.etages-1), y=-.25+.68*niveau;
        for(let i=0;i<budget.branches;i++) {
          const az=e*OR+i*PI2/budget.branches+(r()-.5)*.54;
          const portee=(.30-.278*niveau)*(.80+.31*r());
          const decalage=(.040-.017*niveau)*Math.sin(az*2.7+e*1.3);
          const t=(y+decalage+.5)/(hauteurFut+.5),a=point(fut,t);
          const pente=-.08+.31*Math.sin(az+.6*e)+.48*niveau;
          const b=plus(a,[Math.cos(az),pente,Math.sin(az)],portee);
          const br=ajouter(a,b,[0,-(.13+.05*Math.cos(az))*portee,0],.010*(1-.7*niveau),.0012,1,fut,t);
          for(let k=0;k<budget.rameaux;k++)for(const signe of [-1,1]) {
            const t=.22+.69*(k+.4)/budget.rameaux, racine=point(br,t), az2=az+signe*(.65+r()*.45);
            const long=portee*(.50-.14*t), remontee=-.72+.65*t+.38*Math.sin(az2+e*.72);
            const rameau=ajouter(racine,plus(racine,[Math.cos(az2),remontee,Math.sin(az2)],long),[0,.005,0],.0024,.0003,2,br,t);
            garnir(rameau,az2,budget.feuilles);
          }
          garnir(br,az,Math.max(3,budget.feuilles-2));
        }
      }
    } else {
      for(let i=0;i<budget.branches;i++) {
        const niveau=(i+.25)/budget.branches, az=i*OR+variante*.7+(r()-.5)*.38;
        const y=-.02+.22*niveau;
        const portee=.295*(1-.50*niveau)*(.85+.20*r());
        const t=(y+.5)/(hauteurFut+.5),a=point(fut,t);
        const b=[a[0]+Math.cos(az)*portee,.23+.105*niveau,a[2]+Math.sin(az)*portee];
        const br=ajouter(a,b,[Math.cos(az+.7)*.022,-.045,Math.sin(az+.7)*.022],.017*(1-.45*niveau),.0028,1,fut,t);
        for(let k=0;k<budget.secondaires;k++) {
          const t=k===budget.secondaires-1?1:.38+.55*(k+.4)/budget.secondaires, racine=point(br,t), az2=az+(k%2?-.85:.85)+(r()-.5)*.6;
          const long=.10*(1-.18*niveau), montee=(k%3===0?.72:k%3===1?-.20:.25);
          const secondaire=ajouter(racine,plus(racine,[Math.cos(az2),montee*.45,Math.sin(az2)],long),[0,.009,0],.004,.0008,2,br,t);
          for(let j=0;j<budget.rameaux;j++) {
            const u=j===budget.rameaux-1?1:.27+.70*(j+.4)/budget.rameaux, base=point(secondaire,u), az3=az2+j*OR+.4*r();
            const haut=1-2*(j+.45)/budget.rameaux, horizontal=Math.sqrt(Math.max(0,1-haut*haut));
            const L=.08*(.85+.25*r()), direction=[Math.cos(az3)*horizontal,haut*.4+.12,Math.sin(az3)*horizontal];
            const rameau=ajouter(base,plus(base,direction,L),[0,.007,0],.0017,.00025,3,secondaire,u);
            garnir(rameau,az3,budget.feuilles);
          }
          garnir(secondaire,az2,Math.max(3,budget.feuilles-4));
        }
      }
    }
    const p={branches,feuilles};PLANS.set(cle,p);return p;
  }
  const CACHE=new Map();
  function geometrie(essence,qualite,variante=0) {
    if((!ESSENCES.includes(essence)&&essence!==BOULEAU)||!QUALITES.includes(qualite))throw new Error('arbre ou qualité inconnue');
    variante=((variante|0)%VARIANTES+VARIANTES)%VARIANTES;
    const cle=essence+'|'+qualite+'|'+variante;
    if(CACHE.has(cle))return CACHE.get(cle);
    const p=plan(essence,qualite,variante), resultat={};
    for(const loin of [false,true]) {
      const bois=[],feuillage=[],clair=[];
      for(const br of p.branches) {
        if(loin&&br.niveau>=(essence==='pin'?3:2))continue;
        const F=loin?(essence!=='conifere'&&br.niveau===1?4:3):br.niveau===0?(qualite==='high'?16:qualite==='medium'?12:8):br.niveau>1?3:qualite==='high'?6:4;
        const N=loin?2:essence==='conifere'&&br.niveau>1?1:br.niveau>1?2:essence==='conifere'&&br.niveau===1&&qualite==='high'?3:BUDGETS[qualite].segments.proche;
        tube(bois,br,!loin&&br.niveau===0?N+3:br.pointeFine?1:N,F);
      }
      // Au loin : autant de bouquets que la règle historique (un ou deux par pousse), choisis sur le contour.
      let lointaines=null,facteurLoin=1;
      if(loin){
        let n=0;
        for(const f of p.feuilles){
          const [debut,fin]=f.br.feuilles,g=f.br.bouquetUnique||qualite==='high'&&(essence==='conifere'||essence==='feuillu')?1:2;
          if(g===1?f.rang===Math.floor((fin-debut-1)*.55):f.rang===0||f.rang===Math.floor((fin-debut-1)*.72))n++;
        }
        n=Math.max(1,n);lointaines=new Set(ordreContour(p).slice(0,n));facteurLoin=Math.sqrt(p.feuilles.length/n);
      }
      p.feuilles.forEach((f,i)=>{
        if(loin){
          // Les bouquets bornés au contour se recouvrent davantage : le feuillu garde ici toute sa surface.
          if(lointaines.has(i))bouquet(f.clair?clair:feuillage,f,(f.br.aiguillesLarges?.95:1)*facteurLoin,p);
          return;
        }
        // En Fine, alterner les deux côtés du rameau sur des paires successives.
        // Le budget libéré arrondit et plie le limbe entier de chaque feuille visible.
        if((essence==='feuillu'||essence===BOULEAU) && qualite==='high' && (f.rang+Math.floor(f.rang/2))%2 && (f.rang+f.br.feuilles[0])%7)return;
        const groupement=f.br.bouquetUnique||qualite==='high'&&(essence==='conifere'||essence==='feuillu')?1:2;
        feuille(f.clair?clair:feuillage,f,false,groupement);
      });
      resultat[loin?'loin':'proche']={bois,feuillage,clair,toutes:feuillage.concat(clair)};
    }
    CACHE.set(cle,resultat);return resultat;
  }
  const forme=(e,loin,q,partie='toutes',variante=0)=>geometrie(e,q,variante)[loin?'loin':'proche'][partie];
  function nomForme(e,loin,q,partie='toutes',variante=0) {
    return 'arbre-'+e+'-'+(loin?'loin':'proche')+'-'+q+(variante?'-v'+variante:'')+(partie==='toutes'?'':'-'+partie);
  }
  // Le nom « nu » reste celui du feuillu par défaut ; les parcelles de bouleau demandent
  // leur propre squelette hivernal (à enregistrer par l’hôte).
  const formeNue=(loin,q,variante=0,essence='feuillu')=>forme(essence,loin,q,'bois',variante);
  const nomFormeNue=(loin,q,variante=0,essence='feuillu')=>'arbre-'+essence+'-nu-'+(loin?'loin':'proche')+'-'+q+(variante?'-v'+variante:'');
  // Un seul objet par matière, pas un objet JS / draw call par feuille.
  function modeles(essence,qualite,pose,options={}) {
    const q=qualite==='ultra'?'high':QUALITES.includes(qualite)?qualite:'low',variante=((options.variante|0)%VARIANTES+VARIANTES)%VARIANTES;
    const couleur=options.couleur||[.15,.28,.09],ecorce=options.ecorce||[.27,.19,.12];
    const caduque=essence!=='pin'&&essence!=='conifere';
    const ombre=caduque?[.81,.86,.81]:[1,1,1];
    const lumiere=caduque?[1.17,1.12,.91]:[1.12,1.08,.91];
    const moyen=caduque?[.94,.96,.85]:[1.0432,1.0288,.9676];
    const objets=loin=>(options.nu?['bois']:loin?['bois','toutes']:['bois','feuillage','clair']).map(partie=>({
      ...pose, p:pose.p.slice(),s:pose.s.slice(),r:(pose.r||[0,0,0]).slice(),
      // Le chemin « nu » des modeles du décor garde le squelette historique du feuillu ;
      // les parcelles de bouleau demandent leur propre nom.
      shape:options.nu?nomFormeNue(loin,q,variante):nomForme(essence,loin,q,partie,variante),
      mat:partie==='bois'?(options.matieres?.bois??matiere('ecorce',essence)):(options.matieres?.feuillage??27),color:partie==='bois'?ecorce.slice():couleur.map((v,i)=>v*(partie==='clair'?lumiere:partie==='toutes'?moyen:ombre)[i]),
      boisArbre:partie==='bois',
    }));
    return {proche:objets(false),loin:objets(true)};
  }
  // Un massif reprend les attaches du modèle Fine. Les deux distances gardent
  // les mêmes charpentières et sélectionnent des pousses sur toute la couronne.
  const MASSIFS=new Map();
  function formeMassif(e,loin,variante=0,partie='toutes',qualite='high',impose=0) {
    const cle=e+'|'+loin+'|'+variante+'|'+partie+'|'+qualite+'|'+impose;
    if(MASSIFS.has(cle))return MASSIFS.get(cle);
    const p=plan(e,qualite,variante),tri=[];
    if(partie==='bois') {
      let primaire=0,secondaire=0;
      for(const br of p.branches) {
        if(br.niveau===0)tube(tri,br,loin?1:3,loin?5:7);
        else if(br.niveau===1) {
          const pas=e==='conifere'?(loin?8:2):1;
          if(primaire++%pas===0)tube(tri,br,loin?1:2,3);
        } else if(!loin && br.niveau===2 && e!=='conifere' && secondaire++%3===0) {
          tube(tri,br,1,3);
        }
      }
    } else {
      // Contour d'abord (voir ordreContour) ; la surface moyenne d'un bouquet représente les limbes retirés.
      const nombre=impose||(loin?(e==='conifere'?24:32):(e==='conifere'?186:206));
      const total=loin?1.12:1,representes=p.feuilles.length/nombre;
      for(const i of ordreContour(p).slice(0,nombre)) {
        const f=p.feuilles[i];
        if(partie==='clair'&&!f.clair || partie==='feuillage'&&f.clair)continue;
        bouquet(tri,f,(f.br.feuillu?.92:f.br.aiguillesLarges?.95:1)*Math.sqrt(representes*total),p);
      }
    }
    MASSIFS.set(cle,tri);return tri;
  }
  const TRONC_LOINTAIN='arbre-tronc-loin',TRONC_DETAILLE='arbre-tronc-detaille';
  const TRONCS=new Map();
  function formeTroncLointain(loin=true) {
    if(TRONCS.has(loin))return TRONCS.get(loin);
    const tri=[];
    // Profil conique, toujours à l'intérieur du cylindre de collision d'origine.
    tube(tri,{a:[0,-.5,0],b:[0,.5,0],c:[0,0,0],r0:.5,r1:.06},loin?1:4,loin?6:10);
    TRONCS.set(loin,tri);return tri;
  }
  const COURONNE_ALLEE='arbre-couronne-allee',RAMURE_ALLEE='ramure-allee';
  function organes(e,q) {
    const p=plan(e,q);return {pieds:1,branches:p.branches.length-1,rameaux:p.branches.filter(b=>b.feuilles).length,
      feuilles:p.feuilles.length,pointes:p.branches.length};
  }
  function installer(rendu) {
    if(!rendu||typeof rendu.forme!=='function')return false;
    for(const e of ESSENCES)for(const q of QUALITES)for(let v=0;v<VARIANTES;v++)for(const loin of [false,true]) {
      // N'enregistrer que les parties réellement dessinées : les alias cumulés doubleraient
      // inutilement les buffers de géométrie sur téléphone, même avec un LOD léger.
      for(const partie of (loin?['bois','toutes']:['bois','feuillage','clair']))rendu.forme(nomForme(e,loin,q,partie,v),forme(e,loin,q,partie,v));
    }
    for(const q of QUALITES)for(let v=0;v<VARIANTES;v++)for(const loin of [false,true])rendu.forme(nomFormeNue(loin,q,v),formeNue(loin,q,v));
    rendu.forme(TRONC_LOINTAIN,formeTroncLointain());rendu.forme(TRONC_DETAILLE,formeTroncLointain(false));
    rendu.forme(COURONNE_ALLEE,forme('feuillu',false,'high'));rendu.forme(RAMURE_ALLEE,formeNue(false,'high'));
    return true;
  }
  const profiles={ESSENCES,QUALITES,MATIERES,VARIANTES,BUDGETS,SILHOUETTE,forme,nomForme,formeNue,nomFormeNue,
    modeles,organes,installer,formeMassif,contour,ordreContour,matiere,TRONC_LOINTAIN,TRONC_DETAILLE,formeTroncLointain,COURONNE_ALLEE,RAMURE_ALLEE};
  // Adaptation de l'API historique. Un hôte qui n'utilise qu'un sous-ensemble
  // des formes peut omettre le registre et sélectionner les parties lui-même.
  function install(target={},render) {
    if(!target||typeof target!=='object')throw new TypeError('Hôte botanique attendu');
    target.botanique={...profiles};
    if(render)installer(render);
    return target;
  }

  const version='0.4.0';
  const levels=Object.freeze([0,1,2]),seasons=Object.freeze(['spring','summer','autumn','winter']);
  function species(key,label,family,height,bark,leaf,wood,green,evergreen=true,accent=[.82,.51,.09]){
    return Object.freeze({id:'botany.'+key,key,label,family,height,bark,leaf,wood:Object.freeze(wood),
      green:Object.freeze(green),evergreen,accent:Object.freeze(accent),variants:VARIANTES,levels});
  }
  const index=Object.freeze([
    species('feuillu','Chêne étalé','tree',12,'fissuredBark','botanicalFoliage',[.265,.17,.095],[.149,.264,.063],false),
    species('pin','Pin parasol','tree',11,'plateBark','pineNeedles',[.3,.14,.075],[.095,.185,.075]),
    species('conifere','Épicéa','tree',18,'fissuredBark','pineNeedles',[.235,.133,.085],[.059,.155,.118]),
    species('bouleau','Bouleau blanc','tree',9,'fibrousBark','botanicalFoliage',[.7,.64,.54],[.22,.345,.098],false),
    species('saule','Saule pleureur','grove',9,'fissuredBark','cutLeaves',[.225,.158,.095],[.214,.387,.073],false),
    species('paletuvier','Palétuvier rouge','grove',4.6,'fibrousBark','broadLeaves',[.285,.117,.059],[.104,.219,.066]),
    species('olivier','Olivier noueux','grove',5.3,'oliveBark','cutLeaves',[.301,.21,.128],[.266,.326,.192],true,[.114,.042,.08]),
    species('acacia','Acacia parasol','grove',7.4,'plateBark','cutLeaves',[.194,.12,.086],[.312,.351,.089]),
    species('cypres','Cyprès fastigié','spire',14,'fissuredBark','pineNeedles',[.204,.14,.08],[.046,.137,.061]),
    species('cocotier','Cocotier du littoral','frond',10.7,'palmBark','cutLeaves',[.43,.322,.195],[.144,.282,.069],true,[.49,.33,.079]),
    species('palmier-eventail','Palmier éventail','frond',6.9,'palmBark','cutLeaves',[.354,.246,.142],[.209,.361,.125],true,[.22,.101,.034]),
    species('cycas','Cycas du Japon','frond',1.8,'palmBark','cutLeaves',[.252,.15,.082],[.108,.202,.036]),
    species('fougere','Fougère plumeuse','frond',.81,'fibrousBark','cutLeaves',[.216,.201,.072],[.203,.35,.081]),
    species('fougere-arbre','Fougère arborescente','frond',5.2,'fibrousBark','cutLeaves',[.185,.111,.077],[.127,.305,.045]),
    species('bananier','Bananier','broad',3.3,'fibrousBark','broadLeaves',[.379,.383,.146],[.197,.323,.078],true,[.501,.044,.124]),
    species('strelitzia','Oiseau de paradis','broad',1.4,'fibrousBark','broadLeaves',[.247,.321,.135],[.096,.269,.171],true,[.994,.23,.015]),
    species('agave','Agave bleu','broad',1.25,'fibrousBark','broadLeaves',[.213,.245,.144],[.197,.336,.332]),
    species('aloes','Aloès en fleurs','broad',.73,'fibrousBark','broadLeaves',[.187,.322,.157],[.214,.384,.133],true,[.987,.18,.014]),
    species('bambou','Bosquet de bambous','cane',5.7,'fibrousBark','cutLeaves',[.371,.402,.138],[.218,.327,.055]),
    species('roseau','Massette de marais','cane',1.65,'fibrousBark','cutLeaves',[.303,.339,.072],[.242,.306,.05],true,[.304,.105,.029]),
    species('oyat','Oyat des dunes','cane',.74,'fibrousBark','cutLeaves',[.459,.375,.148],[.397,.394,.156])
  ]);

  function tree(e,v,lod) {
    const part=k=>lod===2 ? formeMassif(e.key,true,v,k,'high') : forme(e.key,lod===1,'high',k,v);
    return {wood:part('bois'),shade:part('feuillage'),light:part('clair')};
  }

  // Les formes non forestières partagent trois primitives : tiges courbes,
  // limbes repliés autour d'une nervure et petits volumes de fruits. Les
  // ramifications utilisent des graines par organe, indépendantes du LOD.
  function garden(e,v,lod) {
    const key=e.key,parts={wood:[],shade:[],light:[],accent:[]};
    const {wood,shade,light,accent}=parts;
    const detail=(a,b,c)=>lod===0?a:lod===1?b:c;
    const seed=Array.from(key).reduce((a,c)=>Math.imul(a^c.charCodeAt(0),16777619),v+173);
    const rng=i=>hasard(seed+Math.imul(i,0x27d4eb2d));
    const r=rng(0),phase=r()*PI2;
    const radial=(a,h=0)=>[Math.cos(a),h,Math.sin(a)];
    const up=[0,1,0],zero=[0,0,0];
    const move=(p,a,r,h)=>[p[0]+r*Math.cos(a),p[1]+h,p[2]+r*Math.sin(a)];
    const path=(a,b,c=zero)=>({a,b,c});
    const step=(p,a,r,h,bend=0)=>path(p,move(p,a,r,h),[0,bend,0]);
    const stem=(q,a,b,material=wood,major=false)=>{
      const br={...q,r0:a,r1:b,niveau:major?0:3,pointeFine:false};
      if(major){br.ecorce=phase;br.empattement=phase;}
      tube(material,br,major?detail(9,5,3):detail(3,2,1),major?detail(13,9,6):detail(6,4,3));
    };
    const taper=t=>Math.max(0,Math.sin(Math.PI*t));
    // Largeur de chaque bord définie le long de l'axe. Un limbe est ouvert
    // recto-verso, sans plaque invisible reliant les frondes voisines.
    function blade(dst,q,angle,width,rows,fold=.26,profile=taper,split=0) {
      const side=radial(angle+Math.PI*.5),axis=unite(moins(q.b,q.a));
      const n=unite(croix(side,axis));
      let prev,edges;
      for(let j=0;j<=rows;j++){
        const t=j/rows,m=point(q,t),w=width*profile(t);
        const ridge=plus(m,n,-fold*w);
        const edge=[plus(ridge,side,w),plus(ridge,side,-w)];
        if(prev)for(let k=0;k<2;k++){
          let l=edges[k],h=edge[k];
          if(split&&j>1&&j<rows&&(j+k)%split===0)h=plus(h,axis,-Math.hypot(...moins(m,prev))*.7);
          if(k){triangle(dst,prev,m,l,true);triangle(dst,l,m,h,true);}
          else {triangle(dst,prev,l,m,true);triangle(dst,l,h,m,true);}
        }
        prev=m;edges=edge;
      }
    }
    function fruit(dst,p,rx,ry) {
      const n=detail(7,4,3),top=plus(p,up,ry),bottom=plus(p,up,-ry);
      for(let j=0;j<n;j++){
        const a=move(p,PI2*j/n,rx,0),b=move(p,PI2*(j+1)/n,rx,0);
        triangle(dst,top,b,a);triangle(dst,bottom,a,b);
      }
    }
    function spray(q,count,span,width,a,rand){
      for(let j=0;j<count;j++){
        const k=(j+.6)/count,az=a+j*OR+rand()*.45;
        const L=span*(.76+.4*rand()),start=point(q,k);
        const tip=step(start,az,L,(rand()-.34)*L,.12*L);
        blade(rand()>.51?shade:light,tip,az,width,detail(4,3,2));
      }
    }

    function grove(){
      const willow=key==='saule',mangrove=key==='paletuvier',olive=key==='olivier',flat=key==='acacia';
      const root=mangrove?[0,.22,0]:zero;
      const trunk=step(root,phase,.042+r()*.08,mangrove?.44:.58);
      trunk.c=radial(phase+2).map(x=>x*(olive?.086:.037));
      stem(trunk,olive?.068:.042,.011,wood,true);
      if(mangrove||olive){
        const roots=mangrove?detail(10,7,5):detail(6,4,3);
        for(let i=0;i<roots;i++){
          const a=phase+i*OR,g=rng(i+923),ankle=point(trunk,i===0?0:.025+g()*.43);
          const base=move(zero,a+g()*.42,(mangrove?.16:.07)+g()*.22,0);
          const bow=radial(a+.37*g(),.42+.38*g()).map(x=>x*(mangrove?.04+.048*g():.022));
          stem(path(base,ankle,bow),mangrove?.008:.015,mangrove?.021:.033);
        }
      }
      const arms=detail(10,9,7);
      for(let i=0;i<arms;i++){
        const g=rng(i+1),a=phase+i*OR+.24*g(),t=i/10;
        const foot=point(trunk,i===0?1:.53+.4*t);
        const radius=(flat?.62:.395)*(.76+g()*.29)*(i===0?.34:1-.49*t);
        const y=(flat?.87:willow?.75:.71)+t*.19+.07*g();
        const q=step(foot,a,radius,y-foot[1],-.042);
        stem(q,.018,.004);
        for(let j=0;j<detail(6,4,2);j++){
          const h=rng(113+i*31+j),b=a+j*OR+.24*h(),anchor=point(q,j===0?1:.59+.37*h());
          const reach=.09+.14*h();
          const tip=step(anchor,b,reach,(flat?.012:willow?-.08:.064)+h()*.092,.034);
          stem(tip,.006,.0017);
          if(willow){
            const tail=step(tip.b,b,.073+h()*.057,-.28-.3*h(),-.04);
            // Les premières feuilles sortent déjà du coude de la branche.
            for(let k=0;k<detail(7,4,2);k++){
              const az=b+k*OR,root=point(tip,(k+.22)/detail(7,4,2));
              blade(k%2?shade:light,step(root,az,.073,-.089,.041),az,detail(.023,.037,.046),detail(3,2,2));
            }
            if(lod<2)stem(tail,.002,.0008);
            for(let k=0;k<detail(12,6,2);k++){
              const az=b+k*OR,leaf=step(point(tail,k/detail(12,6,2)),az,.038,-detail(.11,.18,.32),.005);
              blade(k%4?shade:light,leaf,az,detail(.012,.024,.049),detail(3,2,2));
            }
          }else{
            spray(tip,detail(13,6,3),detail(.079,.111,.154),detail(.026,.05,.083)*(olive?.59:1),b,h);
            if((olive||flat)&&!lod&&h()>.5)fruit(accent,tip.b,.012,.017);
          }
        }
      }
    }

    function spire(){
      stem(path(zero,[.016,.972,0],[-.016,0,.01]),.022,.003,wood,true);
      const n=detail(68,39,22);
      for(let i=0;i<n;i++){
        const g=rng(i+1),a=phase+i*OR,t=i/n;
        const radius=(.044+.061*Math.sin(Math.PI*t))*(1-.5*t)*(.9+.15*g());
        const bud=[0,.094+.83*t,0],q=step(bud,a,radius,.16-.025*t,-.03);
        if(!lod)stem(q,.004,.0015);
        for(let j=0;j<detail(6,3,2);j++){
          const b=a+j*OR,tip=step(point(q,(j+.18)/detail(6,3,2)),b,.043,.115+.03*g());
          blade(g()<.58?shade:light,tip,b,detail(.021,.038,.06),detail(3,3,2),.53);
        }
      }
    }

    function fronds(){
      const fan=key==='palmier-eventail',fern=key==='fougere',cycad=key==='cycas';
      const palm=key==='cocotier'||fan;
      const stemH=fern?0:cycad?.21:.78;
      const trunk=step(zero,phase,key==='cocotier'?.07+.19*r():.024,stemH);
      trunk.c=radial(phase+Math.PI).map(x=>x*(palm?.048:cycad?.004:.018));
      if(!fern){
        stem(trunk,cycad?.112:.029,cycad?.089:.017,wood,true);
        const rings=detail(cycad?11:21,7,0);
        for(let j=1;j<=rings;j++){
          const t=j/(rings+1);
          stem(path(point(trunk,t),point(trunk,t+.009)),cycad?.111:.033-.011*t,cycad?.104:.027-.009*t);
        }
      }
      const n=detail(fan?22:17,14,9);
      for(let i=0;i<n;i++){
        const g=rng(i+1),a=phase+i*OR+.22*g(),t=((i*7)%17)/17;
        const base=move(trunk.b,a,fern?.039:.009,0);
        const L=(fern?.84:cycad?.64:fan?.216:.344)*(.78+.36*g())*(1-.53*t*t);
        const rise=fern?.14+.48*t:cycad?.116+.43*t:fan?-.16+.41*t:-.186+.462*t;
        const q=step(base,a,L,rise,fern?.21:cycad?.13:fan?.038:.103);
        const dst=t>.63||g()>.67?light:shade;
        if(lod<2||fan)stem(q,fern?.006:.005,.00091,dst);
        if(fan){
          const teeth=detail(19,11,5),radius=.143+.047*g();
          const dir=unite(moins(q.b,q.a)),side=radial(a+1.57),normal=unite(croix(side,dir));
          const edge=(t,f)=>{
            const b=(t-.5)*2.34;
            return plus(plus(plus(q.b,dir,radius*f*Math.cos(b)),side,radius*f*Math.sin(b)),normal,-radius*f*f*.28);
          };
          for(let j=0;j<teeth;j++){
            const l=edge(j/teeth,.73),h=edge((j+1)/teeth,.73);
            const peak=plus(edge((j+.5)/teeth,.95+.089*g()),normal,.012);
            triangle(dst,q.b,l,peak,true);triangle(dst,q.b,peak,h,true);
          }
          continue;
        }
        const spread=fern?.21:cycad?.143:.071;
        if(lod===2){blade(dst,q,a,spread,4,.45);continue;}
        const pairs=detail(fern?24:31,10,0);
        for(let j=0;j<pairs;j++)for(const side of [-1,1]){
          const u=.13+.87*(j+.22+.43*g())/pairs;
          const b=a+side*(1.39-.79*u+.17*g()),l=spread*(.59+.47*taper(u))*(1-.56*u**4);
          const pinna=step(point(q,u),b,l,fern?.027:palm?-l*.72:-.024,l*.086);
          const breadth=(fern?.023:cycad?.012:.0067)*(lod?2.54:1)*(1-.4*u);
          blade(dst,pinna,b,breadth,detail(3,2,2),.36);
        }
      }
      if(palm&&lod<2)for(let j=0;j<(fan?7:4);j++){
        const p=move(trunk.b,phase+j*OR,.037,-.023-.034*r());
        fruit(accent,p,fan?.009:.019,fan?.018:.025);
      }
    }
    function broad(){
      const banana=key==='bananier',agave=key==='agave',aloe=key==='aloes',tall=banana||key==='strelitzia';
      const n=banana?detail(13,11,8):detail(29,18,11);
      const base=banana?move(zero,phase,.03,.43):zero;
      if(banana)stem(path(zero,base),.064,.042,wood,true);
      for(let j=0;j<n;j++){
        const g=rng(j+1),t=((j*7)%29)/29,a=(tall&&!banana?phase+(j%2)*Math.PI+(g()-.5)*.8:phase+j*OR+.2*g());
        const length=(banana?.52:tall?.32:.68)*(.67+.32*g())*(1-.68*t);
        const rise=banana?-.21+.76*t:tall?.63+.38*t:.15+.69*t;
        const q=step(base,a,length,rise,tall?.124:(aloe?.13:-.09)*length);
        const dst=t>.65||g()>.67?light:shade;
        const petiole=point(q,banana?.21:tall?.49:0);
        const leaf=path(petiole,q.b,[0,tall?.073:.123*length,0]);
        if(tall)stem(path(base,petiole),banana?.011:.008,.004,dst);
        const w=(banana?.089:tall?.068:agave?.066:.072)*(.76+g()*.33)*(1-.3*t);
        const rows=detail(banana?15:9,6,3),profile=t=>tall?Math.pow(taper(t),.62):(1-t)**.65*(.72+.65*taper(t));
        blade(dst,leaf,a,w,rows,tall?.41:.62,profile,banana?3:0);
        if(!tall&&!lod)for(let k=1;k<rows;k++)for(const sign of [-1,1]){
          const t=k/rows,side=radial(a+1.57),normal=unite(croix(side,unite(moins(leaf.b,leaf.a))));
          const edge=u=>plus(plus(point(leaf,u),side,sign*w*profile(u)),normal,-w*profile(u)*.62);
          const root=edge(t);
          triangle(dst,root,plus(root,side,sign*w*.101),edge(t+.023),true);
        }
      }
      if(banana){
        const q=step(base,phase,.119,-.2,.051);
        stem(q,.013,.007);
        fruit(accent,q.b,.028,.058);
        for(let i=0;i<detail(14,8,2);i++){
          const a=phase+i*OR,p=point(q,.43+.38*i/14);
          stem(step(p,a,.041,.018,-.012),.008,.005,light);
        }
      } else if(!agave){
        const q=step(zero,phase+.8,.16,.928,.068);
        stem(q,.009,.006,shade);
        for(let i=0;i<detail(27,13,6);i++){
          const a=phase+i*OR,p=point(q,.84+.16*i/detail(27,13,6));
          blade(accent,step(p,a,aloe?.048:.116,aloe?-.02:.086,.021),a,.013,detail(4,3,2));
        }
      }
    }

    function cane(){
      const bamboo=key==='bambou',reed=key==='roseau';
      const n=bamboo?detail(8,7,5):reed?detail(22,14,9):detail(45,28,16);
      for(let i=0;i<n;i++){
        const g=rng(i+1),a=phase+i*OR,root=move(zero,a,g()*(bamboo?.17:.31),0);
        const tip=step(root,a,(bamboo?.081:reed?.213:.49)*g(),.44+g()*.51,.027);
        if(!bamboo&&!reed){
          blade(g()<.4?shade:light,tip,a,detail(.012,.018,.036),detail(6,4,2),.36,t=>1-t);
          continue;
        }
        stem(tip,bamboo?.01:.005,bamboo?.005:.003);
        if(bamboo){
          const rings=detail(14,9,0);
          for(let j=1;j<=rings;j++){
            const t=j/(rings+1),rad=.012-.005*t;
            stem(path(point(tip,t),point(tip,t+.006)),rad,rad,shade);
          }
          for(let j=0;j<detail(8,5,3);j++){
            const b=a+j*OR,anchor=point(tip,.45+.54*g());
            const q=step(anchor,b,.09+.113*g(),.04+.04*g(),.017);
            stem(q,.002,.001);
            spray(q,detail(12,6,3),detail(.091,.123,.16),detail(.008,.015,.029),b,g);
          }
        } else {
          for(let j=0;j<detail(6,4,2);j++){
            const b=a+j*OR,anchor=point(tip,.04+.54*g());
            const leaf=step(anchor,b,.09+.14*g(),.21+.07*g(),.074);
            blade(g()<.5?shade:light,leaf,b,detail(.014,.019,.027),detail(5,3,2),.33,t=>1-t*t);
          }
          if(i%3===0)stem(path(point(tip,.84),tip.b),.014,.011,accent);
        }
      }
    }
    if(e.family==='grove')grove();
    else if(e.family==='spire')spire();
    else if(e.family==='frond')fronds();
    else if(e.family==='broad')broad();
    else cane();
    return parts;
  }

  // Les formes sont stockées une fois par espèce, variante et niveau. Les
  // couleurs, les échelles et les rotations des instances restent indépendantes.
  const cache=new Map(),registries=new WeakMap();
  function model(e,v,lod) {
    const key=e.key+'-'+v+'-'+lod;
    if(cache.has(key))return cache.get(key);
    const raw=e.family==='tree'?tree(e,v,lod):garden(e,v,lod);
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const faces of Object.values(raw))for(const t of faces)for(let i=0;i<3;i++)for(let k=0;k<3;k++){
      lo[k]=Math.min(lo[k],t[i][k]);hi[k]=Math.max(hi[k],t[i][k]);
    }
    const span=Math.max(...hi.map((x,k)=>x-lo[k])),center=lo.map((x,k)=>(hi[k]+x)*.5);
    const groups=[];
    for(const [role,faces] of Object.entries(raw)){
      if(!faces.length)continue;
      const name='ferro-botany-'+key+'-'+role;
      // Conserver les sommets communs aux deux faces d'une feuille. Les normales
      // d'origine restent privées, même si un hôte prépare ses propres buffers.
      const vertices=new Map(),normals=new Map();
      const triangles=faces.map(t=>t.map((p,j)=>{
        const bank=j<3?vertices:normals;
        if(!bank.has(p))bank.set(p,j<3?p.map((x,k)=>(x-center[k])/span):p.slice());
        return bank.get(p);
      }));
      groups.push({role,name,triangles});
    }
    const data={lo,hi,span,center,groups};cache.set(key,data);return data;
  }
  function register(render,part) {
    if(!render?.forme)return;
    let names=registries.get(render);
    if(!names){names=new Set();registries.set(render,names);}
    if(!names.has(part.name)){render.forme(part.name,part.triangles);names.add(part.name);}
  }
  function generate(id,{seed=1704,variant,lod=0,height,origin=[0,0,0],yaw=0,season='summer'}={},render=host.FRender){
    const e=index.find(x=>x.id===id);
    if(!e)throw new RangeError('Espèce inconnue');
    if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw new RangeError('Graine hors limites');
    variant??=seed%VARIANTES;
    if(!Number.isInteger(variant)||variant<0||variant>=VARIANTES||!levels.includes(lod)||!seasons.includes(season))
      throw new RangeError('Variante, détail ou saison hors limites');
    if(!Number.isFinite(yaw)||!Array.isArray(origin)||origin.length!==3||!origin.every(Number.isFinite))
      throw new TypeError('Pose botanique invalide');
    const r=hasard(seed^0x120596),sizeFactor=.88+.24*r(),tint=.85+.22*r();
    height??=e.height*sizeFactor;
    if(!Number.isFinite(height)||height<=0)throw new RangeError('Hauteur positive attendue');
    const {lo,hi,center,span,groups}=model(e,variant,lod);
    const scale=height/(hi[1]-lo[1]),extent=span*scale;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const p=[origin[0]+scale*(center[0]*c+center[2]*s),origin[1]+height/2,
      origin[2]+scale*(center[2]*c-center[0]*s)];
    const dx=(hi[0]-lo[0])*scale,dz=(hi[2]-lo[2])*scale;
    const size=[Math.abs(c)*dx+Math.abs(s)*dz,height,Math.abs(s)*dx+Math.abs(c)*dz];
    const bounds={center:p.slice(),size,min:p.map((x,k)=>x-size[k]/2),max:p.map((x,k)=>x+size[k]/2)};
    const bare=season==='winter'&&!e.evergreen;
    const leaves=season==='autumn'&&!e.evergreen ? [.58,.155+.18*r(),.022] :
      season==='spring' ? e.green.map((x,i)=>x*[1.22,1.14,.86][i]) : e.green;
    const meshes=[],shapes=[];let triangles=0;
    for(const group of groups){
      const {role,name}=group,wood=role==='wood';
      if(bare&&!wood)continue;
      register(render,group);
      const mat=render?.materials?.[wood?e.bark:e.leaf]??(wood?matiere('ecorce',e.key):MATIERES.feuillage);
      const rgb=wood?e.wood:role==='accent'?e.accent:leaves;
      const color=rgb.map(x=>Math.min(1,x*tint*(role==='shade'?.83:role==='light'?1.13:1)));
      const o={shape:name,p:p.slice(),s:[extent,extent,extent],mat,r:[0,yaw,0],color,outdoor:true,boisArbre:wood};
      meshes.push(o);shapes.push(group);triangles+=group.triangles.length;
    }
    return {id,version,unit:'m',seed,variant,lod,height,season,origin:origin.slice(),yaw,bounds,triangles,shapes,meshes};
  }
  const api=Object.freeze({version,index,levels,seasons,generate,install});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else host.FerroBotany=api;
})(globalThis);
