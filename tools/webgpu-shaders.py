#!/usr/bin/env python3
"""Offline, reproducible port of the original FERRO GLSL via Naga 30.0.1.
No compiler, imported asset or network request is needed by the playable build.
"""
from pathlib import Path
import re,json,subprocess,hashlib,argparse,os,shutil
ROOT=Path(__file__).resolve().parents[1]
WORK=Path(os.environ.get('FERRO_SHADER_WORK',ROOT/'build/webgpu-shaders'));WORK.mkdir(parents=True,exist_ok=True)
NODE=os.environ.get('NODE') or shutil.which('node') or str(Path.home()/'.local/node/bin/node')
COMPILER=Path(os.environ.get('FERRO_WEBGPU_COMPILER',ROOT/'build/webgpu-compiler-target/release/ferro-webgpu-compiler'))
UNIFORM=re.compile(r'\buniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)\s*(?:\[\s*(\d+)\s*\])?\s*;')
IO=re.compile(r'(?P<layout>layout\s*\([^)]*\)\s*)?(?P<flat>flat\s+)?(?P<way>in|out)\s+(?P<type>\w+)\s+(?P<name>\w+)\s*;')
RT={'uShadowMap','uDepth','uColor','uScene','uBloom','uReflection','uReceiverTiles','uPdrOmbre'}
DEPTH={'uShadowMap','uDepth','uPdrOmbre','uOmbreTuile','uOmbreLoin','uOmbreComparee'}
RT.update(DEPTH)
def source_programs():
 script="""const fs=require('fs'),vm=require('vm');let source=fs.readFileSync('src/ferro/renderer.js','utf8');source=source.replace('globalThis.FRender=', 'globalThis.__ferroShaders={VERT,FRAG,FX_VERT,FX_FRAG,DEPTH_FRAG,POST_VERT,SKY_FRAG,SSR_FRAG,POST_FRAG,PDR_GLSL,photoFragment};globalThis.FRender=');vm.runInThisContext(source);const s=globalThis.__ferroShaders;const result={worldPhoto:{vertex:s.VERT,fragment:s.photoFragment(s.FRAG,true)},world:{vertex:s.VERT,fragment:s.FRAG},depth:{vertex:s.VERT,fragment:s.DEPTH_FRAG},sky:{vertex:s.POST_VERT,fragment:s.SKY_FRAG},fx:{vertex:s.FX_VERT,fragment:s.FX_FRAG},post:{vertex:s.POST_VERT,fragment:s.POST_FRAG},ssr:{vertex:s.POST_VERT,fragment:s.SSR_FRAG}};console.log(JSON.stringify(result));"""
 result=json.loads(subprocess.check_output([NODE,'-e',script],cwd=ROOT,text=True))
 # Natural lighting reuses the exact catalogue, skin, microgeometry and coastal strata.
 # Specialize the two disjoint draw families before translation, not at game build.
 world=result['world']
 def between(a,b):
  source=world['fragment']
  if source.count(a)!=1 or source.count(b)!=1: raise ValueError('outdoor include: '+a+' / '+b)
  return source[source.index(a):source.index(b,source.index(a)+len(a))]
 code=(ROOT/'src/ferro/wgsl/exterior.glsl').read_text()
 blocks={'PREAMBLE':world['fragment'].split('    // Smooth landscape and track pigments')[0],
  'OBJECT_LIBRARY':between('    if(library){','    if(m>19.05&&m<19.15){').split('#endif')[0],
  'SKIN_FIBRES':between('bool isSkin=vMaterial==18.03125','    // FERRO 0.3.53 : sols naturels du terrain'),
  'LANDSCAPE':between('    // FERRO 0.3.53 : sols naturels du terrain','    if(m>2.5&&m<3.5)pbrWeight=1.;')}
 # The exterior pass uses both the base and the fine strata at independent scales.
 # Shift them with a continuous metric warp instead of a second lookup of each.
 blocks['LANDSCAPE']=exact(blocks['LANDSCAPE'],'vec2 wp=vWorld.xz;',"""vec2 wp=vWorld.xz;
      vec2 ripple=vec2(noise(wp*.19),noise(wp*.23+5.73))-.5;
      wp+=ripple*.74+vec2(.24,-.31)*(noise(wp*.72)-.5);""").replace('groundFetch(', 'groundRead(')
 blocks['OBJECT_LIBRARY']=blocks['OBJECT_LIBRARY'].replace('groundFetch(', 'groundRead(')
 for token,block in blocks.items():code=exact(code,'@@'+token+'@@',block)
 for name,ground in [('exterior',False),('landscape',True)]:
  main=code.split('@@OBJECT@@')
  assert len(main)==2
  objects,terrain=main[1].split('@@TERRAIN@@')
  terrain,lighting=terrain.split('@@LIGHT@@')
  result[name]={'vertex':world['vertex'],'fragment':main[0]+(terrain if ground else objects)+lighting}
 sky=result['sky']
 start=sky['fragment'].index('    if(ray.y>-.03){')
 end=sky['fragment'].index('    }',start)+5
 deck=(ROOT/'src/ferro/wgsl/cumulus.glsl').read_text()
 result['cloudscape']={'vertex':exact(sky['vertex'],'vec4(p*2.-1.,0.,1.);','vec4(p*2.-1.,1.,1.);'),
                       'fragment':sky['fragment'][:start]+deck+sky['fragment'][end:]}
 return result

