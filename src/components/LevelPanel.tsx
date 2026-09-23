import { corrections, type LevelTarget } from '../lib/level'
import { readouts } from '../lib/sim'
import { formatDeltaCompact } from '../lib/units'
import { hwLive, useHw, useMonitorMode } from '../hw/link'
import { sendGoto } from '../hold'
import { useStore } from '../store'
import { STATUS_COLOR } from './colors'
import { useLive } from './useLive'

const TARGETS: [LevelTarget, string][] = [['median', 'FEWEST MOVES'], ['high', 'TO HIGH'], ['mean', 'TO AVG'], ['low', 'TO LOW']]

/** What to bump, which way, and roughly how long to hold each winch. */
export function LevelPanel() {
  const { rig, model, heightsIn, report } = useLive()
  const target = useStore((s) => s.ui.levelTarget)
  const { setUi, applyCorrection, openSheet, liveRunStart } = useStore.getState()
  const linked = useHw((s) => s.status === 'live') && !useMonitorMode()
  const fix = corrections(heightsIn, target)
  const up = readouts(model, heightsIn, 1), down = readouts(model, heightsIn, -1)
  const label = (id: string) => rig.towers.find((t) => t.id === id)?.label ?? id

  const bumps = rig.towers
    .map((t, i) => ({ t, inches: fix[i], seconds: Math.abs(fix[i]) / (((fix[i] > 0 ? up : down)[i].roofFpm * 12) / 60) }))
    .filter((b) => Math.abs(b.inches) >= 0.125)
    .sort((a, b) => Math.abs(b.inches) - Math.abs(a.inches))

  return (
    <div className="panel">
      <h3>Bump list</h3>
      <div className="seg">
        {TARGETS.map(([v, text]) => <button key={v} className={target === v ? 'on' : ''} onClick={() => setUi({ levelTarget: v })}>{text}</button>)}
      </div>
      {!bumps.length && <p className="hint">Dead level. Nothing to bump.</p>}
      <table>
        <tbody>
          {bumps.map(({ t, inches, seconds }) => (
            <tr key={t.id}>
              <td><span className="winch-num">{t.label}</span></td>
              <td>{inches > 0 ? '▲ up' : '▼ down'}</td>
              <td><b>{formatDeltaCompact(Math.abs(inches)).replace('+', '')}</b></td>
              <td className="dim">≈ {seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s on the button</td>
            </tr>
          ))}
        </tbody>
      </table>
      {bumps.length > 0 && (
        <div className="row">
          {linked && (
            <button className="primary" onClick={() => {
              if (!hwLive()) return
              // Every tower runs to its level height at once, each closing the loop on its own laser.
              liveRunStart()
              rig.towers.forEach((_, i) => { if (Math.abs(fix[i]) >= 0.125) sendGoto(i, heightsIn[i] + fix[i]) })
              openSheet(null)
            }}>RUN THESE ON THE MODEL</button>
          )}
          <button onClick={() => { applyCorrection(target); openSheet(null) }}>APPLY IN SIM (pretend I bumped these)</button>
        </div>
      )}

      <h3>Adjacent towers</h3>
      <p className="hint">Differential between neighbors is what racks a sleeve block. Watch at {rig.tolerance.warnIn}", stop at {rig.tolerance.stopIn}".</p>
      <table>
        <tbody>
          {[...report.pairs].sort((a, b) => Math.abs(b.diffIn) - Math.abs(a.diffIn)).map((p) => (
            <tr key={`${p.a}-${p.b}`}>
              <td><i className="dot" style={{ background: STATUS_COLOR[p.status] }} /> <b>{label(p.a)} - {label(p.b)}</b></td>
              <td>{formatDeltaCompact(Math.abs(p.diffIn)).replace('+', '')}</td>
              <td className="dim">{Math.abs(p.diffIn) < 0.0625 ? 'even' : `${label(p.diffIn > 0 ? p.b : p.a)} high`}</td>
              <td className="dim">{Math.round(p.spanFt)}' apart</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
