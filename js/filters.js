// Photo filters of ตู้คิดถึง: the colour looks (สีจริง อุ่น เย็น ฟิล์ม ขาวดำ) and หน้าใส (smooth skin), drawn
// with WebGL 1 so the live preview and the saved photo go through the same shaders (what you see is what
// you get). Never CanvasRenderingContext2D.filter: Safari does not have it (plan, Global Constraints).
//
//   const f = createFilter(canvas, { onCanvas });
//   f.draw(source, { look: 'natural'|'warm'|'cool'|'film'|'bw', smooth: 0..100, mirror: boolean });
//   const bitmap = await f.toBitmap();   // the canvas as it is now
//   f.mode      'webgl' or 'plain';  f.canvas  the canvas drawn into;  f.frames  pictures drawn so far
//   f.destroy() frees the GPU memory (the canvas stays).
//
// draw() centre-crops the source (video, ImageBitmap, canvas or image) to the canvas shape, never
// stretching, and mirrors it left to right when asked. Size the canvas first; draw() follows its size.
//
// หน้าใส: an edge-preserving (bilateral) blur, worked out at quarter size in two passes for speed, mixed back
// only where the picture changes gently (skin), never across strong edges (eyes, hair, the outline), then
// a gentle lift of the darks and a soft glow. smooth scales all of it from 0 (the photo as shot) to 100.
//
// Look values (plan "Look on hold"): the strength of every look and of หน้าใส lives in css/theme.css as
// --photo-look-<id> and --photo-smooth. Without theme.css the looks fall back to neutral (สีจริง), except
// that ขาวดำ is always grey: that is what the name means, not a look value.
//
// When the WebGL context is lost (iOS drops it under memory pressure or when the app goes to the
// background, say for a LINE message) or a draw throws, the filter builds WebGL again on a fresh canvas
// and carries on with หน้าใส and the look, so one sheet never mixes smoothed and unsmoothed photos. A lost
// canvas cannot be used again, so the fresh one (same size, class and attributes) goes in the old one's
// place in the page and the filter calls onCanvas(newCanvas). Only when WebGL cannot be built again does
// the filter use the plain 2D crop for that picture: no error, no message. The colour look still applies
// per pixel there (so a black-and-white frame stays black and white); หน้าใส is skipped. From the plain
// picture it tries WebGL again every RETRY_MS, up to MAX_FAILED_REBUILDS times in a row, so a phone that
// keeps losing the context does not build a canvas for every picture. A phone that never had WebGL stays
// on the plain picture.
//
// This module does not touch the DOM at import time (Node unit tests import it).

import { coverCrop } from './layout.js';

export const LOOKS = Object.freeze(['natural', 'warm', 'cool', 'film', 'bw']);

/** Neutral settings of a look: the photo as shot. */
const NEUTRAL = Object.freeze({ temperature: 0, tint: 0, saturation: 1, contrast: 1, lift: 0, exposure: 0 });
/** หน้าใส with no theme.css: nothing happens (a look value, so it comes from theme.css). */
const NO_SMOOTH = Object.freeze({ radius: 0, range: 0.1, amount: 0, lift: 0, glow: 0 });
/** Luma weights (Rec. 601): how bright each channel looks; used for grey and for saturation. */
const LUMA = Object.freeze([0.299, 0.587, 0.114]);
const BLUR_TAPS = 3; // samples on each side of the centre in each blur pass
// The blur runs at 1/BLUR_DOWNSCALE of the picture's width and height: the blur is wider than its pixels,
// so nothing shows, and a phone (or a test machine without a GPU) keeps up at full camera size.
const BLUR_DOWNSCALE = 4;
/** After a WebGL rebuild that failed, wait this long before trying again (plain picture meanwhile). */
export const RETRY_MS = 2000;
/** Rebuilds in a row that failed before any picture was drawn; after this many, stay plain for good. */
export const MAX_FAILED_REBUILDS = 5;

// ---------- look values from theme.css ----------

/** "name 0.1 other -0.2" -> {name: 0.1, other: -0.2}. Unknown names are kept; bad numbers are skipped. */
export function parseParams(text) {
  const out = {};
  const re = /([a-z][a-z-]*)\s+(-?\d*\.?\d+(?:e-?\d+)?)/gi;
  let m;
  while ((m = re.exec(String(text || '')))) {
    const v = Number(m[2]);
    if (Number.isFinite(v)) out[m[1].toLowerCase()] = v;
  }
  return out;
}

