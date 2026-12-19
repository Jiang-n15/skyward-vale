// Heads-up display and instrument panel: altitude, speed and heading
// readouts, compass tape, attitude ball, lit round gauges, objective
// marker, minimap, warnings and the title / debrief screens.

import { RINGS, WORLD, KEYS_HELP } from './config.js';
import { headingDegrees, altitudeFeet, nextObjective } from './physics.js';
import { project } from './render.js';
import { riverCentreX } from './world.js';

const INK = '#eaf6ff';
const AMBER = '#ffc440';
const GREEN = '#53e0a0';

function chip(ctx, x, y, label, value, colour = INK) {
  ctx.fillStyle = 'rgba(8,22,38,0.72)';
  ctx.strokeStyle = 'rgba(140,210,255,0.55)';
  ctx.lineWidth = 1.4;
  roundRect(ctx, x, y, 148, 52, 10);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(170,215,245,0.95)';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 14, y + 20);
  ctx.fillStyle = colour;
  ctx.font = 'bold 25px system-ui, sans-serif';
  ctx.fillText(value, x + 14, y + 45);
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawHud(ctx, s, cam, w, h, cockpit = false) {
  const hdg = headingDegrees(s);
  // The three flight readouts, always on screen.
  chip(ctx, 18, 16, 'ALTITUDE', `${altitudeFeet(s).toLocaleString('en-US')} FT`);
  chip(ctx, 178, 16, 'AIRSPEED', `${Math.round(s.speed)} KT`, s.speed < 58 ? '#ff7a6b' : INK);
  chip(ctx, 338, 16, 'HEADING', `${String(Math.round(hdg)).padStart(3, '0')}°`);
  // Score and clock.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(8,22,38,0.72)';
  roundRect(ctx, w - 196, 16, 178, 52, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,255,0.55)'; ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(s.score.toLocaleString('en-US'), w - 34, 44);
  ctx.fillStyle = 'rgba(170,215,245,0.95)';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(`SCORE · ${formatTime(s.time)}`, w - 34, 62);

  drawCompass(ctx, s, w, hdg);
  drawObjectiveMarker(ctx, s, cam, w, h);
  drawReticle(ctx, s, w, h);
  drawBars(ctx, s, h, cockpit);
  drawMinimap(ctx, s, w, h, cockpit);
  drawWarnings(ctx, s, w, h);
  if (s.message && s.time < s.messageUntil) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(8,22,38,0.65)';
    const tw = ctx.measureText(s.message).width + 44;
    roundRect(ctx, w / 2 - tw / 2, h * 0.2, tw, 48, 12); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(s.message, w / 2, h * 0.2 + 33);
  }
}

function formatTime(t) {
  const m = Math.floor(t / 60), sec = Math.floor(t % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function drawCompass(ctx, s, w, hdg) {
  const cx = w / 2, y = 30, span = 300;
  ctx.fillStyle = 'rgba(8,22,38,0.72)';
  roundRect(ctx, cx - span / 2, 14, span, 44, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,255,0.55)'; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - span / 2 + 4, 16, span - 8, 40); ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const x = cx + (((deg - hdg + 540) % 360) - 180) * 2.6;
    ctx.strokeStyle = 'rgba(220,240,255,0.8)';
    ctx.lineWidth = deg % 30 === 0 ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, y + 14); ctx.lineTo(x, y + (deg % 30 === 0 ? 2 : 8)); ctx.stroke();
    if (deg % 30 === 0) {
      ctx.fillStyle = INK;
      ctx.font = 'bold 15px system-ui, sans-serif';
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || String(deg / 10).padStart(2, '0');
      ctx.fillText(label, x, y - 2);
    }
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx - 8, 58); ctx.lineTo(cx + 8, 58); ctx.lineTo(cx, 48);
  ctx.closePath(); ctx.fill();
}

