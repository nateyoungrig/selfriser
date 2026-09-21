import type { Rig } from '../rigs/types'
import { analyzeLevel } from './level'
import { coupledLoads } from './loads'
import { winchSpeed, type Direction, type WinchReadout } from './winch'

export interface SimModel {
  rig: Rig
  /** Level-roof load per tower, lb. */
  staticLb: number[]
  /** Per-tower learned speed factor. */
  calibration: number[]
}

export function readouts(model: SimModel, heightsIn: number[], dir: Direction): WinchReadout[] {
  const { rig } = model
  const loads = coupledLoads(rig, model.staticLb, heightsIn)
  return rig.towers.map((t, i) =>
    winchSpeed(rig.winch, rig.power, {
      towerLoadLb: loads[i],
      heightIn: heightsIn[i],
      feederFt: t.feederFt,
      ropeOnDrumAtZeroFt: t.ropeOnDrumAtZeroFt,
      calibration: model.calibration[i] ?? 1,
    }, dir),
  )
}

/**
 * Advance the winches together, like holding the paddle for dtSec. Winches switched off in
 * `active` sit on their brakes and hold position.
 */
export function step(model: SimModel, heightsIn: number[], dir: Direction, dtSec: number, active?: boolean[]): number[] {
  const maxIn = model.rig.maxTrimFt * 12
  return readouts(model, heightsIn, dir).map((r, i) =>
    active && !active[i] ? heightsIn[i] : Math.min(maxIn, Math.max(0, heightsIn[i] + dir * ((r.roofFpm * 12) / 60) * dtSec)),
  )
}

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length
const DT = 0.5

/** Run until the running winches have averaged travelIn of movement (or everything hits a limit). */
export function runTravel(model: SimModel, heightsIn: number[], dir: Direction, travelIn: number, active?: boolean[]): { heightsIn: number[]; seconds: number } {
  const moving = (v: number[]) => mean(v.filter((_, i) => !active || active[i]))
  if (active && !active.some(Boolean)) return { heightsIn, seconds: 0 }
  const start = moving(heightsIn)
  let h = heightsIn
  let seconds = 0
  while (Math.abs(moving(h) - start) < travelIn && seconds < 3600) {
    const next = step(model, h, dir, DT, active)
    if (next.every((v, i) => v === h[i])) break
    h = next
    seconds += DT
  }
  return { heightsIn: h, seconds }
}

export interface Forecast {
  /** Average travel from here until the worst adjacent pair crosses each threshold; null = never before the limit. */
  warnAfterIn: number | null
  stopAfterIn: number | null
}

export function forecast(model: SimModel, heightsIn: number[], dir: Direction, tol = model.rig.tolerance, active?: boolean[]): Forecast {
  const moving = (v: number[]) => mean(v.filter((_, i) => !active || active[i]))
  const out: Forecast = { warnAfterIn: null, stopAfterIn: null }
  if (active && !active.some(Boolean)) return out
  const start = moving(heightsIn)
  let h = heightsIn
  for (let seconds = 0; seconds < 3600; seconds += DT) {
    const worst = Math.abs(analyzeLevel(model.rig, h, tol).worstPair?.diffIn ?? 0)
    const travelled = Math.abs(moving(h) - start)
    if (out.warnAfterIn === null && worst >= tol.warnIn) out.warnAfterIn = travelled
    if (worst >= tol.stopIn) { out.stopAfterIn = travelled; break }
    const next = step(model, h, dir, DT, active)
    if (next.every((v, i) => v === h[i])) break
    h = next
  }
  return out
}

/**
 * Learn per-winch speed factors from a stop: compare how far each tower really travelled with how
 * far the sim said it would. Only *relative* differences are learned - the overall ratio mostly
 * reflects how long the sim paddle was held versus the real one.
 */
export function calibrate(
  calibration: number[],
  baselineIn: number[],
  predictedIn: number[],
  measuredIn: (number | null)[],
  gain = 0.7,
  minTravelIn = 12,
): number[] {
  const ratios = measuredIn.map((m, i) => {
    const predicted = predictedIn[i] - baselineIn[i]
    if (m === null || Math.abs(predicted) < minTravelIn) return null
    const ratio = (m - baselineIn[i]) / predicted
    return ratio > 0.5 && ratio < 1.5 ? ratio : null
  })
  const used = ratios.filter((r): r is number => r !== null)
  if (used.length < 2) return calibration
  const norm = mean(used)
  return calibration.map((c, i) => {
    const r = ratios[i]
    if (r === null) return c
    return Math.min(1.15, Math.max(0.85, c * (1 + gain * (r / norm - 1))))
  })
}
