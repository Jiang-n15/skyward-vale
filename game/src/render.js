// Renderer: a hand-built perspective camera over the valley mesh,
// billboarded pines and houses, glowing sky rings, the runway with its
// approach lights, and the Aurora courier herself in chase view.

import { RINGS, WORLD } from './config.js';
import { terrainHeight, terrainColour, scatterNear, hash2 } from './world.js';

export function makeCamera(s, w, h, cockpit) {
  const back = cockpit ? 2 : 40;
  const up = cockpit ? 2.2 : 13;
  const fx = Math.sin(s.heading) * Math.cos(s.pitch);
  const fy = Math.sin(s.pitch);
  const fz = Math.cos(s.heading) * Math.cos(s.pitch);
  const cam = {
    x: s.x - fx * back, y: s.y - fy * back + up, z: s.z - fz * back,
    fx, fy, fz, w, h, focal: Math.min(w, h) * 1.18,
    roll: s.roll * (cockpit ? 0.92 : 0.55),
  };
  // Right and up axes, rolled with the aircraft so banks feel physical.
  let rx = Math.cos(s.heading), ry = 0, rz = -Math.sin(s.heading);
  let ux = -Math.sin(s.heading) * Math.sin(s.pitch);
  let uy = Math.cos(s.pitch);
  let uz = -Math.cos(s.heading) * Math.sin(s.pitch);
  const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
  cam.rx = rx * cr + ux * sr; cam.ry = ry * cr + uy * sr; cam.rz = rz * cr + uz * sr;
  cam.ux = ux * cr - rx * sr; cam.uy = uy * cr - ry * sr; cam.uz = uz * cr - rz * sr;
  return cam;
}

export function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const depth = dx * cam.fx + dy * cam.fy + dz * cam.fz;
  if (depth < 4) return null;
  const right = dx * cam.rx + dy * cam.ry + dz * cam.rz;
  const up = dx * cam.ux + dy * cam.uy + dz * cam.uz;
  return {
    x: cam.w / 2 + right / depth * cam.focal,
    y: cam.h / 2 - up / depth * cam.focal,
    depth, scale: cam.focal / depth,
  };
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f);
  const g = Math.min(255, ((n >> 8) & 255) * f);
  const b = Math.min(255, (n & 255) * f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function drawSky(ctx, s, w, h, dawn) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  if (dawn > 0.6) {          // golden hour for the landing shot
    g.addColorStop(0, '#35507e'); g.addColorStop(0.42, '#c97e5a');
    g.addColorStop(0.62, '#f2b879'); g.addColorStop(1, '#8a6a58');
  } else {                   // clear morning
    g.addColorStop(0, '#2f6fb4'); g.addColorStop(0.45, '#7db8dd');
    g.addColorStop(0.68, '#cfe8f2'); g.addColorStop(1, '#e8f0e4');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Sun with a soft halo, fixed in the east.
  const sunX = w * (0.72 + Math.sin(s.heading) * 0.18), sunY = h * (dawn > 0.6 ? 0.4 : 0.2);
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, h * 0.42);
  halo.addColorStop(0, 'rgba(255,244,200,0.95)');
  halo.addColorStop(0.18, 'rgba(255,220,150,0.45)');
  halo.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath(); ctx.arc(sunX, sunY, h * 0.032, 0, 6.29); ctx.fill();
}

export function drawClouds(ctx, cam, s) {
  for (let i = 0; i < 46; i++) {
    const cx = (hash2(i, 5) - 0.5) * 9000 + Math.floor(s.x / 9000) * 9000;
    const cz = (hash2(i, 11) - 0.5) * 9000 + Math.floor(s.z / 9000) * 9000;
    const cy = 620 + hash2(i, 23) * 260;
    const p = project(cam, cx, cy, cz);
    if (!p || p.depth > 7000) continue;
    const r = 130 * p.scale * (0.7 + hash2(i, 3));
    if (r < 6) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    for (let k = 0; k < 5; k++) {
      const ox = (k - 2) * r * 0.52, oy = Math.sin(k * 2.1 + i) * r * 0.14;
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, r * (0.55 - Math.abs(k - 2) * 0.09), r * 0.3, 0, 0, 6.29);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(190,210,228,0.5)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + r * 0.22, r * 1.15, r * 0.2, 0, 0, 6.29);
    ctx.fill();
  }
}

