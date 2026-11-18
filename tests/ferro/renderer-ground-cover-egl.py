#!/usr/bin/env python3
"""Compare original/subset instanced draws using the canonical GLSL on EGL.

Identical RGBA, depth and sample counts are required at density/range/LOD
boundaries. Mesa software execution proves correctness, never hardware FPS.
"""
import argparse
import ctypes as C
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess

SPEC = importlib.util.spec_from_file_location('vegetation_egl', Path(__file__).with_name('renderer-vegetation-egl.py'))
VEGETATION = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(VEGETATION)
BASE = VEGETATION.BASE
ROOT = BASE.ROOT


def fixture():
    script = r"""
import fs from 'node:fs';import vm from 'node:vm';
import {groundCoverFixture} from './tests/ferro/ground-cover-fixture.mjs';
const c=vm.createContext({});vm.runInContext(fs.readFileSync('src/ferro/renderer.js','utf8'),c);
const S=c.FRender.shared,f=groundCoverFixture(c.FRender),source=S.geometry(),index=S.groundCoverGeometry(source);
const objects=Array.from({length:12},(_,i)=>({...f.mesh(),p:[(i%4-1.5)*.35,.18,-Math.floor(i/4)*.24],groundShear:(i%3-1)*.13,r:[0,(i%4-1.5)*.17,0]}));
const near=S.pack(objects),far=S.pack(objects.map(o=>({...o,shape:'qa-cover-far'})));
const lot={groundCover:true,centre:[0,.18,-.24],rayon:1,bascule:60,objets:objects};
const plan=S.groundCoverPlan(lot,near,far,index),view=S.lotViewState(),cover=S.vegetationFrame();
const distances=[0,9.98,10,10.02,15,18,20,22,24,26,28,29.98,30,30.02,40,59.98,60,60.02,62,64.98,65,65.02,80,100,109.98,110,110.02,112];
const cases=distances.map(distance=>{
  const state=cover.update({groundCover:{density:[10,30,.125],distance:[65,110]}},[0,.18,distance],Math.tan(Math.PI/6),1080);
  const entry=view.prepare([lot],state.eye,Math.tan(Math.PI/6),1080,state)[0];
  if(!S.prepareGroundCover(plan,entry,view.frame,state.eye,state))throw Error('fixture must be recognised');
  const commands=[];for(let n=0;n<plan.count;n++){
    const at=n*4,g=plan.groups[plan.runs[at]],mode=plan.runs[at+1],shape=mode?g.nearIndex.ranges[mode-1]:source.ranges[g.far.name];
    commands.push({count:shape.count,offset:shape.offset,first:plan.runs[at+2],instances:plan.runs[at+3]});
  }
  const original=source.ranges[entry.near?'qa-cover-near':'qa-cover-far'];
  return {distance,eye:Array.from(state.eye),density:Array.from(state.density),range:Array.from(state.range),near:entry.near,
    full:[{count:original.count,offset:original.offset,first:0,instances:objects.length}],subset:commands};
});
console.log(JSON.stringify({vertices:Array.from(source.vertices),indices:Array.from(index.indices),instances:Array.from(near.values),cases}));
"""
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', script], cwd=ROOT, text=True))


