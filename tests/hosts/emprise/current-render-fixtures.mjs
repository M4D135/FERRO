// Instrument GPU boundaries while running the complete installed renderers.
// No GLSL/WGSL execution or image/performance claim is made by these fixtures.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source = name => readFileSync(new URL('../src/ferro/' + name, import.meta.url), 'utf8');
const bytes = (data, offset = 0, length) => {
  if (typeof data === 'number') return new Uint8Array(data);
  const width = data.BYTES_PER_ELEMENT || 1;
  const size = length === undefined ? data.byteLength - offset * width : length * width;
  return new Uint8Array(data.buffer || data, (data.byteOffset || 0) + offset * width, size);
};
const copy = value => ArrayBuffer.isView(value) ? Array.from(value) : value;

export function glFixture(creation = {}) {
  const draws = [], uploads = [], allocated = [], blits = [];
  const bindings = new Map(), constants = new Map(), listeners = new Map();
  let serial = 0, constant = 1000, program, vao, framebuffer, readFramebuffer, drawFramebuffer;
  const create = kind => {
    const handle = {id: ++serial, kind, uniforms: {}, attributes: new Map(), attachments: new Map(), destroyed: false};
    allocated.push(handle); return handle;
  };
  const destroy = handle => { if (handle) handle.destroyed = true; };
  const canvas = {width: 640, height: 360, clientWidth: 640, clientHeight: 360,
    getContext: type => { assert.equal(type, 'webgl2'); return gl; },
    addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name)};
  const record = (kind, count, instances = 0) => {
    const pointer = vao?.attributes.get(2);
    const packed = instances && pointer?.buffer?.data
      ? new Float32Array(pointer.buffer.data.slice(pointer.offset, pointer.offset + instances * 64).buffer) : [];
    draws.push({kind, count, instances, packed: Array.from(packed), instanceBuffer: pointer?.buffer,
      program, uniforms: structuredClone(program?.uniforms || {}), target: drawFramebuffer});
  };
  const raw = {
    canvas, DEPTH_BUFFER_BIT: 0x100, COLOR_BUFFER_BIT: 0x4000,
    createBuffer: () => create('buffer'), deleteBuffer: destroy,
    createVertexArray: () => create('vao'), deleteVertexArray: destroy,
    createTexture: () => create('texture'), deleteTexture: destroy,
    createFramebuffer: () => create('framebuffer'), deleteFramebuffer: destroy,
    createRenderbuffer: () => create('renderbuffer'), deleteRenderbuffer: destroy,
    createShader: () => create('shader'), deleteShader: destroy,
    createProgram: () => create('program'), deleteProgram: destroy,
    bindBuffer: (target, buffer) => bindings.set(target, buffer),
    bufferData(target, data, usage, offset = 0, length) {
      const buffer = bindings.get(target); assert(buffer);
      buffer.data = bytes(data, offset, length).slice();
      uploads.push({buffer, offset: 0, data: buffer.data.slice()});
    },
    bufferSubData(target, offset, data, sourceOffset = 0, length) {
      const buffer = bindings.get(target), value = bytes(data, sourceOffset, length);
      assert(buffer?.data && offset + value.length <= buffer.data.length);
      buffer.data.set(value, offset); uploads.push({buffer, offset, data: value.slice()});
    },
    bindVertexArray: value => { vao = value; },
    vertexAttribPointer(index, size, type, normalized, stride, offset) {
      assert(vao); vao.attributes.set(index, {buffer: bindings.get(gl.ARRAY_BUFFER), size, stride, offset});
    },
    useProgram: value => { program = value; },
    getUniformLocation: (owner, name) => ({owner, name}),
    getShaderParameter: () => true, getProgramParameter: () => true, getExtension: () => null,
    getParameter: name => name === gl.MAX_SAMPLES ? 4 :
      name === gl.MAX_TEXTURE_SIZE || name === gl.MAX_RENDERBUFFER_SIZE ? 4096 : 0,
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    bindFramebuffer(target, value) {
      framebuffer = value;
      if (target !== gl.DRAW_FRAMEBUFFER) readFramebuffer = value;
      if (target !== gl.READ_FRAMEBUFFER) drawFramebuffer = value;
    },
    framebufferTexture2D(target, attachment, textureTarget, texture) { framebuffer.attachments.set(attachment, texture); },
    framebufferRenderbuffer(target, attachment, renderbufferTarget, renderbuffer) { framebuffer.attachments.set(attachment, renderbuffer); },
    blitFramebuffer(...args) { blits.push({read: readFramebuffer, write: drawFramebuffer, args, afterDraw: draws.length}); },
    drawElementsInstanced: (mode, count, type, offset, instances) => record('instances', count, instances),
    drawArrays: (mode, start, count) => record('fullscreen', count),
    drawElements: (mode, count) => record('geometry', count),
    get drawingBufferWidth() { return canvas.width; }, get drawingBufferHeight() { return canvas.height; }
  };
  const gl = new Proxy(raw, {get(target, key) {
    if (key in target) return target[key];
    if (/^[A-Z][A-Z_0-9]+$/.test(key)) {
      if (!constants.has(key)) constants.set(key, ++constant);
      return constants.get(key);
    }
    if (key.startsWith('uniform')) return (location, ...values) => {
      if (!location) return;
      location.owner.uniforms[location.name] = key.startsWith('uniformMatrix')
        ? Array.from(values[1]) : values.length === 1 ? copy(values[0]) : values;
    };
    return () => {};
  }});
  const context = vm.createContext({window: {devicePixelRatio: 1}});
  vm.runInContext(source('renderer.js'), context);
  const renderer = context.FRender.create(canvas, {msaa: 0, sea: false, ...creation});
  renderer.resize('high'); renderer.setWorld([], [], null);
  return {renderer, gl, canvas, draws, uploads, allocated, blits,
    reset() { draws.length = uploads.length = blits.length = 0; }};
}