function rootStyle() {
  if (typeof document === 'undefined' || !document.documentElement || typeof getComputedStyle !== 'function') return null;
  return getComputedStyle(document.documentElement);
}

const tokenCache = new Map();

/** A theme.css token parsed once it is there (an empty value is not cached: the CSS may still be loading). */
function themeParams(name) {
  if (tokenCache.has(name)) return tokenCache.get(name);
  const style = rootStyle();
  const raw = style ? style.getPropertyValue(name).trim() : '';
  const params = parseParams(raw);
  if (raw) tokenCache.set(name, params);
  return params;
}

/** The settings of a look: theme.css values over neutral. ขาวดำ is always fully grey. */
export function lookParams(look, params = look === 'natural' ? {} : themeParams(`--photo-look-${look}`)) {
  const p = { ...NEUTRAL };
  if (!LOOKS.includes(look) || look === 'natural') return p;
  for (const k of Object.keys(NEUTRAL)) if (Number.isFinite(params[k])) p[k] = params[k];
  if (look === 'bw') {
    p.saturation = 0;
    p.temperature = 0;
    p.tint = 0;
  }
  return p;
}

/** หน้าใส settings at 100 (theme.css --photo-smooth). */
export function smoothParams(params = themeParams('--photo-smooth')) {
  const p = { ...NO_SMOOTH };
  for (const k of Object.keys(NO_SMOOTH)) if (Number.isFinite(params[k])) p[k] = params[k];
  return p;
}

/**
 * The colour look as one affine step: out = M * rgb + offset (rgb in 0..1). M is row-major 3x3.
 * Order: temperature and tint, exposure, saturation, contrast (around mid grey), lift (raised blacks).
 * With saturation 0 every row of M is the same, so grey stays exactly grey.
 */
export function lookMatrix(p) {
  const gain = [(1 + p.temperature) * (1 + p.exposure), (1 - p.tint) * (1 + p.exposure), (1 - p.temperature) * (1 + p.exposure)];
  const s = p.saturation;
  const M = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) M.push(((1 - s) * LUMA[c] + (r === c ? s : 0)) * gain[c]);
  }
  // contrast c around 0.5, then lift l: out = l + (1 - l) * (c * (x - 0.5) + 0.5)
  const k = (1 - p.lift) * p.contrast;
  const off = p.lift + (1 - p.lift) * 0.5 * (1 - p.contrast);
  return { m: M.map((v) => v * k), offset: [off, off, off] };
}

/** True when the look leaves every pixel as it is. */
export function isIdentity({ m, offset }) {
  const id = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  return m.every((v, i) => Math.abs(v - id[i]) < 1e-6) && offset.every((v) => Math.abs(v) < 1e-6);
}

/** Applies a look matrix to RGBA bytes in place (the plain fallback). Grey rows give exactly grey. */
export function applyLookToPixels(data, { m, offset }) {
  const o0 = offset[0] * 255;
  const o1 = offset[1] * 255;
  const o2 = offset[2] * 255;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    data[i] = m[0] * r + m[1] * g + m[2] * b + o0; // Uint8ClampedArray rounds and clamps
    data[i + 1] = m[3] * r + m[4] * g + m[5] * b + o1;
    data[i + 2] = m[6] * r + m[7] * g + m[8] * b + o2;
  }
  return data;
}

function sizeOf(src) {
  if (src && src.videoWidth) return { w: src.videoWidth, h: src.videoHeight };
  if (src && src.displayWidth) return { w: src.displayWidth, h: src.displayHeight }; // VideoFrame
  return { w: (src && (src.naturalWidth || src.width)) || 0, h: (src && (src.naturalHeight || src.height)) || 0 };
}

function normalize(opts = {}) {
  const look = LOOKS.includes(opts.look) ? opts.look : 'natural';
  const smooth = Math.max(0, Math.min(100, Number(opts.smooth) || 0));
  return { look, smooth, mirror: Boolean(opts.mirror) };
}

// ---------- plain 2D path ----------

