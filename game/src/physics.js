// Flight model and sortie rules: throttle, bank-to-turn, stall, fuel,
// ring scoring, terrain strikes and the graded landing at Vale Field.

import { RINGS, WORLD, LIMITS } from './config.js';
import { terrainHeight } from './world.js';

export function newSortie() {
  return {
    mode: 'title',           // title | flying | paused | landed | crashed
    x: -140, y: 300, z: -2750,
    heading: 0.06, pitch: 0.02, roll: 0,
    speed: 138,              // knots
    throttle: 0.72,
    fuel: 100, damage: 0, score: 0,
    ring: 0, ringsHit: 0,
    gear: false, flaps: false,
    time: 0, message: '', messageUntil: 0,
    landingGrade: '', shake: 0,
    wind: 4,                 // knots from the west
    trail: [],
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function stepFlight(s, input, dt, events) {
  s.time += dt;
  // Controls: bank rolls the aircraft, pitch trades speed for height.
  const rollTarget = clamp(input.roll, -1, 1) * 1.05;
  s.roll += (rollTarget - s.roll) * Math.min(1, dt * 3.2);
  const pitchTarget = clamp(input.pitch, -1, 1) * 0.42;
  s.pitch += (pitchTarget - s.pitch) * Math.min(1, dt * 2.4);
  s.throttle = clamp(s.throttle + input.throttle * dt * 0.55, 0, 1);

  const boost = input.boost && s.fuel > 0 ? 34 : 0;
  const drag = (s.gear ? 14 : 0) + (s.flaps ? 10 : 0) + (input.brake ? 46 : 0);
  const targetSpeed = 42 + s.throttle * 178 + boost - drag - Math.sin(s.pitch) * 95;
  s.speed += (clamp(targetSpeed, 30, LIMITS.maxSpeed) - s.speed) * Math.min(1, dt * 0.55);

  const stalled = s.speed < LIMITS.stallSpeed && !s.flaps;
  const turnRate = Math.tan(s.roll) * 9.81 / Math.max(24, s.speed * 0.514);
  s.heading += turnRate * dt * (stalled ? 0.35 : 1);

  const v = s.speed * 0.514; // knots to m/s
  const liftSink = stalled ? -9.5 : 0;
  s.x += (Math.sin(s.heading) * Math.cos(s.pitch) * v + s.wind * 0.514) * dt;
  s.z += Math.cos(s.heading) * Math.cos(s.pitch) * v * dt;
  s.y += (Math.sin(s.pitch) * v + liftSink + (s.flaps ? 1.6 : 0)) * dt;
  s.y = Math.min(s.y, LIMITS.ceiling);
  s.verticalSpeed = Math.sin(s.pitch) * v + liftSink;

  if (s.fuel > 0) s.fuel = Math.max(0, s.fuel - LIMITS.fuelBurn * (0.25 + s.throttle) * dt * (input.boost ? 2.1 : 1));
  if (s.fuel === 0) s.throttle = Math.max(0, s.throttle - dt * 0.4);

  // Contrail history for the renderer's wingtip ribbons.
  s.trail.unshift({ x: s.x, y: s.y, z: s.z, roll: s.roll, heading: s.heading });
  if (s.trail.length > 42) s.trail.pop();

  checkRing(s, events);
  checkGround(s, events);
  if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 2.2);
}

function checkRing(s, events) {
  const ring = RINGS[s.ring];
  if (!ring) return;
  const dx = s.x - ring.x, dy = s.y - ring.y, dz = s.z - ring.z;
  const dist = Math.hypot(dx, dy, dz);
  // Forgiving capture: crossing the ring's plane inside its rim counts,
  // so a fast pass through the hoop is never lost between frames.
  const crossed = s.prevZ !== undefined && (s.prevZ - ring.z) * dz <= 0 &&
    Math.hypot(dx, dy) < ring.r * 1.12;
  s.prevZ = s.z;
  if (dist < ring.r || crossed) {
    const centreBonus = Math.round(500 * (1 - dist / ring.r));
    s.score += 1000 + centreBonus;
    s.ringsHit++;
    s.ring++;
    s.fuel = Math.min(100, s.fuel + 4);
    events.push({ type: 'ring', name: ring.name, bonus: centreBonus });
    say(s, `${ring.name} ring clear  +${1000 + centreBonus}`);
  }
}

function checkGround(s, events) {
  const ground = terrainHeight(s.x, s.z);
  const rw = WORLD.runway;
  const onRunway = Math.abs(s.x - rw.x) < rw.width / 2 + 6 &&
    Math.abs(s.z - rw.z) < rw.length / 2;
  if (s.y > ground + 3.2) return;
  const descent = -(s.verticalSpeed || 0);
  if (onRunway && s.gear && s.speed < 118 && descent < 7 && Math.abs(s.roll) < 0.22) {
    s.y = ground + 3.2;
    s.mode = 'landed';
    const smooth = descent < 2.5 && s.speed < 92;
    const allRings = s.ringsHit === RINGS.length;
    s.landingGrade = smooth && allRings ? 'S — Aurora standard'
      : smooth ? 'A — feather touchdown'
      : descent < 4.5 ? 'B — firm but fair' : 'C — the gear felt that';
    s.score += Math.round(s.fuel * 12) + (smooth ? 1500 : 700) + s.ringsHit * 250;
    events.push({ type: 'landed' });
  } else if (s.speed < 78 && descent < 6 && ground > 8) {
    // A rough field landing: survivable, costly, sortie over.
    s.y = ground + 3.2;
    s.mode = 'landed';
    s.damage = Math.min(100, s.damage + 38);
    s.landingGrade = 'D — rough field, cargo intact';
    events.push({ type: 'landed' });
  } else {
    s.damage = 100;
    s.mode = 'crashed';
    s.shake = 1;
    events.push({ type: 'crashed', water: ground < 8 });
  }
}

export function say(s, text) {
  s.message = text;
  s.messageUntil = s.time + 3.4;
}

export function headingDegrees(s) {
  return ((s.heading * 180 / Math.PI) % 360 + 360) % 360;
}

export function altitudeFeet(s) {
  return Math.max(0, Math.round(s.y * 3.28084));
}

export function nextObjective(s) {
  const ring = RINGS[s.ring];
  if (ring) return { ...ring, label: `Ring ${s.ring + 1}/${RINGS.length} · ${ring.name}` };
  return { x: WORLD.runway.x, y: 42, z: WORLD.runway.z - 260, label: 'Land at Vale Field · gear down (G)' };
}
