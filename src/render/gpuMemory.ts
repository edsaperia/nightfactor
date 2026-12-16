/**
 * An estimate of the graphics memory the game holds (Ed's iPhone crashes: Safari tells no heap, so the crash
 * report's breadcrumb said `heap ?` and nothing else about memory). The WebGL calls that give memory to the
 * graphics card (bufferData, texImage2D/3D, texStorage2D/3D, compressedTexImage2D, renderbufferStorage) and the
 * ones that take it back (deleteBuffer, deleteTexture, deleteRenderbuffer) are wrapped on the game's one context,
 * and each object's bytes kept. Which object a call is about is the one bound, and that is kept track of here
 * (bindBuffer, bindVertexArray, activeTexture, bindTexture and bindRenderbuffer are wrapped too), not asked of the
 * context: asking (getParameter) can make the page wait for the graphics process to finish everything it has been
 * handed, and a ride makes about four new buffers a frame (Firefox on Intel UHD, 2026-12-16: frames of 50 to 110 ms,
 * nearly all of it inside the game's frame, while the pack grew). Only a binding made before the watch began is asked for, once. A texture's bytes are its width × height ×
 * the bytes a pixel of its format takes, for every level uploaded, with a third more for mipmaps made by the card;
 * multisampled render targets times their samples. What the driver adds on top is not counted.
 */

type GL = WebGLRenderingContext | WebGL2RenderingContext;

export interface GpuMemory {
  buffers: number;
  textures: number;
  targets: number;
}

/** bytes a pixel takes, by sized internal format (WebGL 2) */
const SIZED: Record<number, number> = {
  0x8229: 1, 0x822b: 2, 0x8058: 4, 0x8c43: 4, 0x8051: 3, 0x8c41: 3, 0x8d62: 2, 0x8056: 2, 0x8057: 2,
  0x822d: 2, 0x822f: 4, 0x881a: 8, 0x8d64: 3, 0x8814: 16, 0x822e: 4, 0x8230: 8, 0x8815: 12, 0x881b: 6,
  0x8c3a: 4, 0x8c3d: 4, 0x8059: 4, 0x81a5: 2, 0x81a6: 3, 0x81a7: 4, 0x8cac: 4, 0x88f0: 4, 0x8cad: 8,
  0x8235: 4, 0x8236: 4, 0x8232: 2, 0x8234: 2, 0x8d70: 16, 0x8d82: 4, 0x8d8e: 16, 0x8d7c: 4,
};
/** components of an unsized format (WebGL 1 style: RGBA, RGB, LUMINANCE, ALPHA, LUMINANCE_ALPHA, DEPTH_COMPONENT, DEPTH_STENCIL) */
const UNSIZED: Record<number, number> = { 0x1908: 4, 0x1907: 3, 0x1909: 1, 0x1906: 1, 0x190a: 2, 0x1902: 1, 0x84f9: 1 };
/** bytes per component by type */
const TYPE: Record<number, number> = { 0x1401: 1, 0x1400: 1, 0x1403: 2, 0x1402: 2, 0x1405: 4, 0x1404: 4, 0x1406: 4, 0x140b: 2, 0x8d61: 2 };

function pixelBytes(internal: number, type?: number): number {
  if (SIZED[internal]) return SIZED[internal];
  const n = UNSIZED[internal];
  if (!n) return 4;
  // packed types (5_6_5, 4_4_4_4, 5_5_5_1) are two bytes a pixel; UNSIGNED_INT_24_8 four
  if (type === 0x8363 || type === 0x8033 || type === 0x8034) return 2;
  if (type === 0x84fa) return 4;
  return n * (type !== undefined ? TYPE[type] ?? 1 : 1);
}

const CUBE_FACE = (t: number) => t >= 0x8515 && t <= 0x851a;

