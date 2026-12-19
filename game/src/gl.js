// Skyward Vale 3D renderer: a hand-written WebGL2 pipeline (no engine,
// no libraries, fully offline). Lit heightfield terrain with fog and a
// dawn sky, instanced pine forest and village, a modelled courier
// aircraft, glowing sky rings, a marked runway and soft clouds.
// The 2D HUD and instrument panel draw on an overlay canvas above it.

import { RINGS, WORLD } from './config.js';
import { terrainHeight, terrainColour, riverCentreX, hash2 } from './world.js';

/* ---------- small vector / matrix kit ---------- */

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a) => { const l = Math.hypot(...a) || 1; return scale(a, 1 / l); };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// Column-major 4x4 matrices, the WebGL way.
function matIdentity() { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
function matMul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function matPerspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2), nf = 1 / (near - far);
  return [f / aspect,0,0,0, 0,f,0,0, 0,0,(far + near) * nf,-1, 0,0,2 * far * near * nf,0];
}
function matLookAt(eye, centre, up) {
  const z = norm(sub(eye, centre));
  const x = norm(cross(up, z));
  const y = cross(z, x);
  return [
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ];
}
function matTranslate(x, y, z) {
  const m = matIdentity(); m[12] = x; m[13] = y; m[14] = z; return m;
}
function matScale(x, y, z) {
  const m = matIdentity(); m[0] = x; m[5] = y; m[10] = z; return m;
}
function matRotX(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1];
}
function matRotY(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1];
}
function matRotZ(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1];
}
function compose(...mats) { return mats.reduce(matMul, matIdentity()); }

/* ---------- camera (shared with the HUD objective marker) ---------- */

export function makeCamera(s, w, h, cockpit) {
  const fwd = [
    Math.sin(s.heading) * Math.cos(s.pitch),
    Math.sin(s.pitch),
    Math.cos(s.heading) * Math.cos(s.pitch),
  ];
  const right = norm(cross(fwd, [0, 1, 0]));
  const up0 = cross(right, fwd);
  const rollA = cockpit ? -s.roll : -s.roll * 0.55;
  const up = add(scale(up0, Math.cos(rollA)), scale(right, Math.sin(rollA)));
  const pos = [s.x, s.y, s.z];
  const eye = cockpit
    ? add(pos, add(scale(fwd, 1.5), scale(up0, 1.6)))
    : add(pos, add(scale(fwd, -36), scale(up0, 11)));
  const centre = add(pos, scale(fwd, cockpit ? 220 : 90));
  const aspect = w / h;
  const fov = cockpit ? 1.12 : 1.05;
  const view = matLookAt(eye, centre, up);
  const proj = matPerspective(fov, aspect, 0.5, 16000);
  return { eye, centre, up, fwd, view, proj, vp: matMul(proj, view), w, h };
}

// Project a world point to overlay-canvas pixels (null when behind).
export function project(cam, x, y, z) {
  const m = cam.vp;
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (cw <= 0.1) return null;
  return { x: (cx / cw * 0.5 + 0.5) * cam.w, y: (0.5 - cy / cw * 0.5) * cam.h, depth: cw };
}

/* ---------- shaders ---------- */

const MESH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec3 aCol;
layout(location=3) in vec2 aUv;
uniform mat4 uVp;
uniform mat4 uModel;
out vec3 vNorm; out vec3 vCol; out vec3 vWorld; out vec2 vUv;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vNorm = mat3(uModel) * aNorm;
  vCol = aCol;
  vUv = aUv;
  gl_Position = uVp * world;
}`;

const MESH_FS = `#version 300 es
precision highp float;
in vec3 vNorm; in vec3 vCol; in vec3 vWorld; in vec2 vUv;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uFogCol;
uniform vec3 uCamPos;
uniform float uFogDensity;
uniform float uEmissive;
uniform float uAlpha;
uniform float uSpec;
uniform sampler2D uTex;
uniform float uUseTex;
uniform vec3 uTint;
out vec4 outCol;
void main() {
  vec3 n = normalize(vNorm);
  vec3 base = vCol * uTint;
  if (uUseTex > 0.5) base *= texture(uTex, vUv).rgb;
  float diff = max(dot(n, uSunDir), 0.0);
  float hemi = 0.5 + 0.5 * n.y;
  // Procedural ground detail: patchwork fields on the valley floor,
  // fine grain everywhere, so terrain never reads as flat paint.
  float cellHash = fract(sin(dot(floor(vWorld.xz / 185.0), vec2(127.1, 311.7))) * 43758.5453);
  if (vWorld.y < 60.0 && n.y > 0.82 && uUseTex < 0.5) {
    vec3 fieldA = vec3(0.42, 0.62, 0.24);
    vec3 fieldB = vec3(0.72, 0.66, 0.30);
    vec3 fieldC = vec3(0.30, 0.54, 0.26);
    vec3 field = cellHash < 0.4 ? fieldA : (cellHash < 0.72 ? fieldC : fieldB);
    vec2 cellUv = fract(vWorld.xz / 185.0);
    float edge = smoothstep(0.0, 0.035, cellUv.x) * smoothstep(1.0, 0.965, cellUv.x)
               * smoothstep(0.0, 0.035, cellUv.y) * smoothstep(1.0, 0.965, cellUv.y);
    base = mix(base, field * (0.82 + cellHash * 0.3), 0.72 * edge);
    float rows = 0.94 + 0.06 * sin(vWorld.x * 1.4 + cellHash * 40.0);
    base *= rows;
  }
  float grain = fract(sin(dot(floor(vWorld.xz / 9.0), vec2(269.5, 183.3))) * 43758.5453);
  base *= 0.94 + grain * 0.11;
  vec3 col = base * (uSkyCol * (0.27 + 0.26 * hemi) + uSunCol * diff * 1.18);
  vec3 viewDir = normalize(uCamPos - vWorld);
  vec3 halfV = normalize(viewDir + uSunDir);
  col += uSunCol * pow(max(dot(n, halfV), 0.0), 42.0) * uSpec;
  col += base * uEmissive;
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogCol, clamp(fog, 0.0, 1.0));
  outCol = vec4(col, uAlpha);
}`;

const SKY_VS = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vP;
void main() { vP = aPos; gl_Position = vec4(aPos, 0.9999, 1.0); }`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vP;
uniform vec3 uFwd; uniform vec3 uRight; uniform vec3 uUp;
uniform float uTanFov; uniform float uAspect;
uniform vec3 uSunDir; uniform float uDawn; uniform float uTime;
out vec4 outCol;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 dir = normalize(uFwd + uRight * vP.x * uTanFov * uAspect + uUp * vP.y * uTanFov);
  float t = clamp(dir.y, -0.12, 1.0);
  vec3 horizon = mix(vec3(0.98, 0.72, 0.52), vec3(0.78, 0.86, 0.95), uDawn);
  vec3 zenith = mix(vec3(0.16, 0.30, 0.55), vec3(0.22, 0.45, 0.78), uDawn);
  vec3 col = mix(horizon, zenith, pow(clamp(t * 1.6, 0.0, 1.0), 0.62));
  float sunAmt = max(dot(dir, uSunDir), 0.0);
  col += vec3(1.0, 0.62, 0.34) * pow(sunAmt, 18.0) * (1.15 - uDawn * 0.55);
  col += vec3(1.0, 0.85, 0.62) * pow(sunAmt, 350.0) * 2.4;
  col += vec3(1.0, 0.95, 0.88) * smoothstep(0.9993, 0.9997, sunAmt) * 3.0;
  // Fading dawn stars high in the sky.
  vec2 sp = dir.xz / (0.35 + abs(dir.y)) * 42.0;
  float star = step(0.9985, hash(floor(sp))) * smoothstep(0.25, 0.75, dir.y) * (1.0 - uDawn);
  col += vec3(star * 0.75);
  outCol = vec4(col, 1.0);
}`;

const SPRITE_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in float aSize;
layout(location=2) in vec4 aCol;
uniform mat4 uVp;
uniform float uPixelScale;
out vec4 vCol;
void main() {
  vec4 clip = uVp * vec4(aPos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(aSize * uPixelScale / max(clip.w, 1.0), 1.0, 900.0);
  vCol = aCol;
}`;

