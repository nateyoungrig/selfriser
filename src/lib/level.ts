import type { Rig } from '../rigs/types'

export type Status = 'ok' | 'warn' | 'stop'

export interface PairDiff {
  a: string
  b: string
  /** height(b) - height(a), inches. */
  diffIn: number
  spanFt: number
  status: Status
}

export interface LevelReport {
  meanIn: number
  minIn: number
  maxIn: number
  /** Highest minus lowest tower. */
  spreadIn: number
  /** Per tower, height minus mean. */
  devIn: number[]
  /** Per tower, height minus the least-squares plane through all towers (twist / local tweak). */
  planeDevIn: number[]
  /** Slope of the best-fit plane, inches per foot. */
  planeSlope: { x: number; y: number }
  pairs: PairDiff[]
  worstPair: PairDiff | null
  /** Per tower: worst status among its adjacent pairs. */
  towerStatus: Status[]
  status: Status
}

export function statusFor(absIn: number, tol: { warnIn: number; stopIn: number }): Status {
  return absIn >= tol.stopIn ? 'stop' : absIn >= tol.warnIn ? 'warn' : 'ok'
}

const RANK: Record<Status, number> = { ok: 0, warn: 1, stop: 2 }
export const worse = (a: Status, b: Status): Status => (RANK[a] >= RANK[b] ? a : b)

/** Least-squares plane z = c0 + cx*x + cy*y. Falls back to a flat plane when towers are collinear. */
export function fitPlane(points: { x: number; y: number; z: number }[]): { c0: number; cx: number; cy: number } {
  const n = points.length
  const mx = points.reduce((s, p) => s + p.x, 0) / n
  const my = points.reduce((s, p) => s + p.y, 0) / n
  const mz = points.reduce((s, p) => s + p.z, 0) / n
  let sxx = 0, sxy = 0, syy = 0, sxz = 0, syz = 0
  for (const p of points) {
    const dx = p.x - mx, dy = p.y - my, dz = p.z - mz
    sxx += dx * dx; sxy += dx * dy; syy += dy * dy; sxz += dx * dz; syz += dy * dz
  }
  const det = sxx * syy - sxy * sxy
  let cx = 0, cy = 0
  if (Math.abs(det) > 1e-9 * Math.max(1, sxx * syy)) {
    cx = (sxz * syy - syz * sxy) / det
    cy = (syz * sxx - sxz * sxy) / det
  } else if (sxx > 1e-9) cx = sxz / sxx
  else if (syy > 1e-9) cy = syz / syy
  return { c0: mz - cx * mx - cy * my, cx, cy }
}

export function analyzeLevel(rig: Rig, heightsIn: number[], tol = rig.tolerance): LevelReport {
  const n = rig.towers.length
  const meanIn = heightsIn.reduce((s, h) => s + h, 0) / n
  const minIn = Math.min(...heightsIn)
  const maxIn = Math.max(...heightsIn)
  const plane = fitPlane(rig.towers.map((t, i) => ({ x: t.x, y: t.y, z: heightsIn[i] })))
  const index = new Map(rig.towers.map((t, i) => [t.id, i]))

  const towerStatus: Status[] = Array(n).fill('ok')
  const pairs = rig.adjacency.map(([a, b]): PairDiff => {
    const ia = index.get(a)!, ib = index.get(b)!
    const ta = rig.towers[ia], tb = rig.towers[ib]
    const diffIn = heightsIn[ib] - heightsIn[ia]
    const status = statusFor(Math.abs(diffIn), tol)
    towerStatus[ia] = worse(towerStatus[ia], status)
    towerStatus[ib] = worse(towerStatus[ib], status)
    return { a, b, diffIn, spanFt: Math.hypot(tb.x - ta.x, tb.y - ta.y), status }
  })
  const worstPair = pairs.reduce<PairDiff | null>((w, p) => (!w || Math.abs(p.diffIn) > Math.abs(w.diffIn) ? p : w), null)

  return {
    meanIn, minIn, maxIn,
    spreadIn: maxIn - minIn,
    devIn: heightsIn.map((h) => h - meanIn),
    planeDevIn: rig.towers.map((t, i) => heightsIn[i] - (plane.c0 + plane.cx * t.x + plane.cy * t.y)),
    planeSlope: { x: plane.cx, y: plane.cy },
    pairs, worstPair, towerStatus,
    status: towerStatus.reduce<Status>(worse, 'ok'),
  }
}

export type LevelTarget = 'median' | 'high' | 'mean' | 'low'

/** Inches each tower needs to travel (+up / -down) to bring the roof level at the chosen target. */
export function corrections(heightsIn: number[], target: LevelTarget): number[] {
  const sorted = [...heightsIn].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  const goal =
    // The median moves the fewest winches the least: one stray tower comes back to the pack.
    target === 'median' ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2)
    : target === 'high' ? Math.max(...heightsIn)
    : target === 'low' ? Math.min(...heightsIn)
    : heightsIn.reduce((s, h) => s + h, 0) / heightsIn.length
  return heightsIn.map((h) => goal - h)
}
