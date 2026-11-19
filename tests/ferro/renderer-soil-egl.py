#!/usr/bin/env python3
"""Production soil GLSL on oblique procedural planes, using surfaceless EGL.

These are synthetic shader probes with BITUME biome colours, not game captures.
No textures or imported graphics are supplied. Timing is software EGL only.
"""
import argparse
import ctypes as C
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import re
import statistics
import time

import numpy as np
from PIL import Image, ImageDraw

SPEC = importlib.util.spec_from_file_location('soil_egl_base', Path(__file__).with_name('renderer-local-wind-egl.py'))
BASE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BASE)
ROOT = BASE.ROOT

COAST = {'color': (.34, .40, .17), 'sun': (-.42, .64, .38),
         'sunColor': (1.40, 1.20, .94), 'ambient': (.34, .38, .41),
         'skyTop': (.11, .39, .72), 'skyBottom': (.74, .84, .91),
         'fog': (.70, .79, .86)}


def projection(eye, pitch, width, height):
    f = 1 / math.tan(math.radians(28))
    near, far = .035, 800
    p = np.array([[f*height/width, 0, 0, 0], [0, f, 0, 0],
                  [0, 0, (far+near)/(near-far), 2*far*near/(near-far)], [0, 0, -1, 0]], dtype=np.float32)
    cs, sn = math.cos(pitch), math.sin(pitch)
    rot = np.array([[1, 0, 0], [0, cs, -sn], [0, sn, cs]], dtype=np.float32)
    v = np.eye(4, dtype=np.float32); v[:3, :3] = rot; v[:3, 3] = -rot @ np.array(eye)
    return (p @ v).T.copy()


class Probe(BASE.Context):
    def __init__(self, width=768, height=512):
        os.environ.setdefault('LP_NUM_THREADS','1')
        super().__init__(width, height)
        self.info['softwareThreads']=int(os.environ['LP_NUM_THREADS'])
        for name, args in [
            ('glUniform3f', (C.c_int, C.c_float, C.c_float, C.c_float)),
            ('glUniform4f', (C.c_int, C.c_float, C.c_float, C.c_float, C.c_float)),
            ('glViewport', (C.c_int, C.c_int, C.c_int, C.c_int)),
            ('glClearColor', (C.c_float, C.c_float, C.c_float, C.c_float)),
            ('glClear', (C.c_uint,)),
            ('glReadPixels', (C.c_int,C.c_int,C.c_int,C.c_int,C.c_uint,C.c_uint,C.c_void_p)),
            ('glGenQueries', (C.c_int,C.POINTER(C.c_uint))),
            ('glBeginQuery', (C.c_uint,C.c_uint)),
            ('glEndQuery', (C.c_uint,)),
            ('glGetQueryObjectui64v', (C.c_uint,C.c_uint,C.POINTER(C.c_uint64))),
            ('glFinish', ())]: self.fn(name, None, *args)
        self.timer=C.c_uint();self.gl.glGenQueries(1,C.byref(self.timer))
        self.points = (C.c_float * 18)(-400,0,-400, -400,0,400, 400,0,-400,
                                      400,0,-400, -400,0,400, 400,0,400)
        g = self.gl; g.glBindBuffer(0x8892, self.buffers[0]); g.glBufferData(0x8892, C.sizeof(self.points), self.points, 0x88E4)

    def render(self, program, *, material=25, tint=COAST['color'], height=.8, pitch=.26,
               wet=0, offset=(0,0), sunlight=True, read=True, timing=False):
        g = self.gl; g.glUseProgram(program)
        loc = lambda name: g.glGetUniformLocation(program, name.encode())
        eye = (113.73+offset[0], height, 79.19+offset[1])
        matrix = projection(eye, pitch, self.width, self.height)
        g.glUniformMatrix4fv(loc('uViewProjection'),1,0,matrix.ctypes.data_as(C.POINTER(C.c_float)))
        for name, values in [('uEye',eye), ('uSunDirection',COAST['sun']),
                             ('uSunColor',COAST['sunColor'] if sunlight else (0,0,0)),
                             ('uAmbient',COAST['ambient']), ('uSkyTop',COAST['skyTop']),
                             ('uSkyBottom',COAST['skyBottom']), ('uFogColor',COAST['fog']),
                             ('uForward',(0,-math.sin(pitch),-math.cos(pitch))),
                             ('uTorchPosition',(0,-1e6,0))]: g.glUniform3f(loc(name),*values)
        g.glUniform2f(loc('uEnvironment'),1,.0009);g.glUniform2f(loc('uResolution'),self.width,self.height)
        g.glUniform4f(loc('uWeather'),wet,0,0,0);g.glUniform4f(loc('uShadowSettings'),0,0,0,0)
        g.glUniform1f(loc('uPhoto'),1);g.glUniform1f(loc('uPbrReady'),0)
        for unit,name in enumerate(['uPbrAlbedo','uPbrNormal','uPbrRough','uShadowMap','uVoile']):g.glUniform1i(loc(name),unit)
        g.glVertexAttrib4f(1,0,1,0,0);g.glVertexAttrib4f(2,0,0,0,material)
        g.glVertexAttrib4f(3,1,1,1,0);g.glVertexAttrib4f(4,0,0,0,2);g.glVertexAttrib4f(5,*tint,1)
        g.glViewport(0,0,self.width,self.height);g.glDisable(0x0B71);g.glDisable(0x0B44)
        g.glClearColor(*COAST['skyBottom'],1);g.glClear(0x4000)
        if timing:g.glBeginQuery(0x88BF,self.timer.value)
        g.glDrawArrays(4,0,6)
        if timing:g.glEndQuery(0x88BF)
        if not read:
            g.glFinish()
            if timing:
                ns=C.c_uint64();g.glGetQueryObjectui64v(self.timer.value,0x8866,C.byref(ns));return ns.value/1e6
            return None
        data=np.empty((self.height,self.width,4),dtype=np.uint8)
        g.glReadPixels(0,0,self.width,self.height,0x1908,0x1401,data.ctypes.data_as(C.c_void_p))
        assert g.glGetError()==0
        return np.flipud(data[:,:,:3]).copy()


