// Keyboard and mouse controls. The mouse steers like a stick: its
// offset from the centre of the screen commands bank and pitch, and
// the arrow keys / A D do the same for keyboard pilots.

export function makeInput(canvas, hooks) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, active: false, lastMove: -10 };
  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    hooks.key(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('pointermove', (e) => {
    mouse.x = (e.clientX / innerWidth - 0.5) * 2;
    mouse.y = (e.clientY / innerHeight - 0.5) * 2;
    mouse.active = true;
    mouse.lastMove = performance.now() / 1000;
  });
  canvas.addEventListener('pointerdown', () => hooks.click());
  canvas.addEventListener('pointerleave', () => { mouse.active = false; });

  return {
    read(now) {
      let roll = 0, pitch = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) roll -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) roll += 1;
      if (keys.has('ArrowUp')) pitch += 1;
      if (keys.has('ArrowDown')) pitch -= 1;
      if (mouse.active && now - mouse.lastMove < 4 && roll === 0 && pitch === 0) {
        const dead = 0.08;
        roll = Math.abs(mouse.x) > dead ? (mouse.x - Math.sign(mouse.x) * dead) * 1.5 : 0;
        pitch = Math.abs(mouse.y) > dead ? -(mouse.y - Math.sign(mouse.y) * dead) * 1.35 : 0;
      }
      return {
        roll: Math.max(-1, Math.min(1, roll)),
        pitch: Math.max(-1, Math.min(1, pitch)),
        throttle: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0),
        boost: keys.has('ShiftLeft') || keys.has('ShiftRight'),
        brake: keys.has('Space'),
      };
    },
  };
}
