import { useEffect, useRef } from 'react'
import { formatCompact } from '../lib/units'
import type { Direction } from '../lib/winch'
import { useActive, useStore } from '../store'

const SCALES = [1, 2, 5, 10]
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length

/** The sim's pickle: hold UP or DOWN like the real one and every winch runs at its own modeled speed. */
export function Paddle() {
  const { session } = useActive()
  const timeScale = useStore((s) => s.ui.timeScale)
  const setUi = useStore((s) => s.setUi)
  const simJump = useStore((s) => s.simJump)
  const running = useStore((s) => s.running)
  const held = useRef<{ raf: number; last: number } | null>(null)

  const release = () => {
    if (!held.current) return
    cancelAnimationFrame(held.current.raf)
    held.current = null
    useStore.getState().setRunning(false)
  }
  const hold = (dir: Direction) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    release()
    const tick = (now: number) => {
      const h = held.current
      if (!h) return
      // Cap the step so a stalled tab doesn't teleport the roof.
      const dt = Math.min(0.25, (now - h.last) / 1000)
      h.last = now
      const st = useStore.getState()
      st.simStep(dir, dt * st.ui.timeScale)
      h.raf = requestAnimationFrame(tick)
    }
    useStore.getState().setRunning(true)
    held.current = { raf: requestAnimationFrame(tick), last: performance.now() }
  }
  useEffect(() => release, [])

  const travel = mean(session.predictedIn) - mean(session.baselineIn)
  const mm = Math.floor(session.runSeconds / 60), ss = Math.floor(session.runSeconds % 60)
  const paddleProps = (dir: Direction) => ({
    onPointerDown: hold(dir), onPointerUp: release, onPointerCancel: release, onLostPointerCapture: release,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  })

  return (
    <div className="paddle">
      <div className="jumps">
        <button onClick={() => simJump(-1, 120)}>-10'</button>
        <button onClick={() => simJump(-1, 60)}>-5'</button>
        <button onClick={() => simJump(1, 60)}>+5'</button>
        <button onClick={() => simJump(1, 120)}>+10'</button>
      </div>
      <div className="paddle-main">
        <button className={`run down ${running && session.dir === -1 ? 'on' : ''}`} {...paddleProps(-1)}>▼ DOWN</button>
        <div className="paddle-readout">
          <b>{mm}:{String(ss).padStart(2, '0')}</b>
          <span>{travel >= 0 ? '+' : '-'}{formatCompact(Math.abs(travel), 1)}</span>
          <button onClick={() => setUi({ timeScale: SCALES[(SCALES.indexOf(timeScale) + 1) % SCALES.length] })}>{timeScale}× speed</button>
        </div>
        <button className={`run up ${running && session.dir === 1 ? 'on' : ''}`} {...paddleProps(1)}>▲ UP</button>
      </div>
    </div>
  )
}
