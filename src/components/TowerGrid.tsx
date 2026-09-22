import { useEffect, useMemo } from 'react'
import { readouts } from '../lib/sim'
import { formatCompact, formatDeltaCompact } from '../lib/units'
import { useStore } from '../store'
import { deviationColor, loadColor, signedPct } from './colors'
import { SwitchControl } from './SwitchControl'
import { useLive } from './useLive'

/** Rank positions so the cards sit like the plan view: upstage on top, stage right on the left. */
function ranks(values: number[], tolFt = 1): number[] {
  const unique: number[] = []
  for (const v of [...values].sort((a, b) => a - b)) if (!unique.length || v - unique[unique.length - 1] > tolFt) unique.push(v)
  return values.map((v) => unique.findIndex((u) => Math.abs(u - v) <= tolFt))
}

/** A winch lagging the fastest one by more than this is called out. */
const LAG_FLAG_PCT = 1.5

/**
 * One card per winch, laid out in plan. Each card carries what the crew asks about a winch
 * during a lift: where it is, how far off average, what it is carrying and whether it is
 * falling behind the pack, plus its selector switch.
 */
export function TowerGrid() {
  const { rig, session, model, switches, heightsIn, report, loadsLb, overPct, ratedPct } = useLive()
  const selected = useStore((s) => s.selected)
  const entryText = useStore((s) => s.entryText)
  const select = useStore((s) => s.select)
  // The picked card scrolls into view above the pad.
  useEffect(() => {
    if (selected !== null) document.querySelector('.cell.selected')?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  const cols = useMemo(() => ranks(rig.towers.map((t) => t.x)), [rig])
  const rows = useMemo(() => ranks(rig.towers.map((t) => t.y)), [rig])
  const nCols = Math.max(...cols) + 1
  const ran = session.runSeconds > 0

  // Each winch's speed in its own switch direction (OFF winches shown as if going up), and its
  // lag behind the fastest running winch.
  const speed = useMemo(() => {
    const up = readouts(model, heightsIn, 1), down = readouts(model, heightsIn, -1)
    const fpm = switches.map((sw, i) => (sw === -1 ? down[i] : up[i]).roofFpm)
    const fastest = Math.max(...fpm)
    return { fpm, lagPct: fpm.map((v) => ((fastest - v) / fastest) * 100) }
  }, [model, heightsIn, switches])
  const totalKips = loadsLb.reduce((s, v) => s + v, 0) / 1000

  // Cards grouped by stage row so a narrow screen can wrap each row on its own.
  const stageRows = useMemo(() => {
    const byRow = new Map<number, number[]>()
    rig.towers.forEach((_, i) => byRow.set(rows[i], [...(byRow.get(rows[i]) ?? []), i]))
    return [...byRow.entries()].sort(([a], [b]) => a - b).map(([, idx]) => idx.sort((a, b) => cols[a] - cols[b]))
  }, [rig, rows, cols])

  return (
    <div className="grid-wrap">
      <div className="grid-edge">UPSTAGE</div>
      {stageRows.map((idx, r) => (
        <div key={r} className="tower-row" style={{ '--cols': nCols, '--cols-narrow': Math.ceil(nCols / 2) } as React.CSSProperties}>
          {idx.map((i) => {
            const t = rig.towers[i]
            const dev = report.devIn[i]
            const devColor = deviationColor(dev, rig.tolerance.stopIn)
            const estimated = ran && session.enteredIn[i] === null
            const lag = speed.lagPct[i]
            // Bar grows up from center when high, down when low; full height = stop tolerance.
            const fill = Math.min(1, Math.abs(dev) / rig.tolerance.stopIn) * 50
            return (
              <div
                key={t.id} role="button" tabIndex={0}
                className={`cell ${report.towerStatus[i]} ${selected === i ? 'selected' : ''} ${estimated ? 'estimated' : ''} ${switches[i] === 0 ? 'off' : ''}`}
                onClick={() => select(selected === i ? null : i)}
              >
                <span className="devbar"><i style={{ height: `${fill}%`, [dev >= 0 ? 'bottom' : 'top']: '50%', background: devColor }} /></span>
                <div className="cell-head">
                  <span className="winch-num">{t.label}</span>
                  <span className="cell-dev" style={{ color: devColor }}>{formatDeltaCompact(dev, 8)}</span>
                </div>
                {/* The height is the field: picked, it shows what is being typed with a caret. */}
                <span
                  className={`cell-height ${selected === i ? 'editing' : ''} ${estimated && !(selected === i && entryText) ? 'est' : ''}`}
                  title={selected === i ? 'Type on the pad below' : estimated ? 'Sim estimate (not measured since the last stop). Tap to enter a measurement.' : 'Measured. Tap to change.'}
                >
                  {selected === i && entryText ? entryText : formatCompact(heightsIn[i], 8)}
                </span>
                <span
                  className={`cell-load ${ratedPct[i] > 100 ? 'over' : ratedPct[i] > 85 ? 'warm' : ''}`}
                  title={`${(loadsLb[i] / 1000).toFixed(1)} kips on this tower, ${Math.round(ratedPct[i])}% of winch rating, ${signedPct(overPct[i])} vs its share with the roof level`}
                >
                  <b style={{ color: ratedPct[i] > 100 ? 'var(--stop)' : loadColor(overPct[i]) }}>{(loadsLb[i] / 1000).toFixed(1)}k</b>
                  <i>{Math.round(ratedPct[i])}%</i>
                </span>
                <span className="cell-speed" title="Roof speed at this winch in its switch direction, and how far it lags the fastest winch">
                  <b>{speed.fpm[i].toFixed(1)}</b> fpm
                  <i className={lag > LAG_FLAG_PCT ? 'lag' : ''}>{lag > 0.05 ? `−${lag.toFixed(1)}%` : '='}</i>
                </span>
                <SwitchControl i={i} value={switches[i]} size="large" />
              </div>
            )
          })}
        </div>
      ))}
      <div className="grid-edge">DOWNSTAGE &middot; AUDIENCE <span className="grid-total" title="Total load on all the winch lines">{totalKips.toFixed(0)} kips</span></div>
    </div>
  )
}