const SPRITE_FS = `#version 300 es
precision highp float;
in vec4 vCol;
uniform sampler2D uTex;
uniform float uSoft;
out vec4 outCol;
void main() {
  vec2 uv = gl_PointCoord;
  float d = length(uv - 0.5) * 2.0;
  float a = texture(uTex, uv).a;
  a *= smoothstep(1.0, uSoft, d);
  outCol = vec4(vCol.rgb, vCol.a * a);
}`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(p));
  const uni = {};
  const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(p, i);
    uni[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { p, uni };
}

/* ---------- geometry builders (positions, normals, colours, uvs) ---------- */

class Geo {
  constructor() { this.pos = []; this.norm = []; this.col = []; this.uv = []; this.idx = []; }
  vert(p, n, c, uv = [0, 0]) {
    this.pos.push(...p); this.norm.push(...n); this.col.push(...c); this.uv.push(...uv);
    return this.pos.length / 3 - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  // Axis-aligned box centred at c with half-extents e, one flat colour.
  box(c, e, colour) {
    const faces = [
      [[1,0,0], [1,-1,-1],[1,1,-1],[1,1,1],[1,-1,1]],
      [[-1,0,0], [-1,-1,1],[-1,1,1],[-1,1,-1],[-1,-1,-1]],
      [[0,1,0], [-1,1,-1],[-1,1,1],[1,1,1],[1,1,-1]],
      [[0,-1,0], [-1,-1,1],[-1,-1,-1],[1,-1,-1],[1,-1,1]],
      [[0,0,1], [-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]],
      [[0,0,-1], [1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]],
    ];
    for (const [n, ...corners] of faces) {
      const ids = corners.map(([x, y, z]) =>
        this.vert([c[0] + x * e[0], c[1] + y * e[1], c[2] + z * e[2]], n, colour));
      this.quad(...ids);
    }
  }
  // Tapered box: front (z+) and back (z-) half-extents differ — wings, tails.
  taperBox(c, eFront, eBack, halfLen, colour) {
    const F = (x, y) => [c[0] + x * eFront[0], c[1] + y * eFront[1], c[2] + halfLen];
    const B = (x, y) => [c[0] + x * eBack[0], c[1] + y * eBack[1], c[2] - halfLen];
    const quads = [
      [[0,1,0], F(-1,1), B(-1,1), B(1,1), F(1,1)],
      [[0,-1,0], F(-1,-1), F(1,-1), B(1,-1), B(-1,-1)],
      [[1,0,0], F(1,-1), F(1,1), B(1,1), B(1,-1)],
      [[-1,0,0], F(-1,1), F(-1,-1), B(-1,-1), B(-1,1)],
      [[0,0,1], F(-1,-1), F(1,-1), F(1,1), F(-1,1)],
      [[0,0,-1], B(1,-1), B(-1,-1), B(-1,1), B(1,1)],
    ];
    for (const [n, ...pts] of quads) this.quad(...pts.map((p) => this.vert(p, n, colour)));
  }
  cone(c, r, h, colour, seg = 9) {
    const tip = this.vert([c[0], c[1] + h, c[2]], [0, 1, 0], colour);
    const ring = [];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2;
      const n = norm([Math.cos(a), r / h, Math.sin(a)]);
      ring.push(this.vert([c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r], n, colour));
    }
    for (let i = 0; i < seg; i++) this.tri(ring[i], ring[(i + 1) % seg], tip);
  }
  cylinder(c, r, h, colour, seg = 10) {
    const top = [], bot = [];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2, n = [Math.cos(a), 0, Math.sin(a)];
      top.push(this.vert([c[0] + n[0] * r, c[1] + h / 2, c[2] + n[2] * r], n, colour));
      bot.push(this.vert([c[0] + n[0] * r, c[1] - h / 2, c[2] + n[2] * r], n, colour));
    }
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      this.quad(bot[i], bot[j], top[j], top[i]);
    }
  }
  // Roof prism: ridge along z.
  roof(c, e, colour) {
    const [ex, ey, ez] = e;
    const L = [-ex, 0, -ez], R = [ex, 0, -ez], L2 = [-ex, 0, ez], R2 = [ex, 0, ez];
    const T = [0, ey, -ez], T2 = [0, ey, ez];
    const put = (p, n) => this.vert(add(c, p), n, colour);
    const nL = norm([-ey, ex, 0]), nR = norm([ey, ex, 0]);
    this.quad(put(L, nL), put(L2, nL), put(T2, nL), put(T, nL));
    this.quad(put(R2, nR), put(R, nR), put(T, nR), put(T2, nR));
    this.tri(put(L, [0,0,-1]), put(R, [0,0,-1]), put(T, [0,0,-1]));
    this.tri(put(R2, [0,0,1]), put(L2, [0,0,1]), put(T2, [0,0,1]));
  }
  torus(centre, R, r, colour, seg = 44, tube = 10) {
    const ids = [];
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2;
      const ringC = [centre[0] + Math.cos(a) * R, centre[1] + Math.sin(a) * R, centre[2]];
      const row = [];
      for (let j = 0; j <= tube; j++) {
        const b = j / tube * Math.PI * 2;
        const n = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)];
        row.push(this.vert(add(ringC, scale(n, r)), n, colour));
      }
      ids.push(row);
    }
    for (let i = 0; i < seg; i++) for (let j = 0; j < tube; j++)
      this.quad(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]);
  }
  // Lofted body through elliptical sections [{z, rx, ry, cy}] — fuselage.
  loft(sections, colourFn, seg = 14) {
    const rows = sections.map((sec) => {
      const row = [];
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * Math.PI * 2;
        const p = [Math.cos(a) * sec.rx, sec.cy + Math.sin(a) * sec.ry, sec.z];
        const n = norm([Math.cos(a) / Math.max(sec.rx, 0.01), Math.sin(a) / Math.max(sec.ry, 0.01), 0]);
        row.push(this.vert(p, n, colourFn(sec, a)));
      }
      return row;
    });
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < seg; j++)
        this.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]);
  }
  sphere(c, r, colour, seg = 12, rings = 8) {
    const rows = [];
    for (let i = 0; i <= rings; i++) {
      const phi = i / rings * Math.PI;
      const row = [];
      for (let j = 0; j <= seg; j++) {
        const th = j / seg * Math.PI * 2;
        const n = [Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th)];
        row.push(this.vert(
          [c[0] + n[0] * r[0], c[1] + n[1] * r[1], c[2] + n[2] * r[2]], n, colour));
      }
      rows.push(row);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++)
      this.quad(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
  }
  upload(gl) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = (data, loc, size) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    buf(this.pos, 0, 3); buf(this.norm, 1, 3); buf(this.col, 2, 3); buf(this.uv, 3, 2);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(this.idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: this.idx.length };
  }
}

