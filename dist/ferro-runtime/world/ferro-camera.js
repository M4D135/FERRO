/* FERRO World · Caméra à la première ou à la troisième personne.
 * Mètres, secondes et radians. Y vertical, regard vers -Z à lacet nul.
 * Le point suivi, le sol et les obstacles restent entièrement chez l'hôte. */
(function(host){
  'use strict';
  const version='0.4.0';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const rigs=Object.freeze({
    heavy:Object.freeze({distance:3.2,shoulder:.8,height:.55}),
    light:Object.freeze({distance:2.7,shoulder:0,height:.55})
  });
  const VISIBLE=.75,PROBE=.18;
  const open=(_,__,far)=>far;
  function checked(value,name,min=-Infinity){
    if(!Number.isFinite(value)||value<min)throw new RangeError('FerroCamera: '+name);
    return value;
  }

  // Les options définissent le profil principal de cette instance. Le décalage
  // d'épaule est positif à droite. zoom(m) modifie sa distance cible et reset
  // applique la nouvelle distance sans transition (apparition, téléportation).
  function create({distance:target=rigs.heavy.distance,shoulder=rigs.heavy.shoulder,
                   height=rigs.heavy.height,eye=1.62}={}){
    const primary={distance:checked(target,'distance',0),shoulder:checked(shoulder,'shoulder'),height:checked(height,'height')};
    checked(eye,'eye');
    let mode=0,distance=0,range=20,visible=false,recovery=null;
    function set(third){mode=third?1:0;}
    function zoom(metres){primary.distance=checked(metres,'distance',0);}
    function reset(third){set(third);distance=mode?primary.distance:0;range=20;visible=false;recovery=null;}

    // ray(origine, direction unitaire, portée) donne la distance libre en mètres.
    // ground(x,z) renvoie l'altitude du sol. actorRange, de même signature que
    // ray, peut rapprocher le point de convergence. Une valeur non finie signale
    // l'absence de contact. Les tableaux passés aux sondes sont en lecture seule.
    function frame(player,ray=open,dt=0,{profile='heavy',ground,actorRange}={}){
      const rig=profile==='light'?rigs.light:primary,want=mode*rig.distance;
      const elapsed=Number.isFinite(dt)?Math.max(0,dt):0,step=1-Math.exp(-elapsed*12);
      distance+=(want-distance)*step;if(Math.abs(want-distance)<.004)distance=want;
      const yaw=Number(player.yaw)||0,pitch=clamp(Number(player.pitch)||0,-1.2,1.2),cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
      const ox=player.x,oy=(player.y||0)+eye,oz=player.z,fx=sy*cp,fy=sp,fz=-cy*cp,bx=-fx,by=-fy,bz=-fz;
      let safe=distance;
      if(distance>.05){
        const back=[bx,by,bz];
        // Cinq sondes (centre, gauche, droite, bas, haut) autour du pivot.
        for(let i=0;i<5;i++){
          const x=i===1?-.16:i===2?.16:0,y=i===3?-.16:i===4?.16:0;
          const o=[ox+cy*x,oy+y,oz+sy*x],free=ray(o,back,distance+PROBE);
          if(Number.isFinite(free))safe=Math.min(safe,Math.max(0,free-PROBE));
        }
      }
      // Rentrer immédiatement au contact. À la sortie, lisser uniquement le
      // dégagement, sans ralentir la transition normale entre les deux vues.
      if(safe<distance-1e-7||recovery!==null){
        if(recovery===null||safe<=recovery)recovery=safe;
        else recovery+=(safe-recovery)*step;
        if(safe===distance&&safe-recovery<.004)recovery=null;
        else safe=recovery;
      }
      // Hystérésis pour éviter le clignotement du corps le long d'un mur.
      visible=visible?safe>VISIBLE-.1:safe>VISIBLE+.1;
      const pos=[ox+bx*safe,oy+by*safe,oz+bz*safe];let viewYaw=yaw,viewPitch=pitch;
      if(visible){
        // Sonde séparée pour le déplacement latéral et vertical de l'œil.
        const lx=cy*rig.shoulder,ly=rig.height,lz=sy*rig.shoulder,length=Math.hypot(lx,ly,lz);
        if(length>1e-6){
          const unit=[lx/length,ly/length,lz/length],free=ray(pos,unit,length+PROBE);
          const reach=Number.isFinite(free)?clamp(free-PROBE,0,length):length;
          for(let k=0;k<3;k++)pos[k]+=unit[k]*reach;
        }
        const floor=typeof ground==='function'?ground(pos[0],pos[2]):NaN;
        if(Number.isFinite(floor)&&floor<oy&&pos[1]<floor+.3)pos[1]=floor+.3;
        const origin=[ox,oy,oz],forward=[fx,fy,fz];
        let reach=ray(origin,forward,120);if(!Number.isFinite(reach))reach=120;
        const actor=typeof actorRange==='function'?actorRange(origin,forward,reach):Infinity;
        if(Number.isFinite(actor))reach=Math.min(reach,actor);
        // Suivre le même point à l'écran malgré le décalage de l'œil. Amortir
        // les variations de profondeur au passage d'une arête devant l'objectif.
        range+=(clamp(reach,5,120)-range)*(1-Math.exp(-elapsed*14));
        const dx=ox+fx*range-pos[0],dy=oy+fy*range-pos[1],dz=oz+fz*range-pos[2];
        viewYaw=Math.atan2(dx,-dz);viewPitch=Math.atan2(dy,Math.hypot(dx,dz));
      }
      return {pos,yaw:viewYaw,pitch:viewPitch,thirdPerson:visible,distance,clearance:safe,range};
    }
    return {set,reset,zoom,frame,get third(){return mode===1;},get distance(){return distance;},get thirdPerson(){return visible;}};
  }
  const api=Object.freeze({version,create,rigs});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else host.FerroCamera=api;
})(globalThis);