def strip_comments(src):return re.sub(r'/\*.*?\*/|//[^\n]*','',src,flags=re.S)
def call_replace(src,name,fn):
 # Balanced call parser; handles nested constructors, not a greedy regex.
 pattern=re.compile(r'\b'+re.escape(name)+r'\s*\(');at=0
 while (m:=pattern.search(src,at)):
  end=m.end();depth=1;parts=[];start=end
  while depth:
   c=src[end]
   if c=='(':depth+=1
   elif c==')':
    depth-=1
    if not depth:parts.append(src[start:end]);break
   elif c==',' and depth==1:parts.append(src[start:end]);start=end+1
   end+=1
  replacement=fn(parts)
  if replacement is None:at=end+1;continue
  src=src[:m.start()]+replacement+src[end+1:];at=m.start()+len(replacement)
 return src

def array_replace(src,name):
 pattern=re.compile(r'\b'+re.escape(name)+r'\s*\[');at=0
 while (m:=pattern.search(src,at)):
  end=m.end();start=end;depth=1
  while depth:
   if src[end]=='[':depth+=1
   elif src[end]==']':depth-=1
   if depth:end+=1
  replacement='ferro_'+name+'(int('+src[start:end]+'))'
  src=src[:m.start()]+replacement+src[end+1:];at=m.start()+len(replacement)
 return src

# LOT 0.2 of FERRO 0.4: opaque and masked world fragments. The opaque fragment holds no discard at all, so the GPU
# keeps its early depth test and hidden surface removal; the opaque depth pipeline has no fragment stage. The masked
# fragment rejects first, before any material or lighting work: ground cover, opacity fades and the holed sea planes
# (materials 11.5 to 12.1). WGSL discard demotes to a helper invocation, so the derivatives of surviving fragments are
# unchanged. The renderer routes each instance group to the right pipeline.
MASK_VARIANTS={'world','worldPhoto','depth','exterior','landscape'}
# Exactly the inputs used by ferroMaskPrologue. Share the position calculation
# and vertex module with the colour pass, including the invariant position.
COVERAGE_IO=('vWorld','vLocal','vDimensions','vAnchor','vMaterial','vOpacity','vGroundCoverage')

def coverage_entry(code):
 fields=re.search(r'struct VertexOutput \{([^}]*)\}',code)[1].splitlines()
 names=(*COVERAGE_IO,'gl_Position')
 kept=[line for line in fields if any(' '+name+':' in line for name in names)]
 if len(kept)!=len(names):raise ValueError('worldPhoto: unexpected coverage interface')
 params,setup=re.search(r'@vertex\s+fn main\((.*?)\) -> VertexOutput \{(.*?main_1\(\);)',code,re.S).groups()
 body='\n'.join(kept)
 values=', '.join(re.search(r'(\w+):',line)[1] for line in kept)
 return code+'\nstruct CoverageOutput {\n'+body+'\n}\n@vertex\nfn coverage('+params+') -> CoverageOutput {' + setup + '\n    return CoverageOutput('+values+');\n}\n'

def double_leaf_vertex(code):
 # On a homogeneous outdoor card vSurface is vWorld, and vSurfaceNormal
 # equals vNormal. Carry the reverse local + world normals in these two
 # slots. Transform both with the very same per-instance rotation.
 params,body=re.search(r'@vertex\s+fn main\((.*?)\) -> VertexOutput \{([^}]+)\}',code,re.S).groups()
 code='var<private> backLocal: vec3f;\nvar<private> backWorld: vec3f;\n'+code
 assignment=re.search(r'    rotation = [^;]+;',code)[0]
 code=exact(code,assignment,assignment+'\n    if ferro_tree == 27.125f { backWorld = normalize(rotation * (backLocal / max(abs(iScale_1.xyz), vec3f(0.0001f)))); }')
 return (code+'\n@vertex\nfn card('+params+', @location(6) reverseNormal:vec3f) -> VertexOutput {\n    backLocal = reverseNormal;'+
         body.replace(' = vSurface;',' = backLocal;').replace(' = vSurfaceNormal;',' = backWorld;')+'}\n')

def double_leaf_fragment(code):
 # front_facing counts against the 16-input WebGPU limit. The regular entry
 # keeps all its varyings. Cards pass these five values as exact constants.
 main=code[code.rindex('@fragment'):]
 card=exact(main,'fn main(', 'fn card(@builtin(front_facing) front: bool, ')
 for field,value in [('vMaterial','ferro_tree'),('vOutdoor','1f'),('vOverlay','0f'),('vObject','0f'),('vGroundCoverage','1f')]:
  param=re.search(r'@location\(\d+\) (?:@interpolate\(flat\) )?'+field+': f32, ',card)[0]
  card=exact(card,param,'')
  assignment=re.search(r'    '+field+'_1 = [^;]+;',card)[0]
  card=exact(card,assignment,'    '+field+'_1 = '+value+';')
 for field,value in [('vNormal','select(select(vSurfaceNormal, -vNormal, ferro_tree == 27f), vNormal, front)'),
                     ('vFaceNormal','select(select(vSurface, -vFaceNormal, ferro_tree == 27f), vFaceNormal, front)'),('vSurfaceNormal','vNormal_1'),('vSurface','vWorld')]:
  card=exact(card,'    '+field+'_1 = '+field+';', '    '+field+'_1 = '+value+';')
 return code+'\n'+card

