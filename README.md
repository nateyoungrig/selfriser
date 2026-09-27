# Selfriser

Level tracker and winch sim for self-rising outdoor roof systems. A fancy notepad with one height
field per tower: type what you pull in the field and see, from any angle, how tweaked the roof is.

Three Stage FX rigs, one tab each: EDC Orlando Stage 2 (12 towers on four-ton pulley winches), Zedd's Dead
at 200 N Grand (4 towers on 2-ton chain motors through double-reeve blocks) and Niteharts at Snapdragon
(14 towers on 2-ton chain motors, single-reeve on the wings and double-reeve on the heavy center towers, so
those move at half speed). Vendor drawings stay out of the repo; dimensions are in each `src/rigs/*.ts`.

A fourth tab, **MODEL**, is a tabletop scale model with real motors: a wooden frame on four legs, a
worm-gear motor and a laser on every tower, and a controller per tower. **LINK** connects the app to it
over USB or Wi-Fi, and then GO, bumps and the bump list drive the model while its lasers fill in the
heights. On the three real roofs the same link is **monitor only**: lasers on the real towers report live
heights and the app sounds an alarm at the stop tolerance, but it can never run a hoist. Parts, wiring,
firmware and a pretend hub for trying it without hardware: [`hardware/README.md`](hardware/README.md).

## Using it on a lift

0. **Record it (real lifts only).** Settings → **RECORD DATA → RECORD THIS LIFT**; REC shows in the header.
   Off (the default) is practice: nothing you do teaches the sim anything or gets kept.
1. **Float and level.** Tap any tower, type `5'`, hit **SET ALL TO THIS**.
2. **Run.** Hold **GO** in the app while you hold the real paddle. Every winch runs in its own switch
   direction at its own modeled speed, so you watch the heavy downstage/offstage towers fall behind.
3. **Stop and measure.** Tap a tower, type the real number (`23'4 1/2`, `23 4.5`, `280.5"` all work),
   **NEXT ▶** to walk the towers. The render updates on every keystroke. Towers you haven't typed
   keep their sim estimate (italic). The next time you run, what's on screen becomes the new baseline
   and, while recording, the sim compares what it predicted with what you measured to learn a per-winch
   speed correction. Turn recording off when the lift is done.
4. **Bump.** Each winch has a ▲ / ○ / ▼ switch. Tap ▲ or ▼ for one bump that way (1" by default,
   in Settings), hold it to run that winch alone. Pick a tower and the big paddle buttons do the same
   for that winch.

### Controls

- **GO** (hold) runs every winch in its switch direction; ○ (off) winches sit on their brakes.
  **ALL ▲ / ALL OFF / ALL ▼** set every switch at once.
- The **Winches** table shows, per winch: load, percent of rating, load vs its level-roof share,
  speed, and lag behind the fastest winch.
- **Load %** comes from tower positions: a tower riding above its neighbors picks load up through the
  truss (red, `LD +18%`), one riding low sheds it (blue). Tower columns in the 3D view take the same
  color.
- **↶ / ↷** undo and redo anything, including a reset.
- **RESET** puts the roof back on the deck, sets every switch to ▲ and re-frames the camera. Settings
  and learned speeds are kept; **FORGET LEARNED SPEEDS** under Record data clears those.
- **Record data** (Settings) keeps each recorded lift: every stop with what the sim predicted and what
  was measured, plus laser readings over time while towers are linked. **EXPORT** downloads one as JSON.

| Keys | |
|---|---|
| `Space` / `Enter` (hold) | GO |
| `↑` `↓` (hold) | master: flips every switch that isn't off to that direction and runs |
| `↑` `↓` with a winch picked | tap = one bump that way, hold = run it alone |
| `←` `→` | pick previous / next winch, `Esc` back to master |
| `T` / `Shift+T` | cycle the picked switch ▲ ○ ▼ / all off |
| `Ctrl+Z`, `Ctrl+Y` or `Ctrl+Shift+Z` | undo, redo |
| `W` `A` `S` `D`, `Q` `E`, `Shift` | fly the camera over the deck, down / up, faster |
| left-drag, right-drag, wheel | pan, orbit, zoom (touch: one finger pans, two fingers zoom + orbit) |
| digits `'` `.` `/` space, `Enter` | type a height into the picked tower, next tower |

### Reading the picture

- **Contour plot** on the roof: green = on average, yellow → red = high, cyan → blue = low. The scale
  tops out at your stop tolerance.
- **Arrows** at each tower run from the dashed average outline to the sleeve block.
- **Glowing runs and sleeve blocks**: yellow when two adjacent towers differ by the watch tolerance
  (default 4"), pulsing red at the stop tolerance (default 8"). That differential is what racks a
  sleeve block on its tower.
- **TWEAK ×N** stretches the out-of-level so inches are visible on a 264 ft roof. Average height stays true.
- Views: ISO, FRONT (from the audience), SIDE (from stage right), PLAN (upstage at top). Tap a view again to re-frame.
- Towers are 80'; max trim defaults to 66' (Settings).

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
  onto the right towers. The pattern is then pinned to a known range (8-13.5 kips here, so the
  heaviest winch starts at 84% of its 16 kip rating). Per-tower overrides
  win if you have engineering reactions or load cells.

Everything marked ASSUMED in the rig file (line
speed, motor slip, drum size, feeder runs, unit weights) is editable under **Settings** (gear icon).

## Adding another system

A rig is data: copy `src/rigs/edco-stage2.ts`, fill in tower positions, truss runs, loads and winch
specs from the drawings, and register it in `src/rigs/index.ts`. Nothing in the app assumes 12 towers
or a 6×2 grid.

## Develop

```
npm install
npm run dev        # http://localhost:5173, also on your LAN
npm test           # math: units, level, loads, winch, sim, calibration; hub protocol, interlock
npm run fake-hub   # pretend scale-model hub on ws://localhost:8181 (see hardware/README.md)
npm run build      # static site in dist/selfriser/
```

### Live: https://pickplayground.com/selfriser/

Open it on the phone once with signal and "Add to Home Screen". After that it is an installed,
offline app, and the lift state lives on the device.

```
npm run deploy     # build + push to Cloudflare (wrangler must be logged in)
```

It runs as its own static-assets Worker (`wrangler.toml`) routed at `pickplayground.com/selfriser*`,
separate from the marketing site's Pages project, so uploading the site never removes it. Pages are
sent with `noindex`; the URL is unlisted but public - anyone with the link can open it.

Vendor drawings (`*.pdf`) are gitignored on purpose.