function canvasTexture(gl, w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  return tex;
}

/* ---------- static world geometry ---------- */

function buildTerrain(gl) {
  const X0 = -3900, X1 = 3900, Z0 = -4800, Z1 = 5800, NX = 210, NZ = 260;
  const g = new Geo();
  const heights = [];
  for (let j = 0; j <= NZ; j++) {
    heights.push([]);
    for (let i = 0; i <= NX; i++) {
      const x = lerp(X0, X1, i / NX), z = lerp(Z0, Z1, j / NZ);
      heights[j].push(terrainHeight(x, z));
    }
  }
  const dx = (X1 - X0) / NX, dz = (Z1 - Z0) / NZ;
  const ids = [];
  for (let j = 0; j <= NZ; j++) {
    ids.push([]);
    for (let i = 0; i <= NX; i++) {
      const x = lerp(X0, X1, i / NX), z = lerp(Z0, Z1, j / NZ);
      const h = heights[j][i];
      const hx = heights[j][Math.min(NX, i + 1)] - heights[j][Math.max(0, i - 1)];
      const hz = heights[Math.min(NZ, j + 1)][i] - heights[Math.max(0, j - 1)][i];
      const n = norm([-hx / (2 * dx), 1, -hz / (2 * dz)]);
      const slope = Math.hypot(hx / (2 * dx), hz / (2 * dz));
      let c = hexRgb(terrainColour(x, z, h, slope));
      // Fine variation so fields and forest do not read as flat paint.
      const v = 0.92 + hash2(Math.floor(x / 46), Math.floor(z / 46)) * 0.16;
      const v2 = 0.96 + hash2(Math.floor(x / 13), Math.floor(z / 13)) * 0.08;
      c = c.map((k) => clamp(k * v * v2, 0, 1));
      if (h < 6) c = [0.10, 0.34, 0.48];           // river bed under water plane
      ids[j].push(g.vert([x, h, z], n, c));
    }
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++)
    g.quad(ids[j][i], ids[j + 1][i], ids[j + 1][i + 1], ids[j][i + 1]);
  return g.upload(gl);
}

function buildWater(gl) {
  const g = new Geo();
  const c = [0.16, 0.45, 0.62];
  const a = g.vert([-3900, 4.2, -4800], [0, 1, 0], c);
  const b = g.vert([3900, 4.2, -4800], [0, 1, 0], c);
  const d = g.vert([3900, 4.2, 5800], [0, 1, 0], c);
  const e = g.vert([-3900, 4.2, 5800], [0, 1, 0], c);
  g.quad(a, e, d, b);
  return g.upload(gl);
}