SEA_DISCARDS=('if(m>12.04&&m<12.06&&max(abs(vWorld.x),abs(vWorld.z))<=4000.)discard;',
              'if(m<12.1&&max(seaOffset.x,seaOffset.y)<uSeaOrigin.z)discard;')
MASK_PROLOGUE='''
void ferroMaskPrologue(){
  groundCoverDiscard();
  opaqueOpacityDiscard();
  leafCutDiscard();
  if(vMaterial>=11.5&&vMaterial<12.5){
    if(vMaterial>12.04&&vMaterial<12.06&&max(abs(vWorld.x),abs(vWorld.z))<=4000.)discard;
    if(vAnchor.y<0.&&uSeaMotion.w>.5){vec2 seaOffset=abs(vWorld.xz-uSeaOrigin.xy);if(vMaterial<12.1&&max(seaOffset.x,seaOffset.y)<uSeaOrigin.z)discard;}
  }
}
'''
DEPTH_MASK='void main() {groundCoverDiscard();opaqueOpacityDiscard();leafCutDiscard();if(vMaterial>12.1&&vMaterial<12.4)discard;}'
def exact(src,target,replacement=''):
 if src.count(target)!=1:raise ValueError(f'cible attendue une fois, trouvée {src.count(target)} : {target}')
 return src.replace(target,replacement)
def remove_function(src,name):
 m=re.search(r'\bvoid\s+'+re.escape(name)+r'\s*\(\s*\)\s*\{',src)
 if not m:raise ValueError('fonction absente : '+name)
 depth=1;at=m.end()
 while depth:
  depth+={'{':1,'}':-1}.get(src[at],0);at+=1
 return src[:m.start()]+src[at:]
def mask_variants(name,fragment):
 """(opaque, masked) fragment GLSL; opaque is None when the pass needs no fragment stage."""
 if name=='depth':
  exact(fragment,DEPTH_MASK,DEPTH_MASK)
  return None,fragment
 core=exact(exact(exact(fragment,'groundCoverDiscard();'),'opaqueOpacityDiscard();'),'leafCutDiscard();')
 if name not in ('exterior','landscape'):
  for target in SEA_DISCARDS:core=exact(core,target)
 opaque=remove_function(remove_function(remove_function(core,'groundCoverDiscard'),'opaqueOpacityDiscard'),'leafCutDiscard')
 if re.search(r'\bdiscard\b',opaque):raise ValueError(name+' : discard restant dans le fragment opaque')
 main=list(re.finditer(r'\bvoid\s+main\s*\(\s*\)\s*\{',core))
 if len(main)!=1:raise ValueError(name+' : main attendu une fois')
 m=main[0];masked=core[:m.start()]+MASK_PROLOGUE+core[m.start():m.end()]+'\n  ferroMaskPrologue();'+core[m.end():]
 return opaque,masked

# LOT 0.3 of FERRO 0.4 (0.3.39): the WebGPU scene is linear HDR. Scene programs write radiance; the native
# post.wgsl applies exposure, tonemap, display encoding, vignette, hurt, wave and brightness once per displayed
# pixel. Each edit must match exactly once in the comment-free GLSL. WebGL2 keeps the original display pipeline.
WORLD_LINEAR=(('color=color/(color+vec3(.76));',''),('color=pow(max(color,vec3(0.)),vec3(.4545));',''),
 # 0.3.78 : le fond peint garde sa radiance ; sa courbe d'affichage ne vaut qu'en WebGL 2.
 ('color=pow(painted/(painted+vec3(.76)),vec3(.4545));','color=painted;'),
 # The fog-of-war veil darkened display values by .42; .42^2.2 = .148 is the same darkening in linear radiance.
 ('color=mix(color,mix(color,dull,.6)*.42,uVoileForce*(1.-seen));','color=mix(color,mix(color,dull,.6)*.148,uVoileForce*(1.-seen));'),
 ('vec2 screen=gl_FragCoord.xy/uResolution;',''),
 ('float vignette=pow(max(0.,16.*screen.x*screen.y*(1.-screen.x)*(1.-screen.y)),.13);',''),
 ('color*=mix(.59,1.,vignette);',''),('float hurt=uEffects.z*(1.-vignette*.65);',''),
 ('color=mix(color,vec3(.64,.035,.015),clamp(hurt*.68,0.,.6));',''),('float waveRadius=(1.-clamp(uEffects.w,0.,1.))*.8;',''),
 ('float wave=exp(-abs(length((screen-.5)*vec2(uResolution.x/uResolution.y,1.))-waveRadius)*85.)*uEffects.w;',''),
 ('color+=vec3(.03,.27,.23)*wave;',''))
SKY_LINEAR=(('color=color/(color+vec3(.76));color=pow(max(color,vec3(0.)),vec3(.4545));',''),
 ('float vignette=pow(max(0.,16.*vUV.x*vUV.y*(1.-vUV.x)*(1.-vUV.y)),.13);',''),
 ('fragColor=vec4(color*mix(.76,1.,vignette),0.);','fragColor=vec4(color,0.);'))
LINEAR_EDITS={'world':WORLD_LINEAR,'worldPhoto':WORLD_LINEAR,'sky':SKY_LINEAR,'cloudscape':SKY_LINEAR}
def linear_output(name,fragment):
 for target,replacement in LINEAR_EDITS[name]:fragment=exact(fragment,target,replacement)
 if re.search(r'\.4545\b',fragment):raise ValueError(name+' : courbe d’affichage restante')
 return fragment
