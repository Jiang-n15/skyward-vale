// Skyward Vale — Aurora Courier.
// A complete original 3D flight game: chase and cockpit cameras over a
// river valley at dawn, eight sky rings, fuel and hull management, and
// a graded landing. Hand-written WebGL2, no engine or libraries; runs
// offline from static files; keyboard and mouse.

import { newSortie, stepFlight, say } from './physics.js';
import { makeCamera, makeRenderer } from './gl.js';
import { drawHud, drawPanel, drawTitle, drawDebrief } from './hud.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { RINGS } from './config.js';

const canvas = document.getElementById('game');
const overlay = document.getElementById('overlay');
const ctx = overlay.getContext('2d');
const renderer = makeRenderer(canvas);
const status = document.getElementById('status');
const audio = makeAudio();
let state = newSortie();
let cockpit = false;
let dawn = 0.25;
let lastWarning = 0;

function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  overlay.width = canvas.width;
  overlay.height = canvas.height;
}
addEventListener('resize', resize);
resize();

// Screenshot poses: ?shot=cover|cockpit|landing|valley freezes a
// composed moment of real gameplay for the entry's screenshots.
const shot = new URLSearchParams(location.search).get('shot');
if (shot) setupShot(shot);

function setupShot(name) {
  state.mode = 'flying';
  if (name === 'cover') {
    Object.assign(state, { x: -120, y: 300, z: -2320, heading: 0.05, pitch: 0.02, roll: -0.16, speed: 146, throttle: 0.78, score: 0, ring: 0, time: 6 });
    say(state, 'Ring 1 · River Bend ahead');
  } else if (name === 'cockpit') {
    cockpit = true;
    Object.assign(state, { x: 55, y: 322, z: 170, heading: 0.13, pitch: 0.02, roll: 0.16, speed: 158, throttle: 0.82, score: 4250, ring: 3, ringsHit: 3, fuel: 81, time: 74 });
    say(state, 'Pine Shelf ring clear  +1,340');
  } else if (name === 'landing') {
    dawn = 0.9;
    Object.assign(state, { x: -38, y: 138, z: 2520, heading: 0.035, pitch: -0.045, roll: 0.05, speed: 96, throttle: 0.34, score: 11850, ring: 8, ringsHit: 8, fuel: 46, gear: true, flaps: true, time: 168 });
    say(state, 'Vale Field · gear down, cleared to land');
  } else if (name === 'valley') {
    Object.assign(state, { x: -520, y: 430, z: 980, heading: 0.42, pitch: -0.02, roll: 0.44, speed: 171, throttle: 0.9, score: 7300, ring: 5, ringsHit: 5, fuel: 63, time: 121 });
    say(state, 'Mirror Lake ring clear  +1,460');
  }
  for (let i = 0; i < 40; i++) {
    state.trail.push({
      x: state.x - Math.sin(state.heading) * i * 9,
      y: state.y + i * 0.4,
      z: state.z - Math.cos(state.heading) * i * 9,
      roll: state.roll, heading: state.heading,
    });
  }
}

function startSortie() {
  state = newSortie();
  state.mode = 'flying';
  dawn = 0.25;
  say(state, 'Aurora Courier airborne — first ring ahead');
  status.textContent = 'Sortie started. Fly through the rings and land at Vale Field.';
}

const input = makeInput(overlay, {
  click() {
    audio.start();
    if (state.mode === 'title' || state.mode === 'landed' || state.mode === 'crashed') startSortie();
  },
  key(code) {
    audio.start();
    if (code === 'Enter' && state.mode !== 'flying') startSortie();
    else if (code === 'KeyR' && state.mode !== 'title') startSortie();
    else if (code === 'KeyC') cockpit = !cockpit;
    else if (code === 'KeyG' && state.mode === 'flying') {
      state.gear = !state.gear;
      audio.gear();
      say(state, state.gear ? 'Landing gear down' : 'Landing gear up');
    } else if (code === 'KeyF' && state.mode === 'flying') {
      state.flaps = !state.flaps;
      say(state, state.flaps ? 'Flaps set' : 'Flaps up');
    } else if (code === 'KeyP' && (state.mode === 'flying' || state.mode === 'paused')) {
      state.mode = state.mode === 'flying' ? 'paused' : 'flying';
    }
  },
});