// Instanced scatter: one geometry, many transforms packed as mat4 rows
// in a texture-free attribute set (4 vec4 attributes, divisor 1).
function instancedMesh(gl, geo, transforms) {
  const base = geo.upload(gl);
  gl.bindVertexArray(base.vao);
  const data = new Float32Array(transforms.length * 16);
  transforms.forEach((m, i) => data.set(m, i * 16));
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (let k = 0; k < 4; k++) {
    gl.enableVertexAttribArray(4 + k);
    gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, 64, k * 16);
    gl.vertexAttribDivisor(4 + k, 1);
  }
  gl.bindVertexArray(null);
  return { vao: base.vao, count: base.count, instances: transforms.length };
}

function pineGeo() {
  const g = new Geo();
  const trunk = hexRgb('#5a4230');
  const greens = ['#2e5d3a', '#356b42', '#2a5436'].map(hexRgb);
  g.cylinder([0, 2.2, 0], 0.45, 4.4, trunk, 6);
  g.cone([0, 3.4, 0], 4.6, 9, greens[0], 9);
  g.cone([0, 8.2, 0], 3.5, 8, greens[1], 9);
  g.cone([0, 12.6, 0], 2.3, 6.5, greens[2], 9);
  return g;
}

function houseGeo(wallHex, roofHex) {
  const g = new Geo();
  g.box([0, 4, 0], [7, 4, 6], hexRgb(wallHex));
  g.roof([0, 8, 0], [8.2, 4.2, 7.2], hexRgb(roofHex));
  g.box([3.4, 10.6, -2], [0.9, 2.2, 0.9], hexRgb('#8a7a6a'));   // chimney
  // Lit windows on both long sides.
  const win = [1.0, 0.82, 0.45];
  for (const sx of [-1, 1]) for (const wz of [-3.4, 0, 3.4])
    g.box([sx * 7.06, 4.4, wz], [0.08, 1.15, 1.0], win);
  return g;
}

function buildScatter(gl) {
  const pines = [], housesA = [], housesB = [], barns = [];
  const cell = 95;
  for (let gx = -40; gx <= 40; gx++) for (let gz = -50; gz <= 60; gz++) {
    const r = hash2(gx * 3.1, gz * 7.7);
    const x = gx * cell + r * cell;
    const z = gz * cell + hash2(gx * 9.3, gz * 1.9) * cell;
    const h = terrainHeight(x, z);
    if (h > 52 && h < 320 && r > 0.22) {
      const s = 0.85 + r * 1.15;
      pines.push(compose(
        matTranslate(x, h - 0.5, z), matRotY(r * 6.28), matScale(s, s * (0.9 + r * 0.5), s)));
    } else if (h >= 13 && h <= 52 && r > 0.965 && Math.abs(x) > 260) {
      barns.push(compose(matTranslate(x, h, z), matRotY(r * 6.28), matScale(1.5, 1.3, 1.5)));
    }
  }
  const v = WORLD.village;
  for (let i = 0; i < 44; i++) {
    const x = v.x + (hash2(i, 41) - 0.5) * 780;
    const z = v.z + (hash2(i, 97) - 0.5) * 860;
    const s = 0.9 + hash2(i, 7) * 0.8;
    const m = compose(
      matTranslate(x, terrainHeight(x, z), z), matRotY(hash2(i, 13) * 3.14), matScale(s, s, s));
    (i % 2 ? housesA : housesB).push(m);
  }
  // A second hamlet on the west shore of Mirror Lake.
  for (let i = 0; i < 16; i++) {
    const x = -1560 + (hash2(i, 61) - 0.5) * 420;
    const z = 1180 + (hash2(i, 23) - 0.5) * 520;
    const s = 0.85 + hash2(i, 3) * 0.7;
    const m = compose(
      matTranslate(x, terrainHeight(x, z), z), matRotY(hash2(i, 17) * 3.14), matScale(s, s, s));
    (i % 2 ? housesB : housesA).push(m);
  }
  return {
    pines: instancedMesh(gl, pineGeo(), pines),
    housesA: instancedMesh(gl, houseGeo('#e8dcc4', '#9a4a38'), housesA),
    housesB: instancedMesh(gl, houseGeo('#dfe6ea', '#46586a'), housesB),
    barns: instancedMesh(gl, houseGeo('#a8432f', '#6e3a2a'), barns),
  };
}

function buildRunway(gl) {
  const rw = WORLD.runway;
  const tex = canvasTexture(gl, 256, 1024, (c, w, h) => {
    c.fillStyle = '#33383e'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
      c.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    c.fillStyle = '#e8edf0';
    c.fillRect(8, 0, 5, h); c.fillRect(w - 13, 0, 5, h);
    for (let y = 30; y < h - 30; y += 92) c.fillRect(w / 2 - 4, y, 8, 52);
    for (const endY of [18, h - 78]) {
      for (let i = 0; i < 6; i++) c.fillRect(26 + i * 36, endY, 20, 60);
    }
    c.font = 'bold 54px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText('36', w / 2, 168);
    c.save(); c.translate(w / 2, h - 118); c.rotate(Math.PI); c.fillText('18', 0, 0); c.restore();
  });
  const g = new Geo();
  const y = 30.6, hw = rw.width / 2, hl = rw.length / 2;
  const white = [1, 1, 1];
  const a = g.vert([rw.x - hw, y, rw.z - hl], [0, 1, 0], white, [0, 0]);
  const b = g.vert([rw.x + hw, y, rw.z - hl], [0, 1, 0], white, [1, 0]);
  const d = g.vert([rw.x + hw, y, rw.z + hl], [0, 1, 0], white, [1, 1]);
  const e = g.vert([rw.x - hw, y, rw.z + hl], [0, 1, 0], white, [0, 1]);
  g.quad(a, e, d, b);
  // Apron and taxiway slabs.
  const slab = hexRgb('#4a5058');
  g.box([rw.x + 150, 30.3, rw.z + 60], [105, 0.35, 150], slab);
  g.box([rw.x + 62, 30.3, rw.z + 60], [40, 0.35, 16], slab);
  const mesh = g.upload(gl);
  mesh.tex = tex;
  return mesh;
}