# Crowd programs are host profiles preserved from earlier generations, not regenerated from this renderer. Their
# shared PDR epilogue (pdrFinir) is ported once to linear output: fog stays, the display curve and the vignette go.
CROWD_LINEAR={'crowd','crowdPoint'}
CROWD_CURVE=re.compile(r'couleur_2 = pow\(max\(\((_e\d+) / \((_e\d+) \+ vec3\(0\.76f\)\)\), vec3\(0f\)\), vec3\(0\.4545f\)\);')
CROWD_VIGNETTE=re.compile(r'return \((_e\d+) \* mix\(_e\d+\.x, 1f, pow\(max\(0f, \(\(\(\(16f \* _e\d+\.x\) \* _e\d+\.y\) \* \(1f - _e\d+\.x\)\) \* \(1f - _e\d+\.y\)\)\), 0\.13f\)\)\);')
def linear_crowd(name,program):
 code=program['fragment']
 if program.get('output')!='linear':
  code,curves=CROWD_CURVE.subn(r'couleur_2 = \1;',code);code,vignettes=CROWD_VIGNETTE.subn(r'return \1;',code)
  if curves!=1 or vignettes!=1:raise ValueError(f'{name} : épilogue PDR attendu une fois ({curves}, {vignettes})')
  path=WORK/(name+'.linear.frag.wgsl');path.write_text(code)
  r=subprocess.run([str(COMPILER),'wgsl',str(path),str(path.with_suffix('.validated.wgsl'))],capture_output=True,text=True)
  if r.returncode:raise RuntimeError(f'{name} linear WGSL\n'+r.stdout+r.stderr)
  program['fragment']=code;program['output']='linear'
 if '0.4545f' in code or CROWD_VIGNETTE.search(code):raise ValueError(name+' : sortie non linéaire')
 return program

# FERRO 0.3.91 (15/12/2026) : groupes de résolution du catalogue de matières. La fonction GLSL groundGrouped() devient
# la constante de pipeline ferro_ground_grouped (override WGSL), fausse par défaut : le pipeline ordinaire ne garde,
# après spécialisation, que la lecture d'un seul tableau d'avant 0.3.91. Les étages qui la déclarent sont listés dans
# groundGrouped ; le moteur ne passe la constante qu'à eux.
GROUND_GROUPED=('fn groundGrouped() -> bool {\n    return false;\n}',
 'override ferro_ground_grouped: bool = false;\n\nfn groundGrouped() -> bool {\n    return ferro_ground_grouped;\n}')
def photo_pixel(src):
 # Zero weight means a constant result. Keep the screen derivatives outside
 # the branches, and keep the original noise and coordinates on every active tap.
 src=exact(src,'    return .5+(noise(uv*frequency)-.5)*detail;',
  '    if(detail<=0.)return .5;\n    return .5+(noise(uv*frequency)-.5)*detail;')
 src=exact(src,'float fleck=mix(noise(rock),.5,smoothstep(.25,1.5,length(fwidth(rock))));',
  'float rockBlur=smoothstep(.25,1.5,length(fwidth(rock)));\n        float fleck=rockBlur>=1.?.5:mix(noise(rock),.5,rockBlur);')
 stone='1.15*smoothstep(.34,.86,noise(vWorld.xz*vec2(71.,67.)))+1.5*smoothstep(.46,.84,noise(vWorld.xz*vec2(233.,219.)))'
 gate='clamp(1.5-max(fwidth(vWorld.x),fwidth(vWorld.z))*45.,0.,1.)'
 src=exact(src,'float stone=mix(1.,'+stone+','+gate+');',
  'float stoneGate='+gate+',stone=1.;\n      if(stoneGate>0.)stone=mix(1.,'+stone+',stoneGate);')
 for field,weight in [('grit','resolved'),('gravel','fine')]:
  src=exact(src,'float '+field+'=noise(vWorld.xz*','float '+field+'='+weight+'<=0.?.5:noise(vWorld.xz*')
 # A single fovea coordinate serves the material, penumbra and far sun.
 src=exact(src,'float photoSoleil(vec3 n,vec3 l){','float photoSoleil(vec3 n,vec3 l,float fovea){')
 src=exact(src,'photoSoleil(geometricNormal,uSunDirection)','photoSoleil(geometricNormal,uSunDirection,fovea)')
 src=exact(src,'float fovea=foveaEccentricity();\n      float v=0.;\n      if(fovea<.48){','float v=0.;\n      if(fovea<.48){')
 src=exact(src,'float foveaLoin=foveaEccentricity();','float foveaLoin=fovea;')
 return src