export function watchGpuMemory(gl: GL): GpuMemory {
  const totals: GpuMemory = { buffers: 0, textures: 0, targets: 0 };
  const bufferBytes = new WeakMap<WebGLBuffer, number>();
  const textureBytes = new WeakMap<WebGLTexture, Map<string, number>>();
  const targetBytes = new WeakMap<WebGLRenderbuffer, number>();
  const g = gl as WebGL2RenderingContext;
  const BINDING: Record<number, number> = { 0x8892: 0x8894, 0x8893: 0x8895, 0x8f36: 0x8f36, 0x8f37: 0x8f37, 0x8a11: 0x8a28, 0x88eb: 0x88ed, 0x88ec: 0x88ef, 0x8c8e: 0x8c8f };
  // What is bound, kept here. The element array's binding belongs to the vertex array object bound (null: the default one).
  const ELEMENT = 0x8893;
  const buffers = new Map<number, WebGLBuffer | null>();
  const elementOf = new Map<object | null, WebGLBuffer | null>();
  let vao: object | null = null;
  const bindBuffer = gl.bindBuffer;
  gl.bindBuffer = (target: number, b: WebGLBuffer | null) => {
    if (target === ELEMENT) elementOf.set(vao, b);
    else buffers.set(target, b);
    return bindBuffer.call(gl, target, b);
  };
  if (typeof g.bindVertexArray === 'function') {
    const bindVertexArray = g.bindVertexArray;
    g.bindVertexArray = (v: WebGLVertexArrayObject | null) => {
      vao = v;
      return bindVertexArray.call(g, v);
    };
    const deleteVertexArray = g.deleteVertexArray;
    g.deleteVertexArray = (v: WebGLVertexArrayObject | null) => {
      if (v) elementOf.delete(v);
      if (v === vao) vao = null;
      return deleteVertexArray.call(g, v);
    };
  }
  const boundBuffer = (target: number): WebGLBuffer | null => {
    if (!BINDING[target]) return null;
    const known = target === ELEMENT ? elementOf.get(vao) : buffers.get(target);
    if (known !== undefined) return known;
    // (bound before the watch began: asked for, this once)
    const asked = gl.getParameter(BINDING[target]) as WebGLBuffer | null;
    if (target === ELEMENT) elementOf.set(vao, asked);
    else buffers.set(target, asked);
    return asked;
  };
  // Textures: a binding for each kind on each unit.
  let unit = -1;
  const units = new Map<number, Map<number, WebGLTexture | null>>();
  const kindOf = (target: number) => (CUBE_FACE(target) || target === 0x8513 ? 0x8514 : target === 0x0de1 ? 0x8069 : target === 0x806f ? 0x806a : target === 0x8c1a ? 0x8c1d : 0);
  const activeTexture = gl.activeTexture;
  gl.activeTexture = (u: number) => {
    unit = u;
    return activeTexture.call(gl, u);
  };
  const bindTexture = gl.bindTexture;
  gl.bindTexture = (target: number, t: WebGLTexture | null) => {
    if (unit >= 0) {
      let m = units.get(unit);
      if (!m) units.set(unit, (m = new Map()));
      m.set(kindOf(target), t);
    }
    return bindTexture.call(gl, target, t);
  };
  const boundTexture = (target: number): WebGLTexture | null => {
    const t = kindOf(target);
    if (!t) return null;
    const known = unit >= 0 ? units.get(unit)?.get(t) : undefined;
    if (known !== undefined) return known;
    // (the unit or the binding is from before the watch began: asked for)
    return gl.getParameter(t) as WebGLTexture | null;
  };
  let renderbuffer: WebGLRenderbuffer | null | undefined;
  const bindRenderbuffer = gl.bindRenderbuffer;
  gl.bindRenderbuffer = (target: number, rb: WebGLRenderbuffer | null) => {
    renderbuffer = rb;
    return bindRenderbuffer.call(gl, target, rb);
  };
  const setTexture = (target: number, key: string, bytes: number) => {
    const tex = boundTexture(target);
    if (!tex) return;
    let m = textureBytes.get(tex);
    if (!m) textureBytes.set(tex, (m = new Map()));
    totals.textures += bytes - (m.get(key) ?? 0);
    m.set(key, bytes);
  };

  const bufferData = gl.bufferData;
  (gl as GL).bufferData = function (this: GL, target: number, data: unknown, ...rest: unknown[]) {
    const b = boundBuffer(target);
    if (b) {
      const n = typeof data === 'number' ? data : data ? (data as ArrayBufferView).byteLength ?? 0 : 0;
      totals.buffers += n - (bufferBytes.get(b) ?? 0);
      bufferBytes.set(b, n);
    }
    return (bufferData as (...a: unknown[]) => void).call(gl, target, data, ...rest);
  } as GL['bufferData'];
  const deleteBuffer = gl.deleteBuffer;
  gl.deleteBuffer = (b: WebGLBuffer | null) => {
    if (b && bufferBytes.has(b)) {
      totals.buffers -= bufferBytes.get(b)!;
      bufferBytes.delete(b);
    }
    // (a deleted buffer is no longer bound)
    for (const [k, v] of buffers) if (v === b) buffers.set(k, null);
    if (elementOf.get(vao) === b) elementOf.set(vao, null);
    return deleteBuffer.call(gl, b);
  };

  const texImage2D = gl.texImage2D;
  (gl as GL).texImage2D = function (this: GL, ...a: unknown[]) {
    const [target, level, internal] = a as number[];
    let w: number | undefined, h: number | undefined, type: number | undefined;
    if (a.length >= 8) {
      w = a[3] as number;
      h = a[4] as number;
      type = a[7] as number;
    } else {
      type = a[4] as number;
      const src = a[5] as { width?: number; height?: number; videoWidth?: number; videoHeight?: number; naturalWidth?: number; naturalHeight?: number } | null;
      w = src ? src.videoWidth || src.naturalWidth || src.width : 0;
      h = src ? src.videoHeight || src.naturalHeight || src.height : 0;
    }
    if (w && h) setTexture(target, `${target}/${level}`, w * h * pixelBytes(internal, type));
    return (texImage2D as (...x: unknown[]) => void).apply(gl, a);
  } as GL['texImage2D'];
  const compressed = gl.compressedTexImage2D;
  (gl as GL).compressedTexImage2D = function (this: GL, ...a: unknown[]) {
    const [target, level] = a as number[];
    const data = a[6] as ArrayBufferView | undefined;
    if (data && typeof data === 'object') setTexture(target, `${target}/${level}`, data.byteLength);
    return (compressed as (...x: unknown[]) => void).apply(gl, a);
  } as GL['compressedTexImage2D'];
  const generateMipmap = gl.generateMipmap;
  gl.generateMipmap = (target: number) => {
    const tex = boundTexture(target);
    const m = tex && textureBytes.get(tex);
    if (m) {
      const base = [...m.entries()].filter(([k]) => k.endsWith('/0')).reduce((s, [, v]) => s + v, 0);
      totals.textures += base / 3 - (m.get('mips') ?? 0);
      m.set('mips', base / 3);
    }
    return generateMipmap.call(gl, target);
  };
  const deleteTexture = gl.deleteTexture;
  gl.deleteTexture = (t: WebGLTexture | null) => {
    const m = t && textureBytes.get(t);
    if (m) {
      for (const v of m.values()) totals.textures -= v;
      textureBytes.delete(t!);
    }
    return deleteTexture.call(gl, t);
  };
  if (typeof g.texStorage2D === 'function') {
    const texStorage2D = g.texStorage2D;
    g.texStorage2D = (target: number, levels: number, internal: number, w: number, h: number) => {
      setTexture(target, 'storage', w * h * pixelBytes(internal) * (levels > 1 ? 4 / 3 : 1) * (target === 0x8513 ? 6 : 1));
      return texStorage2D.call(g, target, levels, internal, w, h);
    };
    const texStorage3D = g.texStorage3D;
    g.texStorage3D = (target: number, levels: number, internal: number, w: number, h: number, d: number) => {
      setTexture(target, 'storage', w * h * d * pixelBytes(internal) * (levels > 1 ? 4 / 3 : 1));
      return texStorage3D.call(g, target, levels, internal, w, h, d);
    };
    const texImage3D = g.texImage3D;
    (g as WebGL2RenderingContext).texImage3D = function (this: WebGL2RenderingContext, ...a: unknown[]) {
      const [target, level, internal, w, h, d, , , type] = a as number[];
      if (w && h && d) setTexture(target, `${target}/${level}`, w * h * d * pixelBytes(internal, type));
      return (texImage3D as (...x: unknown[]) => void).apply(g, a);
    } as WebGL2RenderingContext['texImage3D'];
  }

  const setTarget = (bytes: number) => {
    const rb = renderbuffer !== undefined ? renderbuffer : (gl.getParameter(0x8ca7) as WebGLRenderbuffer | null);
    if (!rb) return;
    totals.targets += bytes - (targetBytes.get(rb) ?? 0);
    targetBytes.set(rb, bytes);
  };
  const renderbufferStorage = gl.renderbufferStorage;
  gl.renderbufferStorage = (target: number, internal: number, w: number, h: number) => {
    setTarget(w * h * pixelBytes(internal));
    return renderbufferStorage.call(gl, target, internal, w, h);
  };
  if (typeof g.renderbufferStorageMultisample === 'function') {
    const rsm = g.renderbufferStorageMultisample;
    g.renderbufferStorageMultisample = (target: number, samples: number, internal: number, w: number, h: number) => {
      setTarget(w * h * pixelBytes(internal) * Math.max(1, samples));
      return rsm.call(g, target, samples, internal, w, h);
    };
  }
  const deleteRenderbuffer = gl.deleteRenderbuffer;
  gl.deleteRenderbuffer = (rb: WebGLRenderbuffer | null) => {
    if (rb && targetBytes.has(rb)) {
      totals.targets -= targetBytes.get(rb)!;
      targetBytes.delete(rb);
    }
    return deleteRenderbuffer.call(gl, rb);
  };
  return totals;
}

/** The estimate as the crash report writes it. */
export function gpuMemoryText(m: GpuMemory): string {
  const mb = (n: number) => (n / 1048576).toFixed(0);
  return `~${mb(m.buffers + m.textures + m.targets)} MB (buffers ${mb(m.buffers)}, textures ${mb(m.textures)}, targets ${mb(m.targets)})`;
}
