#!/usr/bin/env python3
"""Production opaque colour/depth GLSL on the same procedural plane.

Surfaceless Mesa proves coverage, unchanged surviving colours, default images
and object-space stability. It does not measure gameplay or hardware FPS.
"""
import argparse
import ctypes as C
import hashlib
import importlib.util
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

SPEC = importlib.util.spec_from_file_location('opacity_base', Path(__file__).with_name('renderer-soil-egl.py'))
BASE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BASE)


class Probe(BASE.Probe):
    def __init__(self, width=384):
        super().__init__(width, width)
        g = self.gl
        functions = [
            ('glGenFramebuffers', None, C.c_int, C.POINTER(C.c_uint)),
            ('glBindFramebuffer', None, C.c_uint, C.c_uint),
            ('glGenTextures', None, C.c_int, C.POINTER(C.c_uint)),
            ('glBindTexture', None, C.c_uint, C.c_uint),
            ('glTexImage2D', None, C.c_uint, C.c_int, C.c_int, C.c_int, C.c_int, C.c_int, C.c_uint, C.c_uint, C.c_void_p),
            ('glTexParameteri', None, C.c_uint, C.c_uint, C.c_int),
            ('glFramebufferTexture2D', None, C.c_uint, C.c_uint, C.c_uint, C.c_uint, C.c_int),
            ('glGenRenderbuffers', None, C.c_int, C.POINTER(C.c_uint)),
            ('glBindRenderbuffer', None, C.c_uint, C.c_uint),
            ('glRenderbufferStorage', None, C.c_uint, C.c_uint, C.c_int, C.c_int),
            ('glFramebufferRenderbuffer', None, C.c_uint, C.c_uint, C.c_uint, C.c_uint),
            ('glCheckFramebufferStatus', C.c_uint, C.c_uint),
            ('glClearDepth', None, C.c_double), ('glDepthFunc', None, C.c_uint),
            ('glDepthMask', None, C.c_ubyte)]
        for name, restype, *args in functions:
            self.fn(name, restype, *args)
        self.framebuffer, self.texture, self.depth = C.c_uint(), C.c_uint(), C.c_uint()
        g.glGenFramebuffers(1, C.byref(self.framebuffer)); g.glBindFramebuffer(0x8D40, self.framebuffer.value)
        g.glGenTextures(1, C.byref(self.texture)); g.glBindTexture(0x0DE1, self.texture.value)
        g.glTexImage2D(0x0DE1, 0, 0x8058, width, width, 0, 0x1908, 0x1401, None)
        g.glTexParameteri(0x0DE1, 0x2801, 0x2600); g.glTexParameteri(0x0DE1, 0x2800, 0x2600)
        g.glFramebufferTexture2D(0x8D40, 0x8CE0, 0x0DE1, self.texture.value, 0)
        g.glGenRenderbuffers(1, C.byref(self.depth)); g.glBindRenderbuffer(0x8D41, self.depth.value)
        g.glRenderbufferStorage(0x8D41, 0x81A6, width, width)
        g.glFramebufferRenderbuffer(0x8D40, 0x8D00, 0x8D41, self.depth.value)
        assert g.glCheckFramebufferStatus(0x8D40) == 0x8CD5
        points = (C.c_float * 18)(-.5,-.5,0, .5,-.5,0, -.5,.5,0, -.5,.5,0, .5,-.5,0, .5,.5,0)
        g.glBindBuffer(0x8892, self.buffers[0]); g.glBufferData(0x8892, C.sizeof(points), points, 0x88E4)

    def render(self, program, marker=1, material=7, night=False, position=(0,0,0), rotation=0, time=0):
        g = self.gl; g.glUseProgram(program)
        loc = lambda name: g.glGetUniformLocation(program, name.encode())
        cs, sn = math.cos(rotation), math.sin(rotation)
        model = np.array([[cs,-sn,0,position[0]], [sn,cs,0,position[1]], [0,0,1,position[2]], [0,0,0,1.]])
        matrix = (np.diag([1.,1.,-.5,1.]) @ np.linalg.inv(model)).astype(np.float32).T.copy()
        g.glUniformMatrix4fv(loc('uViewProjection'), 1, 0, matrix.ctypes.data_as(C.POINTER(C.c_float)))
        for name, value in [('uEye',(position[0],position[1],position[2]+4)), ('uSunDirection',(.5,.3,.8124)),
                            ('uSunColor',(0,0,0) if night else (1.4,1.25,1.08)),
                            ('uAmbient',(.015,.025,.055) if night else (.31,.35,.4)),
                            ('uSkyTop',(.015,.025,.055) if night else (.15,.3,.55)),
                            ('uSkyBottom',(.02,.035,.065) if night else (.7,.76,.82)),
                            ('uFogColor',(.02,.035,.065) if night else (.7,.76,.82)),
                            ('uForward',(0,0,-1)), ('uTorchPosition',(0,-1e6,0))]:
            g.glUniform3f(loc(name), *value)
        g.glUniform2f(loc('uEnvironment'),1,0); g.glUniform2f(loc('uResolution'),self.width,self.height)
        g.glUniform2f(loc('uWindTime'),0,time); g.glUniform1f(loc('uTime'),time)
        g.glUniform4f(loc('uWeather'),0,0,0,0); g.glUniform4f(loc('uShadowSettings'),0,0,0,0)
        g.glUniform1f(loc('uPhoto'),1); g.glUniform1f(loc('uPbrReady'),0)
        for unit,name in enumerate(['uPbrAlbedo','uPbrNormal','uPbrRough','uShadowMap','uVoile']):
            g.glUniform1i(loc(name),unit)
        g.glVertexAttrib4f(1,0,0,1,0); g.glVertexAttrib4f(2,*position,material)
        g.glVertexAttrib4f(3,2,2,1,0); g.glVertexAttrib4f(4,0,0,rotation,6)
        g.glVertexAttrib4f(5,.32,.19,.08,marker)
        g.glViewport(0,0,self.width,self.height); g.glEnable(0x0B71); g.glDisable(0x0B44); g.glDisable(0x0BE2)
        g.glDepthFunc(0x0203); g.glDepthMask(1); g.glClearDepth(1)
        g.glClearColor(0,0,0,1); g.glClear(0x4000 | 0x0100); g.glDrawArrays(4,0,6)
        data = np.empty((self.height,self.width,4),dtype=np.uint8)
        depth = np.empty((self.height,self.width),dtype=np.float32)
        g.glReadPixels(0,0,self.width,self.height,0x1908,0x1401,data.ctypes.data_as(C.c_void_p))
        g.glReadPixels(0,0,self.width,self.height,0x1902,0x1406,depth.ctypes.data_as(C.c_void_p))
        assert g.glGetError()==0
        return np.flipud(data[:,:,:3]).copy(), np.flipud(depth<.999).copy()


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--baseline',type=Path,required=True)
    parser.add_argument('--source',type=Path,default=BASE.ROOT/'src/ferro/renderer.js')
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    old=BASE.BASE.extract(args.baseline)['shaders'];new=BASE.BASE.extract(args.source)['shaders']
    probe=Probe();before=probe.program(old['VERT'],old['FRAG'],())
    after=probe.program(new['VERT'],new['FRAG'],());depth=probe.program(new['VERT'],new['DEPTH_FRAG'],())
    result={'context':probe.info,'baselineSha256':hashlib.sha256(args.baseline.read_bytes()).hexdigest(),
            'candidateSha256':hashlib.sha256(args.source.read_bytes()).hexdigest(),'legacyComparisons':0,'cases':[],
            'limits':['Procedural shader plane, not gameplay or hardware performance.']}
    for night in [False,True]:
        for material in range(30):
            for marker in [0,1]:
                a,am=probe.render(before,marker,material,night);b,bm=probe.render(after,marker,material,night)
                assert np.array_equal(a,b) and np.array_equal(am,bm),(night,material,marker,'default changed')
                result['legacyComparisons']+=1
        for tinted in [True,False]:
            opaque,full=probe.render(after,1 if tinted else 0,night=night)
            assert full.all()
            previous=full
            for opacity in [1,.999925,.9,.5,.1,.000075,0]:
                marker=(1 if tinted else 0) if opacity==1 else 2+opacity if tinted else -1-opacity
                pixels,mask=probe.render(after,marker,night=night)
                _,shadow=probe.render(depth,marker,night=night)
                assert np.array_equal(mask,shadow),'colour and shadow coverage diverge'
                assert not np.any(mask & ~previous),'coverage is not monotonic'
                assert np.array_equal(pixels[mask],opaque[mask]),'surviving fragments changed material/light'
                assert abs(float(mask.mean())-opacity)<.025,(opacity,float(mask.mean()))
                _,later=probe.render(after,marker,night=night,time=123)
                _,moved=probe.render(after,marker,night=night,position=(13,-8,21),rotation=.63)
                assert np.array_equal(mask,later),'coverage depends on time'
                assert float(np.mean(mask!=moved))<.001,'coverage moved in object space'
                name=('night' if night else 'day')+('-tint-' if tinted else '-plain-')+str(opacity)
                Image.fromarray(pixels).save(args.output/(name+'.png'))
                result['cases'].append({'name':name,'opacity':opacity,'coverage':float(mask.mean()),
                    'depthMatches':True,'survivingColoursExact':True,'objectAnchorError':float(np.mean(mask!=moved))})
                previous=mask
            restored,_=probe.render(after,1 if tinted else 0,night=night)
            assert np.array_equal(restored,opaque),'opaque return changed'
    (args.output/'metrics.json').write_text(json.dumps(result,indent=2)+'\n')
    names=['day-tint-1','day-tint-0.999925','day-tint-0.5','night-tint-1','night-tint-0.999925','night-tint-0.5']
    canvas=Image.new('RGB',(probe.width*3,(probe.height+26)*2),(22,28,32));draw=ImageDraw.Draw(canvas)
    for i,name in enumerate(names):
        x=(i%3)*probe.width;y=(i//3)*(probe.height+26);draw.text((x+8,y+6),name,fill='white')
        canvas.paste(Image.open(args.output/(name+'.png')),(x,y+26))
    canvas.save(args.output/'continuity.png')
    print(json.dumps({'legacyComparisons':result['legacyComparisons'],'cases':len(result['cases']),'context':probe.info}))


if __name__=='__main__':main()