def compile_pair(name,pair):
 srcs={k:strip_comments(pair[k]) for k in ('vertex','fragment')}
 if name in LINEAR_EDITS:srcs['fragment']=linear_output(name,srcs['fragment'])
 if name in ('crowd','crowdPoint'):
  srcs['fragment']=re.sub(r'mix\(\.(?:59|9|9000),1\.,pow',r'mix(uVignette,1.,pow',srcs['fragment'])+'\nuniform float uVignette;\n'
 # Relative cockpit vertices project in camera space but all material inputs stay in world space.
 # Declare this last to keep existing model/fx/crowd field offsets identical for other hosts.
 if name=='worldPhoto':
  # The only call passes this texture. Specialize the GLSL opaque sampler argument before
  # splitting image and sampler bindings. The generated WebGPU shader uses the same taps.
  f=srcs['fragment'].replace('photoBspline(highp sampler2D carte,','photoBspline(')
  f=f.replace('photoBspline(uOmbreTuile,','photoBspline(').replace('texture(carte,tap)','texture(uOmbreTuile,tap)')
  srcs['fragment']=photo_pixel(f)
 if name in ('world','worldPhoto','fx','exterior','landscape'):
  srcs['vertex']='#define CAMERA_RELATIVE_OVERLAY\n'+srcs['vertex']
 # FERRO 0.3.53 : la bibliothèque de sols n'existe que sous WebGPU ; WebGL2 garde ses appels GL historiques.
 if name in ('world','worldPhoto','exterior','landscape'):
  srcs['fragment']='#define FERRO_GROUND_LIBRARY\n'+srcs['fragment']
  srcs['fragment']+='\nuniform vec3 uDrawOrigin;\n'
 declarations={}
 for src in srcs.values():
  for m in UNIFORM.finditer(src):
   value=(m[1],int(m[3] or 1));assert m[2] not in declarations or declarations[m[2]]==value
   declarations[m[2]]=value
 fields=[];textures=[];slots=0;binding=1
 for uname,(typ,count) in declarations.items():
  if 'sampler' in typ:
   depth=uname in DEPTH;uint=typ.startswith('u');array='Array' in typ
   textures.append(dict(name=uname,binding=binding,samplerBinding=binding+1,dimension='2d-array' if array else '2d',depth=depth,sampleType='depth' if depth else 'uint' if uint else 'unfilterable-float' if uname in {'uCour','uPrec','uLocomotion'} else 'float',samplerType='comparison' if typ.endswith('Shadow') else 'non-filtering' if depth or uint or uname in {'uCour','uPrec','uLocomotion'} else 'filtering',sourceType=typ,renderTarget=uname in RT));binding+=2;continue
  columns=4 if typ=='mat4' else 1
  fields.append(dict(name=uname,type=typ,offset=slots*16,count=count,arrayStride=columns*16,matrixStride=16 if typ=='mat4' else 0));slots+=count*columns
 uniforms={'byteLength':max(16,slots*16),'fields':fields}
 # Both world fragments share the uniforms, textures and varyings declared by the original GLSL.
 if name in MASK_VARIANTS:
  opaque,srcs['fragmentMasked']=mask_variants(name,srcs['fragment'])
  if name=='worldPhoto':
   # Same projection, coverage, cutouts, LOD and water holes as the colour pass.
   # The sun depth shader has different water rules and cannot be reused here.
   srcs['fragmentCoverage']=remove_function(srcs['fragmentMasked'],'main')+'\nvoid main(){ferroMaskPrologue();fragColor=vec4(0.);}\n'
   # Specialise only lighting. Coverage, wind and alpha still use the real material.
   masked=exact(srcs['fragmentMasked'],'void ferroMaskPrologue(){','bool ferroLeafOnly(){return false;}\nvoid ferroMaskPrologue(){')
   # Material is flat per instance. Use the same library entry and recipe as the generic shader.
   before,lighting=masked.split('bool smoothTerrainTint=vColor.w>1.5;')
   srcs['fragmentMasked']=before+'bool smoothTerrainTint=!ferroLeafOnly()&&vColor.w>1.5;\n'+ \
    'float litMaterial=ferroLeafOnly()?27.125:vMaterial;\n'+re.sub(r'\bvMaterial\b','litMaterial',lighting)
   def tree_tint(src):
    src=exact(src,'void main() {','bool ferroTree(){return false;}\nvoid main() {')
    return exact(src,'bool smoothTerrainTint=', 'bool smoothTerrainTint=!ferroTree()&&')
   opaque=tree_tint(opaque)
   srcs['fragmentMasked']=tree_tint(srcs['fragmentMasked'])
  if opaque is None:del srcs['fragment']
  else:srcs['fragment']=opaque
 # Vertex output and fragment input locations must match by semantic name.
 varyings={}
 for stage,src in srcs.items():
  for m in IO.finditer(src):
   if (stage=='vertex' and m['way']=='out') or (stage!='vertex' and m['way']=='in'):
    if m['name'] not in varyings:varyings[m['name']]=len(varyings)
 out={'uniforms':uniforms,'textures':textures,'entryPoint':'main','sourceSha256':hashlib.sha256((pair['vertex']+pair['fragment']).encode()).hexdigest()}
 if name in LINEAR_EDITS or name in ('exterior','landscape'):out['output']='linear'
 if name in MASK_VARIANTS:out['fragment']=None
 for stage,src in srcs.items():
  src=UNIFORM.sub('',src);src=re.sub(r'#version[^\n]*','',src);src=re.sub(r'precision\s+\w+\s+\w+\s*;','',src)
  src=re.sub(r'\bgl_VertexID\b','gl_VertexIndex',src);src=re.sub(r'\bgl_InstanceID\b','int(gl_InstanceIndex)',src)
  def io(m):
   if m['layout']:return m[0]
   if stage=='fragmentCoverage' and m['way']=='in' and m['name'] not in COVERAGE_IO:
    return m['type']+' '+m['name']+';'
   if stage=='vertex' and m['way']=='in':raise ValueError('Vertex input missing location '+m[0])
   loc=0 if stage!='vertex' and m['way']=='out' else varyings[m['name']]
   return f"layout(location={loc}) "+(m['flat'] or '')+m['way']+' '+m['type']+' '+m['name']+';'
  src=IO.sub(io,src)
  definitions=[f'layout(set=0,binding=0,std140) uniform FerroUniforms {{ vec4 data[{max(1,slots)}]; }} ferroUniforms;']
  for f in fields:
   uname,typ,count=f['name'],f['type'],f['count'];slot=f['offset']//16
   base=str(slot) if count==1 else f'{slot}+index*{f["arrayStride"]//16}'
   def word(n=0):return f'ferroUniforms.data[{base}'+(f'+{n}' if n else '')+']'
   if typ=='mat4':expr='mat4('+','.join(word(n) for n in range(4))+')'
   else:
    width=1 if typ in ('float','int','uint','bool') else int(typ[-1]);expr=word()+'.'+'xyzw'[:width]
    if typ.startswith('i') or typ=='int':expr='floatBitsToInt('+expr+')'
    elif typ.startswith('u') or typ=='uint':expr='floatBitsToUint('+expr+')'
    elif typ=='bool':expr='('+expr+'!=0.)'
   if count==1:definitions.append(f'#define {uname} ({expr})')
   else:definitions.append(f'{typ} ferro_{uname}(int index){{return {expr};}}');src=array_replace(src,uname)
  for tex in textures:
   uname=tex['name'];typ=tex['sourceType'];base=typ.replace('sampler','texture').replace('Shadow','')
   definitions.append(f'layout(set=0,binding={tex["binding"]}) uniform {base} {uname}_texture;')
   definitions.append(f'layout(set=0,binding={tex["samplerBinding"]}) uniform sampler {uname}_sampler;')
   constructor=typ.replace('Shadow','')
   definitions.append(f'#define {uname} {constructor}({uname}_texture,{uname}_sampler)')
  texture_map={t['name']:t for t in textures}
  # Generated texture accesses retain GL coordinates except render targets,
  # whose physical first row is top-down in WebGPU.
  def texture_call(args):
   uname=args[0].strip();tex=texture_map.get(uname)
   if not tex:return None
   uv=args[1]
   if tex['samplerType']=='comparison':
    # Naga's GLSL reader has no two-handle sampler2DShadow constructor. Carry the
    # compare reference in the LOD operand until native depth comparison is emitted below.
    return 'textureLod('+uname+',vec2(('+uv+').x,1.-('+uv+').y),('+uv+').z).r'
   uv=f'vec2(({uv}).x,1.-({uv}).y)' if tex['renderTarget'] else uv
   if tex['depth'] or stage=='vertex':return 'textureLod('+uname+','+uv+',0.)'
   return 'texture('+uname+','+uv+(' ,'+','.join(args[2:]) if len(args)>2 else '')+')'
  src=call_replace(src,'texture',texture_call)
  # GLSL's lower-left framebuffer makes positive screen Y point upward; WGSL
  # dpdy uses WebGPU's top-left framebuffer. Restore GL derivative orientation,
  # especially the cotangent PBR frame (otherwise both tangent axes invert).
  src=call_replace(src,'dFdy',lambda args:'(-dFdy('+','.join(args)+'))')
  if stage=='vertex':
   # Wrapper is mandatory: early returns in crowd shaders must also convert Z.
   src=re.sub(r'\bvoid\s+main\s*\(', 'void ferro_main(',src)
   src+='\nvoid main(){ferro_main();gl_Position.z=(gl_Position.z+gl_Position.w)*.5;}\n'
  glsl='#version 450 core\n'+'\n'.join(definitions)+'\n'+src
  suffix={'vertex':'vert','fragment':'frag','fragmentMasked':'masked.frag','fragmentCoverage':'coverage.frag'}[stage]
  path=WORK/(name+'.'+suffix);path.write_text(glsl)
  wgsl=path.with_suffix(path.suffix+'.wgsl')
  result=subprocess.run([str(COMPILER),'vert' if stage=='vertex' else 'frag',str(path),str(wgsl)],capture_output=True,text=True)
  if result.returncode:raise RuntimeError(f'{name} {stage}\n'+result.stdout+result.stderr)
  code=wgsl.read_text()
  if name in ('world','worldPhoto','exterior','landscape') and 'groundGrouped' in code:
   code=exact(code,*GROUND_GROUPED);out.setdefault('groundGrouped',[]).append(stage)
  if name=='worldPhoto' and stage=='fragmentMasked':
   code=exact(code,'fn ferroLeafOnly() -> bool {\n    return false;\n}',
    'override ferro_leaf_only: bool = false;\n\nfn ferroLeafOnly() -> bool {\n    return ferro_leaf_only;\n}')
   out['leafOnly']=True
  # A homogeneous tree batch only fixes the material and surface flags.
  # Keep the original program for lighting, wind, tint, normals and opacity.
  if name=='worldPhoto' and stage in ('vertex','fragment','fragmentMasked'):
   code='override ferro_tree: f32 = 0f;\n'+code
   if stage=='vertex':
    for field,value in [('iPosition','ferro_tree'),('iRotation','2f')]:
     code=exact(code,f'    {field}_1 = {field};',
      f'    {field}_1 = vec4f({field}.xyz, select({field}.w, {value}, ferro_tree > 0f));')
   else:
    code=exact(code,'fn ferroTree() -> bool {\n    return false;\n}', 'fn ferroTree() -> bool {\n    return ferro_tree > 0f;\n}')
    code=exact(code,'    vMaterial_1 = vMaterial;', '    vMaterial_1 = vMaterial;\n    if ferro_tree > 0f { vMaterial_1 = ferro_tree; }')
   out['treeMaterial']=True
  if name=='worldPhoto' and stage=='fragment':
   # The rigid vertex path with iRotation.w == 98 emits these exact flat inputs.
   # Material, positions, interpolated tint and normals must remain per triangle.
   code='override ferro_rigid_smooth: bool = false;\n'+code
   for varying,value in [('vEmission','0f'),('vOutdoor','1f'),('vOverlay','0f'),('vObject','0f'),
                         ('vAnchor','vec3f(0f)'),('vDimensions','vec3f(1f)'),('vColor','vec4f(vColor.rgb,2f)')]:
    code=exact(code,f'    {varying}_1 = {varying};',f'    {varying}_1 = select({varying}, {value}, ferro_rigid_smooth);')
   out['rigidSmooth']=True
  if name=='worldPhoto' and stage in ('fragment','fragmentMasked'):
   for field,value in [('vOutdoor','1f'),('vOverlay','0f'),('vObject','0f')]:
    original=f'select({field}, {value}, ferro_rigid_smooth)' if stage=='fragment' else field
    code=exact(code,f'    {field}_1 = {original};',
     f'    {field}_1 = select({original}, {value}, ferro_tree > 0f);')
   code=double_leaf_fragment(code)
   out['doubleTreeEntryPoint']='card'
  # GLSL has no non-comparison depth sampler type. Retype only declared depth
  # inputs and preserve the original vec4 result consumed by .r expressions.
  for tex in textures:
   if not tex['depth']:continue
   var=tex['name']+'_texture';code=code.replace(f'{var}: texture_2d<f32>',f'{var}: texture_depth_2d')
   compare=tex['samplerType']=='comparison'
   if compare:code=code.replace(tex['name']+'_sampler: sampler;',tex['name']+'_sampler: sampler_comparison;')
   def depth_call(args):
    if args[0].strip()!=var:return None
    if compare:return 'vec4<f32>(textureSampleCompareLevel('+','.join(args)+'),0.0,0.0,1.0)'
    args[-1]='0';return 'vec4<f32>(textureSampleLevel('+','.join(args)+'),0.0,0.0,1.0)'
   code=call_replace(code,'textureSampleLevel',depth_call)
  # The photo cutout prepass and its colour pass must generate identical
  # clip positions even when the Metal compiler fuses different operations.
  if stage=='vertex' and name=='worldPhoto':
   code=exact(code,'@builtin(position) gl_Position:', '@invariant @builtin(position) gl_Position:')
   code=double_leaf_vertex(coverage_entry(code))
   out['doubleLeafEntryPoint']='card'
   out['coverageEntryPoint']='coverage'
  code='diagnostic(off, derivative_uniformity);\n'+code
  wgsl.write_text(code)
  validated=wgsl.with_suffix('.validated.wgsl');r=subprocess.run([str(COMPILER),'wgsl',str(wgsl),str(validated)],capture_output=True,text=True)
  if r.returncode:raise RuntimeError(f'{name} {stage} post-port validation\n'+r.stdout+r.stderr)
  if stage=='fragment' and name in MASK_VARIANTS and re.search(r'\bdiscard\b',code):raise ValueError(name+' : discard dans le WGSL opaque')
  out[stage]=code
 return out

