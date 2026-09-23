import { useEffect, useMemo } from 'react'
import { formatCompact, formatDeltaCompact, formatLoad, formatTotalLoad } from '../lib/units'
import { STALE_MS, towerNumber, useHw } from '../hw/link'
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

/**
 * One card per winch, laid out in plan. Each card carries what the crew asks about a winch
 * during a lift: where it is, how far off average and what it is carrying, plus its selector
 * switch.
 */
export function TowerGrid() {
  const { rig, session, switches, heightsIn, report, loadsLb, overPct, ratedPct } = useLive()
  const selected = useStore((s) => s.selected)
  const entryText = useStore((s) => s.entryText)
  const select = useStore((s) => s.select)
  const linked = useHw((s) => s.status === 'live')
  const reports = useHw((s) => s.towers)
  // The picked card scrolls into view above the pad.
  useEffect(() => {
    if (selected !== null) document.querySelector('.cell.selected')?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  const cols = useMemo(() => ranks(rig.towers.map((t) => t.x)), [rig])
  const rows = useMemo(() => ranks(rig.towers.map((t) => t.y)), [rig])
  const nCols = Math.max(...cols) + 1
  const ran = session.runSeconds > 0

  const totalLb = loadsLb.reduce((s, v) => s + v, 0)

  // Row names for the narrow (rotated) layout: upstage on the left, downstage on the right.
  const nRows = Math.max(...rows) + 1
  const rowName = (r: number) => (r === 0 ? 'UPSTAGE' : r === nRows - 1 ? 'DOWNSTAGE' : 'MID')

  return (
    <div className="grid-wrap">
      {/* Wide: plan view, upstage on top. Narrow: the plan turned on its side, stage right at the top. */}
      <div className="grid-edge edge-wide">UPSTAGE</div>
      <div className="grid-cols-head edge-narrow" style={{ '--rows': nRows } as React.CSSProperties}>
        {Array.from({ length: nRows }, (_, r) => <span key={r}>{rowName(r)}</span>)}
      </div>
      <div className="tower-grid" style={{ '--cols': nCols, '--rows': nRows } as React.CSSProperties}>
        {rig.towers.map((t, i) => {
          const dev = report.devIn[i]
          const devColor = deviationColor(dev, rig.tolerance.stopIn)
          const estimated = ran && session.enteredIn[i] === null
          // Bar grows up from center when high, down when low; full height = stop tolerance.
          const fill = Math.min(1, Math.abs(dev) / rig.tolerance.stopIn) * 50
          // Linked to the model: what this tower's controller says, as a badge after the height.
          const r = reports[towerNumber(i)]
          const hw = !linked ? undefined : !r || Date.now() - r.at > STALE_MS ? 'NO LINK' : ({ limit: 'LIMIT', stall: 'STALL', nosensor: 'NO LASER' } as Record<string, string>)[r.s] ?? 'LASER'
          return (
            <div
              key={t.id} role="button" tabIndex={0}
              className={`cell ${report.towerStatus[i]} ${selected === i ? 'selected' : ''} ${estimated ? 'estimated' : ''} ${switches[i] === 0 ? 'off' : ''}`}
              style={{ '--col': cols[i] + 1, '--row': rows[i] + 1 } as React.CSSProperties}
              onClick={() => select(selected === i ? null : i)}
            >
              <span className="devbar"><i style={{ height: `${fill}%`, [dev >= 0 ? 'bottom' : 'top']: '50%', background: devColor }} /></span>
              <div className="cell-head">
                <span className="num-wrap">
                  <span className="winch-num">{t.label}</span>
                  {(t.motors ?? 1) > 1 && <span className="cell-motors" title={`${t.motors} ${rig.lift}s on this tower, run together`}>×{t.motors}</span>}
                </span>
                <span className="cell-dev" style={{ color: devColor }}>{formatDeltaCompact(dev)}</span>
              </div>
              {/* The height is the field: picked, it shows what is being typed with a caret. */}
              <span
                className={`cell-height ${selected === i ? 'editing' : ''} ${estimated && !(selected === i && entryText) ? 'est' : ''} ${hw ? (hw === 'LASER' ? 'hw' : 'hw bad') : ''}`}
                data-hw={hw === 'LASER' ? '' : hw}
                title={hw ? (hw === 'LASER' ? 'Laser reading, live' : `Tower controller: ${hw}`) : selected === i ? 'Type on the pad below' : estimated ? 'Sim estimate (not measured since the last stop). Tap to enter a measurement.' : 'Measured. Tap to change.'}
              >
                {selected === i && entryText ? entryText : formatCompact(heightsIn[i])}
              </span>
              <span
                className={`cell-load ${ratedPct[i] > 100 ? 'over' : ratedPct[i] > 85 ? 'warm' : ''}`}
                title={`${formatLoad(loadsLb[i])} on this tower, ${Math.round(ratedPct[i])}% of the tower's ${rig.lift} rating${(t.motors ?? 1) > 1 ? ` (${t.motors} ${rig.lift}s)` : ''}${(t.partsOfLine ?? rig.winch.partsOfLine) > 1 ? ` (${t.partsOfLine ?? rig.winch.partsOfLine} parts)` : ''}, ${signedPct(overPct[i])} vs its share with the roof level`}
              >
                <b style={{ color: ratedPct[i] > 100 ? 'var(--stop)' : loadColor(overPct[i]) }}>{formatLoad(loadsLb[i])}</b>
                <i>{Math.round(ratedPct[i])}%</i>
              </span>
              <SwitchControl i={i} value={switches[i]} size="large" />
            </div>
          )
        })}
      </div>
      <div className="grid-edge"><span className="edge-wide">DOWNSTAGE &middot; AUDIENCE</span><span className="edge-narrow">STAGE RIGHT at top &middot; STAGE LEFT at bottom</span> <span className="grid-total" title={`Total load on all the ${rig.lift} lines`}>{formatTotalLoad(totalLb)}</span></div>
    </div>
  )
}