export async function gpuFixture(creation = {}) {
  const allocated = [], submissions = [], writes = [], copies = [];
  const resource = (kind, descriptor) => {
    const handle = {kind, descriptor, destroyed: false, destroy() { this.destroyed = true; }};
    allocated.push(handle); return handle;
  };
  const texture = descriptor => {
    const handle = resource('texture', descriptor);
    handle.createView = (view = {}) => ({texture: handle, descriptor: view});
    return handle;
  };
  const device = {
    features: new Set(), limits: {maxTextureDimension2D: 8192},
    lost: new Promise(() => {}), addEventListener() {}, destroy() {}, pushErrorScope() {}, async popErrorScope() { return null; },
    createBuffer(descriptor) { const handle = resource('buffer', descriptor); handle.data = new ArrayBuffer(descriptor.size); return handle; },
    createTexture: texture, createSampler: descriptor => ({descriptor}),
    createBindGroupLayout: descriptor => ({descriptor}), createPipelineLayout: descriptor => ({descriptor}),
    createBindGroup: descriptor => ({descriptor}),
    createShaderModule: descriptor => ({descriptor, async getCompilationInfo() { return {messages: []}; }}),
    createRenderPipeline: descriptor => ({descriptor, getBindGroupLayout: () => ({})}),
    createCommandEncoder() {
      const passes = [];
      return {
        beginRenderPass(descriptor) {
          let pipeline; const groups = [], vertices = [];
          const pass = {descriptor, draws: []}; passes.push(pass);
          return {setPipeline: value => { pipeline = value; }, setBindGroup: (slot, value) => { groups[slot] = value; },
            setVertexBuffer: (slot, buffer, offset = 0) => { vertices[slot] = {buffer, offset}; },
            setIndexBuffer() {}, setViewport() {}, setScissorRect() {}, end() {},
            draw(...args) { pass.draws.push({pipeline, groups: groups.slice(), vertices: vertices.slice(), args, indexed: false}); },
            drawIndexed(...args) { pass.draws.push({pipeline, groups: groups.slice(), vertices: vertices.slice(), args, indexed: true}); }};
        },
        copyTextureToTexture(...args) { copies.push(args); },
        finish: () => passes
      };
    },
    queue: {
      writeTexture() {}, copyExternalImageToTexture() {}, async onSubmittedWorkDone() {},
      writeBuffer(buffer, offset, data, sourceOffset = 0, size) {
        const value = bytes(data, sourceOffset, size);
        new Uint8Array(buffer.data).set(value, offset); writes.push({buffer, offset, data: value.slice()});
      },
      submit(commands) {
        const passes = Array.from(commands).flatMap(command => Array.from(command));
        // Inspect GPU-visible data at submission, after ALL writes. Capturing at
        // draw encoding would miss accidental reuse of one UBO by several passes.
        for (const pass of passes) for (const draw of pass.draws) {
          draw.uniformData = draw.groups.map(group => {
            const buffer = group?.descriptor.entries.find(entry => entry.binding === 0)?.resource?.buffer;
            return buffer?.data.slice(0);
          });
          const instance = draw.vertices[1];
          if (draw.indexed && instance) {
            const first = draw.args[4] || 0, count = draw.args[1] || 1;
            draw.instanceData = instance.buffer.data.slice(instance.offset + first * 64, instance.offset + (first + count) * 64);
          }
        }
        submissions.push(passes);
      }
    }
  };
  const contextState = {configured: false, configure() { this.configured = true; }, unconfigure() { this.configured = false; },
    getCurrentTexture: () => ({createView: () => ({canvas: true})})};
  const canvas = {width: 640, height: 360, clientWidth: 640, clientHeight: 360, getContext: () => contextState};
  const context = vm.createContext({devicePixelRatio: 1, setTimeout, clearTimeout,
    navigator: {gpu: {requestAdapter: async () => ({features: new Set(), requestDevice: async () => device}),
      getPreferredCanvasFormat: () => 'bgra8unorm'}},
    GPUBufferUsage: {COPY_DST: 1, VERTEX: 2, INDEX: 4, UNIFORM: 8},
    GPUTextureUsage: {RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2, COPY_SRC: 4, COPY_DST: 8},
    GPUShaderStage: {VERTEX: 1, FRAGMENT: 2}});
  for (const name of ['renderer.js', 'webgpu-shaders.js', 'webgpu-renderer.js']) vm.runInContext(source(name), context);
  const renderer = await context.FRenderWebGPU.create(canvas, {msaa: 0, ...creation});
  renderer.resize('high');
  const programs = context.FRenderWebGPUShaders.programs;
  const uniform = (draw, name, programName = 'post') => {
    const field = programs[programName].uniforms.fields.find(item => item.name === name); assert(field, name);
    const values = field.type === 'int' ? new Int32Array(draw.uniformData[0]) : new Float32Array(draw.uniformData[0]);
    const count = field.type.startsWith('mat') ? Number(field.type.slice(-1)) ** 2 : field.type.startsWith('vec') ? Number(field.type.slice(-1)) : 1;
    return count === 1 ? values[field.offset / 4] : Array.from(values.slice(field.offset / 4, field.offset / 4 + count));
  };
  return {renderer, canvas, contextState, allocated, submissions, writes, copies, programs, uniform,
    reset() { submissions.length = writes.length = copies.length = 0; }};
}

export const clippedDepth = (matrix, point) => {
  const [x, y, z] = point;
  const clip = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
  const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
  return w > 0 && clip >= -w && clip <= w;
};
