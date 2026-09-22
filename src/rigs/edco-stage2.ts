import type { Rig, RoofMember, Tower } from './types'
import { gridAdjacency } from './helpers'

// EDC Orlando Stage 2 - Stage FX self-rising roof, from "EDCO Stage 2 v9.pdf".
// Geometry is off the drawings; anything marked ASSUMED is a starting guess to be
// corrected in Settings once real numbers are known.

const ft = (f: number, inches = 0) => f + inches / 12

// Sht 5 (Winch Layout): tower/winch lines along the 258'-9" grid, stage right -> stage left.
const TOWER_X = [ft(25, 5), ft(60, 10), ft(111, 8), ft(147, 1), ft(197, 11), ft(233, 4)]
// Sht 5: all ten cross-truss lines (the 50'-10" bays have a mid truss with no tower).
const CROSS_X = [0, ft(25, 5), ft(60, 10), ft(86, 3), ft(111, 8), ft(147, 1), ft(172, 6), ft(197, 11), ft(233, 4), ft(258, 9)]
// Sht 4 (Ballast): upstage to downstage tower rows are 50'-10" apart.
const US_Y = 0
const DS_Y = ft(50, 10)
// Sht 3 side view: 5' upstage overhang, 25' downstage cantilever (5' + 10' + 10').
const ROOF_Y0 = -5
const ROOF_Y1 = DS_Y + 25
const GRID_X1 = ft(258, 9)

// Winches are numbered the way the crew calls them: 1-6 downstage, 7-12 upstage, SR -> SL.
// Ids stay US/DS so Settings and saved sessions keep their keys.
const towers: Tower[] = [
  ...TOWER_X.map((x, i) => tower(`DS${i + 1}`, `${i + 1}`, x, DS_Y)),
  ...TOWER_X.map((x, i) => tower(`US${i + 1}`, `${i + 7}`, x, US_Y)),
]

function tower(id: string, label: string, x: number, y: number): Tower {
  // ASSUMED: distro sits upstage center; feeder follows the truss out to each winch.
  const feederFt = Math.round(75 + Math.abs(x - GRID_X1 / 2) + (y - US_Y))
  return { id, label, x, y, feederFt, ropeOnDrumAtZeroFt: 15 }
}

const members: RoofMember[] = [
  { id: 'main-us', kind: 'main', a: [0, US_Y], b: [GRID_X1, US_Y] },
  { id: 'main-ds', kind: 'main', a: [0, DS_Y], b: [GRID_X1, DS_Y] },
  ...CROSS_X.map((x, i): RoofMember => ({ id: `cross-${i + 1}`, kind: 'cross', a: [x, ROOF_Y0], b: [x, ROOF_Y1] })),
]

export const edcoStage2: Rig = {
  id: 'edco-stage2',
  name: 'EDC Orlando - Stage 2',
  source: 'EDCO Stage 2 v9.pdf (Stage FX, 9/10/26)',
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
    { id: 'pa-sr', label: 'SR cantilever / PA', x: 0, y: ROOF_Y1, lbs: 4000 },
    { id: 'pa-sl', label: 'SL cantilever / PA', x: GRID_X1, y: ROOF_Y1, lbs: 4000 },
  ],
  // Per Nate: towers were quoted at 8-16 kips, but no winch should start above 85% of its rating
  // (4 ton x 2 parts = 16 kips), so the heavy end of the band is held to 13.5 kips (84%).
  loadBandKips: [8, 13.5],
  couplingLbPerIn: 300,
  winch: {
    // "4 Ton Pulley Winch" (Sht 3 parts list). Line speed, motor and drum numbers ASSUMED.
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
  // Per Nate: 80' towers. Max trim leaves headroom for the head block and sleeve block.
  towerHeightFt: 80,
  maxTrimFt: 66,
  bumpIn: 1,
  tolerance: { warnIn: 3, stopIn: 6 },
}