export function drawTerrain(ctx, cam, s, dawn) {
  const step = 105, extent = 2500;
  const gx0 = Math.floor((cam.x - extent) / step), gx1 = Math.ceil((cam.x + extent) / step);
  const gz0 = Math.floor((cam.z - extent) / step), gz1 = Math.ceil((cam.z + extent) / step);
  const quads = [];
  for (let gx = gx0; gx < gx1; gx++) {
    for (let gz = gz0; gz < gz1; gz++) {
      const x = gx * step, z = gz * step;
      const corners = [
        [x, z], [x + step, z], [x + step, z + step], [x, z + step],
      ].map(([px, pz]) => {
        const ph = terrainHeight(px, pz);
        return { p: project(cam, px, ph, pz), h: ph };
      });
      if (corners.some(c => !c.p)) continue;
      const depth = corners.reduce((a, c) => a + c.p.depth, 0) / 4;
      if (depth > 5200) continue;
      const midH = corners.reduce((a, c) => a + c.h, 0) / 4;
      const slope = Math.max(...corners.map(c => c.h)) - Math.min(...corners.map(c => c.h));
      let colour = terrainColour(x + step / 2, z + step / 2, midH, slope / step);
      const fog = Math.min(0.72, depth / 5200);
      const light = 0.86 + Math.min(0.3, slope / 160) + (dawn > 0.6 ? -0.08 : 0.06);
      quads.push({ corners, depth, colour: shade(colour, light), fog });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) {
    ctx.beginPath();
    q.corners.forEach((c, i) => i ? ctx.lineTo(c.p.x, c.p.y) : ctx.moveTo(c.p.x, c.p.y));
    ctx.closePath();
    ctx.fillStyle = q.colour;
    ctx.fill();
    ctx.strokeStyle = q.colour;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    if (q.fog > 0.04) {
      ctx.fillStyle = dawn > 0.6
        ? `rgba(238,190,150,${q.fog * 0.75})`
        : `rgba(205,228,242,${q.fog * 0.8})`;
      ctx.fill();
    }
  }
}

function poly(ctx, points, fill) {
  ctx.beginPath();
  points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawRunway(ctx, cam, s) {
  const rw = WORLD.runway;
  if (Math.hypot(cam.x - rw.x, cam.z - rw.z) > 2900) return;
  const hw = rw.width / 2, hl = rw.length / 2;
  const corner = (dx, dz, lift = 0.6) => project(cam, rw.x + dx, 30 + lift, rw.z + dz);
  const slab = [corner(-hw, -hl), corner(hw, -hl), corner(hw, hl), corner(-hw, hl)];
  if (slab.some(p => !p)) return;
  poly(ctx, slab, '#3c4148');
  // Threshold bars and centreline dashes.
  ctx.fillStyle = '#f4f6f8';
  for (let i = -3; i <= 3; i++) {
    if (!i) continue;
    const bar = [corner(i * 6.4 - 1.6, -hl + 14), corner(i * 6.4 + 1.6, -hl + 14),
      corner(i * 6.4 + 1.6, -hl + 52), corner(i * 6.4 - 1.6, -hl + 52)];
    if (bar.every(p => p)) poly(ctx, bar, '#f4f6f8');
  }
  for (let dz = -hl + 80; dz < hl - 40; dz += 64) {
    const dash = [corner(-1.1, dz), corner(1.1, dz), corner(1.1, dz + 34), corner(-1.1, dz + 34)];
    if (dash.every(p => p)) poly(ctx, dash, '#eef2f5');
  }
  // Edge and approach lights, blinking in sequence toward the threshold.
  for (let dz = -hl - 320; dz <= hl; dz += 52) {
    for (const side of [-1, 1]) {
      const p = corner(side * (hw + 5), dz, 1.4);
      if (!p) continue;
      const chase = dz < -hl && ((s.time * 2.4 + dz / 52) % 6) < 1.4;
      ctx.fillStyle = dz < -hl ? (chase ? '#ffffff' : '#ffd98a') : '#ffe9a8';
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, 2.6 * p.scale), 0, 6.29); ctx.fill();
    }
  }
  // Hangar and control tower beside the apron.
  drawBuilding(ctx, cam, rw.x + 150, rw.z + 120, 74, 26, 44, '#8a4f3d', '#5d3628');
  drawBuilding(ctx, cam, rw.x + 118, rw.z - 60, 22, 58, 22, '#d8dde2', '#37506b');
}