def normal_fragment(fragment):
    anchor='    vec3 color=base*light+specular;'
    assert fragment.count(anchor)==1
    return fragment.replace(anchor,'    fragColor=vec4(n*.5+.5,1.);return;\n'+anchor)


def montage(rows, path):
    width,height=rows[0][1].shape[1],rows[0][1].shape[0]
    out=Image.new('RGB',(width*2,height*len(rows)+30*len(rows)),(23,29,32));d=ImageDraw.Draw(out)
    for i,(name,before,after) in enumerate(rows):
        top=i*(height+30);d.text((12,top+8),name+' / before',fill=(245,246,240));d.text((width+12,top+8),name+' / after',fill=(245,246,240))
        out.paste(Image.fromarray(before),(0,top+30));out.paste(Image.fromarray(after),(width,top+30))
    out.save(path)


def edge_energy(image):
    # Exclude the horizon, fog and screen-edge vignette; compare resolved grain.
    crop=image[image.shape[0]//2:9*image.shape[0]//10,image.shape[1]//5:4*image.shape[1]//5].astype(float).mean(axis=2)
    return float((np.abs(np.diff(crop,axis=0)).mean()+np.abs(np.diff(crop,axis=1)).mean())*.5)


def ground_crop(image):
    return image[image.shape[0]//2:9*image.shape[0]//10,image.shape[1]//5:4*image.shape[1]//5]


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--baseline',type=Path,required=True)
    parser.add_argument('--source',type=Path,default=ROOT/'src/ferro/renderer.js')
    parser.add_argument('--output',type=Path,required=True);parser.add_argument('--width',type=int,default=768)
    args=parser.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    old=BASE.extract(args.baseline)['shaders'];new=BASE.extract(args.source)['shaders'];probe=Probe(args.width,round(args.width*2/3))
    untouched={}
    for name in ['VERT','DEPTH_FRAG','POST_VERT','SKY_FRAG','SSR_FRAG','POST_FRAG']:
        sources=[re.search(r'const '+name+r'\s*=\s*`([\s\S]*?)`;',p.read_text())[1] for p in [args.baseline,args.source]]
        untouched[name]=sources[0]==sources[1];assert untouched[name],name+' unexpectedly changed'
    programs=[probe.program(s['VERT'],s['FRAG'],()) for s in (old,new)]
    normal=[probe.program(s['VERT'],normal_fragment(s['FRAG']),()) for s in (old,new)]
    cases=[('Port-Sable dry close',{}),('Port-Sable wet close',{'wet':1}),
           ('Port-Sable dry distant',{'height':2.4,'pitch':.13}),
           ('Winter white input',{'tint':(.86,.88,.91)}),
           ('Desert sand',{'tint':(.8,.61,.36)}),('Volcanic ground',{'tint':(.095,.105,.115)})]
    rows=[];metrics={}
    for name,options in cases:
        a,b=[probe.render(p,**options) for p in programs]
        slug=name.lower().replace(' ','-');Image.fromarray(a).save(args.output/(slug+'-before.png'));Image.fromarray(b).save(args.output/(slug+'-after.png'))
        rows.append((name,a,b));metrics[slug]={'meanBefore':a.mean(axis=(0,1)).tolist(),'meanAfter':b.mean(axis=(0,1)).tolist(),
                                             'edgeEnergyBefore':edge_energy(a),'edgeEnergyAfter':edge_energy(b),'changedPixels':int(np.any(a!=b,axis=2).sum())}
    montage(rows[:3],args.output/'coast-before-after.png');montage(rows[3:],args.output/'biomes-before-after.png')
    snow_wet=[probe.render(p,tint=(.86,.88,.91),wet=1) for p in programs]
    montage([('Winter white input with wet weather',*snow_wet)],args.output/'snow-wet-before-after.png')
    snow_mean=ground_crop(snow_wet[1]).mean(axis=(0,1))
    snow_dry=ground_crop(rows[3][2]).mean(axis=(0,1))
    assert float(snow_mean.max()-snow_mean.min())<15,'white host snow must not acquire a green/brown pigment'
    assert float(np.abs(snow_mean-snow_dry).max())<8,'wet weather must not darken host snow as bare soil'
    a,b=[probe.render(p) for p in normal];montage([('Surface normal',a,b)],args.output/'normals-before-after.png')
    host=[]
    for name,options in cases[:2]+cases[3:4]:
        host.append((name+' / host mat8 to mat25',probe.render(programs[0],material=8,**options),probe.render(programs[1],**options)))
    montage(host,args.output/'host-material8-to25.png')
    # Other recipes and legacy material paths must keep their rendered results.
    unchanged={}
    for material in [8,14,21,22,23,24,26,27]:
        for wet in [0,1]:
            a,b=[probe.render(p,material=material,wet=wet) for p in programs]
            key=f'{material}-wet{wet}';unchanged[key]=bool(np.array_equal(a,b));assert unchanged[key],key
    # A high-resolution average is a finite-footprint aliasing reference.
    supersampled=Probe(args.width*2,round(args.width*4/3));p2=supersampled.program(new['VERT'],new['FRAG'],())
    hi=supersampled.render(p2,height=2.4,pitch=.13)
    low=np.array(Image.fromarray(hi).resize((args.width,probe.height),Image.Resampling.BOX))
    # Restore the first EGL context before using its programs and buffers.
    probe.egl.eglMakeCurrent(probe.display,probe.surface,probe.surface,probe.context)
    far=probe.render(programs[1],height=2.4,pitch=.13);delta=np.abs(ground_crop(far).astype(float)-ground_crop(low).astype(float))
    alias={'meanAbsolute8Bit':float(delta.mean()),'p95Absolute8Bit':float(np.quantile(delta,.95))}
    assert alias['meanAbsolute8Bit']<3,'distant subpixel detail must integrate instead of aliasing'
    temporal={}
    for label,options in [('close',{}),('distant',{'height':2.4,'pitch':.13})]:
        frames=[ground_crop(probe.render(programs[1],offset=(i*.002,0),**options)).astype(float) for i in range(9)]
        differences=[np.abs(b-a) for a,b in zip(frames,frames[1:])]
        temporal[label]={'movementPerFrameMetres':.002,'maxMean8Bit':max(float(d.mean()) for d in differences),
                         'maxPixelsAbove20Fraction':max(float(np.any(d>20,axis=2).mean()) for d in differences)}
        assert temporal[label]['maxPixelsAbove20Fraction']<.01,'subpixel camera movement cannot flash unresolved grain'
    samples=[[],[]];draw_samples=[[],[]]
    for _ in range(3):
        for p in programs:probe.render(p,read=False)
    for _ in range(9):
        for i,p in enumerate(programs):
            t=time.perf_counter();draw_samples[i].append(probe.render(p,read=False,timing=True));samples[i].append((time.perf_counter()-t)*1000)
    timings=[statistics.median(s) for s in samples]
    draw_timings=[statistics.median(s) for s in draw_samples]
    report={'passed':True,'environment':probe.info,'size':[probe.width,probe.height],
            'scope':'Production GLSL on synthetic oblique planes, BITUME coast light and input colours; no game/browser/hardware FPS claim.',
            'sha256':{'before':hashlib.sha256(args.baseline.read_bytes()).hexdigest(),'after':hashlib.sha256(args.source.read_bytes()).hexdigest()},
            'cases':metrics,'unchangedOtherMaterials':unchanged,'unchangedOtherShaders':untouched,'distantSupersampleDifference':alias,'cameraMovement':temporal,
            'snowWet':{'meanRGB':snow_mean.tolist(),'maxChangeFromDry8Bit':float(np.abs(snow_mean-snow_dry).max())},
            'softwareFrameMedianMs':{'before':timings[0],'after':timings[1],'ratio':timings[1]/timings[0]},
            'softwareDrawQueryMedianMs':{'before':draw_timings[0],'after':draw_timings[1],'ratio':draw_timings[1]/draw_timings[0]},
            'texturesSupplied':0}
    (args.output/'report.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k not in ['cases','sha256','unchangedOtherMaterials']}))


if __name__=='__main__':main()
