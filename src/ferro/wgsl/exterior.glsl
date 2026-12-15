// Exteriors in linear radiance. Shared inputs and physical detail from renderer.js.
// The build specializes the two kinds of geometry before GLSL to WGSL translation.
@@PREAMBLE@@
    vec3 dwx=dFdx(vWorld),dwy=dFdy(vWorld);
    vec3 base=tintRGB;
    float roughness=.8,metalness=0.,cavity=1.,leafTransmission=0.,soilSnow=0.,fovea=0.;
    float recipe=vMaterial>20.5&&vMaterial<29.5?floor(vMaterial+.5)-20.:0.;
    float m=recipe==1.?14.:recipe==2.?3.:recipe==3.?9.:recipe==4.?16.:recipe==5.?8.:recipe==6.?10.:recipe==7.?11.:recipe==8.?7.:recipe==9.?18.:vMaterial;
@@OBJECT@@
    vec3 libLocal=vLocal*vDimensions,dlx=dFdx(libLocal),dly=dFdy(libLocal),dsx=dFdx(vSurface),dsy=dFdy(vSurface);
    vec4 libEntry=vec4(-1.,1.,0.,1.);
    float libNear=0.,macroOcclusion=1.,recipeHeight=0.;
    vec3 libNormal=geometricNormal,macro=vec3(1.);
    bool library=uGroundReady>.5&&libraryEntry(vMaterial,libEntry,libNear);
    if(m<1.5){metalness=.88;roughness=.34;}
    if(m==18.)roughness=.38;
    if(recipe==7.){
      float top=smoothstep(.0,.9,clamp(vLocal.y+.5,0.,1.));
      leafTransmission=.48*(.65+.35*top);
      macroOcclusion=.79+.21*top;
    }
@@OBJECT_LIBRARY@@
    if(library)n=libNormal;
@@SKIN_FIBRES@@
    // Short, tapered strand groups and a softer ambient sheen on organic fibres.
    if(vMaterial==28.){
      float strand=noise(vec2(libLocal.x+libLocal.z*.47,libLocal.y)*vec2(1440.,62.))-.5;
      float w=1.-smoothstep(.00024,.0018,max(length(dlx),length(dly)));
      base*=1.+w*strand*.55;
      roughness=.78+.17*w*strand;
    }
    if(vMaterial==18.03125){
      vec2 p=vec2(abs(libLocal.x),libLocal.y);
      float front=1.-smoothstep(-.058,-.017,libLocal.z);
      float faceW=front*(1.-smoothstep(.00031,.0019,max(length(dlx),length(dly))));
      if(faceW>.0){
        float freckles=smoothstep(.70,.94,derme(libLocal*667.)+.13*(derme(libLocal*123.)-.5));
        float patch=1.-smoothstep(.007,.036,length(p-vec2(.042,.095)));
        float age=sin((p.y+.99*p.x*p.x)*616.+.54*noise(p*150.))*.5+.5;
        float folds=smoothstep(.83,1.,age)*smoothstep(.14,.155,p.y)*(1.-smoothstep(.15,.168,p.y));
        float side=1.-smoothstep(.006,.021,length((p-vec2(.031,.134))*vec2(.71,1.81)));
        base*=1.-faceW*(patch*freckles*.39+.078*folds+.42*side);
      }
    }
@@TERRAIN@@
    bool isSkin=false;
    bool coastal=vMaterial==25.25||vMaterial==25.3125;
@@LANDSCAPE@@
@@LIGHT@@
    float dist=length(uEye-vWorld);
    vec3 view=(uEye-vWorld)/max(.0001,dist);
    float wet=clamp(uWeather.x,0.,1.)*(.22+.78*max(0.,geometricNormal.y));
    base*=1.-wet*.26*(1.-metalness);
    roughness=mix(roughness,max(.14,roughness*.48),wet);
    vec3 f0=mix(vec3(isSkin?.028:.038),base,metalness);
    vec3 sun=normalize(uSunDirection);
    float nl=dot(n,sun),nv=clamp(dot(n,view),0.,1.);
    float lit=shadow(geometricNormal,sun,1);
    float facing=max(-dot(view,sun),0.);
    // The lower hemisphere is lit by warm ground bounce. Keep upward faces cool in shade.
    vec3 irradiance=uAmbient*mix(vec3(.58,.46,.37),vec3(.95,1.,1.04),n.y*.5+.5)*cavity;
    vec3 direct=uSunColor*lit;
    vec3 diffuse=irradiance+direct*max(nl,0.);
    if(isSkin){
      vec3 wrap=clamp((vec3(nl)+vec3(.36,.17,.10))/vec3(1.36,1.17,1.10),0.,1.);
      diffuse=irradiance+direct*(wrap+vec3(.33,.072,.026)*max(-nl,0.)*pow(facing,4.));
    }
    if(leafTransmission>0.)
      diffuse+=direct*vec3(.74,1.,.38)*leafTransmission*max(-nl,0.)*(.55+.45*pow(facing,4.));
    vec3 spec=direct*metalHighlight(n,view,sun,roughness,f0);
    for(int i=0;i<12;i++){
      if(i>=uLightCount)break;
      vec3 delta=uLightPosition[i]-vWorld;
      float d=max(.001,length(delta));
      vec3 l=delta/d;
      float att=1./(1.+d*d);
      if(uLightRange[i]>0.)att*=1.-smoothstep(uLightRange[i]*.35,uLightRange[i],d);
      diffuse+=uLightColor[i]*att*max(dot(l,n),0.);
      spec+=uLightColor[i]*att*metalHighlight(n,view,l,roughness,f0);
    }
    vec3 r=reflect(-view,n);
    vec3 sky=mix(uSkyBottom,uSkyTop,smoothstep(.0,.88,r.y));
    vec3 reflected=mix(uAmbient*.38,sky,smoothstep(-.16,.22,r.y));
    vec3 fresnel=f0+(max(vec3(1.-roughness),f0)-f0)*pow(1.-nv,5.);
    spec+=reflected*fresnel*(1.-roughness*.71)*cavity;
    vec3 color=base*diffuse*(1.-metalness)*mix(.56,1.,cavity)+spec+base*vEmission;
    float fog=1.-exp(-dist*uEnvironment.y);
    color=mix(color,uFogColor+uSunColor*pow(facing,6.)*.11,min(fog,.96));
    float reflection=(1.-fog)*max(metalness*.78,wet*.17)*(1.-roughness);
    opaqueOpacityDiscard();
    fragColor=vec4(color,reflection);
  }
