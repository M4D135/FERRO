#!/usr/bin/env python3
"""Exercise opaque coverage using production FERRO GLSL and real EGL depth.

The planes are procedural shader fixtures, not game screenshots. Mesa software
rasterization establishes pixel/depth correctness, never hardware frame rate.
The instance markers come from FRender.shared.pack, not a duplicated encoder.
"""
import argparse
import ctypes as C
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import subprocess

import numpy as np
from PIL import Image, ImageDraw

SPEC = importlib.util.spec_from_file_location('opacity_soil', Path(__file__).with_name('renderer-soil-egl.py'))
SOIL = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SOIL)
BASE = SOIL.BASE
ROOT = BASE.ROOT


def instances(source, meshes):
    script = """const fs=require('fs'),vm=require('vm'),c=vm.createContext({});
vm.runInContext(fs.readFileSync(process.argv[1],'utf8'),c);
console.log(JSON.stringify(JSON.parse(process.argv[2]).map(m=>Array.from(c.FRender.shared.pack([m],null,true).values))));"""
    return json.loads(subprocess.check_output(['node', '-e', script, str(source), json.dumps(meshes)], text=True))


def mesh(opacity=None, *, material=18, color=True, position=(0, 0, .2), rotation=0):
    result = {'shape': 'box', 'p': position, 's': [1.5, 1, 1], 'r': [0, 0, rotation],
              'mat': material, 'surface': 'object', 'outdoor': True}
    if color:
        result['color'] = [.32, .19, .08]
    if opacity is not None:
        result['opacity'] = opacity
    return result