# Native WGSL programs (FERRO 0.4 migration): the .wgsl file is the canonical source. Its uniform block is a struct
# of vec4f / mat4x4f / array<vec4f, N> fields, each annotated `// @uniform <name> <type>` with the logical type the
# JavaScript writer expects. Textures are `// @texture <name> <dimension> <sampleType> <samplerType>` annotations on
# the `<name>_texture` declaration; the sampler follows at the next binding.
NATIVE={'fx':'src/ferro/wgsl/fx.wgsl','post':'src/ferro/wgsl/post.wgsl','taa':'src/ferro/wgsl/taa.wgsl'}
FIELD=re.compile(r'^\s*(\w+)\s*:\s*(mat4x4f|vec4f|array<vec4f,\s*(\d+)>)\s*,\s*//\s*@uniform\s+(\w+)\s+(\w+)')
TEXTURE=re.compile(r'@binding\((\d+)\)\s*var\s+(\w+)_texture\s*:[^;]*;\s*//\s*@texture\s+(\w+)\s+([\w-]+)\s+([\w-]+)\s+([\w-]+)')
def compile_native(name,path):
 code=(ROOT/path).read_text();struct=re.search(r'struct\s+\w+Uniforms\s*\{(.*?)\};',code,re.S)
 if not struct:raise ValueError(name+': uniform struct missing')
 fields=[];offset=0
 for line in struct[1].splitlines():
  if not line.strip():continue
  m=FIELD.match(line)
  if not m:raise ValueError(name+': unannotated uniform field: '+line.strip())
  wgsl,count=m[2],int(m[3] or 1);size=64 if wgsl=='mat4x4f' else 16*count
  fields.append(dict(name=m[4],type=m[5],offset=offset,count=count,arrayStride=64 if wgsl=='mat4x4f' else 16,matrixStride=16 if wgsl=='mat4x4f' else 0));offset+=size
 textures=[]
 for m in TEXTURE.finditer(code):
  b=int(m[1]);textures.append(dict(name=m[2],binding=b,samplerBinding=b+1,dimension=m[3],depth=m[4]=='depth',sampleType=m[4],samplerType=m[5],renderTarget=m[6]=='target'))
 work=WORK/(name+'.native.wgsl');work.write_text(code)
 r=subprocess.run([str(COMPILER),'wgsl-strict',str(work),str(work.with_suffix('.validated.wgsl'))],capture_output=True,text=True)
 if r.returncode:raise RuntimeError(f'{name} native WGSL\n'+r.stdout+r.stderr)
 out={'uniforms':{'byteLength':max(16,offset),'fields':fields},'textures':textures,'entryPoint':'main','vertexEntryPoint':'vs','fragmentEntryPoint':'fs','source':'native','sourcePath':path,'sourceSha256':hashlib.sha256(code.encode()).hexdigest(),'vertex':code,'fragment':code}
 # fx writes linear radiance into the scene; post is the only program that writes display values.
 out['output']='display' if name=='post' else 'linear'
 return out

