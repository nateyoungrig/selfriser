import { useMemo, useState } from 'react'
import { coupledLoads } from '../lib/loads'
import { readouts } from '../lib/sim'
import type { Direction } from '../lib/winch'
import { displayHeights, useActive } from '../store'

/** Shows the model's work: what each winch is carrying and why it runs the speed it does. */
export function WinchPanel() {
  const { rig, session, model } = useActive()
  const [dir, setDir] = useState<Direction>(1)
  const heightsIn = useMemo(() => displayHeights(session), [session])
  const r = readouts(model, heightsIn, dir)
  const loads = coupledLoads(rig, model.staticLb, heightsIn)
  const fastest = Math.max(...r.map((x) => x.roofFpm))

  return (
    <div className="panel">
      <div className="seg">
        <button className={dir === 1 ? 'on' : ''} onClick={() => setDir(1)}>▲ HOISTING</button>
        <button className={dir === -1 ? 'on' : ''} onClick={() => setDir(-1)}>▼ LOWERING</button>
      </div>
      <p className="hint">
        {dir === 1
          ? 'Hoisting: the motor slips below synchronous speed in proportion to load, so heavy towers lag.'
          : 'Lowering: the load drives the motor above synchronous speed, so heavy towers lead.'}
        {' '}Total on the lines: {(loads.reduce((s, v) => s + v, 0) / 1000).toFixed(1)} kips.
      </p>
      <div className="scroll-x">
        <table className="winch-table">
          <thead>
            <tr><th>Tower</th><th>Load</th><th>Level</th><th>% rated</th><th>Volts</th><th>Slip</th><th>Drum</th><th>Roof fpm</th><th>vs fastest</th><th>Learned</th></tr>
          </thead>
          <tbody>
            {rig.towers.map((t, i) => (
              <tr key={t.id} className={r[i].loadFraction > 1 ? 'over' : ''}>
                <td><b>{t.label}</b></td>
                <td>{(loads[i] / 1000).toFixed(1)}k</td>
                <td className="dim">{(model.staticLb[i] / 1000).toFixed(1)}k</td>
                <td>{Math.round(r[i].loadFraction * 100)}%</td>
                <td>{Math.round(r[i].motorVolts)}</td>
                <td>{(r[i].slip * 100).toFixed(1)}%</td>
                <td>L{r[i].drumLayer}</td>
                <td>{r[i].roofFpm.toFixed(2)}</td>
                <td>{(((r[i].roofFpm - fastest) / fastest) * 100).toFixed(1)}%</td>
                <td className="dim">×{(session.calibration[i] ?? 1).toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">"Level" is each tower's share with the roof flat. "Load" adds what a tower picks up (or sheds) by riding above (or below) its neighbors right now. "Learned" is the per-winch correction the sim has picked up from your logged stops.</p>
    </div>
  )
}
