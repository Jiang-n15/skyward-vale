// Skyward Vale — Aurora Courier: shared constants and the delivery route.
// The whole game is original: a dawn courier run over a river valley,
// through eight sky rings, ending with a landing at Vale Field.

export const WORLD = {
  runway: { x: 0, z: 3600, length: 820, width: 52, heading: 0 },
  lake: { x: -1150, z: 650, rx: 620, rz: 420 },
  village: { x: 420, z: 3050 },
};

export const RINGS = [
  { x: -40, y: 255, z: -1750, r: 48, name: 'River Bend' },
  { x: 190, y: 305, z: -950, r: 46, name: 'Mill Bridge' },
  { x: -210, y: 365, z: -150, r: 44, name: 'Pine Shelf' },
  { x: 130, y: 305, z: 650, r: 44, name: 'Mirror Lake' },
  { x: -170, y: 395, z: 1400, r: 42, name: 'Turbine Ridge' },
  { x: 160, y: 335, z: 2050, r: 42, name: 'Orchard Steps' },
  { x: -80, y: 285, z: 2620, r: 40, name: 'Village Gate' },
  { x: 0, y: 235, z: 3120, r: 40, name: 'Final Approach' },
];

export const LIMITS = {
  stallSpeed: 52,        // knots
  cruiseSpeed: 150,
  maxSpeed: 235,
  ceiling: 1150,         // metres
  fuelBurn: 0.42,        // per second at full throttle
};

export const KEYS_HELP = [
  ['W / S', 'Throttle up / down'],
  ['Mouse', 'Steer pitch and roll'],
  ['A D or ← →', 'Bank left / right'],
  ['↑ ↓', 'Climb / descend'],
  ['Shift', 'Boost'],
  ['Space', 'Air brake'],
  ['F', 'Flaps'],
  ['G', 'Landing gear'],
  ['C', 'Chase / cockpit camera'],
  ['P', 'Pause'],
  ['R', 'Restart sortie'],
];
