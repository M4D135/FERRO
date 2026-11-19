#!/usr/bin/env python3
"""Real FERRO GLSL: upholstery relief, filtering and object-space anchoring.

Surfaceless EGL/Mesa on procedural planes; no browser or hardware FPS claim.
Diagnostic fragments replace only the final lighting output, retaining the
production material and relief calculations. The ordinary views use all GLSL.
"""
import argparse
import ctypes as C
import importlib.util
import json
import math
from pathlib import Path
import statistics

import numpy as np
from PIL import Image, ImageDraw

SPEC = importlib.util.spec_from_file_location('upholstery_base', Path(__file__).with_name('renderer-soil-egl.py'))
BASE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BASE)


class Probe(BASE.Probe):
    def __init__(self, width=512):
        super().__init__(width, width)
        self.points = (C.c_float * 18)(-.5,-.5,0, .5,-.5,0, -.5,.5,0,
                                      -.5,.5,0, .5,-.5,0, .5,.5,0)
        self.gl.glBindBuffer(0x8892, self.buffers[0])
        self.gl.glBufferData(0x8892, C.sizeof(self.points), self.points, 0x88E4)

    def render(self, program, material, *, extent=.12, tint=(.35,.18,.11),
               position=(0,0,0), rotation=0, object_surface=True, timing=False):
        g=self.gl; g.glUseProgram(program)
        loc=lambda name:g.glGetUniformLocation(program,name.encode())
        cs,sn=math.cos(rotation),math.sin(rotation)
        model=np.array([[cs,-sn,0,position[0]],[sn,cs,0,position[1]],
                        [0,0,1,position[2]],[0,0,0,1]],dtype=np.float64)
        projection=np.diag([2/extent,2/extent,-.5,1.])
        matrix=(projection@np.linalg.inv(model)).astype(np.float32).T.copy()
        g.glUniformMatrix4fv(loc('uViewProjection'),1,0,matrix.ctypes.data_as(C.POINTER(C.c_float)))
        for name,value in [('uEye',(position[0],position[1],position[2]+.3)),
                           ('uSunDirection',(.5,.3,.8124)), ('uSunColor',(1.4,1.25,1.08)),
                           ('uAmbient',(.31,.35,.4)), ('uSkyTop',(.15,.3,.55)),
                           ('uSkyBottom',(.7,.76,.82)), ('uFogColor',(.7,.76,.82)),
                           ('uForward',(0,0,-1)), ('uTorchPosition',(0,-1e6,0))]:
            g.glUniform3f(loc(name),*value)
        g.glUniform2f(loc('uEnvironment'),1,0);g.glUniform2f(loc('uResolution'),self.width,self.height)
        g.glUniform4f(loc('uWeather'),0,0,0,0);g.glUniform4f(loc('uShadowSettings'),0,0,0,0)
        g.glUniform1f(loc('uPhoto'),1);g.glUniform1f(loc('uPbrReady'),0)
        for unit,name in enumerate(['uPbrAlbedo','uPbrNormal','uPbrRough','uShadowMap','uVoile']):
            g.glUniform1i(loc(name),unit)
        g.glVertexAttrib4f(1,0,0,1,0);g.glVertexAttrib4f(2,*position,material)
        g.glVertexAttrib4f(3,extent,extent,1,0);g.glVertexAttrib4f(4,0,0,rotation,6 if object_surface else 2)
        g.glVertexAttrib4f(5,*tint,1)
        g.glViewport(0,0,self.width,self.height);g.glDisable(0x0B71);g.glDisable(0x0B44)
        g.glClearColor(0,0,0,1);g.glClear(0x4000)
        if timing:g.glBeginQuery(0x88BF,self.timer.value)
        g.glDrawArrays(4,0,6)
        if timing:
            g.glEndQuery(0x88BF);g.glFinish();ns=C.c_uint64()
            g.glGetQueryObjectui64v(self.timer.value,0x8866,C.byref(ns));return ns.value/1e6
        data=np.empty((self.height,self.width,4),dtype=np.uint8)
        g.glReadPixels(0,0,self.width,self.height,0x1908,0x1401,data.ctypes.data_as(C.c_void_p))
        assert g.glGetError()==0
        return np.flipud(data[:,:,:3]).copy()