function buildAirfield(gl) {
  const rw = WORLD.runway;
  const g = new Geo();
  // Terminal with a glass band and a flat roof.
  g.box([rw.x + 205, 40, rw.z + 40], [42, 10, 26], hexRgb('#cfd6da'));
  g.box([rw.x + 163.4, 42, rw.z + 40], [0.5, 5.5, 23], [0.25, 0.45, 0.58]);
  g.box([rw.x + 205, 51.2, rw.z + 40], [46, 1.4, 30], hexRgb('#5a6672'));
  // Control tower.
  g.cylinder([rw.x + 268, 52, rw.z - 120], 5, 44, hexRgb('#e2e6e8'), 10);
  g.cylinder([rw.x + 268, 78, rw.z - 120], 8.5, 7, [0.22, 0.42, 0.56], 10);
  g.cone([rw.x + 268, 81.5, rw.z - 120], 9.5, 4, hexRgb('#46586a'), 10);
  // Hangars.
  for (const dz of [-210, 250]) {
    g.box([rw.x + 215, 38, rw.z + dz], [34, 8, 44], hexRgb('#7d8b94'));
    g.roof([rw.x + 215, 46, rw.z + dz], [36, 9, 46], hexRgb('#54626e'));
    g.box([rw.x + 180.6, 37, rw.z + dz], [0.5, 7, 30], hexRgb('#3c454e'));
  }
  // Fuel drums and crates on the apron.
  for (let i = 0; i < 9; i++) {
    const x = rw.x + 110 + hash2(i, 5) * 70, z = rw.z - 60 + hash2(i, 9) * 240;
    g.cylinder([x, 32.4, z], 1.6, 3.6, hexRgb(i % 2 ? '#c2571f' : '#2e7d6b'), 8);
  }
  // Bridge over the river at Mill Bridge.
  const bz = -950, bx = riverCentreX(bz);
  g.box([bx, 26, bz], [240, 3, 11], hexRgb('#8b9299'));
  for (const t of [-0.7, -0.25, 0.25, 0.7])
    g.box([bx + t * 240, 13, bz], [5, 13, 7], hexRgb('#6e767e'));
  for (const sx of [-1, 1]) g.box([bx, 30.5, bz + sx * 10.4], [240, 1.1, 0.7], hexRgb('#d7dde2'));
  return g.upload(gl);
}

/* ---------- the Aurora courier aircraft ---------- */

function buildAircraft(gl) {
  const g = new Geo();
  const white = hexRgb('#f2f5f7');
  const teal = hexRgb('#0e7d74');
  const orange = hexRgb('#e86a2a');
  const dark = hexRgb('#26313c');
  // Lofted fuselage, nose toward +z. Livery: teal belly band, orange cheatline.
  const sections = [
    { z: -9.5, rx: 0.32, ry: 0.55, cy: 0.55 },
    { z: -7.5, rx: 0.78, ry: 1.05, cy: 0.35 },
    { z: -4.5, rx: 1.28, ry: 1.5, cy: 0.12 },
    { z: -1.0, rx: 1.55, ry: 1.72, cy: 0 },
    { z: 2.5, rx: 1.58, ry: 1.75, cy: 0 },
    { z: 5.5, rx: 1.42, ry: 1.6, cy: 0.05 },
    { z: 8.0, rx: 1.08, ry: 1.22, cy: 0.12 },
    { z: 9.8, rx: 0.55, ry: 0.68, cy: 0.2 },
    { z: 10.6, rx: 0.12, ry: 0.16, cy: 0.24 },
  ];
  g.loft(sections, (sec, a) => {
    const y = Math.sin(a);
    if (y < -0.45) return teal;
    if (y > -0.45 && y < -0.08 && sec.z > -8) return orange;
    return white;
  }, 18);
  // Canopy: glossy dark bubble.
  g.sphere([0, 1.28, 3.6], [1.18, 0.95, 2.9], [0.10, 0.22, 0.34], 16, 10);
  // Main wing, tapered and slightly swept, teal tips.
  for (const sx of [-1, 1]) {
    const wing = new Geo();
    wing.taperBox([0, 0, 0], [5.4, 0.16], [3.1, 0.13], 1.55, white);
    mergeGeo(g, wing, compose(
      matTranslate(sx * 6.1, -0.55, 1.1), matRotY(sx * 0.10), matRotZ(sx * 0.045)));
    const tip = new Geo();
    tip.taperBox([0, 0, 0], [1.5, 0.15], [0.9, 0.12], 1.05, orange);
    mergeGeo(g, tip, compose(
      matTranslate(sx * 12.2, -0.28, 0.55), matRotY(sx * 0.10), matRotZ(sx * 0.045)));
    // Engine nacelle under each wing with a spinning prop added later.
    const nac = new Geo();
    nac.loft([
      { z: -2.6, rx: 0.42, ry: 0.5, cy: 0 },
      { z: -0.5, rx: 0.78, ry: 0.85, cy: 0 },
      { z: 1.8, rx: 0.82, ry: 0.88, cy: 0 },
      { z: 3.1, rx: 0.6, ry: 0.66, cy: 0.05 },
      { z: 3.7, rx: 0.2, ry: 0.24, cy: 0.08 },
    ], () => teal, 12);
    mergeGeo(g, nac, matTranslate(sx * 5.6, -1.25, 1.6));
  }
  // Tail: swept fin with orange flash, stabilisers.
  const fin = new Geo();
  fin.taperBox([0, 0, 0], [0.14, 1.5], [0.14, 2.5], 1.9, teal);
  mergeGeo(g, fin, compose(matTranslate(0, 2.4, -8.2), matRotX(-0.22)));
  const flash = new Geo();
  flash.taperBox([0, 0, 0], [0.16, 0.55], [0.16, 0.8], 1.2, orange);
  mergeGeo(g, flash, compose(matTranslate(0, 3.6, -8.7), matRotX(-0.22)));
  for (const sx of [-1, 1]) {
    const stab = new Geo();
    stab.taperBox([0, 0, 0], [2.5, 0.12], [1.5, 0.10], 0.95, white);
    mergeGeo(g, stab, compose(matTranslate(sx * 3.0, 0.75, -8.6), matRotY(sx * 0.12)));
  }
  // Cargo pod under the belly — she is a courier, after all.
  g.loft([
    { z: -3.4, rx: 0.5, ry: 0.45, cy: -2.05 },
    { z: -1.0, rx: 1.0, ry: 0.8, cy: -2.2 },
    { z: 2.6, rx: 1.0, ry: 0.8, cy: -2.2 },
    { z: 4.6, rx: 0.45, ry: 0.4, cy: -1.95 },
  ], () => orange, 12);
  // Aerials and pitot.
  g.cylinder([0, 2.5, -1.5], 0.05, 1.6, dark, 5);
  g.cylinder([1.5, -0.4, 8.6], 0.045, 1.8, dark, 5);
  return g.upload(gl);
}