function drawObjectiveMarker(ctx, s, cam, w, h) {
  const obj = nextObjective(s);
  const dist = Math.hypot(s.x - obj.x, s.y - obj.y, s.z - obj.z);
  const p = project(cam, obj.x, obj.y, obj.z);
  ctx.textAlign = 'center';
  if (p && p.x > 30 && p.x < w - 30 && p.y > 80 && p.y < h - 150) {
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 3;
    ctx.shadowColor = AMBER; ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 20); ctx.lineTo(p.x + 15, p.y);
    ctx.lineTo(p.x, p.y + 20); ctx.lineTo(p.x - 15, p.y);
    ctx.closePath(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(`${(dist / 1000).toFixed(1)} km`, p.x, p.y + 42);
  } else {
    // Edge arrow pointing toward the objective.
    const bearing = Math.atan2(obj.x - s.x, obj.z - s.z);
    let rel = bearing - s.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const ax = w / 2 + Math.sin(rel) * w * 0.36;
    const ay = h * 0.34 - Math.cos(rel) * 60;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rel);
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(0, -24); ctx.lineTo(15, 12); ctx.lineTo(0, 4); ctx.lineTo(-15, 12);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(`${(dist / 1000).toFixed(1)} km`, ax, ay + 38);
  }
  // Objective banner under the compass.
  ctx.font = 'bold 19px system-ui, sans-serif';
  const label = obj.label;
  const tw = ctx.measureText(label).width + 40;
  ctx.fillStyle = 'rgba(8,22,38,0.72)';
  roundRect(ctx, w / 2 - tw / 2, 70, tw, 36, 10); ctx.fill();
  ctx.fillStyle = INK;
  ctx.fillText(label, w / 2, 94);
}

function drawReticle(ctx, s, w, h) {
  const cx = w / 2, cy = h * 0.46;
  ctx.strokeStyle = 'rgba(120,255,190,0.9)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, cy, 17, 0, 6.29); ctx.stroke();
  for (const [dx, dy] of [[-34, 0], [34, 0], [0, -34]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * 0.62, cy + dy * 0.62);
    ctx.lineTo(cx + dx, cy + dy);
    ctx.stroke();
  }
  // Flight-path marker drifts with pitch and bank.
  const fx = cx - Math.sin(s.roll) * 46;
  const fy = cy + s.pitch * 90;
  ctx.strokeStyle = AMBER;
  ctx.beginPath(); ctx.arc(fx, fy, 8, 0, 6.29); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(fx - 22, fy); ctx.lineTo(fx - 9, fy);
  ctx.moveTo(fx + 9, fy); ctx.lineTo(fx + 22, fy);
  ctx.stroke();
}

function drawBars(ctx, s, h, cockpit) {
  const lift = cockpit ? h * 0.13 : 0;
  const rows = [
    ['THROTTLE', s.throttle, GREEN],
    ['FUEL', s.fuel / 100, s.fuel < 22 ? '#ff7a6b' : AMBER],
    ['HULL', 1 - s.damage / 100, s.damage > 55 ? '#ff7a6b' : '#7fd4ff'],
  ];
  rows.forEach(([label, frac, colour], i) => {
    const y = h - 196 - lift + i * 34;
    ctx.fillStyle = 'rgba(8,22,38,0.72)';
    roundRect(ctx, 18, y, 208, 27, 8); ctx.fill();
    ctx.fillStyle = 'rgba(170,215,245,0.95)';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, 30, y + 18);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, 108, y + 7, 104, 13, 6); ctx.fill();
    ctx.fillStyle = colour;
    if (frac > 0.01) { roundRect(ctx, 108, y + 7, 104 * Math.min(1, frac), 13, 6); ctx.fill(); }
  });
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillStyle = s.gear ? GREEN : 'rgba(220,240,255,0.75)';
  ctx.fillText(s.gear ? '● GEAR DOWN' : '○ GEAR UP', 24, h - 210 - lift);
  ctx.fillStyle = s.flaps ? GREEN : 'rgba(220,240,255,0.75)';
  ctx.fillText(s.flaps ? '● FLAPS' : '○ FLAPS', 140, h - 210 - lift);
}

