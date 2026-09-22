import { formatCompact, formatDeltaCompact } from '../lib/units'
import { useStore } from '../store'
import { useLive } from './useLive'

const STATUS_TEXT = { ok: 'LEVEL', warn: 'WATCH', stop: 'STOP' } as const

/** One fixed-height status row: nothing here appears or disappears, so nothing below it moves. */
export function Summary() {
  const { rig, report } = useLive()
  const canUndo = useStore((s) => (s.past[s.rigId]?.length ?? 0) > 0)
  const canRedo = useStore((s) => (s.future[s.rigId]?.length ?? 0) > 0)
  const { undo, redo } = useStore.getState()
  const label = (id: string) => rig.towers.find((t) => t.id === id)?.label ?? id
  const worst = report.worstPair

  return (
    <div className="summary">
      <div className={`chip ${report.status}`}>{STATUS_TEXT[report.status]}</div>
      <div className="stat"><label>AVG</label><b>{formatCompact(report.meanIn, 4)}</b></div>
      <div className="stat"><label>HI-LO</label><b>{formatDeltaCompact(report.spreadIn, 4).replace('+', '')}</b></div>
      <div className="stat"><label>WORST PAIR</label><b className={worst?.status}>{worst ? `${label(worst.a)}-${label(worst.b)} ${formatDeltaCompact(Math.abs(worst.diffIn), 4).replace('+', '')}` : '-'}</b></div>
      <button title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>↶</button>
      <button title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={redo}>↷</button>
    </div>
  )
}
