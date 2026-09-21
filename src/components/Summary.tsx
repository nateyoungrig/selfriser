import { useMemo } from 'react'
import { forecast } from '../lib/sim'
import { formatCompact, formatDeltaCompact } from '../lib/units'
import { useStore } from '../store'
import { useLive } from './useLive'

const STATUS_TEXT = { ok: 'LEVEL', warn: 'WATCH', stop: 'STOP' } as const

/** Fixed-height status strip: nothing in here appears or disappears, so nothing below it moves. */
export function Summary() {
  const { rig, session, model, winchOn, heightsIn, report } = useLive()
  const running = useStore((s) => s.running)
  const canUndo = useStore((s) => (s.past[s.rigId]?.length ?? 0) > 0)
  const canRedo = useStore((s) => (s.future[s.rigId]?.length ?? 0) > 0)
  const { commit, undo, redo } = useStore.getState()
  const label = (id: string) => rig.towers.find((t) => t.id === id)?.label ?? id

  const dir = session.dir || 1
  // Skipped while the paddle is held: it fast-forwards the whole sim.
  const ahead = useMemo(() => (running ? null : forecast(model, heightsIn, dir, rig.tolerance, winchOn)), [running, model, heightsIn, dir, rig, winchOn])
  const word = dir === 1 ? 'up' : 'down'
  const forecastText =
    !ahead ? 'running...'
    : report.status === 'stop' ? 'out of tolerance now'
    : report.status === 'warn' ? (ahead.stopAfterIn !== null ? `stop limit in ~${Math.round(ahead.stopAfterIn / 12)} ft ${word}` : `holds to trim ${word}`)
    : ahead.warnAfterIn !== null ? `watch in ~${Math.round(ahead.warnAfterIn / 12)} ft ${word}`
    : `stays in tolerance ${word}`

  const pending = session.runSeconds > 0 || session.enteredIn.some((e) => e !== null)
  const measured = session.enteredIn.filter((e) => e !== null).length
  const worst = report.worstPair

  return (
    <div className="summary">
      <div className="summary-stats">
        <div className={`chip ${report.status}`}>{STATUS_TEXT[report.status]}</div>
        <div className="stat"><label>AVG</label><b>{formatCompact(report.meanIn, 4)}</b></div>
        <div className="stat"><label>HI-LO</label><b>{formatDeltaCompact(report.spreadIn, 4).replace('+', '')}</b></div>
        <div className="stat"><label>WORST PAIR</label><b className={worst?.status}>{worst ? `${label(worst.a)}-${label(worst.b)} ${formatDeltaCompact(Math.abs(worst.diffIn), 4).replace('+', '')}` : '-'}</b></div>
      </div>
      <div className="summary-actions">
        <div className="stat"><label>SIM FORECAST</label><b>{forecastText}</b></div>
        <button className="primary" disabled={!pending || running} onClick={() => commit()}>LOG STOP <small>{measured}/{rig.towers.length}</small></button>
        <button title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>↶</button>
        <button title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={redo}>↷</button>
      </div>
    </div>
  )
}