class Probe(SOIL.Probe):
    def __init__(self, width):
        super().__init__(width, width)
        signatures = {
            'glGenTextures': (None, C.c_int, C.POINTER(C.c_uint)),
            'glBindTexture': (None, C.c_uint, C.c_uint),
            'glTexParameteri': (None, C.c_uint, C.c_uint, C.c_int),
            'glTexImage2D': (None, C.c_uint, C.c_int, C.c_int, C.c_int, C.c_int, C.c_int, C.c_uint, C.c_uint, C.c_void_p),
            'glGenFramebuffers': (None, C.c_int, C.POINTER(C.c_uint)),
            'glBindFramebuffer': (None, C.c_uint, C.c_uint),
            'glFramebufferTexture2D': (None, C.c_uint, C.c_uint, C.c_uint, C.c_uint, C.c_int),
            'glCheckFramebufferStatus': (C.c_uint, C.c_uint),
            'glDepthFunc': (None, C.c_uint),
        }
        for name, signature in signatures.items():
            self.fn(name, *signature)
        g = self.gl
        points = (C.c_float * 18)(-.5,-.5,0, .5,-.5,0, -.5,.5,0,
                                 -.5,.5,0, .5,-.5,0, .5,.5,0)
        g.glBindBuffer(0x8892, self.buffers[0]); g.glBufferData(0x8892, C.sizeof(points), points, 0x88E4)
        self.textures = (C.c_uint * 2)(); g.glGenTextures(2, self.textures)
        for index, (internal, format_, type_) in enumerate([(0x8058, 0x1908, 0x1401), (0x81A6, 0x1902, 0x1405)]):
            g.glBindTexture(0x0DE1, self.textures[index])
            g.glTexParameteri(0x0DE1, 0x2801, 0x2600); g.glTexParameteri(0x0DE1, 0x2800, 0x2600)
            g.glTexImage2D(0x0DE1, 0, internal, width, width, 0, format_, type_, None)
        g.glBindTexture(0x0DE1, 0)
        self.fbo = C.c_uint(); g.glGenFramebuffers(1, C.byref(self.fbo)); g.glBindFramebuffer(0x8D40, self.fbo)
        for index, attachment in enumerate([0x8CE0, 0x8D00]):
            g.glFramebufferTexture2D(0x8D40, attachment, 0x0DE1, self.textures[index], 0)
        assert g.glCheckFramebufferStatus(0x8D40) == 0x8CD5

    def render(self, program, rows, *, night=False, transform=None, time=0):
        g = self.gl; g.glUseProgram(program)
        loc = lambda name: g.glGetUniformLocation(program, name.encode())
        model = np.eye(4)
        if transform:
            (x, y, z), rotation = transform
            cs, sn = math.cos(rotation), math.sin(rotation)
            model = np.array([[cs,-sn,0,x], [sn,cs,0,y], [0,0,1,z], [0,0,0,1]])
        # Dyadic coefficients keep the translated-camera fixture exactly on
        # the same raster sample positions, without cancellation round-off.
        projection = np.diag([1., 1.5, -.5, 1.])
        matrix = (projection @ np.linalg.inv(model)).astype(np.float32).T.copy()
        g.glUniformMatrix4fv(loc('uViewProjection'), 1, 0, matrix.ctypes.data_as(C.POINTER(C.c_float)))
        for name, value in [
                ('uEye',(0,0,3)), ('uSunDirection',(.5,.3,.8124)),
                ('uSunColor',(.01,.015,.03) if night else (1.4,1.25,1.08)),
                ('uAmbient',(.012,.018,.03) if night else (.31,.35,.4)),
                ('uSkyTop',(.008,.02,.04) if night else (.15,.3,.55)),
                ('uSkyBottom',(.02,.03,.05) if night else (.7,.76,.82)),
                ('uFogColor',(.02,.03,.05) if night else (.7,.76,.82)),
                ('uForward',(0,0,-1)), ('uTorchPosition',(0,-1e6,0)),
                ('uLightPosition[0]',(.6,.4,2)), ('uLightColor[0]',(1.1,.8,.45)),
                ('uLightDirection[0]',(0,0,-1))]:
            g.glUniform3f(loc(name), *value)
        g.glUniform1i(loc('uLightCount'), 1 if night else 0)
        g.glUniform1f(loc('uLightRange[0]'), 8); g.glUniform2f(loc('uLightCone[0]'), 0, 0)
        g.glUniform2f(loc('uEnvironment'), 1, .001); g.glUniform2f(loc('uResolution'), self.width, self.height)
        g.glUniform2f(loc('uWindTime'), 0, time); g.glUniform2f(loc('uNightHour'), int(night), 0)
        g.glUniform4f(loc('uWeather'), 0, 0, 0, 0); g.glUniform4f(loc('uShadowSettings'), 0, 0, 0, 0)
        g.glUniform1f(loc('uPhoto'), 1); g.glUniform1f(loc('uPbrReady'), 0)
        for unit, name in enumerate(['uPbrAlbedo','uPbrNormal','uPbrRough','uShadowMap','uVoile']):
            g.glUniform1i(loc(name), unit)
        g.glViewport(0, 0, self.width, self.height); g.glEnable(0x0B71); g.glDepthFunc(0x0201)
        g.glDisable(0x0B44); g.glDisable(0x0BE2)
        g.glClearColor(.12,.2,.3,1); g.glClear(0x4000 | 0x0100)
        g.glVertexAttrib4f(1, 0, 0, 1, 0)
        for row in rows:
            for index in range(4):
                g.glVertexAttrib4f(index + 2, *row[index*4:index*4+4])
            g.glDrawArrays(4, 0, 6)
        rgba = np.empty((self.height,self.width,4), dtype=np.uint8)
        depth = np.empty((self.height,self.width), dtype=np.float32)
        g.glReadPixels(0,0,self.width,self.height,0x1908,0x1401,rgba.ctypes.data_as(C.c_void_p))
        g.glReadPixels(0,0,self.width,self.height,0x1902,0x1406,depth.ctypes.data_as(C.c_void_p))
        assert g.glGetError() == 0
        return np.flipud(rgba).copy(), np.flipud(depth).copy()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, default=ROOT/'src/ferro/renderer.js')
    parser.add_argument('--baseline', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--width', type=int, default=384)
    args = parser.parse_args(); args.output.mkdir(parents=True, exist_ok=True)
    new, old = [BASE.extract(path)['shaders'] for path in (args.source, args.baseline)]
    p = Probe(args.width)
    world = p.program(new['VERT'], new['FRAG'], ())
    shadow = p.program(new['VERT'], new['DEPTH_FRAG'], ())
    legacy = p.program(old['VERT'], old['FRAG'], ())
    report = {'passed': False, 'environment': p.info, 'size': [p.width,p.height],
              'scope': 'Production GLSL with Mesa software EGL, procedural planes; not game screenshots or hardware FPS.',
              'sourceSha256': hashlib.sha256(args.source.read_bytes()).hexdigest(),
              'baselineSha256': hashlib.sha256(args.baseline.read_bytes()).hexdigest(),
              'nonOptInComparisons': 0, 'cases': []}
    # Every legacy material and both tint conventions retain exact pixels/depth.
    recipes = [mesh(material=m, color=tint) for m in range(30) for tint in (False, True)]
    old_rows, new_rows = instances(args.baseline, recipes), instances(args.source, recipes)
    assert old_rows == new_rows
    for night in (False, True):
        for row in new_rows:
            a, b = p.render(legacy,[row],night=night), p.render(world,[row],night=night)
            assert all(np.array_equal(x,y) for x,y in zip(a,b)), ('non-opt-in changed', row[3], night, row[15])
            report['nonOptInComparisons'] += 1
    opacities = [1,.999925,.99,.75,.5,.25,.01,0]
    thumbnails = []
    for tint in (False, True):
        rows = instances(args.source, [mesh(o,color=tint) for o in opacities])
        absent = instances(args.source,[mesh(color=tint)])[0]
        assert absent == rows[0], 'explicit opacity=1 must preserve historical packing'
        for night in (False, True):
            opaque, opaque_depth = p.render(world,[absent],night=night)
            full = opaque_depth < 1
            assert int(full.sum()) > p.width*p.height*.5, 'fixture should cover most pixels'
            previous = full
            for opacity, row in zip(opacities, rows):
                rgba, depth = p.render(world,[row],night=night)
                _, shadow_depth = p.render(shadow,[row],night=night)
                assert np.array_equal(depth,shadow_depth), 'colour and shadow coverage/depth differ'
                covered = depth < 1
                assert not np.any(covered & ~previous), 'decreasing opacity must never create new covered pixels'
                assert np.array_equal(rgba[covered],opaque[covered]), 'surviving fragments changed lighting/material'
                assert np.array_equal(depth[covered],opaque_depth[covered]), 'surviving fragments changed depth'
                fraction = float(covered.sum()/full.sum())
                assert abs(fraction-opacity) < .03, ('coverage does not track opacity',opacity,fraction)
                if opacity == 1:
                    assert np.array_equal(rgba,opaque)
                elif opacity == 0:
                    assert not covered.any(), 'fully disappeared mesh still writes depth'
                elif opacity == .999925:
                    assert fraction > .999, 'fade onset removes too much surface'
                report['cases'].append({'tint':tint,'night':night,'opacity':opacity,'coverageFraction':fraction,
                                        'survivingRgbaBitIdentical':True,'colourShadowDepthBitIdentical':True})
                if tint and opacity in (1,.999925,.5,0):
                    name=('night' if night else 'day')+'-opacity-'+str(opacity)
                    Image.fromarray(rgba).save(args.output/(name+'.png'))
                    thumbnails.append((name,rgba))
                previous = covered
    # A disappearing front surface keeps proper occlusion: every pixel remains
    # exactly its original front colour or the opaque surface behind it.
    front,half,zero = instances(args.source,[mesh(1),mesh(.5),mesh(0)])
    rear_mesh=mesh(position=(0,0,-.2));rear_mesh['color']=[.03,.5,.8]
    rear=instances(args.source,[rear_mesh])[0]
    rear_image,rear_depth=p.render(world,[rear]);front_image,front_depth=p.render(world,[front])
    combined,combined_depth=p.render(world,[half,rear])
    half_image,half_depth=p.render(world,[half]);kept=half_depth<1;holes=(front_depth<1)&~kept
    assert kept.any() and holes.any()
    assert np.array_equal(combined[kept],front_image[kept])
    assert np.array_equal(combined[holes],rear_image[holes])
    assert np.array_equal(combined_depth[kept],front_depth[kept])
    assert np.array_equal(combined_depth[holes],rear_depth[holes])
    absent_image,absent_depth=p.render(world,[zero,rear])
    assert np.array_equal(absent_image,rear_image) and np.array_equal(absent_depth,rear_depth)
    report['occlusionBehindCoverage'] = True
    # Time must not animate a static object's holes. World translation cannot
    # move the mask when camera and mesh receive the same transform.
    for time in (1.7,9,93):
        assert np.array_equal(p.render(world,[half],time=time)[1],half_depth)
    shifted=instances(args.source,[mesh(.5,position=(13,-8,.2+21))])[0]
    shifted_depth=p.render(world,[shifted],transform=((13,-8,21),0))[1]
    assert np.array_equal(shifted_depth<1,half_depth<1), 'coverage swam with world coordinates'
    report['staticTimeAndTranslatedCameraCoverageStable'] = True
    # Save a compact review image, keeping full-resolution probe frames too.
    montage=Image.new('RGB',(args.width*4,(args.width+26)*2),(24,29,34));draw=ImageDraw.Draw(montage)
    for index,(name,rgba) in enumerate(thumbnails):
        x=(index%4)*args.width;y=(index//4)*(args.width+26)
        draw.text((x+8,y+7),name,fill=(235,235,235));montage.paste(Image.fromarray(rgba).convert('RGB'),(x,y+26))
    montage.save(args.output/'opacity-contact-sheet.png')
    report['passed'] = True
    (args.output/'report.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k!='cases'}))


if __name__ == '__main__':
    main()
