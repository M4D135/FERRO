#!/usr/bin/env python3
"""Run the production SSR and composition GLSL on surfaceless EGL.

The input is a deterministic analytic scene (road, bodywork, thin wing, wheels),
with an exact depth attachment. Images are shader probes, never game captures
or a hardware frame-rate benchmark. No imported graphical assets are used.
"""
import argparse
import ctypes as C
import importlib.util
import json
import math
from pathlib import Path
import re
import statistics
import time

import numpy as np
from PIL import Image

SPEC = importlib.util.spec_from_file_location('egl_base', Path(__file__).with_name('renderer-local-wind-egl.py'))
BASE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BASE)
ROOT = BASE.ROOT

SCENE = r'''#version 300 es
precision highp float;
in vec2 vUV;out vec4 fragColor;
uniform vec4 uProjection;uniform vec3 uEye;uniform float uPitch;
uniform int uCase,uReference;
float box(vec3 o,vec3 d,vec3 lo,vec3 hi){
  vec3 a=(lo-o)/d,b=(hi-o)/d;vec3 near=min(a,b),far=max(a,b);
  float first=max(near.x,max(near.y,near.z)),last=min(far.x,min(far.y,far.z));
  return last>=max(0.,first)?max(0.,first):1e6;
}
float sphere(vec3 o,vec3 d,vec3 c,float radius){
  vec3 q=o-c;float a=dot(d,d),b=dot(q,d),h=b*b-a*(dot(q,q)-radius*radius);
  if(h<0.)return 1e6;float t=(-b-sqrt(h))/a;return t>0.?t:1e6;
}
float object(vec3 o,vec3 d,out vec3 color){
  float t=1e6;color=vec3(.15,.75,.32);
  if(uCase==0)t=box(o,d,vec3(-1.8,.20,-7.5),vec3(1.8,1.15,-6.8));
  if(uCase==1)t=box(o,d,vec3(-1.8,.55,-7.09),vec3(1.8,.67,-6.91));
  if(uCase==2){
    t=box(o,d,vec3(-1.9,.32,-7.45),vec3(1.9,.68,-6.55));
    float wing=box(o,d,vec3(-2.6,.22,-7.6),vec3(-1.9,.29,-6.4));
    t=min(t,wing);
    for(int x=-1;x<=1;x+=2)for(int z=-1;z<=1;z+=2){
      float wheel=sphere(o,d,vec3(float(x)*1.55,.40,-7.+float(z)*.61),.40);
      if(wheel<t){t=wheel;color=vec3(.10,.12,.14);}
    }
  }
  if(uCase==4)t=box(o,d,vec3(2.2,.15,-7.4),vec3(4.5,1.1,-6.7));
  return t;
}
void main(){
  vec3 camera=vec3((vUV*2.-1.)*uProjection.xy,-1.);
  float cs=cos(uPitch),sn=sin(uPitch);
  vec3 ray=vec3(camera.x,camera.y*cs+camera.z*sn,-camera.y*sn+camera.z*cs);
  float ground=ray.y<0.?-uEye.y/ray.y:1e6;vec3 objectColor;
  float hit=object(uEye,ray,objectColor);
  if(uReference==1){
    fragColor=vec4(0.);if(ground>=hit||ground>150.)return;
    vec3 point=uEye+ray*ground,reflected=reflect(normalize(ray),vec3(0,1,0));
    float t=object(point+vec3(0,.055,0),reflected,objectColor);
    if(t<115.)fragColor=vec4(objectColor,1.);return;
  }
  float distance=min(ground,hit);
  if(distance>150.){fragColor=vec4(.45,.60,.72,0);gl_FragDepth=1.;return;}
  if(hit<ground)fragColor=vec4(objectColor,0.);
  else fragColor=vec4(.37,.42,.46,.65);
  gl_FragDepth=.5+.5*(uProjection.w/distance-uProjection.z);
}'''


def shaders(path):
    text = path.read_text()
    return {name: re.search(r'const '+name+r'\s*=\s*`([\s\S]*?)`;', text)[1]
            for name in ('POST_VERT', 'SSR_FRAG', 'POST_FRAG')}