function mergeGeo(dst, src, m) {
  const base = dst.pos.length / 3;
  for (let i = 0; i < src.pos.length; i += 3) {
    const p = [src.pos[i], src.pos[i + 1], src.pos[i + 2]];
    const n = [src.norm[i], src.norm[i + 1], src.norm[i + 2]];
    const tp = [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ];
    const tn = norm([
      m[0] * n[0] + m[4] * n[1] + m[8] * n[2],
      m[1] * n[0] + m[5] * n[1] + m[9] * n[2],
      m[2] * n[0] + m[6] * n[1] + m[10] * n[2],
    ]);
    dst.vert(tp, tn, [src.col[i], src.col[i + 1], src.col[i + 2]]);
  }
  for (const id of src.idx) dst.idx.push(base + id);
}

function buildProp(gl) {
  const g = new Geo();
  const dark = hexRgb('#1d262f');
  // Translucent blur disc behind the blades.
  const disc = new Geo();
  const centre = disc.vert([0, 0, -0.12], [0, 0, 1], [0.16, 0.19, 0.23]);
  const rim = [];
  for (let i = 0; i <= 24; i++) {
    const a = i / 24 * Math.PI * 2;
    rim.push(disc.vert([Math.cos(a) * 3.85, Math.sin(a) * 3.85, -0.12], [0, 0, 1], [0.16, 0.19, 0.23]));
  }
  for (let i = 0; i < 24; i++) disc.tri(centre, rim[i], rim[i + 1]);
  mergeGeo(g, disc, matIdentity());
  for (let i = 0; i < 3; i++) {
    const blade = new Geo();
    blade.taperBox([0, 1.9, 0], [0.34, 1.9], [0.16, 0.5], 0.07, dark);
    mergeGeo(g, blade, matRotZ(i * Math.PI * 2 / 3));
  }
  g.sphere([0, 0, 0.25], [0.42, 0.42, 0.75], hexRgb('#e86a2a'), 10, 7);
  return g.upload(gl);
}

function buildGear(gl) {
  const g = new Geo();
  const strut = hexRgb('#9aa7b1');
  const tyre = hexRgb('#151a1f');
  for (const sx of [-1, 1]) {
    g.cylinder([sx * 3.4, -2.6, 0.6], 0.16, 2.6, strut, 6);
    const wheel = new Geo();
    wheel.cylinder([0, 0, 0], 0.85, 0.5, tyre, 12);
    mergeGeo(g, wheel, compose(matTranslate(sx * 3.4, -4.0, 0.6), matRotZ(Math.PI / 2)));
    g.sphere([sx * 3.4, -4.0, 0.6], [0.34, 0.34, 0.34], strut, 8, 6);
  }
  g.cylinder([0, -2.5, 6.8], 0.14, 2.4, strut, 6);
  const nose = new Geo();
  nose.cylinder([0, 0, 0], 0.62, 0.4, tyre, 12);
  mergeGeo(g, nose, compose(matTranslate(0, -3.85, 6.8), matRotZ(Math.PI / 2)));
  return g.upload(gl);
}

function buildTurbine(gl) {
  const tower = new Geo();
  tower.cylinder([0, 34, 0], 1.7, 68, hexRgb('#e8ecee'), 10);
  tower.box([0, 69, -2.5], [2.2, 2.2, 5], hexRgb('#dfe5e8'));
  const rotor = new Geo();
  for (let i = 0; i < 3; i++) {
    const blade = new Geo();
    blade.taperBox([0, 15, 0], [1.5, 15], [0.35, 4], 0.35, hexRgb('#f2f5f7'));
    mergeGeo(rotor, blade, matRotZ(i * Math.PI * 2 / 3));
  }
  rotor.sphere([0, 0, 0.8], [2.4, 2.4, 2.4], hexRgb('#e8ecee'), 10, 8);
  return { tower: tower.upload(gl), rotor: rotor.upload(gl) };
}

const TURBINES = Array.from({ length: 7 }, (_, i) => {
  const z = 500 + i * 430;
  const x = riverCentreX(z) + 980 + hash2(i, 31) * 160;
  return { x, z, h: terrainHeight(x, z), phase: i * 1.3 };
});

/* ---------- renderer ---------- */

