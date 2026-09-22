import type { Switch } from './lib/sim'
import type { Direction } from './lib/winch'
import { useStore } from './store'

// One run loop shared by the on-screen paddle, the local switches and the arrow keys, so they
// can't fight each other.
let held: { raf: number; last: number } | null = null

/** Hold GO: every winch runs in the direction given for it (0 = brake). */
export function startRun(dirs: Switch[]) {
  stopRun()
  if (!dirs.some(Boolean)) return
  const tick = (now: number) => {
    if (!held) return
    // Cap the step so a stalled tab doesn't teleport the roof.
    const dt = Math.min(0.25, (now - held.last) / 1000)
    held.last = now
    const st = useStore.getState()
    st.simStep(dirs, dt * st.ui.timeScale)
    held.raf = requestAnimationFrame(tick)
  }
  useStore.getState().setRunning(true)
  held = { raf: requestAnimationFrame(tick), last: performance.now() }
}

export function stopRun() {
  if (!held) return
  cancelAnimationFrame(held.raf)
  held = null
  useStore.getState().setRunning(false)
}

const HOLD_MS = 280
let pending: { timer: number; i: number; dir: Direction } | null = null

/**
 * A winch's local switch: a tap is one bump in that direction, holding runs that winch alone
 * until release. Call pressLocal on pointer/key down and releaseLocal on up.
 */
export function pressLocal(i: number, dir: Direction, n: number) {
  releaseLocal()
  useStore.getState().setSwitch(i, dir)
  const timer = window.setTimeout(() => {
    pending = null
    startRun(Array.from({ length: n }, (_, k): Switch => (k === i ? dir : 0)))
  }, HOLD_MS)
  pending = { timer, i, dir }
}

export function releaseLocal() {
  if (pending) {
    clearTimeout(pending.timer)
    useStore.getState().bump(pending.i, pending.dir)
    pending = null
  } else stopRun()
}