function drawMinimap(ctx, s, w, h, cockpit) {
  const size = 168, x0 = w - size - 18, y0 = h - size - 152 - (cockpit ? h * 0.13 : 0);
  ctx.fillStyle = 'rgba(8,26,34,0.78)';
  roundRect(ctx, x0, y0, size, size, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,255,0.55)'; ctx.stroke();
  const map = (x, z) => [
    x0 + size / 2 + x * 0.021,
    y0 + size - 14 - (z + 2900) * 0.021,
  ];
  // River.
  ctx.strokeStyle = '#3f9fd0';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let z = -2900; z <= 4400; z += 220) {
    const [mx, my] = map(riverCentreX(z), z);
    z === -2900 ? ctx.moveTo(mx, my) : ctx.lineTo(mx, my);
  }
  ctx.stroke();
  // Rings and runway.
  RINGS.forEach((ring, i) => {
    const [mx, my] = map(ring.x, ring.z);
    ctx.strokeStyle = i < s.ring ? 'rgba(120,255,190,0.5)' : i === s.ring ? AMBER : 'rgba(160,220,255,0.8)';
    ctx.lineWidth = i === s.ring ? 3 : 2;
    ctx.beginPath(); ctx.arc(mx, my, i === s.ring ? 7 : 5, 0, 6.29); ctx.stroke();
  });
  const [rx, ry] = map(WORLD.runway.x, WORLD.runway.z);
  ctx.fillStyle = '#f4f6f8';
  ctx.fillRect(rx - 3, ry - 12, 6, 24);
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.fillText('VALE FIELD', rx + 8, ry + 4);
  // Aircraft arrow.
  const [ax, ay] = map(s.x, s.z);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(s.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6, 8); ctx.lineTo(0, 4); ctx.lineTo(-6, 8);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(170,215,245,0.95)';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('N', x0 + 10, y0 + 20);
}

function drawWarnings(ctx, s, w, h) {
  const warnings = [];
  if (s.speed < 58 && s.mode === 'flying') warnings.push(['STALL — nose down, add power', '#ff7a6b']);
  if (s.fuel < 18 && s.mode === 'flying') warnings.push(['LOW FUEL', AMBER]);
  if (s.ring >= RINGS.length && !s.gear && s.mode === 'flying') warnings.push(['GEAR UP — press G to land', AMBER]);
  warnings.forEach(([text, colour], i) => {
    ctx.textAlign = 'center';
    ctx.font = 'bold 21px system-ui, sans-serif';
    const tw = ctx.measureText(text).width + 40;
    const y = h * 0.62 + i * 44;
    ctx.fillStyle = 'rgba(60,10,8,0.72)';
    roundRect(ctx, w / 2 - tw / 2, y, tw, 38, 10); ctx.fill();
    ctx.strokeStyle = colour; ctx.stroke();
    ctx.fillStyle = colour;
    ctx.fillText(text, w / 2, y + 26);
  });
}

