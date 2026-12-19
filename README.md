# skyward-vale

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Jiang-n15/skyward-vale/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Jiang-n15/skyward-vale/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Skyward Vale — Aurora Courier is an original offline 3D flight game: thread
eight glowing sky rings over a dawn river valley in chase or cockpit view,
manage throttle, fuel and hull, then land the cargo at Vale Field for a graded
touchdown. The renderer is hand-written WebGL2 — lit heightfield terrain with
patchwork fields, instanced pine forest and villages, a modelled twin-prop
courier with spinning props and nav lights, fog, clouds and a marked runway —
with no engine, no libraries and no network requests.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or open `game/index.html` through any static file server. The game itself is
plain static files under `game/` with no network requests and no build step.

## How to fly

- **W / S** throttle, **mouse** or **A D / arrow keys** to bank and pitch
- **Shift** boost, **Space** air brake, **F** flaps, **G** landing gear
- **C** chase / cockpit camera, **P** pause, **R** restart

Clear each ring for points (dead-centre passes pay a bonus and a splash of
fuel), watch the stall warning at low speed, and finish with a gentle,
gear-down landing on the runway. Smooth landings with all eight rings earn
the S grade.

## Layout

- `game/` — the playable game (`index.html` plus ES modules in `game/src/`)
- `main.ts` — hands the game in and writes the dossier
- `vendor/makefun-game.ts` — the make.fun kit library, unchanged
- `screenshots/` — real renders of the game

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
