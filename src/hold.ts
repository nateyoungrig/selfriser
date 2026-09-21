import type { Direction } from './lib/winch'
import { useStore } from './store'

// One run loop shared by the on-screen paddle and the arrow keys, so they can't fight each other.
let held: { raf: number; last: number } | null = null

export function startRun(dir: Direction) {
  stopRun()
  const tick = (now: number) => {
    if (!held) return
    // Cap the step so a stalled tab doesn't teleport the roof.
    const dt = Math.min(0.25, (now - held.last) / 1000)
    held.last = now
    const st = useStore.getState()
    st.simStep(dir, dt * st.ui.timeScale)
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