// Lit instrument panel across the bottom of the screen: attitude ball,
// altimeter, airspeed, heading gyro, vertical speed and engine gauges.
export function drawPanel(ctx, s, w, h, cockpit) {
  const panelH = cockpit ? h * 0.3 : h * 0.17;
  const y0 = h - panelH;
  const g = ctx.createLinearGradient(0, y0, 0, h);
  g.addColorStop(0, '#2a3644'); g.addColorStop(0.12, '#18222e'); g.addColorStop(1, '#0d141d');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, y0 + panelH * 0.34);
  ctx.quadraticCurveTo(w / 2, y0 - panelH * 0.22, w, y0 + panelH * 0.34);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,64,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  const cy = y0 + panelH * 0.5;
  const r = panelH * 0.33;
  const gauges = [
    { x: 0.3, label: 'AIRSPEED KT', draw: () => needleGauge(ctx, s.speed / 260, '#7fd4ff', r) },
    { x: 0.42, label: 'ATTITUDE', draw: () => attitudeBall(ctx, s, r) },
    { x: 0.54, label: 'ALTIMETER FT', draw: () => needleGauge(ctx, (altitudeFeet(s) % 1000) / 1000, AMBER, r) },
    { x: 0.66, label: 'HEADING', draw: () => headingGyro(ctx, s, r) },
    { x: 0.78, label: 'VERT SPEED', draw: () => needleGauge(ctx, 0.5 + (s.verticalSpeed || 0) / 44, GREEN, r) },
  ];
  for (const gauge of gauges) {
    const gx = w * gauge.x;
    ctx.save();
    ctx.translate(gx, cy);
    ctx.fillStyle = '#0a1018';
    ctx.strokeStyle = '#4d6076';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.shadowColor = 'rgba(255,196,64,0.55)';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = 'rgba(255,214,130,0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, 6.29); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 0, 6.29); ctx.clip();
    gauge.draw();
    ctx.restore();
    ctx.fillStyle = 'rgba(220,238,252,0.92)';
    ctx.font = `bold ${Math.max(10, r * 0.24)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(gauge.label, gx, cy + r + 15);
  }
  // Engine readouts on the panel edges.
  ctx.textAlign = 'left';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = GREEN;
  ctx.fillText(`N1 ${Math.round(24 + s.throttle * 76)}%`, w * 0.045, cy - 8);
  ctx.fillStyle = AMBER;
  ctx.fillText(`EGT ${Math.round(410 + s.throttle * 390)}°C`, w * 0.045, cy + 18);
  ctx.textAlign = 'right';
  ctx.fillStyle = s.gear ? GREEN : 'rgba(220,240,255,0.7)';
  ctx.fillText(s.gear ? 'GEAR ●●●' : 'GEAR ○○○', w * 0.955, cy - 8);
  ctx.fillStyle = '#7fd4ff';
  ctx.fillText(`WIND 270°/${s.wind} KT`, w * 0.955, cy + 18);
}

function needleGauge(ctx, frac, colour, r = 54) {
  ctx.strokeStyle = 'rgba(220,240,255,0.75)';
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
    ctx.lineWidth = i % 5 === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
    ctx.lineTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86);
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + Math.min(1, Math.max(0, frac)) * Math.PI * 1.5;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 4;
  ctx.shadowColor = colour; ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(-Math.cos(a) * r * 0.18, -Math.sin(a) * r * 0.18);
  ctx.lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#eaf6ff';
  ctx.beginPath(); ctx.arc(0, 0, 5, 0, 6.29); ctx.fill();
}

function attitudeBall(ctx, s, r) {
  ctx.save();
  ctx.rotate(s.roll);
  ctx.translate(0, s.pitch * r * 1.1);
  ctx.fillStyle = '#3f8fd2';
  ctx.fillRect(-r, -r * 1.6, r * 2, r * 1.6);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-r, 0, r * 2, r * 1.6);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke();
  ctx.lineWidth = 1.6;
  for (const d of [-0.45, -0.22, 0.22, 0.45]) {
    ctx.beginPath(); ctx.moveTo(-r * 0.3, d * r); ctx.lineTo(r * 0.3, d * r); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, 0); ctx.lineTo(-r * 0.16, 0); ctx.lineTo(0, r * 0.14);
  ctx.lineTo(r * 0.16, 0); ctx.lineTo(r * 0.55, 0);
  ctx.stroke();
}

function headingGyro(ctx, s, r) {
  const hdg = headingDegrees(s);
  ctx.save();
  ctx.rotate(-s.heading);
  ctx.fillStyle = INK;
  ctx.font = `bold ${r * 0.34}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (const [deg, label] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']]) {
    const a = deg * Math.PI / 180 - Math.PI / 2;
    ctx.fillText(label, Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62 + r * 0.12);
  }
  ctx.strokeStyle = 'rgba(220,240,255,0.7)';
  for (let d = 0; d < 360; d += 30) {
    const a = d * Math.PI / 180 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
    ctx.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.92); ctx.lineTo(-7, -r * 0.72); ctx.lineTo(7, -r * 0.72);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = `bold ${r * 0.3}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, 0, r * 0.42);
}

export function drawTitle(ctx, s, w, h) {
  ctx.fillStyle = 'rgba(6,16,30,0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.min(84, w * 0.075)}px system-ui, sans-serif`;
  ctx.shadowColor = 'rgba(20,80,140,0.8)';
  ctx.shadowBlur = 24;
  ctx.fillText('SKYWARD VALE', w / 2, h * 0.24);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd98a';
  ctx.font = `bold ${Math.min(30, w * 0.028)}px system-ui, sans-serif`;
  ctx.fillText('A U R O R A   C O U R I E R', w / 2, h * 0.24 + 46);
  ctx.fillStyle = INK;
  ctx.font = `${Math.min(21, w * 0.02)}px system-ui, sans-serif`;
  ctx.fillText('Thread eight sky rings over the river valley, mind your fuel,', w / 2, h * 0.24 + 92);
  ctx.fillText('then bring the cargo home to Vale Field.', w / 2, h * 0.24 + 122);
  // Controls card.
  const cardW = Math.min(560, w * 0.86), cardH = 252;
  const x0 = w / 2 - cardW / 2, y0 = h * 0.52;
  ctx.fillStyle = 'rgba(8,22,38,0.82)';
  roundRect(ctx, x0, y0, cardW, cardH, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,255,0.6)'; ctx.stroke();
  ctx.font = '16px system-ui, sans-serif';
  KEYS_HELP.forEach(([key, what], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = x0 + 28 + col * cardW / 2;
    const y = y0 + 42 + row * 36;
    ctx.textAlign = 'left';
    ctx.fillStyle = AMBER;
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(key, x, y);
    ctx.fillStyle = INK;
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(what, x + 104, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = GREEN;
  ctx.font = 'bold 25px system-ui, sans-serif';
  const pulse = 0.65 + Math.sin(s.time * 3.4) * 0.35;
  ctx.globalAlpha = pulse;
  ctx.fillText('Press ENTER or click to fly', w / 2, y0 + cardH + 52);
  ctx.globalAlpha = 1;
}

export function drawDebrief(ctx, s, w, h) {
  ctx.fillStyle = 'rgba(6,16,30,0.58)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  const landed = s.mode === 'landed';
  ctx.fillStyle = landed ? GREEN : '#ff8a7a';
  ctx.font = `900 ${Math.min(64, w * 0.06)}px system-ui, sans-serif`;
  ctx.fillText(landed ? 'CARGO DELIVERED' : 'SORTIE LOST', w / 2, h * 0.3);
  ctx.fillStyle = INK;
  ctx.font = '24px system-ui, sans-serif';
  if (landed) ctx.fillText(`Landing grade  ${s.landingGrade}`, w / 2, h * 0.3 + 52);
  ctx.fillText(`Rings ${s.ringsHit}/${RINGS.length}   ·   Time ${formatTime(s.time)}   ·   Fuel left ${Math.round(s.fuel)}%`, w / 2, h * 0.3 + 96);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(`SCORE  ${s.score.toLocaleString('en-US')}`, w / 2, h * 0.3 + 162);
  ctx.fillStyle = INK;
  ctx.font = 'bold 23px system-ui, sans-serif';
  ctx.fillText('Press R or ENTER to fly again', w / 2, h * 0.3 + 224);
}