function drawBuilding(ctx, cam, x, z, wdt, hgt, dep, wall, roof) {
  const base = terrainHeight(x, z);
  const c = (dx, dy, dz) => project(cam, x + dx, base + dy, z + dz);
  const faces = [
    { pts: [c(-wdt / 2, 0, -dep / 2), c(wdt / 2, 0, -dep / 2), c(wdt / 2, hgt, -dep / 2), c(-wdt / 2, hgt, -dep / 2)], fill: shade(wall, 0.82) },
    { pts: [c(wdt / 2, 0, -dep / 2), c(wdt / 2, 0, dep / 2), c(wdt / 2, hgt, dep / 2), c(wdt / 2, hgt, -dep / 2)], fill: shade(wall, 0.62) },
    { pts: [c(-wdt / 2, hgt, -dep / 2), c(wdt / 2, hgt, -dep / 2), c(wdt / 2, hgt, dep / 2), c(-wdt / 2, hgt, dep / 2)], fill: roof },
  ];
  for (const f of faces) if (f.pts.every(p => p)) poly(ctx, f.pts, f.fill);
}

export function drawScatter(ctx, cam, s) {
  const items = scatterNear(cam.x, cam.z, 2100)
    .map(it => ({ ...it, p: project(cam, it.x, it.h, it.z) }))
    .filter(it => it.p && it.p.depth < 3400)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const it of items) {
    const { p } = it;
    if (it.kind === 'pine') {
      const hgt = 30 * it.s * p.scale;
      if (hgt < 3) continue;
      ctx.fillStyle = '#5a4230';
      ctx.fillRect(p.x - hgt * 0.03, p.y - hgt * 0.22, hgt * 0.06, hgt * 0.22);
      for (let tier = 0; tier < 3; tier++) {
        const tw = hgt * (0.42 - tier * 0.1);
        const ty = p.y - hgt * (0.18 + tier * 0.27);
        poly(ctx, [
          { x: p.x - tw, y: ty }, { x: p.x + tw, y: ty },
          { x: p.x, y: ty - hgt * 0.42 },
        ], ['#2f5d3a', '#386b42', '#427a4b'][tier]);
      }
    } else if (it.kind === 'house' || it.kind === 'barn') {
      const wdt = (it.kind === 'barn' ? 30 : 20) * it.s * p.scale;
      if (wdt < 4) continue;
      const hgt = wdt * 0.55;
      ctx.fillStyle = it.kind === 'barn' ? '#9c4a38' : '#e8ddc8';
      ctx.fillRect(p.x - wdt / 2, p.y - hgt, wdt, hgt);
      poly(ctx, [
        { x: p.x - wdt * 0.62, y: p.y - hgt }, { x: p.x + wdt * 0.62, y: p.y - hgt },
        { x: p.x, y: p.y - hgt * 1.65 },
      ], it.kind === 'barn' ? '#6e3325' : '#7a4a3a');
      ctx.fillStyle = '#ffd98a';
      ctx.fillRect(p.x - wdt * 0.28, p.y - hgt * 0.72, wdt * 0.16, hgt * 0.3);
      ctx.fillRect(p.x + wdt * 0.14, p.y - hgt * 0.72, wdt * 0.16, hgt * 0.3);
    } else if (it.kind === 'turbine') {
      const hgt = 88 * p.scale;
      if (hgt < 8) continue;
      ctx.strokeStyle = '#eef2f5';
      ctx.lineWidth = Math.max(1.4, hgt * 0.035);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - hgt); ctx.stroke();
      const hubY = p.y - hgt;
      for (let b = 0; b < 3; b++) {
        const a = s.time * 1.5 + it.phase + b * 2.094;
        ctx.beginPath();
        ctx.moveTo(p.x, hubY);
        ctx.lineTo(p.x + Math.cos(a) * hgt * 0.42, hubY + Math.sin(a) * hgt * 0.42);
        ctx.stroke();
      }
    }
  }
}

