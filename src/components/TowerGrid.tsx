import { useMemo } from 'react'
import { analyzeLevel } from '../lib/level'
import { formatCompact, formatDeltaCompact } from '../lib/units'
import { displayHeights, useActive, useStore } from '../store'
import { deviationColor } from './colors'

/** Rank positions so the cells sit like the plan view: upstage on top, stage right on the left. */
function ranks(values: number[], tolFt = 1): number[] {
  const unique: number[] = []
  for (const v of [...values].sort((a, b) => a - b)) if (!unique.length || v - unique[unique.length - 1] > tolFt) unique.push(v)
  return values.map((v) => unique.findIndex((u) => Math.abs(u - v) <= tolFt))
}

export function TowerGrid() {
  const { rig, session } = useActive()
  const selected = useStore((s) => s.selected)
  const select = useStore((s) => s.select)
  const heightsIn = useMemo(() => displayHeights(session), [session])
  const report = useMemo(() => analyzeLevel(rig, heightsIn), [rig, heightsIn])
  const cols = useMemo(() => ranks(rig.towers.map((t) => t.x)), [rig])
  const rows = useMemo(() => ranks(rig.towers.map((t) => t.y)), [rig])
  const ran = session.runSeconds > 0

  return (
    <div className="grid-wrap">
      <div className="grid-edge">UPSTAGE</div>
      <div className="tower-grid" style={{ gridTemplateColumns: `repeat(${Math.max(...cols) + 1}, 1fr)` }}>
        {rig.towers.map((t, i) => {
          const dev = report.devIn[i]
          const measured = session.enteredIn[i] !== null
          // Bar grows up from center when high, down when low; full height = stop tolerance.
          const fill = Math.min(1, Math.abs(dev) / rig.tolerance.stopIn) * 50
          return (
            <button
              key={t.id}
              className={`cell ${report.towerStatus[i]} ${selected === i ? 'selected' : ''} ${ran && !measured ? 'estimated' : ''}`}
              style={{ gridColumn: cols[i] + 1, gridRow: rows[i] + 1 }}
              onClick={() => select(selected === i ? null : i)}
            >
              <span className="devbar"><i style={{ height: `${fill}%`, [dev >= 0 ? 'bottom' : 'top']: '50%', background: deviationColor(dev, rig.tolerance.stopIn) }} /></span>
              <span className="cell-label">{t.label}{ran && !measured ? ' ~' : ''}</span>
              <span className="cell-height">{formatCompact(heightsIn[i], 8)}</span>
              <span className="cell-dev" style={{ color: deviationColor(dev, rig.tolerance.stopIn) }}>{formatDeltaCompact(dev, 8)}</span>
            </button>
          )
        })}
      </div>
      <div className="grid-edge">DOWNSTAGE &middot; AUDIENCE</div>
    </div>
  )
}