# LOT 0.4 : programmes compute natifs (cuisson d'amorçage). Aucun bloc d'uniformes : chaque point d'entrée lit ses tailles
# dans ses textures et ses liaisons sont déduites par `layout: 'auto'`. Le manifeste garde la source validée par Naga
# strict, ses points d'entrée et leur groupe de travail.
NATIVE_COMPUTE={'bootBake':'src/ferro/wgsl/boot_bake.wgsl'}
ENTRY=re.compile(r'@compute\s+@workgroup_size\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)\s*fn\s+(\w+)')
# FERRO 0.3.61 : la cuisson d'amorçage lit aussi le catalogue de matières, un fichier WGSL par famille, joints dans
# l'ordre alphabétique après boot_bake.wgsl (WGSL résout les fonctions de module quel que soit leur ordre).
def compute_sources(path):
 extra=sorted(str(f.relative_to(ROOT)) for f in (ROOT/'src/ferro/wgsl/matieres').glob('*.wgsl')) if name_has_catalogue(path) else []
 return [path]+extra
def name_has_catalogue(path):return path.endswith('boot_bake.wgsl')
def compile_compute(name,path):
 paths=compute_sources(path);code=''.join((ROOT/f).read_text() for f in paths);entries=[dict(name=m[4],workgroupSize=[int(m[1]),int(m[2]),int(m[3])]) for m in ENTRY.finditer(code)]
 if not entries:raise ValueError(name+': no @compute entry point')
 if re.search(r'@(vertex|fragment)\b',code):raise ValueError(name+': compute program with a render stage')
 work=WORK/(name+'.compute.wgsl');work.write_text(code)
 r=subprocess.run([str(COMPILER),'wgsl-strict',str(work),str(work.with_suffix('.validated.wgsl'))],capture_output=True,text=True)
 if r.returncode:raise RuntimeError(f'{name} native compute WGSL\n'+r.stdout+r.stderr)
 return {'kind':'compute','source':'native','sourcePath':path,**({'catalogue':paths[1:]} if len(paths)>1 else {}),'sourceSha256':hashlib.sha256(code.encode()).hexdigest(),'entryPoints':entries,'output':'bake','compute':code}

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--only');args=parser.parse_args()
 if not COMPILER.exists():
  cargo=os.environ.get('CARGO') or shutil.which('cargo') or str(Path.home()/'.cargo/bin/cargo')
  subprocess.run([cargo,'build','--release','--locked','--manifest-path',str(ROOT/'tools/webgpu-compiler/Cargo.toml'),'--target-dir',str(COMPILER.parents[1])],check=True)
 programs=source_programs()
 # Crowd profiles are host-injected and do not belong to this renderer source.
 # Preserve their already generated modules, and also preserve every unselected
 # program for --only. Never replace the complete manifest with a partial set.
 target=ROOT/'src/ferro/webgpu-shaders.js'
 previous=target.read_text().split('globalThis.FRenderWebGPUShaders=',1)[1].rsplit(';',1)[0] if target.exists() else '{}'
 output=json.loads(previous).get('programs',{})
 if args.only:
  unknown=set(args.only.split(','))-programs.keys()-NATIVE.keys()-NATIVE_COMPUTE.keys()
  if unknown:raise ValueError('Unknown core shader program(s): '+','.join(sorted(unknown)))
 for name,pair in programs.items():
  if args.only and name not in args.only.split(','):continue
  if name in NATIVE:continue
  output[name]=compile_pair(name,pair);print(name,output[name]['uniforms']['byteLength'],sum(len(output[name].get(k) or '') for k in ('vertex','fragment','fragmentMasked')),flush=True)
 for name,path in NATIVE.items():
  if args.only and name not in args.only.split(','):continue
  output[name]=compile_native(name,path);print(name,'native',output[name]['uniforms']['byteLength'],len(output[name]['vertex']),flush=True)
 for name,path in NATIVE_COMPUTE.items():
  if args.only and name not in args.only.split(','):continue
  output[name]=compile_compute(name,path);print(name,'compute',','.join(e['name'] for e in output[name]['entryPoints']),len(output[name]['compute']),flush=True)
 for name in CROWD_LINEAR:
  if name in output:output[name]=linear_crowd(name,output[name])
 data={'generator':'FERRO WGSL natif + GLSL→WGSL / Naga 30.0.1','programs':output}
 target=ROOT/'src/ferro/webgpu-shaders.js';target.write_text('/* Generated offline from the original procedural FERRO shaders. Regenerate: python3 tools/webgpu-shaders.py */\nglobalThis.FRenderWebGPUShaders='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n')
 (WORK/'manifest.json').write_text(json.dumps({k:{a:b for a,b in v.items() if a not in ('vertex','fragment','compute')} for k,v in output.items()},indent=2)+'\n')
if __name__=='__main__':main()
