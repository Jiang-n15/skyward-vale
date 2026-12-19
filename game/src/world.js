// The valley itself: a deterministic heightfield with a winding river,
// a lake, farmed fields on the floor, pine forest on the slopes, bare
// rock and snow on the ridges, and a flattened strip for Vale Field.

import { WORLD } from './config.js';

export function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

function smoothNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function riverCentreX(z) {
  return 340 * Math.sin(z / 1050) + 140 * Math.sin(z / 430 + 1.7);
}

export function terrainHeight(x, z) {
  const riverDist = Math.abs(x - riverCentreX(z));
  // Valley walls rise away from the river; ridges grow toward the edges.
  let h = Math.pow(Math.max(0, riverDist - 260) / 900, 1.65) * 335;
  h += smoothNoise(x / 620, z / 620) * 90;
  h += smoothNoise(x / 210, z / 210) * 34;
  h += smoothNoise(x / 64, z / 64) * 7;
  // Gentle valley floor with a carved river channel.
  const floor = 26 + smoothNoise(x / 480, z / 480) * 16;
  const valleyBlend = Math.min(1, Math.max(0, (riverDist - 150) / 520));
  h = floor * (1 - valleyBlend) + h * valleyBlend;
  if (riverDist < 95) h = Math.min(h, 3 + riverDist * 0.06);
  // Mirror Lake basin.
  const lx = (x - WORLD.lake.x) / WORLD.lake.rx;
  const lz = (z - WORLD.lake.z) / WORLD.lake.rz;
  const lakeD = lx * lx + lz * lz;
  if (lakeD < 1.6) {
    const t = Math.min(1, Math.max(0, (1.6 - lakeD) / 0.9));
    h = h * (1 - t) + 2 * t;
  }
  // Flatten Vale Field and its apron.
  const rw = WORLD.runway;
  const dx = Math.abs(x - rw.x), dz = Math.abs(z - rw.z);
  if (dx < 620 && dz < rw.length / 2 + 520) {
    const t = Math.min(1, Math.max(0, 1 - Math.max(dx / 620, dz / (rw.length / 2 + 520))));
    const s = t * t * (3 - 2 * t);
    h = h * (1 - s) + 30 * s;
  }
  return h;
}

const FIELD_COLOURS = ['#7fae4c', '#93b84f', '#c9b458', '#6f9e46', '#a8bd5a', '#86a852'];

export function terrainColour(x, z, h, slope) {
  if (h < 6) return '#2e7fa8';                       // river and lake water
  if (h < 11) return '#cbb98a';                      // sandy shore
  const riverDist = Math.abs(x - riverCentreX(z));
  if (h < 58 && riverDist < 620) {                   // patchwork fields
    const cell = hash2(Math.floor(x / 190), Math.floor(z / 190));
    return FIELD_COLOURS[Math.floor(cell * FIELD_COLOURS.length)];
  }
  if (h > 355) return '#d9e6f0';                     // snow caps
  if (h > 270 || slope > 0.85) return '#666c70';     // bare rock
  if (h > 190) return '#3d5c3c';                     // high pine forest
  if (h > 95) return '#4a6e42';                      // lower forest
  return '#63914c';                                  // meadow
}

// Deterministic scatter: pines on the slopes, houses in the village,
// turbines on the ridge. Positions are derived from cell hashes so the
// world is identical on every load and in every screenshot.
export function scatterNear(cx, cz, radius) {
  const items = [];
  const cell = 130;
  const x0 = Math.floor((cx - radius) / cell), x1 = Math.floor((cx + radius) / cell);
  const z0 = Math.floor((cz - radius) / cell), z1 = Math.floor((cz + radius) / cell);
  for (let gx = x0; gx <= x1; gx++) {
    for (let gz = z0; gz <= z1; gz++) {
      const r = hash2(gx * 3.1, gz * 7.7);
      const x = gx * cell + r * cell;
      const z = gz * cell + hash2(gx * 9.3, gz * 1.9) * cell;
      const h = terrainHeight(x, z);
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz > radius * radius) continue;
      if (h > 55 && h < 310 && r > 0.28) {
        items.push({ kind: 'pine', x, z, h, s: 0.8 + r * 0.9 });
      } else if (h >= 12 && h <= 55 && r > 0.93) {
        items.push({ kind: 'barn', x, z, h, s: 1, rot: r * 6.28 });
      }
    }
  }
  // Village houses around Vale Field.
  const v = WORLD.village;
  for (let i = 0; i < 26; i++) {
    const x = v.x + (hash2(i, 41) - 0.5) * 560;
    const z = v.z + (hash2(i, 97) - 0.5) * 620;
    items.push({ kind: 'house', x, z, h: terrainHeight(x, z), s: 0.9 + hash2(i, 7) * 0.7, rot: hash2(i, 13) * 3.14 });
  }
  // Wind turbines along the eastern ridge.
  for (let i = 0; i < 7; i++) {
    const z = 500 + i * 430;
    const x = riverCentreX(z) + 980 + hash2(i, 31) * 160;
    items.push({ kind: 'turbine', x, z, h: terrainHeight(x, z), s: 1, phase: i * 1.3 });
  }
  return items;
}
