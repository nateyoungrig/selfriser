import type { Switch } from './lib/sim'
import type { Direction } from './lib/winch'
import { freshReport, hwLive, liveMask, monitorMode, sendRun, sendStop, send, towerNumber, useHw } from './hw/link'
import { interlockTrip } from './hw/interlock'
import { displayHeights, effectiveRig, useStore } from './store'

// One run loop shared by the on-screen paddle, the local switches and the arrow keys, so they
// can't fight each other. With the scale model linked, the same loop drives the real motors
// instead of the sim.
let held: { raf: number; last: number; live: boolean } | null = null

const activeRig = () => {
  const st = useStore.getState()
  return effectiveRig(st.rigId, st.settings[st.rigId])
}

/** Hold GO: every winch runs in the direction given for it (0 = brake). */
const MONITOR_NOTICE = 'Monitor only: the app reads the lasers and never runs a hoist. Run from the hoist controls.'

export function startRun(dirs: Switch[]) {
  stopRun()
  if (!dirs.some(Boolean)) return
  if (hwLive() && monitorMode()) { useHw.setState({ notice: MONITOR_NOTICE }); return }
  const live = hwLive()
  const st = useStore.getState()
  st.setRunning(true)
  /** Heights when the run began, for the interlock's "getting worse" test. */
  let startIn: number[] | null = null
  if (live) {
    useHw.setState({ notice: null })
    st.liveRunStart()
  }
  const master = dirs.filter(Boolean).length > 1
  const tick = (now: number) => {
    if (!held) return
    // Cap the step so a stalled tab doesn't teleport the roof.
    const dt = Math.min(0.25, (now - held.last) / 1000)
    held.last = now
    const st = useStore.getState()
    if (!held.live) {
      st.simStep(dirs, dt * st.ui.timeScale)
    } else {
      if (!hwLive()) { stopRun(); return }
      const rig = activeRig()
      const session = st.sessions[st.rigId]
      const heightsIn = session ? displayHeights(session) : null
      if (heightsIn && !startIn) startIn = heightsIn
      if (master && heightsIn && startIn && useHw.getState().interlock) {
        const trip = interlockTrip(rig, heightsIn, startIn, liveMask(rig.towers.length), dirs.map(Boolean))
        if (trip) {
          const label = (id: string) => rig.towers.find((t) => t.id === id)?.label ?? id
          useHw.setState({ notice: `Interlock: ${label(trip.a)}-${label(trip.b)} reached the stop tolerance. Bump them back or turn the interlock off in LINK.` })
          stopRun()
          return
        }
      }
      sendRun(dirs)
      st.liveRun(dirs, dt)
    }
    held.raf = requestAnimationFrame(tick)
  }
  held = { raf: requestAnimationFrame(tick), last: performance.now(), live }
  if (live) sendRun(dirs)
}

export function stopRun() {
  if (!held) return
  cancelAnimationFrame(held.raf)
  if (held.live) sendStop()
  held = null
  useStore.getState().setRunning(false)
}

/** Run the linked model's tower i to a height: the tower closes the loop on its own laser. */
export function sendGoto(i: number, heightIn: number) {
  const rig = activeRig()
  send({ t: 'goto', n: towerNumber(i), h: Math.min(rig.maxTrimFt * 12, Math.max(0, heightIn)) })
}

/** One bump: the sim moves the roof, or the linked tower runs bumpIn from where its laser says it is. */
function bump(i: number, dir: Direction) {
  const st = useStore.getState()
  if (hwLive() && monitorMode()) { useHw.setState({ notice: MONITOR_NOTICE }); return }
  const report = hwLive() ? freshReport(i) : null
  if (!report) {
    if (hwLive()) useHw.setState({ notice: `Tower ${activeRig().towers[i]?.label} isn't reporting, nothing to bump.` })
    else st.bump(i, dir)
    return
  }
  st.setSwitch(i, dir)
  st.liveRunStart()
  sendGoto(i, report.h + dir * activeRig().bumpIn)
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
    bump(pending.i, pending.dir)
    pending = null
  } else stopRun()
}
