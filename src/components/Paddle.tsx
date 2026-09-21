import { useEffect } from 'react'
import { startRun, stopRun } from '../hold'
import { formatCompact } from '../lib/units'
import type { Direction } from '../lib/winch'
import { useActive, useStore } from '../store'

const SCALES = [1, 2, 5, 10]

/**
 * The sim's pickle, pinned to the bottom so UP and DOWN never move. With a tower picked it runs
 * that winch alone; otherwise it is the master and runs every winch that is switched on.
 */
export function Paddle() {
  const { rig, session, winchOn } = useActive()
  const timeScale = useStore((s) => s.ui.timeScale)
  const running = useStore((s) => s.running)
  const selected = useStore((s) => s.selected)
  const { setUi, simJump, setAllWinches } = useStore.getState()
  useEffect(() => stopRun, [])

  const mask = selected !== null ? rig.towers.map((_, i) => i === selected) : winchOn
  const moved = mask.map((on, i) => (on ? session.predictedIn[i] - session.baselineIn[i] : null)).filter((v): v is number => v !== null)
  const travel = moved.length ? moved.reduce((s, v) => s + v, 0) / moved.length : 0
  const mm = Math.floor(session.runSeconds / 60), ss = Math.floor(session.runSeconds % 60)
  const onCount = winchOn.filter(Boolean).length
  const who = selected !== null ? `${rig.towers[selected].label} ONLY` : onCount === rig.towers.length ? 'ALL WINCHES' : `${onCount} OF ${rig.towers.length} ON`

  const paddleProps = (dir: Direction) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); startRun(dir) },
    onPointerUp: stopRun, onPointerCancel: stopRun, onLostPointerCapture: stopRun,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  })

  return (
    <div className={`paddle ${selected !== null ? 'solo' : ''}`}>
      <div className="jumps">
        <button onClick={() => simJump(-1, 120)}>-10'</button>
        <button onClick={() => simJump(-1, 60)}>-5'</button>
        <button className="wide" onClick={() => setAllWinches(onCount !== rig.towers.length)}>{onCount === rig.towers.length ? 'ALL OFF' : 'ALL ON'}</button>
        <button onClick={() => simJump(1, 60)}>+5'</button>
        <button onClick={() => simJump(1, 120)}>+10'</button>
      </div>
      <div className="paddle-main">
        <button className={`run down ${running && session.dir === -1 ? 'on' : ''}`} {...paddleProps(-1)}>▼ DOWN</button>
        <div className="paddle-readout">
          <em>{who}</em>
          <b>{mm}:{String(ss).padStart(2, '0')}</b>
          <span>{travel >= 0 ? '+' : '-'}{formatCompact(Math.abs(travel), 1)}</span>
          <button onClick={() => setUi({ timeScale: SCALES[(SCALES.indexOf(timeScale) + 1) % SCALES.length] })}>{timeScale}× speed</button>
        </div>
        <button className={`run up ${running && session.dir === 1 ? 'on' : ''}`} {...paddleProps(1)}>▲ UP</button>
      </div>
    </div>
  )
}