def diagnostic(fragment, value):
    anchor='    vec3 color=base*light+specular;'
    assert fragment.count(anchor)==1
    return fragment.replace(anchor, '    fragColor=vec4('+value+',1.);return;\n'+anchor)


def crop(image):
    d=image.shape[0]//12
    return image[d:-d,d:-d].astype(float)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--baseline',type=Path,required=True)
    parser.add_argument('--source',type=Path,default=BASE.ROOT/'src/ferro/renderer.js')
    parser.add_argument('--output',type=Path,required=True)
    parser.add_argument('--width',type=int,default=512)
    args=parser.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    old=BASE.BASE.extract(args.baseline)['shaders'];new=BASE.BASE.extract(args.source)['shaders']
    for name in ['VERT','DEPTH_FRAG','POST_VERT','SKY_FRAG']:
        assert old[name]==new[name],name+' changed'
    probe=Probe(args.width)
    programs=[probe.program(s['VERT'],s['FRAG'],()) for s in [old,new]]
    modes={k:probe.program(new['VERT'],diagnostic(new['FRAG'],v),()) for k,v in {
        'normal':'n*.5+.5','surface':'base','roughness':'vec3(roughness,metalness,cavity)'}.items()}
    metrics={'context':probe.info,'width':args.width,'unchangedLegacyMaterials':[], 'recipes':{}}
    for material in range(28):
        a,b=[probe.render(p,material) for p in programs]
        assert np.array_equal(a,b),f'Legacy material {material} changed'
        metrics['unchangedLegacyMaterials'].append(material)
    rows=[]
    for name,material,legacy,tint in [('leather',28,7,(.10,.07,.045)),('fabric',29,18,(.64,.12,.055))]:
        normal=probe.render(modes['normal'],material)
        far=probe.render(modes['normal'],material,extent=40)
        normal_energy=float(crop(normal)[:,:,:2].std())
        far_energy=float(crop(far)[:,:,:2].std())
        assert normal_energy>1.5,(name,'no visible normal relief',normal_energy)
        assert far_energy<.6,(name,'unfiltered subpixel relief',far_energy)
        rr=crop(probe.render(modes['roughness'],material))/255
        rough=float(rr[:,:,0].mean())
        assert .48<rough<.73 if material==28 else .79<rough<.98
        assert rr[:,:,1].max()==0,(name,'must remain dielectric')
        surface=probe.render(modes['surface'],material,tint=tint)
        transformed=probe.render(modes['surface'],material,tint=tint,position=(13,-8,21),rotation=.63)
        fixed=crop(surface);moved=crop(transformed)
        movement_error=float(np.abs(fixed-moved).mean())
        assert movement_error<.08,(name,'grain moved with world coordinates',movement_error)
        static=probe.render(modes['surface'],material,tint=tint,position=(13,-8,21),rotation=.63,object_surface=False)
        assert np.array_equal(static,transformed),(name,'static-mesh flag changed local grain')
        rgb=crop(surface)/255
        for channel,value in enumerate(tint):
            assert np.abs(rgb[:,:,channel]-value).max()<.12,(name,'tint lost')
        before=probe.render(programs[0],legacy,tint=tint)
        after=probe.render(programs[1],material,tint=tint)
        assert np.any(before!=after),(name,'new recipe has no effect')
        for suffix,image in [('before',before),('after',after),('normal',normal),('normal-filtered',far)]:
            Image.fromarray(image).save(args.output/(name+'-'+suffix+'.png'))
        rows.append((name,before,after))
        # Software timer samples compare equivalent new/old views, not game FPS.
        times=[]
        for program,mid in [(programs[0],legacy),(programs[1],material)]:
            for _ in range(6):probe.render(program,mid,tint=tint,timing=True)
            times.append(statistics.median(probe.render(program,mid,tint=tint,timing=True) for _ in range(15)))
        metrics['recipes'][name]={'material':material,'legacy':legacy,'normalEnergy':normal_energy,
            'filteredNormalEnergy':far_energy,'meanRoughness':rough,'movementMeanError255':movement_error,
            'softwareMedianMsBefore':times[0],'softwareMedianMsAfter':times[1]}
    BASE.montage(rows,args.output/'upholstery-before-after.png')
    (args.output/'metrics.json').write_text(json.dumps(metrics,indent=2)+'\n')
    print(json.dumps(metrics,indent=2))


if __name__=='__main__':main()
