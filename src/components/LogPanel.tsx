import { analyzeLevel } from '../lib/level'
import { formatCompact, formatDeltaCompact, formatLength } from '../lib/units'
import { useActive, useStore, type LogEntry } from '../store'
import type { Rig } from '../rigs/types'

function download(name: string, mime: string, body: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type: mime }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

function toCsv(rig: Rig, log: LogEntry[]): string {
  const quote = (s: string) => `"${s.replace(/"/g, '""')}"`
  const head = ['time', 'direction', 'sim_run_s', 'avg_in', 'hi_lo_in', ...rig.towers.flatMap((t) => [`${t.label}_in`, `${t.label}_ft_in`, `${t.label}_measured`]), 'note']
  const rows = log.map((e) => {
    const r = analyzeLevel(rig, e.heightsIn)
    return [
      new Date(e.t).toISOString(), e.dir === 1 ? 'up' : e.dir === -1 ? 'down' : '', e.runSeconds.toFixed(1), r.meanIn.toFixed(2), r.spreadIn.toFixed(2),
      ...e.heightsIn.flatMap((h, i) => [h.toFixed(3), quote(formatLength(h)), e.entered[i] ? 'y' : 'sim']),
      quote(e.note),
    ].join(',')
  })
  return [head.join(','), ...rows].join('\n')
}

export function LogPanel() {
  const { rig, session } = useActive()
  const { restore, deleteEntry, setNote, newLift, openSheet } = useStore.getState()
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')

  return (
    <div className="panel">
      <div className="row">
        <button onClick={() => download(`${rig.id}-${stamp}.csv`, 'text/csv', toCsv(rig, session.log))} disabled={!session.log.length}>EXPORT CSV</button>
        <button onClick={() => download(`${rig.id}-${stamp}.json`, 'application/json', JSON.stringify({ rig: rig.id, towers: rig.towers.map((t) => t.label), log: session.log }, null, 2))} disabled={!session.log.length}>EXPORT JSON</button>
        <button className="danger" onClick={() => confirm('Start a new lift? This clears the log and puts the roof back on the deck. Export first if you want to keep it.') && newLift()}>NEW LIFT</button>
      </div>
      {!session.log.length && <p className="hint">Nothing logged yet. Enter heights, then hit LOG STOP. Every stop lands here with a timestamp.</p>}
      {[...session.log].reverse().map((e) => {
        const r = analyzeLevel(rig, e.heightsIn)
        const measured = e.entered.filter(Boolean).length
        return (
          <div key={e.id} className={`log-entry ${r.status}`}>
            <div className="log-head">
              <b>{new Date(e.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</b>
              <span>avg {formatCompact(r.meanIn, 4)}</span>
              <span>hi-lo {formatDeltaCompact(r.spreadIn, 4).replace('+', '')}</span>
              <span>{e.dir ? `${e.dir === 1 ? '▲' : '▼'} ${Math.round(e.runSeconds)} s sim` : 'no run'}</span>
              <span>{measured}/{rig.towers.length} measured</span>
            </div>
            <div className="log-heights">
              {rig.towers.map((t, i) => (
                <span key={t.id} className={e.entered[i] ? '' : 'estimated'}>
                  {t.label} {formatCompact(e.heightsIn[i], 8)}
                  {e.predictedIn && e.entered[i] && <i> ({formatDeltaCompact(e.heightsIn[i] - e.predictedIn[i], 4)} vs sim)</i>}
                </span>
              ))}
            </div>
            <div className="row">
              <input className="note" placeholder="note..." value={e.note} onChange={(ev) => setNote(e.id, ev.target.value)} />
              <button onClick={() => { restore(e.id); openSheet(null) }}>RESTORE</button>
              <button className="danger" onClick={() => deleteEntry(e.id)}>✕</button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
