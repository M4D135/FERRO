    // Two wind-driven decks. Estimate the light path through the upper deck
    // along the projected sunlight; use optical thickness for the silver lining.
    if(ray.y>-.025){
      vec2 uv0=ray.xz/max(.08,ray.y+.155)*2.65+uCloudOffset;
      vec2 edge=mat2(.80,.60,-.60,.80)*uv0;
      float tower=cloud(uv0);
      float billow=cloud(edge*3.3+uv0*.17+3.1);
      float veil=cloud(edge*vec2(1.7,6.3)+uCloudOffset*.45);
      float condensate=tower*.72+billow*.28+.032*(noise(uv0*61.)-.5)+uWeather.y*.34;
      float mass=smoothstep(.57,.74,condensate);
      float fringe=smoothstep(.54,.65,condensate);
      float path=cloud(uv0+uSunDirection.xz*.19);
      float light=clamp(.65+(tower-path)*3.1+(billow-.5)*.81-mass*.19,.07,1.);
      float skyLight=clamp(brightest*1.6,.02,1.);
      vec3 airy=mix(uSkyBottom*.71,vec3(1.59,1.52,1.37)*skyLight,light);
      airy+=sunTint*(.35+pow(sun,8.)*2.7)*(fringe-mass);
      airy=mix(airy,vec3(.113,.136,.178)*skyLight,uWeather.z*.83);
      airy=mix(airy,airy*vec3(1.18,.71,.46),dusk*.68);
      float altitude=smoothstep(-.025,.14,ray.y);
      clouds=(.68*mass+.32*fringe)*altitude;
      color=mix(color,mix(uSkyBottom,vec3(skyLight),.57),.48*smoothstep(.49,.81,veil)*altitude);
      color=mix(color,airy,clouds*.97);
    }
