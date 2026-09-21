import { useState } from 'react'
import { readouts } from '../lib/sim'
import type { Direction } from '../lib/winch'
import { useStore } from '../store'
import { loadColor, signedPct } from './colors'
import { useLive } from './useLive'

/** The model's work, per winch: what it is carrying and why it runs the speed it does. */
export function WinchTable() {
  const { rig, session, model, winchOn, heightsIn, loadsLb, overPct, ratedPct } = useLive()
  const selected = useStore((s) => s.selected)
  const { select, toggleWinch } = useStore.getState()
  const [pick, setPick] = useState<Direction | null>(null)
  const dir: Direction = pick ?? (session.dir || 1)
  const r = readouts(model, heightsIn, dir)
  const fastest = Math.max(...r.map((x) => x.roofFpm))

  return (
    <div className="winches">
      <div className="winches-head">
        <h3>Winches <span>{(loadsLb.reduce((s, v) => s + v, 0) / 1000).toFixed(0)} kips on the lines</span></h3>
        <div className="seg">
          <button className={dir === 1 ? 'on' : ''} onClick={() => setPick(1)}>▲ UP</button>
          <button className={dir === -1 ? 'on' : ''} onClick={() => setPick(-1)}>▼ DOWN</button>
        </div>
      </div>
      <div className="scroll-x">
        <table className="winch-table">
          <thead>
            <tr><th>Winch</th><th>Load</th><th title="Versus this tower's share with the roof level">vs level</th><th>Rated</th><th>fpm</th><th title="Slower than the fastest winch">lag</th><th>Volts</th><th>Slip</th><th>Drum</th><th title="Speed correction learned from logged stops">Learned</th></tr>
          </thead>
          <tbody>
            {rig.towers.map((t, i) => (
              <tr key={t.id} className={`${selected === i ? 'selected' : ''} ${winchOn[i] ? '' : 'off'}`} onClick={() => select(selected === i ? null : i)}>
                <td>
                  <button className={`winch-toggle inline ${winchOn[i] ? 'on' : ''}`} onClick={(e) => { e.stopPropagation(); toggleWinch(i) }}>{winchOn[i] ? 'ON' : 'OFF'}</button>
                  <b>{t.label}</b>
                </td>
                <td>{(loadsLb[i] / 1000).toFixed(1)}k</td>
                <td style={{ color: loadColor(overPct[i]) }}><b>{signedPct(overPct[i])}</b></td>
                <td className={ratedPct[i] > 100 ? 'over' : ''}>
                  <span className="meter"><i style={{ width: `${Math.min(100, ratedPct[i])}%`, background: ratedPct[i] > 100 ? 'var(--stop)' : ratedPct[i] > 85 ? 'var(--warn)' : 'var(--ok)' }} /></span>
                  {Math.round(ratedPct[i])}%
                </td>
                <td>{r[i].roofFpm.toFixed(2)}</td>
                <td>{(((r[i].roofFpm - fastest) / fastest) * 100).toFixed(1)}%</td>
                <td>{Math.round(r[i].motorVolts)}</td>
                <td>{(r[i].slip * 100).toFixed(1)}%</td>
                <td>L{r[i].drumLayer}</td>
                <td className="dim">×{(session.calibration[i] ?? 1).toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
