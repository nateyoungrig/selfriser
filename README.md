# Selfriser

Level tracker and winch sim for self-rising outdoor roof systems. A fancy notepad with one height
field per tower: type what you pull in the field and see, from any angle, how tweaked the roof is.

First rig: EDC Orlando Stage 2 (Stage FX, 12 towers / 12 four-ton pulley winches).

## Using it on a lift

1. **Float and level.** Tap any tower, type `5'`, hit **SET ALL TO THIS**, then **LOG STOP**.
2. **Run.** Hold **UP** in the app while you hold the real paddle. Every winch in the sim runs at its
   own modeled speed, so you watch the heavy downstage/offstage towers fall behind. The timer and
   travel readout let you match the real run. `+5'` / `+10'` jump ahead without waiting.
3. **Stop and measure.** Tap a tower, type the real number (`23'4 1/2`, `23 4.5`, `280.5"` all work),
   **NEXT ▶** to walk the towers. The render updates on every keystroke. Towers you haven't measured
   yet keep their sim estimate (shown in italics with a `~`).
4. **LOG STOP.** The stop is timestamped into the log, and the sim compares what it predicted with
   what you measured and learns a per-winch speed correction, so the next prediction is better.
5. **BUMPS** tells you which winches to bump, which way, how far, and about how many seconds on the
   button. "Fewest moves" brings strays back to the pack.

### Reading the picture

- **Contour plot** on the roof: green = on average, yellow → red = high, cyan → blue = low. The scale
  tops out at your stop tolerance.
- **Arrows** at each tower run from the dashed average outline to the sleeve block.
- **Glowing runs and sleeve blocks**: yellow when two adjacent towers differ by the watch tolerance
  (default 3"), pulsing red at the stop tolerance (default 6"). That differential is what racks a
  sleeve block on its tower.
- **TWEAK ×N** stretches the out-of-level so inches are visible on a 264 ft roof. Average height stays true.
- Views: ISO, FRONT (from the audience), SIDE (from stage right), PLAN (upstage at top). Drag to orbit.

## The sim math (`src/lib`)

Fixed-speed 3-phase winches all get the same "go", but they don't turn the same speed:

- **Slip vs load** - induction motor slip is proportional to torque. A tower at 16 kips (rated) runs
  about 2% slower than one at 8 kips. Lowering, the load overhauls the motor and it runs *above*
  synchronous speed, so heavy towers lag going up and lead coming down.
- **Voltage drop** - slip also scales with 1/V². Feeder length and gauge set the volts at each motor.
- **Drum layers** - each layer of rope on the drum raises line speed a step; winches that change
  layers at different heights drift apart.
- **Load sharing** - a tower riding above its neighbors picks up load through the truss (and slows
  down); one riding low sheds it.
- **Tower loads** - truss, roof and point loads are spread to towers with shape functions that keep
  force and moment equilibrium, so the 25 ft downstage cantilever and offstage wings lever weight
  onto the right towers. The pattern is then pinned to the known 8-16 kip range. Per-tower overrides
  win if you have engineering reactions or load cells.

**WINCHES** shows the numbers behind each winch. Everything marked ASSUMED in the rig file (line
speed, motor slip, drum size, feeder runs, unit weights) is editable under **SETUP**.

## Adding another system

A rig is data: copy `src/rigs/edco-stage2.ts`, fill in tower positions, truss runs, loads and winch
specs from the drawings, and register it in `src/rigs/index.ts`. Nothing in the app assumes 12 towers
or a 6×2 grid.

## Develop

```
npm install
npm run dev        # http://localhost:5173, also on your LAN
npm test           # math: units, level, loads, winch, sim, calibration
npm run build      # static site in dist/
```

### Getting it on a phone

`dist/` is a static, installable PWA: once loaded it works with no signal, and the log lives on the
device. Offline mode needs HTTPS, so host `dist/` on any static host (Netlify, Cloudflare Pages,
GitHub Pages) and "Add to Home Screen". Over plain LAN (`npm run dev`) it works but won't cache.

Vendor drawings (`*.pdf`) are gitignored on purpose.