export function drawRings(ctx, cam, s) {
  RINGS.forEach((ring, i) => {
    if (i < s.ring || i > s.ring + 1) return;
    const active = i === s.ring;
    const centre = project(cam, ring.x, ring.y, ring.z);
    if (!centre) return;
    // Ring plane faces the route (normal along z), drawn as a projected circle.
    const pts = [];
    for (let k = 0; k <= 40; k++) {
      const a = k / 40 * Math.PI * 2;
      const p = project(cam, ring.x + Math.cos(a) * ring.r, ring.y + Math.sin(a) * ring.r, ring.z);
      if (p) pts.push(p);
    }
    if (pts.length < 8) return;
    const pulse = active ? 0.75 + Math.sin(s.time * 4) * 0.25 : 0.4;
    ctx.beginPath();
    pts.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath();
    ctx.strokeStyle = active ? `rgba(255,196,64,${pulse})` : 'rgba(140,220,255,0.45)';
    ctx.lineWidth = Math.max(2, ring.r * centre.scale * 0.09);
    ctx.shadowColor = active ? '#ffb62e' : '#6fd3ff';
    ctx.shadowBlur = active ? 22 : 8;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1, ring.r * centre.scale * 0.028);
    ctx.stroke();
    // Guide lights around the rim.
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2 + s.time * (active ? 0.9 : 0.2);
      const p = project(cam, ring.x + Math.cos(a) * ring.r, ring.y + Math.sin(a) * ring.r, ring.z);
      if (!p) continue;
      ctx.fillStyle = active ? '#fff3c4' : '#cfefff';
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, 3.2 * p.scale), 0, 6.29); ctx.fill();
    }
  });
}