class Probe(BASE.Context):
    def __init__(self, width, height):
        super().__init__(width, height)
        for name, result, args in [
            ('glGenTextures', None, (C.c_int,C.POINTER(C.c_uint))),
            ('glBindTexture', None, (C.c_uint,C.c_uint)),
            ('glTexImage2D', None, (C.c_uint,C.c_int,C.c_int,C.c_int,C.c_int,C.c_int,C.c_uint,C.c_uint,C.c_void_p)),
            ('glTexParameteri', None, (C.c_uint,C.c_uint,C.c_int)),
            ('glGenFramebuffers', None, (C.c_int,C.POINTER(C.c_uint))),
            ('glBindFramebuffer', None, (C.c_uint,C.c_uint)),
            ('glFramebufferTexture2D', None, (C.c_uint,C.c_uint,C.c_uint,C.c_uint,C.c_int)),
            ('glCheckFramebufferStatus', C.c_uint, (C.c_uint,)),
            ('glActiveTexture', None, (C.c_uint,)),
            ('glUniform3f', None, (C.c_int,C.c_float,C.c_float,C.c_float)),
            ('glUniform4f', None, (C.c_int,C.c_float,C.c_float,C.c_float,C.c_float)),
            ('glViewport', None, (C.c_int,C.c_int,C.c_int,C.c_int)),
            ('glClearColor', None, (C.c_float,C.c_float,C.c_float,C.c_float)),
            ('glClearDepth', None, (C.c_double,)),
            ('glClear', None, (C.c_uint,)),
            ('glReadPixels', None, (C.c_int,C.c_int,C.c_int,C.c_int,C.c_uint,C.c_uint,C.c_void_p)),
            ('glFinish', None, ()),
        ]: self.fn(name,result,*args)
        self.scene=self.target(width,height,depth=True)
        self.reflection=self.target((width+1)//2,(height+1)//2)
        self.composed=self.target(width,height)
        self.reference=self.target(width,height)
        self.black=self.texture(1,1,data=(C.c_ubyte*4)(0,0,0,0))
        self.projection=(math.tan(math.radians(28))*width/height,math.tan(math.radians(28)),
                         (180+.045)/(.045-180),2*180*.045/(.045-180))

    def texture(self,w,h,depth=False,data=None):
        g=self.gl;t=C.c_uint();g.glGenTextures(1,C.byref(t));g.glBindTexture(0x0DE1,t.value)
        g.glTexImage2D(0x0DE1,0,0x81A6 if depth else 0x8058,w,h,0,0x1902 if depth else 0x1908,
                       0x1405 if depth else 0x1401,data)
        for key in (0x2800,0x2801):g.glTexParameteri(0x0DE1,key,0x2600 if depth else 0x2601)
        for key in (0x2802,0x2803):g.glTexParameteri(0x0DE1,key,0x812F)
        return t.value

    def target(self,w,h,depth=False):
        g=self.gl;f=C.c_uint();g.glGenFramebuffers(1,C.byref(f));g.glBindFramebuffer(0x8D40,f.value)
        color=self.texture(w,h);g.glFramebufferTexture2D(0x8D40,0x8CE0,0x0DE1,color,0)
        z=self.texture(w,h,True) if depth else None
        if z:g.glFramebufferTexture2D(0x8D40,0x8D00,0x0DE1,z,0)
        assert g.glCheckFramebufferStatus(0x8D40)==0x8CD5
        return {'frame':f.value,'color':color,'depth':z,'w':w,'h':h}

    def use(self,p,target):
        g=self.gl;g.glBindFramebuffer(0x8D40,target['frame']);g.glViewport(0,0,target['w'],target['h'])
        g.glUseProgram(p);return lambda n:g.glGetUniformLocation(p,n.encode())

    def bind(self,loc,name,unit,texture):
        g=self.gl;g.glActiveTexture(0x84C0+unit);g.glBindTexture(0x0DE1,texture);g.glUniform1i(loc(name),unit)

    def read(self,target):
        g=self.gl;g.glBindFramebuffer(0x8D40,target['frame']);data=np.empty((target['h'],target['w'],4),np.uint8)
        g.glReadPixels(0,0,target['w'],target['h'],0x1908,0x1401,data.ctypes.data_as(C.c_void_p))
        assert g.glGetError()==0
        return data

    def render(self,programs,case,shift=0.,pitch=.12):
        g=self.gl;g.glDisable(0x0B44);g.glDisable(0x0BE2)
        for reference,target in ((0,self.scene),(1,self.reference)):
            loc=self.use(programs['scene'],target);g.glUniform4f(loc('uProjection'),*self.projection)
            g.glUniform3f(loc('uEye'),shift,1.6,0);g.glUniform1f(loc('uPitch'),pitch)
            g.glUniform1i(loc('uCase'),case);g.glUniform1i(loc('uReference'),reference)
            if reference:g.glDisable(0x0B71)
            else:
                g.glEnable(0x0B71);g.glClearDepth(1);g.glClearColor(.45,.60,.72,0);g.glClear(0x4100)
            g.glDrawArrays(4,0,3)
        g.glDisable(0x0B71);loc=self.use(programs['ssr'],self.reflection)
        self.bind(loc,'uColor',0,self.scene['color']);self.bind(loc,'uDepth',1,self.scene['depth'])
        g.glUniform4f(loc('uProjection'),*self.projection);g.glUniform2f(loc('uPixel'),1/self.width,1/self.height)
        g.glDrawArrays(4,0,3)
        loc=self.use(programs['post'],self.composed)
        for name,unit,texture in [('uScene',0,self.scene['color']),('uBloom',1,self.black),('uReflection',3,self.reflection['color'])]:self.bind(loc,name,unit,texture)
        g.glUniform1i(loc('uPass'),2);g.glUniform1i(loc('uReflections'),1)
        g.glUniform2f(loc('uTexel'),1/self.width,1/self.height);g.glDrawArrays(4,0,3)
        return {name:self.read(target) for name,target in [('scene',self.scene),('reflection',self.reflection),('image',self.composed),('expected',self.reference)]}

    def alpha_edge(self,program):
        """A known half-covered colour must blend without introducing black."""
        g=self.gl
        scene=self.texture(1,1,data=(C.c_ubyte*4)(128,128,128,166))
        reflected=self.texture(2,1,data=(C.c_ubyte*8)(0,0,0,0,153,61,31,153))
        target=self.target(8,1);loc=self.use(program,target)
        for name,unit,texture in [('uScene',0,scene),('uBloom',1,self.black),('uReflection',3,reflected)]:self.bind(loc,name,unit,texture)
        g.glUniform1i(loc('uPass'),2);g.glUniform1i(loc('uReflections'),1);g.glUniform2f(loc('uTexel'),0,0)
        g.glDrawArrays(4,0,3);actual=self.read(target)[0,:,:3].astype(float)/255
        weight=np.clip((np.arange(8)+.5)/8*2-.5,0,1)[:,None]
        alpha=weight*153/255;expected=128/255*(1-alpha)+weight*np.array([153,61,31])/255
        return {'maximum_error_8bit':float(np.max(np.abs(actual-expected))*255)}

    def benchmark(self,programs,reference):
        """Alternate the real SSR draws; wall times are software-EGL only."""
        g=self.gl;samples={name:[] for name in programs}
        # The last regular case leaves its depth intact. Use the car for both.
        self.render(reference,2)
        for iteration in range(9):
            names=list(programs) if iteration%2==0 else list(reversed(programs))
            for name in names:
                loc=self.use(programs[name],self.reflection)
                self.bind(loc,'uColor',0,self.scene['color']);self.bind(loc,'uDepth',1,self.scene['depth'])
                g.glUniform4f(loc('uProjection'),*self.projection);g.glUniform2f(loc('uPixel'),1/self.width,1/self.height)
                g.glFinish();start=time.perf_counter()
                for _ in range(3):g.glDrawArrays(4,0,3)
                g.glFinish()
                if iteration>=2:samples[name].append((time.perf_counter()-start)*1000/3)
        return {name:{'median_ms':statistics.median(values),'samples_ms':values} for name,values in samples.items()}


def metrics(images):
    hit=images['reflection'][...,3]>2
    source=images['expected'];rows=((np.arange(hit.shape[0])+.5)*source.shape[0]/hit.shape[0]).astype(int)
    cols=((np.arange(hit.shape[1])+.5)*source.shape[1]/hit.shape[1]).astype(int)
    expected=source[rows[:,None],cols[None,:],3]>0
    inside=int((hit&expected).sum());wanted=int(expected.sum())
    # Number of missed rows strictly inside one expected reflected silhouette.
    interior=expected.copy()
    for y in (-1,0,1):
        for x in (-1,0,1):interior&=np.roll(expected,(y,x),(0,1))
    interior[[0,-1],:]=False;interior[:,[0,-1]]=False
    holes=0;interior_holes=0
    for col in range(hit.shape[1]):
        rows=np.flatnonzero(expected[:,col]);present=rows[hit[rows,col]]
        if len(present)>1:
            holes+=int((expected[present[0]:present[-1]+1,col]&~hit[present[0]:present[-1]+1,col]).sum())
            interior_holes+=int((interior[present[0]:present[-1]+1,col]&~hit[present[0]:present[-1]+1,col]).sum())
    delta=np.abs(images['image'][...,:3].astype(int)-images['scene'][...,:3].astype(int))
    return {'expected_pixels':wanted,'covered_pixels':inside,'coverage':inside/max(1,wanted),
            'internal_holes':holes,'interior_holes_excluding_one_pixel_boundary':interior_holes,
            'hit_pixels':int(hit.sum()),'outside_physical_mask':int((hit&~expected).sum()),
            'composition_changed_pixels':int(np.any(delta,axis=2).sum())}


def main():
    ap=argparse.ArgumentParser();ap.add_argument('--source',type=Path,default=ROOT/'src/ferro/renderer.js')
    ap.add_argument('--output',type=Path,required=True);ap.add_argument('--width',type=int,default=768)
    ap.add_argument('--height',type=int,default=512);ap.add_argument('--images',action='store_true')
    ap.add_argument('--baseline',type=Path);ap.add_argument('--assert-corrected',action='store_true');args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=True);probe=Probe(args.width,args.height);s=shaders(args.source)
    programs={name:probe.program(s['POST_VERT'],frag,()) for name,frag in [('scene',SCENE),('ssr',s['SSR_FRAG']),('post',s['POST_FRAG'])]}
    report={'source':str(args.source),'environment':probe.info,'resolution':[args.width,args.height],'cases':{}}
    for case,name in enumerate(('continuous','thin-wing','car','environment','screen-edge')):
        result=probe.render(programs,case);report['cases'][name]=metrics(result)
        shifted=probe.render(programs,case,.015);report['cases'][name]['shifted']=metrics(shifted)
        if args.images:
            for label,pixels in result.items():Image.fromarray(pixels[::-1]).save(args.output/(name+'-'+label+'.png'))
    report['alpha_edge']=probe.alpha_edge(programs['post'])
    report['empty_angles']={str(pitch):metrics(probe.render(programs,3,pitch=pitch)) for pitch in (0.,.30)}
    if args.baseline:
        old=shaders(args.baseline);old_program=probe.program(old['POST_VERT'],old['SSR_FRAG'],())
        report['software_egl_timing']=probe.benchmark({'baseline':old_program,'candidate':programs['ssr']},programs)
    (args.output/'report.json').write_text(json.dumps(report,indent=2)+'\n')
    if args.assert_corrected:
        for key in ('continuous','thin-wing'):
            for case in (report['cases'][key],report['cases'][key]['shifted']):
                assert case['interior_holes_excluding_one_pixel_boundary']==0,(key,case)
                assert case['coverage']>.6,(key,case)
        for case in (report['cases']['environment'],*report['empty_angles'].values()):
            assert case['hit_pixels']==0 and case['composition_changed_pixels']==0,case
        assert report['alpha_edge']['maximum_error_8bit']<=2,report['alpha_edge']
    print(json.dumps(report,indent=2))


if __name__=='__main__':main()