function plainRenderer(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  return {
    draw(source, { look, mirror }) {
      const { w, h } = sizeOf(source);
      if (!w || !h || !canvas.width || !canvas.height) return false;
      const c = coverCrop(w, h, canvas.width, canvas.height);
      ctx.save();
      if (mirror) {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(source, c.sx, c.sy, c.sw, c.sh, 0, 0, canvas.width, canvas.height);
      ctx.restore();
      const lm = lookMatrix(lookParams(look));
      if (!isIdentity(lm)) {
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        applyLookToPixels(img.data, lm);
        ctx.putImageData(img, 0, 0);
      }
      return true;
    },
    destroy() {},
  };
}

// ---------- WebGL path ----------

const VERTEX = `
attribute vec2 a_pos;
uniform vec4 u_crop;   // source rectangle in texture units: x, y, width, height
uniform float u_mirror;
varying vec2 v_src;    // where to read the source picture
varying vec2 v_gl;     // where to read a blur pass (same orientation as the output)
void main() {
  vec2 gl = a_pos * 0.5 + 0.5;
  v_gl = gl;
  vec2 uv = vec2(gl.x, 1.0 - gl.y);
  if (u_mirror > 0.5) uv.x = 1.0 - uv.x;
  v_src = u_crop.xy + uv * u_crop.zw;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const PRECISION = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

// One direction of the bilateral blur: neighbours count less the further away they are and the more
// their colour differs from the centre, so strong edges do not bleed.
const BLUR = `${PRECISION}
uniform sampler2D u_tex;
uniform vec2 u_step;
uniform float u_range2;  // 2 * range^2
uniform float u_useGl;   // 1: read at v_gl (second pass), 0: read the source at v_src
varying vec2 v_src;
varying vec2 v_gl;
void main() {
  vec2 p = u_useGl > 0.5 ? v_gl : v_src;
  vec3 c0 = texture2D(u_tex, p).rgb;
  vec3 sum = c0;
  float wsum = 1.0;
  for (int i = 1; i <= ${BLUR_TAPS}; i++) {
    float fi = float(i);
    float ws = exp(-fi * fi / ${(2 * (BLUR_TAPS / 2) ** 2).toFixed(1)});
    vec3 a = texture2D(u_tex, p + u_step * fi).rgb;
    vec3 b = texture2D(u_tex, p - u_step * fi).rgb;
    vec3 da = a - c0;
    vec3 db = b - c0;
    // Range weight 1 / (1 + d^2 / (2 range^2)): like a Gaussian for small steps, cheaper on phones.
    float wa = ws / (1.0 + dot(da, da) / u_range2);
    float wb = ws / (1.0 + dot(db, db) / u_range2);
    sum += a * wa + b * wb;
    wsum += wa + wb;
  }
  gl_FragColor = vec4(sum / wsum, 1.0);
}`;

const FINAL = `${PRECISION}
uniform sampler2D u_src;
uniform sampler2D u_blur;
uniform float u_mix;     // share of the smoothed picture where the picture is smooth (0 = off)
uniform vec2 u_edge;     // differences between these two still count as skin, fading out
uniform float u_lift;
uniform float u_glow;
uniform mat3 u_m;
uniform vec3 u_off;
varying vec2 v_src;
varying vec2 v_gl;
void main() {
  vec3 c = texture2D(u_src, v_src).rgb;
  if (u_mix > 0.0) {
    vec3 b = texture2D(u_blur, v_gl).rgb;
    vec3 d3 = abs(c - b);
    float d = max(max(d3.r, d3.g), d3.b);
    float k = 1.0 - smoothstep(u_edge.x, u_edge.y, d);
    c = mix(c, b, u_mix * k);
    c = 1.0 - (1.0 - c) * (1.0 - b * u_glow * k);
    c = c + u_lift * (1.0 - c);
  }
  gl_FragColor = vec4(clamp(u_m * c + u_off, 0.0, 1.0), 1.0);
}`;

const GL_ATTRS = Object.freeze({
  alpha: false,
  antialias: false,
  depth: false,
  stencil: false,
  premultipliedAlpha: false,
  preserveDrawingBuffer: true, // the picture can be read after the frame is shown (photos, tests, clips)
  failIfMajorPerformanceCaveat: false,
});

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`filters: shader did not compile: ${log}`);
  }
  return s;
}

function program(gl, fragment) {
  const p = gl.createProgram();
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.bindAttribLocation(p, 0, 'a_pos');
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`filters: program did not link: ${gl.getProgramInfoLog(p)}`);
  const uniforms = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    uniforms[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u: uniforms };
}

function texture(gl) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

function webglRenderer(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl', GL_ATTRS) || canvas.getContext('experimental-webgl', GL_ATTRS);
  } catch {
    gl = null;
  }
  if (!gl || gl.isContextLost()) return null;

  let lost = false;
  const onLost = (e) => {
    e.preventDefault();
    lost = true;
  };
  canvas.addEventListener('webglcontextlost', onLost);

  const blur = program(gl, BLUR);
  const fin = program(gl, FINAL);
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const srcTex = texture(gl);
  // Two small targets for the two blur passes.
  const targets = [0, 1].map(() => ({ tex: texture(gl), fb: gl.createFramebuffer(), w: 0, h: 0 }));

  function sizeTargets(w, h) {
    for (const t of targets) {
      if (t.w === w && t.h === h) continue;
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
      t.w = w;
      t.h = h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  sizeTargets(1, 1); // so the final pass never samples an empty texture while หน้าใส is off

  function setCommon(prog, crop, mirror) {
    gl.useProgram(prog.p);
    gl.uniform4f(prog.u.u_crop, crop[0], crop[1], crop[2], crop[3]);
    gl.uniform1f(prog.u.u_mirror, mirror ? 1 : 0);
  }

  return {
    get lost() {
      return lost || gl.isContextLost();
    },
    draw(source, { look, smooth, mirror }) {
      const { w: sw, h: sh } = sizeOf(source);
      const W = canvas.width;
      const H = canvas.height;
      if (!sw || !sh || !W || !H) return false;
      const c = coverCrop(sw, sh, W, H);
      const crop = [c.sx / sw, c.sy / sh, c.sw / sw, c.sh / sh];

      const sp = smoothParams();
      const a = smooth / 100;
      const mixAmount = sp.amount * a;
      const on = mixAmount > 0 && sp.radius > 0;
      const hw = Math.max(1, Math.round(W / BLUR_DOWNSCALE));
      const hh = Math.max(1, Math.round(H / BLUR_DOWNSCALE));
      if (on) sizeTargets(hw, hh); // before the upload: it binds other textures

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

      if (on) {
        // Blur size in output pixels, spread over BLUR_TAPS samples each side.
        const spacing = (sp.radius * a * Math.min(W, H)) / BLUR_TAPS;
        const range2 = 2 * sp.range * sp.range;
        // Pass 1: across, from the source (cropped and mirrored) into target 0.
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].fb);
        gl.viewport(0, 0, hw, hh);
        setCommon(blur, crop, mirror);
        gl.uniform1i(blur.u.u_tex, 0);
        gl.uniform2f(blur.u.u_step, (spacing / W) * crop[2], 0);
        gl.uniform1f(blur.u.u_range2, range2);
        gl.uniform1f(blur.u.u_useGl, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        // Pass 2: down, target 0 into target 1.
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets[1].fb);
        gl.bindTexture(gl.TEXTURE_2D, targets[0].tex);
        gl.uniform2f(blur.u.u_step, 0, spacing / H);
        gl.uniform1f(blur.u.u_useGl, 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      // Final pass: source + smoothed picture + colour look, onto the canvas.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      setCommon(fin, crop, mirror);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform1i(fin.u.u_src, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, targets[1].tex);
      gl.uniform1i(fin.u.u_blur, 1);
      gl.uniform1f(fin.u.u_mix, on ? mixAmount : 0);
      gl.uniform2f(fin.u.u_edge, sp.range * 0.5, sp.range * 1.5);
      gl.uniform1f(fin.u.u_lift, sp.lift * a);
      gl.uniform1f(fin.u.u_glow, sp.glow * a);
      const lm = lookMatrix(lookParams(look));
      const m = lm.m;
      // GLSL matrices are column-major.
      gl.uniformMatrix3fv(fin.u.u_m, false, [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
      gl.uniform3f(fin.u.u_off, lm.offset[0], lm.offset[1], lm.offset[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.activeTexture(gl.TEXTURE0);
      return !(lost || gl.isContextLost());
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', onLost);
      if (gl.isContextLost()) return;
      gl.deleteTexture(srcTex);
      for (const t of targets) {
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fb);
      }
      gl.deleteBuffer(quad);
      gl.deleteProgram(blur.p);
      gl.deleteProgram(fin.p);
    },
  };
}

// ---------- the filter ----------

/** A canvas like `old` (size, class, attributes) that has no context yet, in old's place in the page. */
function freshCanvas(old) {
  const doc = old.ownerDocument || document;
  const fresh = doc.createElement('canvas');
  for (const { name, value } of Array.from(old.attributes || [])) fresh.setAttribute(name, value);
  fresh.width = old.width;
  fresh.height = old.height;
  if (old.parentNode) old.replaceWith(fresh);
  return fresh;
}

/**
 * Draws camera pictures with a colour look and หน้าใส onto `canvas`. See the top of this file.
 * @param {HTMLCanvasElement} canvas
 * @param {{onCanvas?: (canvas: HTMLCanvasElement) => void, webgl?: boolean, retryMs?: number}} [options]
 *   onCanvas: called when the filter moves to a fresh canvas (after a lost WebGL context).
 *   webgl: false skips WebGL (the plain path from the start).
 *   retryMs: wait after a failed rebuild before trying WebGL again (tests shorten it).
 */
export function createFilter(canvas, { onCanvas, webgl = true, retryMs = RETRY_MS } = {}) {
  let current = canvas;
  let impl = null;
  let mode = 'plain';
  let frames = 0;
  let hadWebgl = false; // WebGL worked here once: worth building again after a loss
  let drewSinceBuild = false; // the current WebGL renderer has drawn at least one picture
  let failedRebuilds = 0; // rebuilds in a row that failed before drawing anything
  let nextRetryAt = 0;
  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

  function buildWebgl(target) {
    try {
      return webglRenderer(target);
    } catch (err) {
      // A shader that does not compile on this phone: use the plain picture rather than show an error.
      console.warn('filters: WebGL unavailable, using the plain picture', err && err.message);
      return null;
    }
  }

  /** The plain renderer on `current`, or on a fresh canvas when `current` already holds a WebGL context. */
  function usePlain() {
    impl = plainRenderer(current);
    if (!impl) {
      current = freshCanvas(current);
      impl = plainRenderer(current);
    }
    mode = 'plain';
  }

  function dropImpl() {
    if (impl && impl.destroy) {
      try {
        impl.destroy();
      } catch {
        // the context is gone; nothing to free
      }
    }
    impl = null;
  }

  function noteFailure() {
    if (drewSinceBuild) {
      // It had been working (the app went to the background, say): build again straight away.
      failedRebuilds = 0;
      nextRetryAt = 0;
    } else {
      failedRebuilds++;
      nextRetryAt = now() + retryMs;
    }
  }

  const retryDue = () => webgl && hadWebgl && failedRebuilds < MAX_FAILED_REBUILDS && now() >= nextRetryAt;

  /** WebGL again on a fresh canvas in the old one's place; the plain picture when that fails. */
  function rebuild() {
    dropImpl();
    current = freshCanvas(current);
    impl = buildWebgl(current);
    if (impl) {
      mode = 'webgl';
      drewSinceBuild = false;
    } else {
      failedRebuilds++;
      nextRetryAt = now() + retryMs;
      usePlain();
    }
    if (typeof onCanvas === 'function') onCanvas(current);
  }

  /** One WebGL draw: true or false as impl.draw says, or null when the context is gone or the draw threw. */
  function drawWebgl(source, o) {
    if (impl.lost) return null;
    let ok;
    try {
      ok = impl.draw(source, o);
    } catch (err) {
      console.warn('filters: WebGL draw failed, building it again', err && err.message);
      return null;
    }
    if (impl.lost) return null;
    if (ok) {
      drewSinceBuild = true;
      failedRebuilds = 0;
    }
    return ok;
  }

  if (webgl) {
    impl = buildWebgl(current);
    if (impl) {
      mode = 'webgl';
      hadWebgl = true;
    }
  }
  if (!impl) usePlain();
  if (current !== canvas && typeof onCanvas === 'function') onCanvas(current);

  return {
    get mode() {
      return mode;
    },
    get canvas() {
      return current;
    },
    get frames() {
      return frames;
    },
    draw(source, opts) {
      const o = normalize(opts);
      if (mode === 'plain' && retryDue()) rebuild(); // WebGL may be back (the app is in front again)
      // At most two WebGL tries per picture: the renderer as it is, then one fresh rebuild.
      for (let attempt = 0; mode === 'webgl' && attempt < 2; attempt++) {
        const ok = drawWebgl(source, o);
        if (ok !== null) {
          if (ok) frames++;
          return ok;
        }
        noteFailure(); // the context is gone (iOS memory pressure, the app went to the background) or broken
        if (attempt === 0 && retryDue()) rebuild();
        else {
          dropImpl();
          usePlain();
          if (typeof onCanvas === 'function') onCanvas(current);
        }
      }
      const ok = impl.draw(source, o);
      if (ok) frames++;
      return ok;
    },
    toBitmap() {
      return createImageBitmap(current);
    },
    destroy() {
      if (impl && impl.destroy) impl.destroy();
    },
  };
}
