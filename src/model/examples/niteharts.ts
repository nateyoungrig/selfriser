import type { Rig, RoofMember, Tower } from '../types'
import { gridAdjacency } from '../geometry'

// Niteharts Festival, Snapdragon Stadium, San Diego - Stage FX 14-tower self-rising roof on 2-ton chain
// motors, from "Stage FX NiteHartsv10.pdf" (Sht 3 overall structure, Sht 4 base, Sht 5 towers, Sht 6 roof,
// Sht 7 build-up, Sht 15 equipment). Anything marked ASSUMED is a starting guess to be corrected under Lab → Sim settings.

const ft = (f: number, inches = 0) => f + inches / 12

// Sht 3 top plan / Sht 5 front plan, stage right -> stage left, center lines:
//   33'-7 3/4" | 37'-2 3/4" | 74'-6" | 37'-3" | 33'-7 1/2"  = 216'-3" over all
const COL_X = [0, ft(33, 7.75), ft(70, 10.5), ft(145, 4.5), ft(182, 7.5), ft(216, 3)]
// Sht 5 side plan, upstage -> downstage: rows 18'-7 1/2" apart, 37'-3" over all. Only the two center
// columns carry towers on the upstage row (the roof steps back there); wings are two rows deep.
const US_Y = 0
const MID_Y = ft(18, 7.5)
const DS_Y = ft(37, 3)
// Sht 6 roof plan: 219'-10" x 63'-4", 7'-6" X box truss. The downstage edge cantilevers 24'-3" past the
// DS towers (Sht 3 end view: 61'-6 3/4" from the US tower line to the roof's downstage end).
const HALF = ft(1, 9.5)
const ROOF_X0 = COL_X[0] - HALF
const ROOF_X1 = COL_X[5] + HALF
const ROOF_Y0 = US_Y - HALF
const ROOF_Y1 = ft(61, 6.75)
const CENTER_X = (COL_X[2] + COL_X[3]) / 2

// Numbered the way the crew calls them: 1-6 downstage SR -> SL, 7-12 middle row, 13-14 the two upstage.
// Sht 5 tower plan: 18 "2 Ton" motors on 14 towers. The four heavy center towers (DS 3/4, US 3/4) each show
// two motors, one chain apiece, on a double-reeve block (US 4 on a lift truss); every other tower has one motor
// on a single-reeve block. Two motors share the load and run together, so the tower moves at chain speed.
const towers: Tower[] = [
  ...COL_X.map((x, i) => tower(`DS${i + 1}`, `${i + 1}`, x, DS_Y, i === 2 || i === 3 ? 2 : 1)),
  ...COL_X.map((x, i) => tower(`M${i + 1}`, `${i + 7}`, x, MID_Y, 1)),
  tower('US3', '13', COL_X[2], US_Y, 2),
  tower('US4', '14', COL_X[3], US_Y, 2),
]

function tower(id: string, label: string, x: number, y: number, motors: number): Tower {
  // ASSUMED: distro upstage center; cable along the deck and up the tower to the motor.
  return { id, label, linkId: Number(label), x, y, feederFt: Math.round(100 + Math.abs(x - CENTER_X) + y), ropeOnDrumAtZeroFt: 0, motors }
}

// Cross-truss lines without towers sit 18'-7 1/2" off the tower columns (Sht 6).
const EXTRA_X = [COL_X[1] + MID_Y, COL_X[2] + MID_Y, CENTER_X, COL_X[3] - MID_Y, COL_X[4] - MID_Y]
const members: RoofMember[] = [
  { id: 'main-us', kind: 'main', a: [COL_X[1] - HALF, US_Y], b: [COL_X[4] + HALF, US_Y] },
  { id: 'main-mid', kind: 'main', a: [ROOF_X0, MID_Y], b: [ROOF_X1, MID_Y] },
  { id: 'main-ds', kind: 'main', a: [ROOF_X0, DS_Y], b: [ROOF_X1, DS_Y] },
  // Outer wing columns run only between the two wing rows; everything inboard runs upstage row to cantilever tip.
  { id: 'cross-sr', kind: 'cross', a: [COL_X[0], MID_Y - HALF], b: [COL_X[0], DS_Y + HALF] },
  { id: 'cross-sl', kind: 'cross', a: [COL_X[5], MID_Y - HALF], b: [COL_X[5], DS_Y + HALF] },
  ...[...COL_X.slice(1, 5), ...EXTRA_X].map((x, i): RoofMember => ({ id: `cross-${i + 1}`, kind: 'cross', a: [x, ROOF_Y0], b: [x, ROOF_Y1] })),
]

export const niteharts: Rig = {
  id: 'niteharts',
  name: 'Niteharts Festival - Snapdragon',
  short: 'NITEHARTS',
  source: 'Stage FX NiteHartsv10.pdf (Stage FX, 9/7/26)',
  lift: 'motor',
  towers,
  adjacency: gridAdjacency(towers),
  members,
  // X box truss 7'6" is 409 lb (Sht 15) = 55 plf; sleeve blocks (740 lb) ride with the roof.
  memberPlf: { main: 55, cross: 55 },
  areaLoads: [
    // Sht 15 build-up over the center four columns: gable beams, standoffs, purlins, keder, hinge adapters and
    // skins add to about 13 kips over 9,400 sq ft.
    { id: 'roof', label: 'Roof build-up + skins', x0: COL_X[1], y0: ROOF_Y0, x1: COL_X[4], y1: ROOF_Y1, psf: 1.5 },
    // Sht 14: 27 aluminum spanners (209 lb each) strapped under the roof over the stage.
    { id: 'spanners', label: 'Spanner sub-grid', x0: COL_X[1], y0: US_Y, x1: COL_X[4], y1: DS_Y + ft(5), psf: 1 },
  ],
  pointLoads: [
    // ASSUMED: upstage wall skins A/B/C hung off the upstage row, side walls off the inner wing columns.
    { id: 'us-wall', label: 'Upstage wall skins', x: CENTER_X, y: US_Y, lbs: 1500 },
    { id: 'side-sr', label: 'SR side wall', x: COL_X[1], y: (MID_Y + DS_Y) / 2, lbs: 800 },
    { id: 'side-sl', label: 'SL side wall', x: COL_X[4], y: (MID_Y + DS_Y) / 2, lbs: 800 },
  ],
  loadBandKips: null,
  couplingLbPerIn: 300,
  winch: {
    // 18 x "2 Ton" motors (Sht 5/15), one part of chain each. Chain speed, motor amps and slip ASSUMED
    // (16 fpm class hoist).
    kind: 'hoist',
    lineFpmNoLoad: 16,
    partsOfLine: 1,
    ratedLinePullLb: 4000,
    ratedSlip: 0.04,
    mechEfficiency: 0.85,
    ratedVolts: 480,
    fullLoadAmps: 3.7,
    drumDiaIn: 0,
    drumWidthIn: 0,
    ropeDiaIn: 0,
  },
  power: { supplyVolts: 480, feederOhmsPerKft: 1.24 },
  // Sht 5: 71'-4" OA tower; Sht 3: roof bottom trim 66'-9" above ground (60'-8 3/4" above the 6'-1" stage),
  // roof top trim 70'-2", peak 76'-3".
  towerHeightFt: ft(71, 4),
  maxTrimFt: ft(66, 9),
  bumpIn: 1,
  // Watch at 4", stop at 8" between neighbouring towers (crew call, 9/2026).
  tolerance: { warnIn: 4, stopIn: 8 },
}
