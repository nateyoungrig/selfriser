import { formatDeltaCompact } from '../lib/units'
import { STRETCH_STEPS, useActive, useStore, type ViewName } from '../store'
import { LEGEND_GRADIENT } from './colors'

const VIEWS: [ViewName, string][] = [['iso', 'ISO'], ['front', 'FRONT'], ['side', 'SIDE'], ['plan', 'PLAN']]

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
        {/* Drawing aid only: heights and spacing are true, the out-of-level is drawn k times bigger than life. */}
        <button
          title="Vertical stretch: the out-of-level is drawn this many times bigger than life so inches show on a 260' roof. Heights, tags and colors are true."
          onClick={() => setUi({ exaggeration: STRETCH_STEPS[(STRETCH_STEPS.indexOf(ui.exaggeration) + 1) % STRETCH_STEPS.length] })}
        >
          {ui.exaggeration === 1 ? 'TRUE SCALE' : `STRETCH ×${ui.exaggeration}`}
        </button>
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
