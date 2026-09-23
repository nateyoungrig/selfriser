import { formatDeltaCompact } from '../lib/units'
import { MAGNIFY_MAX, TIME_SCALE_MAX, TIME_SCALE_MIN, TIME_SCALE_STEP, useActive, useStore, type ViewName } from '../store'
import { LEGEND_GRADIENT } from './colors'

const VIEWS: [ViewName, string][] = [['iso', 'ISO'], ['front', 'FRONT'], ['side', 'SIDE'], ['plan', 'PLAN']]

function Slider({ label, value, min, max, step = 1, title, onChange }: { label: string; value: number; min: number; max: number; step?: number; title: string; onChange(v: number): void }) {
  return (
    <label className="slider" title={title}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} onPointerDown={(e) => e.stopPropagation()} />
    </label>
  )
}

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
      {/* Drawing aid only: heights and spacing are true, the out-of-level is drawn k times bigger than life. */}
      <Slider
        label={ui.exaggeration === 1 ? 'MAGNIFY OFF' : `MAGNIFY ×${ui.exaggeration}`}
        value={ui.exaggeration} min={1} max={MAGNIFY_MAX}
        title="Magnifies the out-of-level in the 3D view so inches show on a 260' roof. Heights, tags and colors stay true."
        onChange={(v) => setUi({ exaggeration: v })}
      />
      <Slider
        label={`SIM SPEED ${ui.timeScale}×`}
        value={ui.timeScale} min={TIME_SCALE_MIN} max={TIME_SCALE_MAX} step={TIME_SCALE_STEP}
        title="How fast the sim clock runs while you hold GO or a winch switch"
        onChange={(v) => setUi({ timeScale: v })}
      />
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
