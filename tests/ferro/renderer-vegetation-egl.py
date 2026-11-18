#!/usr/bin/env python3
"""Execute canonical vegetation and sky GLSL on surfaceless EGL (no browser).

Transform feedback verifies positions/coverage/normals; occlusion queries verify
the actual colour/depth discard masks. Optional PNGs are synthetic shader probes,
not game captures or evidence of hardware frame rate.
"""
import argparse
import ctypes as C
import importlib.util
import json
import math
from pathlib import Path

SPEC = importlib.util.spec_from_file_location('local_wind_egl', Path(__file__).with_name('renderer-local-wind-egl.py'))
BASE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BASE)
ROOT = BASE.ROOT


class Probe(BASE.Context):
    def __init__(self):
        super().__init__(384, 256)
        self.fn('glUniform3f', None, C.c_int, C.c_float, C.c_float, C.c_float)
        self.fn('glUniform4f', None, C.c_int, C.c_float, C.c_float, C.c_float, C.c_float)
        self.fn('glViewport', None, C.c_int, C.c_int, C.c_int, C.c_int)
        self.fn('glClearColor', None, C.c_float, C.c_float, C.c_float, C.c_float)
        self.fn('glClear', None, C.c_uint)
        self.fn('glReadPixels', None, C.c_int, C.c_int, C.c_int, C.c_int, C.c_uint, C.c_uint, C.c_void_p)
        self.fn('glGenQueries', None, C.c_int, C.POINTER(C.c_uint))
        self.fn('glBeginQuery', None, C.c_uint, C.c_uint)
        self.fn('glEndQuery', None, C.c_uint)
        self.fn('glGetQueryObjectuiv', None, C.c_uint, C.c_uint, C.POINTER(C.c_uint))
        self.query = C.c_uint(); self.gl.glGenQueries(1, C.byref(self.query))

    def uniforms(self, program, *, time=0, strength=1, ambient=.6, height=.36, position=(0, 0, 0),
                 scale=(1, 1), shear=0, rotation=(0, 0, 0), flags=30, eye=(0, 0, 0),
                 density=(25, 90, .125, 0), distance=(250, 420), wind=None):
        g = self.gl; g.glUseProgram(program)
        loc = lambda name: g.glGetUniformLocation(program, name.encode())
        identity = (C.c_float * 16)(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
        g.glUniformMatrix4fv(loc('uViewProjection'), 1, 0, identity)
        g.glUniform2f(loc('uWindTime'), ambient, time); g.glUniform1f(loc('uWindStrength'), strength)
        g.glUniform3f(loc('uGroundCoverEye'), *eye); g.glUniform4f(loc('uGroundCoverDensity'), *density)
        g.glUniform2f(loc('uGroundCoverRange'), *distance); g.glUniform1i(loc('uLocalWindCount'), wind['count'] if wind else 0)
        for name, key in [('uLocalWindPosition', 'positions'), ('uLocalWindMotion', 'motions')]:
            g.glUniform4fv(loc(name), 4, (C.c_float * 16)(*(wind[key] if wind else [0] * 16)))
        for unit, name in enumerate(['uPbrAlbedo', 'uPbrNormal', 'uPbrRough', 'uShadowMap', 'uVoile']):
            g.glUniform1i(loc(name), unit)
        g.glVertexAttrib4f(1, 1, 2, 3, 0)
        g.glVertexAttrib4f(2, position[0], position[1] + height / 2, position[2], 27)
        g.glVertexAttrib4f(3, scale[0], height, scale[1], shear)
        g.glVertexAttrib4f(4, *rotation, flags); g.glVertexAttrib4f(5, .21, .39, .07, 1)
        return loc

    def upload(self, points):
        values = (C.c_float * (len(points) * 3))(*(v for p in points for v in p))
        self.gl.glBindBuffer(0x8892, self.buffers[0]); self.gl.glBufferData(0x8892, C.sizeof(values), values, 0x88E4)

    def sample(self, program, points=None, **kwargs):
        points = points or [(0, -.5, 0), (0, .03, 0), (0, .5, 0)]
        self.uniforms(program, **kwargs); self.upload(points); g = self.gl
        output = (C.c_float * (len(points) * 12))()
        g.glBindBuffer(0x8C8E, self.buffers[1]); g.glBufferData(0x8C8E, C.sizeof(output), None, 0x88E5)
        g.glEnable(0x8C89); g.glBeginTransformFeedback(0); g.glDrawArrays(0, 0, len(points)); g.glEndTransformFeedback(); g.glDisable(0x8C89)
        g.glGetBufferSubData(0x8C8E, 0, C.sizeof(output), output)
        assert g.glGetError() == 0
        return [{'world': list(output[i:i+3]), 'normal': list(output[i+3:i+6]), 'coverage': output[i+6],
                 'clip': list(output[i+7:i+11]), 'emission': output[i+11]} for i in range(0, len(output), 12)]

    def raster(self, program, points, *, time=0, coverage=1, save=None):
        # The real production fragment shader receives an ordinary daylight
        # environment. No substitute material or post-processing is used.
        loc = self.uniforms(program, time=time, position=(0, -.18, 0), eye=(0, 0, 100 * (1-coverage)),
                            density=(25, 90, .125, 1), distance=(0, 100))
        g = self.gl
        for name, values in [('uEye', (0, .6, 2)), ('uSunDirection', (.3, .7, .64)),
                             ('uSunColor', (1, .88, .65)), ('uAmbient', (.3, .35, .3)),
                             ('uSkyTop', (.22, .39, .51)), ('uSkyBottom', (.65, .72, .66)),
                             ('uFogColor', (.35, .43, .42)), ('uForward', (0, 0, -1))]:
            g.glUniform3f(loc(name), *values)
        g.glUniform2f(loc('uEnvironment'), 1, .001); g.glUniform2f(loc('uResolution'), self.width, self.height)
        matrix = (C.c_float * 16)(1.8, 0, 0, 0, 0, 4, 0, 0, 0, 0, 1, 0, 0, -.1, 0, 1)
        g.glUniformMatrix4fv(loc('uViewProjection'), 1, 0, matrix)
        self.upload(points); g.glViewport(0, 0, self.width, self.height); g.glDisable(0x0B71); g.glDisable(0x0B44)
        g.glClearColor(.06, .10, .045, 1); g.glClear(0x4000)
        g.glBeginQuery(0x8914, self.query.value); g.glDrawArrays(4, 0, len(points)); g.glEndQuery(0x8914)
        count = C.c_uint(); g.glGetQueryObjectuiv(self.query.value, 0x8866, C.byref(count))
        if save:
            from PIL import Image
            data = (C.c_ubyte * (self.width * self.height * 4))()
            g.glReadPixels(0, 0, self.width, self.height, 0x1908, 0x1401, data)
            Image.frombytes('RGBA', (self.width, self.height), bytes(data)).transpose(Image.Transpose.FLIP_TOP_BOTTOM).save(save)
        assert g.glGetError() == 0
        return count.value

    def sky(self, program, night, *, weather=0):
        g = self.gl; g.glUseProgram(program); loc = lambda name: g.glGetUniformLocation(program, name.encode())
        forward = (0, .6, -.8)
        for name, values in [('uSkyRight', (1, 0, 0)), ('uSkyUp', (0, .8, .6)), ('uSkyForward', forward),
                             ('uSunDirection', forward), ('uSunColor', (.04, .06, .10)),
                             ('uSkyTop', (.003, .008, .022)), ('uSkyBottom', (.009, .018, .038))]:
            g.glUniform3f(loc(name), *values)
        g.glUniform2f(loc('uSkyFov'), .15, .10); g.glUniform1f(loc('uSkyNight'), night)
        g.glUniform4f(loc('uWeather'), 0, weather, weather, 0)
        g.glViewport(0, 0, self.width, self.height); g.glClearColor(0, 0, 0, 1); g.glClear(0x4000); g.glDrawArrays(4, 0, 3)
        data = (C.c_ubyte * (self.width * self.height * 4))()
        g.glReadPixels(0, 0, self.width, self.height, 0x1908, 0x1401, data); assert g.glGetError() == 0
        return bytes(data)


def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--baseline', type=Path); parser.add_argument('--images', action='store_true'); args = parser.parse_args()
    shaders = BASE.extract(ROOT/'src/ferro/renderer.js')['shaders']; p = Probe()
    varyings = ('vWorld', 'vNormal', 'vGroundCoverage', 'gl_Position', 'vEmission')
    world = p.program(shaders['VERT'], shaders['FRAG'], varyings); depth = p.program(shaders['VERT'], shaders['DEPTH_FRAG'], varyings)
    series = [p.sample(world, time=n/60) for n in range(361)]
    assert all(s[0]['world'] == [0, 0, 0] for s in series), 'roots must be bit-exact at every wind phase'
    excursion = max(math.hypot(s[2]['world'][0], s[2]['world'][2]) for s in series)
    frame_step = max(math.dist(a[2]['world'], b[2]['world']) for a, b in zip(series, series[1:]))
    assert excursion > .055, 'permanent natural movement must be visible on a 36 cm blade'
    assert frame_step < .012, 'wind must stay continuous between 60 Hz frames'
    calm = [p.sample(world, time=n/20, ambient=0)[2]['world'] for n in range(121)]
    calm_excursion = max(math.hypot(v[0], v[2]) for v in calm); assert calm_excursion > .03
    stopped = p.sample(world, strength=0); assert stopped[2]['world'] == [0, C.c_float(.36).value, 0]
    wind = BASE.extract(ROOT/'src/ferro/renderer.js')['states']['moving']
    with_car = p.sample(world, strength=0, wind=wind); assert math.dist(stopped[2]['world'], with_car[2]['world']) > .1
    for time in [0, 1.7, 5.3, 19.1]:
        assert p.sample(world, time=time, wind=wind) == p.sample(depth, time=time, wind=wind), 'shadow and colour deformation must agree exactly'
    cells = [((x+.5)/32-.5, .5, (z+.5)/32-.5) for x in range(32) for z in range(32)]
    a, b = p.sample(world, cells, time=.3), p.sample(world, cells, time=.8)
    changes = [tuple(round(y['world'][k]-x['world'][k], 5) for k in (0, 2)) for x, y in zip(a, b)]
    assert len(set(changes)) > 900, 'blade cells cannot sway as one rigid tuft'
    density_counts = []
    for distance in [0, 25, 35, 45, 60, 75, 89, 90, 130, 250, 300, 350, 419, 420, 450]:
        kwargs = dict(time=2.7, eye=(0, 0, distance), density=(25, 90, .125, 1))
        colour = p.sample(world, cells, **kwargs); shadow = p.sample(depth, cells, **kwargs)
        assert [x['coverage'] for x in colour] == [x['coverage'] for x in shadow]
        count = sum(x['coverage'] for x in colour); density_counts.append([distance, count])
        if distance == 90:
            for cell, result in zip(cells, colour):
                rank = (math.floor((cell[0]+.5)*32)*13 + math.floor((cell[2]+.5)*32)*7) % 8
                assert result['coverage'] == (1 if rank == 0 else 0)
        if distance >= 420:assert all(x['coverage'] == 0 and x['clip'] == [2, 2, 2, 1] for x in colour)
    assert all(a[1] >= b[1] for a, b in zip(density_counts, density_counts[1:])); assert density_counts[0][1] == 1024
    # Canonical shear and inverse-transpose normal (before any rotation).
    roots = [(-.5, -.5, -.5), (.5, -.5, -.5), (-.5, -.5, .5)]
    sheared = p.sample(world, roots, strength=0, scale=(4, 6), height=.8, shear=-3)
    for point, actual in zip(roots, sheared):
        expected = [point[0]*4-point[2]*3, 0, point[2]*6]
        assert actual['world'] == expected; assert actual['emission'] == 0
        n = [.25, 2/.8, 3/6+3/(4*6)]; length = math.hypot(*n)
        assert math.dist(actual['normal'], [v/length for v in n]) < 1e-6
    strong = {'count': 4, 'positions': [0, .35, 0, 8]*4, 'motions': [1, 0, 3, 30]*4}
    max_ratio = 0
    for t in [n*.13 for n in range(240)]:
        bent = p.sample(world, time=t, strength=2, ambient=2, height=2, wind=strong)
        assert bent[0]['world'] == [0, 0, 0]; max_ratio = max(max_ratio, math.hypot(bent[2]['world'][0], bent[2]['world'][2])/2)
    flow_bound = 12*math.hypot(.75, .75)
    local_bound = flow_bound/(1+flow_bound*.45)*.62
    natural_bound = (math.hypot(1.25, .83)*.20+math.hypot(.75, .65)*.035)*3.1
    assert max_ratio < local_bound+natural_bound < 2.3
    # Thin triangles remain within each grid cell, matching the producer contract.
    triangles = []
    for x in range(32):
        for z in range(4):
            cx, cz = (x+.5)/32-.5, (12+z+.5)/32-.5
            triangles.extend([(cx-.009, -.5, cz), (cx+.009, -.5, cz), (cx, .5-(x*13+z*7)%5*.07, cz)])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    raster_world = p.program(shaders['VERT'], shaders['FRAG'], ()); raster_depth = p.program(shaders['VERT'], shaders['DEPTH_FRAG'], ())
    samples = []
    for coverage in [1, .7, .4, 0]:
        colour = p.raster(raster_world, triangles, coverage=coverage); shadow = p.raster(raster_depth, triangles, coverage=coverage)
        assert colour == shadow, 'real colour/depth fragment discard must produce the same samples'
        samples.append([coverage, colour])
    assert samples[0][1] > samples[1][1] > samples[2][1] > samples[3][1] == 0
    if args.images:
        p.raster(raster_world, triangles, time=0, save=args.output.with_name('natural-wind-phase-0.png'))
        p.raster(raster_world, triangles, time=.6, save=args.output.with_name('natural-wind-phase-06.png'))
    sky = p.program(shaders['POST_VERT'], shaders['SKY_FRAG'], ())
    night0, night1 = p.sky(sky, 0), p.sky(sky, 1); assert night0 != night1
    clouded = p.sky(sky, 1, weather=1); assert clouded != night1
    baseline_equal = None
    if args.baseline:
        old = BASE.extract(args.baseline)['shaders']; old_sky = p.program(old['POST_VERT'], old['SKY_FRAG'], ())
        baseline_equal = night0 == p.sky(old_sky, 0); assert baseline_equal, 'night=0 must preserve the previous sky exactly'
    report = {'passed': True, 'environment': p.info, 'naturalTipExcursionMetres': excursion, 'calmTipExcursionMetres': calm_excursion,
              'largest60HzTipStepMetres': frame_step, 'distinctCellMotionCount': len(set(changes)), 'densityCoverageSum': density_counts,
              'colourDepthSamples': samples, 'stressDisplacementOverHeight': max_ratio, 'analyticDisplacementBoundOverHeight': local_bound+natural_bound,
              'conservativeMarginOverHeight': 2.3, 'skyNight0BitIdenticalToBaseline': baseline_equal,
              'checks': ['anchored roots', 'continuous natural wind', 'independent cells', 'car wind preserved at windStrength=0',
                         'colour/depth exact positions and coverage', 'rank0 far subset', 'fade before clipping', 'shear roots/normals',
                         'conservative deformed bounds', 'real fragment discard', 'night and cloud response'],
              'scope': 'Canonical GLSL on Mesa llvmpipe; synthetic probes, not a browser, game capture, WebGPU execution or hardware FPS.'}
    args.output.write_text(json.dumps(report, indent=2)+'\n'); print(json.dumps(report))


if __name__ == '__main__':
    main()
