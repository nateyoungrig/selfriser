import type { Rig, RoofMember, Tower } from '../types'
import { gridAdjacency } from '../geometry'

// EDC Orlando Stage 2 - Stage FX self-rising roof, from "EDCO Stage 2 v9.pdf".
// Geometry is off the drawings (Sht 3 Roof Structure plan / front / side, checked 9/22/26);
// anything marked ASSUMED is a starting guess to be corrected under Lab → Sim settings once real numbers are known.

const ft = (f: number, inches = 0) => f + inches / 12

// Sht 3 plan view, stage right -> stage left. The roof truss runs 264'-2" end to end:
//   5'-5" sleeve | 20' | 5'-5" sleeve | 10' | 20' | 5'-5" sleeve | 20' | 5'-5" sleeve | 20' | 5'-5" sleeve | 10' | 20' |
//   5'-5" sleeve | 20' | 5'-5" sleeve | 20' | 25'-5" | 10' | 5'-5" sleeve | 20' | 5'-5" sleeve
// Winch towers sit in six of the nine sleeve bays; x here is the sleeve (tower) center line.
const ROOF_X0 = 0
const ROOF_X1 = ft(264, 2)
const TOWER_X = [ft(28, 1.5), ft(63, 6.5), ft(114, 4.5), ft(149, 9.5), ft(200, 7.5), ft(236, 0.5)]
// Every cross-truss line: the two end sleeves, the six tower sleeves and the two mid-bay sleeves (no winch).
const CROSS_X = [ft(2, 8.5), ...TOWER_X.slice(0, 2), ft(88, 11.5), ...TOWER_X.slice(2, 4), ft(175, 2.5), ...TOWER_X.slice(4), ft(261, 5.5)]
// Sht 3 plan, upstage -> downstage, 80'-10" deep: 5' truss | 5'-5" sleeve | 20' | 20' | 5'-5" sleeve | 5' | 10' | 10'.
// Tower rows are 45'-5" apart center to center (the 50'-10" on the ballast sheet is the base frame outside).
const US_Y = 0
const DS_Y = ft(45, 5)
const ROOF_Y0 = -ft(7, 8.5)
const ROOF_Y1 = DS_Y + ft(27, 8.5)

// Winches are numbered the way the crew calls them: 1-6 downstage, 7-12 upstage, SR -> SL.
// Ids stay US/DS so saved lab sessions keep their keys.
const towers: Tower[] = [
  ...TOWER_X.map((x, i) => tower(`DS${i + 1}`, `${i + 1}`, x, DS_Y)),
  ...TOWER_X.map((x, i) => tower(`US${i + 1}`, `${i + 7}`, x, US_Y)),
]

function tower(id: string, label: string, x: number, y: number): Tower {
  // ASSUMED: distro sits upstage center; feeder follows the truss out to each winch.
  const feederFt = Math.round(75 + Math.abs(x - ROOF_X1 / 2) + (y - US_Y))
  return { id, label, linkId: Number(label), x, y, feederFt, ropeOnDrumAtZeroFt: 15 }
}

const members: RoofMember[] = [
  { id: 'main-us', kind: 'main', a: [ROOF_X0, US_Y], b: [ROOF_X1, US_Y] },
  { id: 'main-ds', kind: 'main', a: [ROOF_X0, DS_Y], b: [ROOF_X1, DS_Y] },
  ...CROSS_X.map((x, i): RoofMember => ({ id: `cross-${i + 1}`, kind: 'cross', a: [x, ROOF_Y0], b: [x, ROOF_Y1] })),
]

export const edcoStage2: Rig = {
  id: 'edco-stage2',
  name: 'EDC Orlando - Stage 2',
  short: 'EDCO',
  source: 'EDCO Stage 2 v9.pdf (Stage FX, 9/10/26)',
  lift: 'winch',
  towers,
  adjacency: gridAdjacency(towers),
  members,
  // ASSUMED unit weights for FX box truss runs incl. sleeve blocks, braces and pins.
  memberPlf: { main: 70, cross: 55 },
  areaLoads: [
    // ASSUMED: 7.5 degree roof build-ups, gable beams and skins over the four center tower lines.
    { id: 'roof', label: 'Roof build-up, gables + skins', x0: TOWER_X[1], y0: ROOF_Y0, x1: TOWER_X[4], y1: ROOF_Y1, psf: 3 },
    // ASSUMED: spanner / motor sub-grid from Sht 3.1 hung under the main grid.
    { id: 'spanners', label: 'Spanner + motor sub-grid', x0: TOWER_X[0], y0: US_Y, x1: TOWER_X[5], y1: ROOF_Y1, psf: 1.5 },
  ],
  pointLoads: [
    // ASSUMED: steel beam truss cantilevers + PA at the offstage downstage corners.
    { id: 'pa-sr', label: 'SR cantilever / PA', x: ROOF_X0, y: ROOF_Y1, lbs: 4000 },
    { id: 'pa-sl', label: 'SL cantilever / PA', x: ROOF_X1, y: ROOF_Y1, lbs: 4000 },
  ],
  // Per Nate: towers were quoted at 8-16 kips, but no winch should start above 85% of its rating
  // (4 ton x 2 parts = 16 kips), so the heavy end of the band is held to 13.5 kips (84%).
  loadBandKips: [8, 13.5],
  couplingLbPerIn: 300,
  winch: {
    // "4 Ton Pulley Winch" x12 (Sht 3 parts list). Line speed, motor and drum numbers ASSUMED.
    kind: 'winch',
    lineFpmNoLoad: 18,
    partsOfLine: 2,
    ratedLinePullLb: 8000,
    ratedSlip: 0.04,
    mechEfficiency: 0.85,
    ratedVolts: 480,
    fullLoadAmps: 11,
    drumDiaIn: 12,
    drumWidthIn: 16,
    ropeDiaIn: 0.625,
  },
  power: { supplyVolts: 480, feederOhmsPerKft: 1.24 },
  // Sht 3 front view: 2' base + 3 x 19' + 9'-6" + 4'-9" + 1'-8" = 75'-0" over all. (Nate had said 80'.)
  // The roof's 30" truss bottoms out 68'-6" up at full height: 2' + 57' + 9'-6".
  towerHeightFt: 75,
  maxTrimFt: 68.5,
  bumpIn: 1,
  // Watch at 4", stop at 8" between neighbouring towers (crew call, 9/2026).
  tolerance: { warnIn: 4, stopIn: 8 },
}