export function makeRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true });
  if (!gl) return null;
  const meshProg = program(gl, MESH_VS, MESH_FS);
  const skyProg = program(gl, SKY_VS, SKY_FS);
  const spriteProg = program(gl, SPRITE_VS, SPRITE_FS);
  // Instanced variant of the mesh shader.
  const instProg = program(gl, MESH_VS.replace(
    'uniform mat4 uModel;',
    'layout(location=4) in mat4 aInst;\nuniform mat4 uModel;')
    .replace('uModel * vec4(aPos, 1.0)', 'uModel * aInst * vec4(aPos, 1.0)')
    .replace('mat3(uModel) * aNorm', 'mat3(uModel) * mat3(aInst) * aNorm'), MESH_FS);

  const terrain = buildTerrain(gl);
  const water = buildWater(gl);
  const scatter = buildScatter(gl);
  const runway = buildRunway(gl);
  const airfield = buildAirfield(gl);
  const aircraft = buildAircraft(gl);
  const prop = buildProp(gl);
  const gear = buildGear(gl);
  const turbine = buildTurbine(gl);
  const ringGeos = RINGS.map((r) => {
    const g = new Geo();
    g.torus([0, 0, 0], r.r, 1.7, [1, 1, 1], 52, 10);
    return g.upload(gl);
  });
  const beamGeo = (() => {
    const g = new Geo();
    g.cylinder([0, 0, 0], 2.6, 620, [1, 1, 1], 12);
    return g.upload(gl);
  })();

  const softTex = canvasTexture(gl, 128, 128, (c, w, h) => {
    const grad = c.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = grad; c.fillRect(0, 0, w, h);
  });
  const cloudTex = canvasTexture(gl, 256, 256, (c) => {
    for (let i = 0; i < 46; i++) {
      const x = 48 + hash2(i, 3) * 160, y = 92 + hash2(i, 8) * 72;
      const r = 22 + hash2(i, 5) * 44;
      const grad = c.createRadialGradient(x, y, 1, x, y, r);
      grad.addColorStop(0, 'rgba(255,252,248,0.30)');
      grad.addColorStop(1, 'rgba(255,252,248,0)');
      c.fillStyle = grad;
      c.beginPath(); c.arc(x, y, r, 0, 6.29); c.fill();
    }
  });
  const clouds = [];
  for (let i = 0; i < 110; i++) {
    clouds.push({
      x: (hash2(i, 21) - 0.5) * 7600,
      y: 680 + hash2(i, 33) * 340,
      z: -4600 + hash2(i, 47) * 10200,
      size: 340 + hash2(i, 55) * 480,
      alpha: 0.34 + hash2(i, 71) * 0.36,
    });
  }

  const skyQuad = (() => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return vao;
  })();

  const spriteBuf = gl.createBuffer();
  const spriteVao = gl.createVertexArray();
  gl.bindVertexArray(spriteVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
  gl.bindVertexArray(null);

  function setLight(prog, env) {
    const u = prog.uni;
    gl.uniform3fv(u.uSunDir, env.sunDir);
    gl.uniform3fv(u.uSunCol, env.sunCol);
    gl.uniform3fv(u.uSkyCol, env.skyCol);
    gl.uniform3fv(u.uFogCol, env.fogCol);
    gl.uniform3fv(u.uCamPos, env.camPos);
    gl.uniform1f(u.uFogDensity, env.fogDensity);
  }
  function drawMesh(mesh, model, env, opts = {}) {
    const prog = opts.instanced ? instProg : meshProg;
    gl.useProgram(prog.p);
    gl.uniformMatrix4fv(prog.uni.uVp, false, env.vp);
    gl.uniformMatrix4fv(prog.uni.uModel, false, model);
    setLight(prog, env);
    gl.uniform1f(prog.uni.uEmissive, opts.emissive || 0);
    gl.uniform1f(prog.uni.uAlpha, opts.alpha ?? 1);
    gl.uniform1f(prog.uni.uSpec, opts.spec || 0);
    gl.uniform1f(prog.uni.uUseTex, mesh.tex ? 1 : 0);
    gl.uniform3fv(prog.uni.uTint, opts.tint || [1, 1, 1]);
    if (mesh.tex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, mesh.tex);
      gl.uniform1i(prog.uni.uTex, 0);
    }
    gl.bindVertexArray(mesh.vao);
    if (opts.instanced) gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0, mesh.instances);
    else gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }
  function drawSprites(list, env, tex, soft, additive) {
    if (!list.length) return;
    const data = new Float32Array(list.length * 8);
    list.forEach((p, i) => data.set([p.x, p.y, p.z, p.size, ...p.col], i * 8));
    gl.useProgram(spriteProg.p);
    gl.uniformMatrix4fv(spriteProg.uni.uVp, false, env.vp);
    gl.uniform1f(spriteProg.uni.uPixelScale, env.pixelScale);
    gl.uniform1f(spriteProg.uni.uSoft, soft);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(spriteProg.uni.uTex, 0);
    gl.bindVertexArray(spriteVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, list.length);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  function draw(s, cam, dawn, cockpit) {
    const w = canvas.width, h = canvas.height;
    gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    // Dawn environment: sun climbs and warms as `dawn` goes 0 -> 1.
    const sunEl = lerp(0.10, 0.62, dawn);
    const sunDir = norm([0.82, sunEl, 0.30]);
    const env = {
      vp: cam.vp,
      camPos: cam.eye,
      sunDir,
      sunCol: [lerp(1.05, 1.0, dawn), lerp(0.62, 0.92, dawn), lerp(0.42, 0.82, dawn)],
      skyCol: [lerp(0.55, 0.72, dawn), lerp(0.62, 0.80, dawn), lerp(0.85, 0.95, dawn)],
      fogCol: [lerp(0.88, 0.78, dawn), lerp(0.74, 0.85, dawn), lerp(0.66, 0.93, dawn)],
      fogDensity: 0.000092,
      pixelScale: h * 0.9,
    };
    // Sky dome pass.
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(skyProg.p);
    const right = norm(cross(cam.fwd, cam.up));
    gl.uniform3fv(skyProg.uni.uFwd, norm(sub(cam.centre, cam.eye)));
    gl.uniform3fv(skyProg.uni.uRight, right);
    gl.uniform3fv(skyProg.uni.uUp, cam.up);
    gl.uniform1f(skyProg.uni.uTanFov, Math.tan((cockpit ? 1.12 : 1.05) / 2));
    gl.uniform1f(skyProg.uni.uAspect, w / h);
    gl.uniform3fv(skyProg.uni.uSunDir, sunDir);
    gl.uniform1f(skyProg.uni.uDawn, dawn);
    gl.uniform1f(skyProg.uni.uTime, s.time);
    gl.bindVertexArray(skyQuad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    const I = matIdentity();
    drawMesh(terrain, I, env, { spec: 0.04 });
    // Water: translucent, sun-glittering.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    drawMesh(water, I, env, { alpha: 0.82, spec: 0.85 });
    gl.disable(gl.BLEND);
    drawMesh(runway, I, env, { spec: 0.06 });
    drawMesh(airfield, I, env, { spec: 0.12 });
    for (const key of ['pines', 'housesA', 'housesB', 'barns'])
      drawMesh(scatter[key], I, env, { instanced: true, spec: 0.03 });
    // Turbines with turning rotors.
    for (const t of TURBINES) {
      drawMesh(turbine.tower, matTranslate(t.x, t.h, t.z), env);
      drawMesh(turbine.rotor, compose(
        matTranslate(t.x, t.h + 69, t.z + 1.2),
        matRotY(-0.5), matRotZ(s.time * 0.9 + t.phase)), env);
    }
    // Sky rings: amber = next, teal = later, green = cleared.
    RINGS.forEach((r, i) => {
      const isNext = i === s.ring;
      const done = i < s.ring;
      const pulse = isNext ? 1 + Math.sin(s.time * 3.2) * 0.022 : 1;
      const col = done ? [0.25, 0.95, 0.55] : isNext ? [1.0, 0.72, 0.18] : [0.15, 0.85, 0.80];
      drawMesh(ringGeos[i], compose(
        matTranslate(r.x, r.y, r.z), matScale(pulse, pulse, pulse)),
        env, { emissive: isNext ? 1.6 : 0.9, spec: 0.2, tint: col });
      ringGlow.push({
        x: r.x, y: r.y, z: r.z, size: r.r * 1.9,
        col: [...col, isNext ? 0.16 : 0.07],
      });
      if (isNext) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
        drawMesh(beamGeo, matTranslate(r.x, r.y + 180, r.z), env,
          { emissive: 0.7, alpha: 0.10, tint: [1.0, 0.72, 0.18] });
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
    });
    // Aircraft (hidden in cockpit view; the panel and nose take over).
    const planeModel = compose(
      matTranslate(s.x, s.y, s.z),
      matRotY(s.heading), matRotX(-s.pitch), matRotZ(-s.roll));
    if (!cockpit) {
      drawMesh(aircraft, planeModel, env, { spec: 0.35 });
      if (s.gear) drawMesh(gear, planeModel, env, { spec: 0.2 });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (const sx of [-1, 1]) {
        drawMesh(prop, compose(planeModel,
          matTranslate(sx * 5.6, -1.17, 5.45),
          matRotZ(s.time * (14 + s.throttle * 46) * sx)), env, { spec: 0.3, alpha: 0.62 });
      }
      gl.disable(gl.BLEND);
    }
    // Clouds, ring glow, nav lights, approach lights, contrails.
    const cloudSprites = clouds.map((c) => ({
      x: c.x, y: c.y, z: c.z, size: c.size,
      col: [1.0, lerp(0.88, 0.99, dawn), lerp(0.82, 1.0, dawn), c.alpha],
    }));
    drawSprites(cloudSprites, env, cloudTex, 0.15, false);
    drawSprites(ringGlow.splice(0), env, softTex, 0.0, true);
    const lights = [];
    if (!cockpit) {
      const strobe = (s.time % 1.1) < 0.07 ? 1 : 0.12;
      const at = (lx, ly, lz) => {
        const m = planeModel;
        return {
          x: m[0] * lx + m[4] * ly + m[8] * lz + m[12],
          y: m[1] * lx + m[5] * ly + m[9] * lz + m[13],
          z: m[2] * lx + m[6] * ly + m[10] * lz + m[14],
        };
      };
      lights.push({ ...at(-13.4, -0.2, 0.5), size: 3.2, col: [1, 0.15, 0.1, 0.95] });
      lights.push({ ...at(13.4, -0.2, 0.5), size: 3.2, col: [0.1, 1, 0.35, 0.95] });
      lights.push({ ...at(0, 1.2, -9.6), size: 3.6, col: [1, 1, 1, strobe] });
      lights.push({ ...at(0, 4.9, -8.6), size: 2.6, col: [1, 0.2, 0.15, 0.9] });
    }
    // Runway edge and approach lights.
    const rw = WORLD.runway;
    for (let i = 0; i <= 14; i++) {
      const z = rw.z - rw.length / 2 + i * (rw.length / 14);
      for (const sx of [-1, 1])
        lights.push({ x: rw.x + sx * (rw.width / 2 + 3), y: 31.6, z, size: 2.4, col: [1, 0.9, 0.6, 0.9] });
    }
    for (let i = 1; i <= 7; i++)
      lights.push({ x: rw.x, y: 31.4, z: rw.z - rw.length / 2 - i * 62, size: 3.4, col: [1, 1, 1, 0.95] });
    drawSprites(lights, env, softTex, 0.0, true);
    // Wingtip contrails as fading sprite chains.
    if (!cockpit && s.trail && s.speed > 105) {
      const trail = [];
      s.trail.forEach((p, i) => {
        const fade = 1 - i / s.trail.length;
        for (const sx of [-1, 1]) {
          const rx = Math.cos(p.heading) * sx * 12.6;
          const rz = -Math.sin(p.heading) * sx * 12.6;
          trail.push({
            x: p.x + rx, y: p.y - 0.2 + Math.sin(p.roll) * sx * -2, z: p.z + rz,
            size: 2.2 + i * 0.55, col: [1, 1, 1, 0.30 * fade],
          });
        }
      });
      drawSprites(trail, env, softTex, 0.1, false);
    }
  }
  const ringGlow = [];
  return { draw };
}