export function drawContrails(ctx, cam, s) {
  if (s.speed < 105) return;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    let started = false;
    s.trail.forEach((t, i) => {
      const wx = t.x + Math.cos(t.heading) * side * 17;
      const wz = t.z - Math.sin(t.heading) * side * 17;
      const p = project(cam, wx, t.y - 1 + i * 0.12, wz);
      if (!p) return;
      started ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      started = true;
    });
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

// The Aurora courier in chase view: swept wings, twin glowing engines,
// glass canopy, aurora livery stripes and blinking navigation lights.
export function drawAircraft(ctx, s, w, h) {
  const cx = w / 2;
  const cy = h * 0.645 + Math.sin(s.time * 2.1) * 3 - s.pitch * h * 0.05;
  const u = Math.min(w, h) / 685;      // design unit
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-s.roll * 0.72);
  ctx.scale(u, u);
  // Engine glow and exhaust.
  for (const side of [-1, 1]) {
    const glow = ctx.createRadialGradient(side * 46, 34, 2, side * 46, 34, 46);
    glow.addColorStop(0, `rgba(140,220,255,${0.55 + s.throttle * 0.4})`);
    glow.addColorStop(1, 'rgba(140,220,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(side * 46, 40, 46, 0, 6.29); ctx.fill();
  }
  // Main wings with aurora tips.
  for (const side of [-1, 1]) {
    const wing = ctx.createLinearGradient(0, 0, side * 250, 60);
    wing.addColorStop(0, '#dfe7ee'); wing.addColorStop(0.7, '#aebfd0'); wing.addColorStop(1, '#37b58a');
    poly(ctx, [
      { x: side * 18, y: -6 }, { x: side * 252, y: 52 }, { x: side * 258, y: 68 },
      { x: side * 120, y: 58 }, { x: side * 26, y: 44 },
    ], wing);
    ctx.strokeStyle = 'rgba(40,70,95,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 60, 12); ctx.lineTo(side * 190, 56);
    ctx.moveTo(side * 120, 58); ctx.lineTo(side * 150, 34);
    ctx.stroke();
    // Engine nacelle.
    const nac = ctx.createLinearGradient(side * 30, 0, side * 62, 0);
    nac.addColorStop(0, '#8fa6ba'); nac.addColorStop(0.5, '#e6edf3'); nac.addColorStop(1, '#7d95ab');
    ctx.fillStyle = nac;
    ctx.beginPath();
    ctx.ellipse(side * 46, 26, 17, 30, side * 0.1, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = '#22384c';
    ctx.beginPath(); ctx.ellipse(side * 46, 50, 12, 8, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#9fe4ff';
    ctx.beginPath(); ctx.ellipse(side * 46, 50, 7, 4.6, 0, 0, 6.29); ctx.fill();
    // Navigation light: red left, green right, strobing.
    const strobe = (s.time * 1.4 + (side > 0 ? 0.5 : 0)) % 1 < 0.12;
    ctx.fillStyle = side < 0 ? '#ff4b4b' : '#3dff7a';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = strobe ? 26 : 9;
    ctx.beginPath(); ctx.arc(side * 256, 60, strobe ? 6 : 4.4, 0, 6.29); ctx.fill();
    ctx.shadowBlur = 0;
  }
  // Tailplane and fin.
  for (const side of [-1, 1]) {
    poly(ctx, [
      { x: side * 10, y: 74 }, { x: side * 104, y: 104 }, { x: side * 108, y: 114 },
      { x: side * 18, y: 98 },
    ], '#b9c9d8');
  }
  const fin = ctx.createLinearGradient(0, -10, 0, 96);
  fin.addColorStop(0, '#37b58a'); fin.addColorStop(0.55, '#2b7fb8'); fin.addColorStop(1, '#274b73');
  poly(ctx, [
    { x: -7, y: 96 }, { x: -4, y: 6 }, { x: 4, y: -16 }, { x: 9, y: 96 },
  ], fin);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SV', 1, 44);
  // Fuselage.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, '#93a9bd'); body.addColorStop(0.32, '#f2f6fa');
  body.addColorStop(0.55, '#ffffff'); body.addColorStop(1, '#8499ad');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.bezierCurveTo(26, -96, 34, -40, 32, 30);
  ctx.bezierCurveTo(30, 82, 16, 112, 0, 116);
  ctx.bezierCurveTo(-16, 112, -30, 82, -32, 30);
  ctx.bezierCurveTo(-34, -40, -26, -96, 0, -118);
  ctx.fill();
  // Aurora cheatline sweeping along the hull.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = side < 0 ? '#37b58a' : '#2b9fd8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(side * 12, -92);
    ctx.bezierCurveTo(side * 30, -30, side * 29, 44, side * 15, 102);
    ctx.stroke();
  }
  // Canopy glass with a sky reflection.
  const glass = ctx.createLinearGradient(-18, -104, 18, -52);
  glass.addColorStop(0, '#bfe9ff'); glass.addColorStop(0.45, '#2b6ea8'); glass.addColorStop(1, '#122f4a');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -108);
  ctx.bezierCurveTo(17, -96, 20, -70, 15, -50);
  ctx.bezierCurveTo(8, -40, -8, -40, -15, -50);
  ctx.bezierCurveTo(-20, -70, -17, -96, 0, -108);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-6, -86, 4.5, 13, 0.35, 0, 6.29);
  ctx.fill();
  // Cargo pod and registration.
  ctx.fillStyle = '#e8b23a';
  ctx.beginPath(); ctx.ellipse(0, 66, 15, 24, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#274b73';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText('SV-01', 0, 70);
  // Landing gear when lowered.
  if (s.gear) {
    ctx.strokeStyle = '#33424f';
    ctx.lineWidth = 5;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 24, 58); ctx.lineTo(side * 34, 96); ctx.stroke();
      ctx.fillStyle = '#1c262f';
      ctx.beginPath(); ctx.ellipse(side * 35, 102, 8, 11, 0, 0, 6.29); ctx.fill();
    }
    ctx.beginPath(); ctx.moveTo(0, -66); ctx.lineTo(0, -34); ctx.stroke();
  }
  ctx.restore();
}
