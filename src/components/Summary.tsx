import { useMemo } from 'react'
import { analyzeLevel } from '../lib/level'
import { forecast } from '../lib/sim'
import { formatCompact, formatDeltaCompact } from '../lib/units'
import { displayHeights, useActive, useStore } from '../store'

const STATUS_TEXT = { ok: 'LEVEL', warn: 'WATCH', stop: 'STOP' } as const

export function Summary() {
  const { rig, session, model } = useActive()
  const running = useStore((s) => s.running)
  const commit = useStore((s) => s.commit)
  const discardRun = useStore((s) => s.discardRun)
  const heightsIn = useMemo(() => displayHeights(session), [session])
  const report = useMemo(() => analyzeLevel(rig, heightsIn), [rig, heightsIn])
  const label = (id: string) => rig.towers.find((t) => t.id === id)?.label ?? id

  const dir = session.dir || 1
  // Skipped while the paddle is held: it fast-forwards the whole sim.
  const ahead = useMemo(() => (running ? null : forecast(model, heightsIn, dir)), [running, model, heightsIn, dir])
  const word = dir === 1 ? 'up' : 'down'
  const forecastText =
    !ahead ? '...'
    : report.status === 'stop' ? 'out of tolerance now'
    : ahead.stopAfterIn !== null && ahead.stopAfterIn < 6 ? 'at stop limit'
    : report.status === 'warn' ? (ahead.stopAfterIn !== null ? `stop limit in ~${Math.round(ahead.stopAfterIn / 12)} ft ${word}` : `holds to trim ${word}`)
    : ahead.warnAfterIn !== null ? `watch in ~${Math.round(ahead.warnAfterIn / 12)} ft ${word}`
    : `stays in tolerance ${word}`

  const pending = session.runSeconds > 0 || session.enteredIn.some((e) => e !== null)
  const measured = session.enteredIn.filter((e) => e !== null).length

  return (
    <div className="summary">
      <div className={`chip ${report.status}`}>{STATUS_TEXT[report.status]}</div>
      <div className="stat"><label>AVG</label><b>{formatCompact(report.meanIn, 4)}</b></div>
      <div className="stat"><label>HI-LO</label><b>{formatDeltaCompact(report.spreadIn, 4).replace('+', '')}</b></div>
      <div className="stat wide">
        <label>WORST PAIR</label>
        <b className={report.worstPair?.status}>
          {report.worstPair ? `${label(report.worstPair.a)}-${label(report.worstPair.b)} ${formatDeltaCompact(Math.abs(report.worstPair.diffIn), 4).replace('+', '')}` : '-'}
        </b>
      </div>
      <div className="stat wide"><label>SIM FORECAST</label><b>{forecastText}</b></div>
      {pending && !running && (
        <div className="pending">
          <button className="primary" onClick={() => commit()}>LOG STOP{measured ? ` (${measured}/${rig.towers.length} measured)` : ''}</button>
          <button onClick={discardRun}>UNDO</button>
        </div>
      )}
    </div>
  )
}