class IndexedProbe(VEGETATION.Probe):
    def __init__(self, data):
        super().__init__()
        signatures = {
            'glVertexAttribDivisor': (None, C.c_uint, C.c_uint),
            'glDrawElementsInstanced': (None, C.c_uint, C.c_int, C.c_uint, C.c_void_p, C.c_int),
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
        self.mesh_buffers = (C.c_uint * 3)(); g.glGenBuffers(3, self.mesh_buffers)
        values = (C.c_float * len(data['vertices']))(*data['vertices'])
        g.glBindBuffer(0x8892, self.mesh_buffers[0]); g.glBufferData(0x8892, C.sizeof(values), values, 0x88E4)
        for attribute in [0, 1]:
            g.glEnableVertexAttribArray(attribute); g.glVertexAttribPointer(attribute, 3, 0x1406, 0, 24, C.c_void_p(attribute*12))
        indices = (C.c_uint * len(data['indices']))(*data['indices'])
        g.glBindBuffer(0x8893, self.mesh_buffers[1]); g.glBufferData(0x8893, C.sizeof(indices), indices, 0x88E4)
        instances = (C.c_float * len(data['instances']))(*data['instances'])
        g.glBindBuffer(0x8892, self.mesh_buffers[2]); g.glBufferData(0x8892, C.sizeof(instances), instances, 0x88E4)
        for attribute in range(2, 6):
            g.glEnableVertexAttribArray(attribute); g.glVertexAttribDivisor(attribute, 1)
        self.textures = (C.c_uint * 2)(); g.glGenTextures(2, self.textures)
        for i, (internal, format_, type_) in enumerate([(0x8058, 0x1908, 0x1401), (0x81A6, 0x1902, 0x1405)]):
            g.glBindTexture(0x0DE1, self.textures[i]); g.glTexParameteri(0x0DE1, 0x2801, 0x2600); g.glTexParameteri(0x0DE1, 0x2800, 0x2600)
            g.glTexImage2D(0x0DE1, 0, internal, self.width, self.height, 0, format_, type_, None)
        g.glBindTexture(0x0DE1, 0)
        self.fbo = C.c_uint(); g.glGenFramebuffers(1, C.byref(self.fbo)); g.glBindFramebuffer(0x8D40, self.fbo)
        for i, attachment in enumerate([0x8CE0, 0x8D00]):
            g.glFramebufferTexture2D(0x8D40, attachment, 0x0DE1, self.textures[i], 0)
        assert g.glCheckFramebufferStatus(0x8D40) == 0x8CD5

    def render(self, program, case, commands, time, wind):
        g = self.gl
        loc = self.uniforms(program, time=time, eye=case['eye'], density=case['density'], distance=case['range'], wind=wind)
        for name, values in [('uEye', (0, .6, 2)), ('uSunDirection', (.3, .7, .64)), ('uSunColor', (1, .88, .65)),
                             ('uAmbient', (.3, .35, .3)), ('uSkyTop', (.22, .39, .51)), ('uSkyBottom', (.65, .72, .66)),
                             ('uFogColor', (.35, .43, .42)), ('uForward', (0, 0, -1))]:
            g.glUniform3f(loc(name), *values)
        g.glUniform2f(loc('uEnvironment'), 1, .001); g.glUniform2f(loc('uResolution'), self.width, self.height)
        matrix = (C.c_float * 16)(1.2, 0, 0, 0, 0, 3, 0, 0, .25, -.25, .3, 0, .1, -.5, .2, 1)
        g.glUniformMatrix4fv(loc('uViewProjection'), 1, 0, matrix)
        g.glViewport(0, 0, self.width, self.height); g.glEnable(0x0B71); g.glDepthFunc(0x0203); g.glEnable(0x0B44)
        g.glClearColor(.06, .10, .045, 1); g.glClear(0x4000 | 0x0100)
        g.glBindBuffer(0x8892, self.mesh_buffers[2]); g.glBeginQuery(0x8914, self.query.value)
        for command in commands:
            for attribute in range(2, 6):
                g.glVertexAttribPointer(attribute, 4, 0x1406, 0, 64, C.c_void_p(command['first']*64+(attribute-2)*16))
            g.glDrawElementsInstanced(4, command['count'], 0x1405, C.c_void_p(command['offset']), command['instances'])
        g.glEndQuery(0x8914)
        count = C.c_uint(); g.glGetQueryObjectuiv(self.query.value, 0x8866, C.byref(count))
        rgba = (C.c_ubyte * (self.width*self.height*4))(); depth = (C.c_float * (self.width*self.height))()
        g.glReadPixels(0, 0, self.width, self.height, 0x1908, 0x1401, rgba)
        g.glReadPixels(0, 0, self.width, self.height, 0x1902, 0x1406, depth)
        assert g.glGetError() == 0
        return bytes(rgba), bytes(depth), count.value


def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--output', required=True, type=Path); parser.add_argument('--baseline', type=Path)
    args = parser.parse_args(); data = fixture(); extracted = BASE.extract(ROOT/'src/ferro/renderer.js'); shaders = extracted['shaders']
    identical_shaders = None
    if args.baseline:
        identical_shaders = shaders == BASE.extract(args.baseline)['shaders']; assert identical_shaders
    probe = IndexedProbe(data); world = probe.program(shaders['VERT'], shaders['FRAG'], ()); depth = probe.program(shaders['VERT'], shaders['DEPTH_FRAG'], ())
    rows = []; removed = 0; nonempty = 0
    for time in [0, 1.7, 5.3]:
        for case in data['cases']:
            outcomes = []
            for name, program in [('colour', world), ('shadow', depth)]:
                before = probe.render(program, case, case['full'], time, extracted['states']['moving'])
                after = probe.render(program, case, case['subset'], time, extracted['states']['moving'])
                assert before == after, f'{name} differs at distance={case["distance"]}, time={time}'
                outcomes.append(after)
            assert outcomes[0][1:] == outcomes[1][1:], 'colour and shadow must have identical depth/coverage'
            original = sum(c['count']*c['instances']//3 for c in case['full']); subset = sum(c['count']*c['instances']//3 for c in case['subset'])
            removed += original-subset; nonempty += outcomes[0][2] > 0
            rows.append({'distance': case['distance'], 'time': time, 'near': case['near'], 'fullTriangles': original,
                         'subsetTriangles': subset, 'samples': outcomes[0][2], 'rgbaSha256': hashlib.sha256(outcomes[0][0]).hexdigest(),
                         'depthSha256': hashlib.sha256(outcomes[0][1]).hexdigest()})
    assert removed > 0 and nonempty > 20
    report = {'passed': True, 'environment': probe.info, 'views': len(rows), 'passesCompared': len(rows)*2,
              'rgbaAndDepthBitIdentical': True, 'colourShadowDepthAndSamplesIdentical': True,
              'shadersBitIdenticalToBaseline': identical_shaders, 'trianglesOmittedAcrossProbes': removed,
              'conditions': '12 instanced procedural blades sets, natural+car wind, shear/rotation, density/range/LOD boundaries, original shader and real indexed instanced draws',
              'scope': 'Surfaceless Mesa llvmpipe correctness probe; no browser, WebGPU execution or hardware FPS measurement.', 'cases': rows}
    args.output.parent.mkdir(parents=True, exist_ok=True); args.output.write_text(json.dumps(report, indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k!='cases'}))


if __name__ == '__main__':
    main()
