import { useMemo } from 'react'
import { formatCompact, formatDeltaCompact } from '../lib/units'
import { useStore } from '../store'
import { deviationColor, loadColor, signedPct } from './colors'
import { useLive } from './useLive'

/** Rank positions so the cells sit like the plan view: upstage on top, stage right on the left. */
function ranks(values: number[], tolFt = 1): number[] {
  const unique: number[] = []
  for (const v of [...values].sort((a, b) => a - b)) if (!unique.length || v - unique[unique.length - 1] > tolFt) unique.push(v)
  return values.map((v) => unique.findIndex((u) => Math.abs(u - v) <= tolFt))
}

export function TowerGrid() {
  const { rig, session, winchOn, heightsIn, report, overPct, ratedPct } = useLive()
  const selected = useStore((s) => s.selected)
  const { select, toggleWinch } = useStore.getState()
  const cols = useMemo(() => ranks(rig.towers.map((t) => t.x)), [rig])
  const rows = useMemo(() => ranks(rig.towers.map((t) => t.y)), [rig])
  const ran = session.runSeconds > 0

  return (
    <div className="grid-wrap">
      <div className="grid-edge">UPSTAGE</div>
      <div className="tower-grid" style={{ gridTemplateColumns: `repeat(${Math.max(...cols) + 1}, minmax(0, 1fr))` }}>
        {rig.towers.map((t, i) => {
          const dev = report.devIn[i]
          const estimated = ran && session.enteredIn[i] === null
          // Bar grows up from center when high, down when low; full height = stop tolerance.
          const fill = Math.min(1, Math.abs(dev) / rig.tolerance.stopIn) * 50
          return (
            <div
              key={t.id} role="button" tabIndex={0}
              className={`cell ${report.towerStatus[i]} ${selected === i ? 'selected' : ''} ${estimated ? 'estimated' : ''} ${winchOn[i] ? '' : 'off'}`}
              style={{ gridColumn: cols[i] + 1, gridRow: rows[i] + 1 }}
              onClick={() => select(selected === i ? null : i)}
            >
              <span className="devbar"><i style={{ height: `${fill}%`, [dev >= 0 ? 'bottom' : 'top']: '50%', background: deviationColor(dev, rig.tolerance.stopIn) }} /></span>
              <span className="cell-label">{t.label}</span>
              <span className="cell-height">{formatCompact(heightsIn[i], 8)}</span>
              <span className="cell-dev" style={{ color: deviationColor(dev, rig.tolerance.stopIn) }}>{formatDeltaCompact(dev, 8)}</span>
              <span className="cell-load" title={`${Math.round(ratedPct[i])}% of winch rating, ${signedPct(overPct[i])} vs its level share`} style={{ color: ratedPct[i] > 100 ? 'var(--stop)' : loadColor(overPct[i]) }}>
                LD {signedPct(overPct[i])}
              </span>
              <button
                className={`winch-toggle ${winchOn[i] ? 'on' : ''}`} title={winchOn[i] ? 'Winch on - tap to switch off' : 'Winch off - tap to switch on'}
                onClick={(e) => { e.stopPropagation(); toggleWinch(i) }}
              >{winchOn[i] ? 'ON' : 'OFF'}</button>
            </div>
          )
        })}
      </div>
      <div className="grid-edge">DOWNSTAGE &middot; AUDIENCE</div>
    </div>
  )
}