function autopilot() {
  // Gentle demo flight behind the title screen.
  const ring = RINGS[state.ring % RINGS.length];
  const bearing = Math.atan2(ring.x - state.x, ring.z - state.z);
  let rel = Math.atan2(Math.sin(bearing - state.heading), Math.cos(bearing - state.heading));
  return {
    roll: Math.max(-0.7, Math.min(0.7, rel * 1.6)),
    pitch: Math.max(-0.4, Math.min(0.4, (ring.y - state.y) / 220)),
    throttle: state.throttle < 0.74 ? 0.4 : 0,
    boost: false, brake: false,
  };
}

let last = performance.now();
function frame(nowMs) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  const w = canvas.width, h = canvas.height;

  if (!shot) {
    const events = [];
    if (state.mode === 'flying') stepFlight(state, input.read(nowMs / 1000), dt, events);
    else if (state.mode === 'title') {
      const keepMode = state.mode;
      stepFlight(state, autopilot(), dt, events);
      state.mode = keepMode;
      if (state.z > 2900) { const t = state.time; state = newSortie(); state.time = t; }
    }
    for (const e of events) {
      if (e.type === 'ring') { audio.ring(); status.textContent = `${e.name} ring clear.`; }
      if (e.type === 'landed') { audio.landed(); status.textContent = 'Landed. Cargo delivered.'; }
      if (e.type === 'crashed') { audio.crashed(); status.textContent = 'Crashed. Press R to fly again.'; }
    }
    if (state.mode === 'flying' && state.speed < 58 && nowMs / 1000 - lastWarning > 1.6) {
      lastWarning = nowMs / 1000;
      audio.warning();
    }
    audio.update(state);
  } else {
    state.time += dt; // keep lights and gauges alive in shot poses
  }

  const cam = makeCamera(state, w, h, cockpit);
  if (renderer) renderer.draw(state, cam, dawn, cockpit);
  ctx.clearRect(0, 0, w, h);
  drawVignette(w, h);
  if (cockpit) drawCockpitFrame(w, h);
  drawPanel(ctx, state, w, h, cockpit);
  drawHud(ctx, state, cam, w, h, cockpit);
  if (state.mode === 'title') drawTitle(ctx, state, w, h);
  if (state.mode === 'landed' || state.mode === 'crashed') drawDebrief(ctx, state, w, h);
  if (state.mode === 'paused') {
    ctx.fillStyle = 'rgba(6,16,30,0.5)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#eaf6ff';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED — press P to resume', w / 2, h / 2);
  }
}

// Soft photographic vignette over the 3D scene.
function drawVignette(w, h) {
  const grad = ctx.createRadialGradient(
    w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
  grad.addColorStop(0, 'rgba(4,10,20,0)');
  grad.addColorStop(1, 'rgba(4,10,20,0.34)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

// Cockpit pillars, glareshield and the nose ahead of the glass.
function drawCockpitFrame(w, h) {
  ctx.fillStyle = '#141e29';
  for (const side of [0, 1]) {
    ctx.beginPath();
    const x = side ? w : 0;
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (side ? -w * 0.13 : w * 0.13), 0);
    ctx.lineTo(x + (side ? -w * 0.045 : w * 0.045), h * 0.72);
    ctx.lineTo(x, h * 0.72);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(0, 0, w, h * 0.045);
  // Nose cone below the windscreen.
  const nose = ctx.createLinearGradient(w * 0.4, 0, w * 0.6, 0);
  nose.addColorStop(0, '#7d95ab'); nose.addColorStop(0.5, '#eef4f9'); nose.addColorStop(1, '#7d95ab');
  ctx.fillStyle = nose;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.56);
  ctx.bezierCurveTo(w * 0.56, h * 0.66, w * 0.585, h * 0.74, w * 0.6, h * 0.82);
  ctx.lineTo(w * 0.4, h * 0.82);
  ctx.bezierCurveTo(w * 0.415, h * 0.74, w * 0.44, h * 0.66, w * 0.5, h * 0.56);
  ctx.fill();
  ctx.strokeStyle = '#37b58a';
  ctx.lineWidth = Math.max(3, h * 0.006);
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.58);
  ctx.lineTo(w * 0.5, h * 0.8);
  ctx.stroke();
}

requestAnimationFrame(frame);
