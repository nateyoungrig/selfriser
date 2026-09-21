import { formatDeltaCompact } from '../lib/units'
import { useActive, useStore, type ViewName } from '../store'
import { LEGEND_GRADIENT } from './colors'

const VIEWS: [ViewName, string][] = [['iso', 'ISO'], ['front', 'FRONT'], ['side', 'SIDE'], ['plan', 'PLAN']]
const EXAGGERATION = [1, 5, 10, 20, 50]

export function ViewBar() {
  const ui = useStore((s) => s.ui)
  const setUi = useStore((s) => s.setUi)
  return (
    <div className="viewbar">
      <div className="seg">
        {VIEWS.map(([v, label]) => (
          <button key={v} className={ui.view === v ? 'on' : ''} onClick={() => setUi({ view: v, viewNonce: ui.viewNonce + 1 })}>{label}</button>
        ))}
      </div>
      <div className="seg">
        <button
          title="Stretch the out-of-level so inches read on a big roof"
          onClick={() => setUi({ exaggeration: EXAGGERATION[(EXAGGERATION.indexOf(ui.exaggeration) + 1) % EXAGGERATION.length] })}
        >
          TWEAK ×{ui.exaggeration}
        </button>
        <button className={ui.showSurface ? 'on' : ''} onClick={() => setUi({ showSurface: !ui.showSurface })}>PLOT</button>
      </div>
    </div>
  )
}

export function Legend() {
  const { rig } = useActive()
  const { warnIn, stopIn } = rig.tolerance
  const ticks = [stopIn, warnIn, 0, -warnIn, -stopIn]
  return (
    <div className="legend">
      <div className="legend-bar" style={{ background: LEGEND_GRADIENT }} />
      <div className="legend-ticks">
        {ticks.map((v) => <span key={v}>{v === 0 ? 'AVG' : formatDeltaCompact(v)}</span>)}
      </div>
    </div>
  )
}
