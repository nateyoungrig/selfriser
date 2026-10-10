import type { Rig, RoofMember, Tower } from '../types'
import { gridAdjacency } from '../geometry'

// Zedd's Dead, 200 N Grand Ave, Los Angeles - Stage FX four-tower self-rising roof on chain motors,
// from "SFX GP Zedds Dead V3.pdf" (Sht 2 overall, Sht 3 ballast, Sht 4 structure, Sht 7 audio).
// Anything marked ASSUMED is a starting guess to be corrected under Lab → Sim settings.

const ft = (f: number, inches = 0) => f + inches / 12

// Sht 3 base plan: 3'-7 1/2" tower bases on a 55'-10 1/2" x 40'-10 1/2" outside; centers 52'-3" x 37'-3".
const SR_X = 0
const SL_X = ft(52, 3)
const US_Y = 0
const DS_Y = ft(37, 3)
// Sht 2 top plan: roof 55'-10 1/2" wide x 48'-4 1/2" deep in 7'-6" X box truss bays with 3'-7 1/2" sleeves.
// The towers sit in the first and third sleeve rows; one 7'-6" bay cantilevers downstage over the PA.
const HALF_SLEEVE = ft(1, 9.75)
const ROOF_X0 = SR_X - HALF_SLEEVE
const ROOF_X1 = SL_X + HALF_SLEEVE
const ROOF_Y0 = US_Y - HALF_SLEEVE
const ROOF_Y1 = DS_Y + HALF_SLEEVE + ft(7, 6)
const MID_X = (SR_X + SL_X) / 2
const MID_Y = (US_Y + DS_Y) / 2

// Numbered like the crew calls them: 1-2 downstage SR -> SL, 3-4 upstage.
const towers: Tower[] = [
  tower('DS1', '1', SR_X, DS_Y), tower('DS2', '2', SL_X, DS_Y),
  tower('US1', '3', SR_X, US_Y), tower('US2', '4', SL_X, US_Y),
]

function tower(id: string, label: string, x: number, y: number): Tower {
  // ASSUMED: two 2-ton motors per double-reeve block, one chain each, like the same blocks on Niteharts
  // (the drawing lists 12 "2 Ton Down" hoists: 8 here + 4 audio). Distro upstage center, cable up the tower.
  return { id, label, linkId: Number(label), x, y, feederFt: Math.round(60 + Math.abs(x - MID_X) + (y - US_Y) + 50), ropeOnDrumAtZeroFt: 0, motors: 2 }
}

const members: RoofMember[] = [
  { id: 'main-us', kind: 'main', a: [ROOF_X0, US_Y], b: [ROOF_X1, US_Y] },
  { id: 'main-mid', kind: 'main', a: [ROOF_X0, MID_Y], b: [ROOF_X1, MID_Y] },
  { id: 'main-ds', kind: 'main', a: [ROOF_X0, DS_Y], b: [ROOF_X1, DS_Y] },
  { id: 'cross-sr', kind: 'cross', a: [SR_X, ROOF_Y0], b: [SR_X, ROOF_Y1] },
  { id: 'cross-c', kind: 'cross', a: [MID_X, ROOF_Y0], b: [MID_X, ROOF_Y1] },
  { id: 'cross-sl', kind: 'cross', a: [SL_X, ROOF_Y0], b: [SL_X, ROOF_Y1] },
]

export const zeddsDead: Rig = {
  id: 'zedds-dead',
  name: "Zedd's Dead - 200 N Grand",
  short: "ZEDD'S DEAD",
  source: 'SFX GP Zedds Dead V3.pdf (Stage FX, 9/14/26)',
  lift: 'motor',
  towers,
  adjacency: gridAdjacency(towers),
  members,
  // Sht 8: 28 X box trusses at 409 lb = 11.4 kips, spread over the 313 ft of runs drawn here (37 plf).
  memberPlf: { main: 37, cross: 37 },
  areaLoads: [
    // Sht 8 build-up: gable beams, standoffs, purlins, ladder end frames, keder and skins A/B, about 3.8 kips.
    { id: 'roof', label: 'Roof build-up + skins', x0: ROOF_X0, y0: ROOF_Y0, x1: ROOF_X1, y1: ROOF_Y1, psf: 1.5 },
    // Sht 8: 8 x "2 Ton Super Grid Down" hung under the roof, 250 lb each.
    { id: 'grid-down', label: 'Super grid down (8 motors)', x0: ROOF_X0, y0: US_Y, x1: ROOF_X1, y1: DS_Y, psf: 0.75 },
  ],
  pointLoads: [
    // Sht 7: PA per side = audio front 1,567 lb + rear 1,950 lb, on the downstage cantilever corners.
    { id: 'pa-sr', label: 'SR PA (front + rear hang)', x: SR_X, y: ROOF_Y1 - ft(3), lbs: 3516 },
    { id: 'pa-sl', label: 'SL PA (front + rear hang)', x: SL_X, y: ROOF_Y1 - ft(3), lbs: 3516 },
  ],
  loadBandKips: null,
  // ASSUMED: a small stiff roof shares load between towers harder per inch than the big grids.
  couplingLbPerIn: 200,
  winch: {
    // "ST 20.5" Pulley Block Double Reeve STT" x4 (Sht 4/8), two 2-ton chain motors each, one chain apiece.
    // Chain speed, motor amps and slip ASSUMED (16 fpm class hoist).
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
  // Sht 2/4: 52'-6" OA tower (15' + 15' + 15' + 7'-6" of 20.5" steel); roof bottom trim 49'-5" above ground
  // (44'-6 1/2" above the 4'-10" stage).
  towerHeightFt: 52.5,
  maxTrimFt: ft(49, 5),
  bumpIn: 1,
  // Watch at 4", stop at 8" between neighbouring towers (crew call, 9/2026).
  tolerance: { warnIn: 4, stopIn: 8 },
}
