import { readouts } from '../lib/sim'
import { useStore } from '../store'
import { loadColor, signedPct } from './colors'
import { SwitchControl } from './SwitchControl'
import { useLive } from './useLive'

/** Per winch: its switch, what it is carrying and how fast it runs compared with the rest. */
export function WinchTable() {
  const { rig, model, switches, heightsIn, loadsLb, overPct, ratedPct } = useLive()
  const selected = useStore((s) => s.selected)
  const select = useStore((s) => s.select)
  // Each winch's speed in its own switch direction (OFF winches shown as if going up).
  const up = readouts(model, heightsIn, 1), down = readouts(model, heightsIn, -1)
  const r = switches.map((sw, i) => (sw === -1 ? down[i] : up[i]))
  const fastest = Math.max(...r.map((x) => x.roofFpm))

  return (
    <div className="winches">
      <h3>Winches <span>{(loadsLb.reduce((s, v) => s + v, 0) / 1000).toFixed(0)} kips on the lines</span></h3>
      <table className="winch-table">
        <thead>
          <tr><th>Winch</th><th>Load</th><th title="Percent of winch rating">Rated</th><th title="Versus this tower's share with the roof level">vs level</th><th>fpm</th><th title="Slower than the fastest winch">Lag</th></tr>
        </thead>
        <tbody>
          {rig.towers.map((t, i) => (
            <tr key={t.id} className={`${selected === i ? 'selected' : ''} ${switches[i] === 0 ? 'off' : ''}`} onClick={() => select(selected === i ? null : i)}>
              <td><span className="switch-cell"><SwitchControl i={i} value={switches[i]} /><b>{t.label}</b></span></td>
              <td>{(loadsLb[i] / 1000).toFixed(1)}k</td>
              <td className={ratedPct[i] > 100 ? 'over' : ratedPct[i] > 85 ? 'warm' : ''}>{Math.round(ratedPct[i])}%</td>
              <td style={{ color: loadColor(overPct[i]) }}><b>{signedPct(overPct[i])}</b></td>
              <td>{r[i].roofFpm.toFixed(2)}</td>
              <td>{(((r[i].roofFpm - fastest) / fastest) * 100).toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
