import { useEffect } from 'react'
import { formatCompact, parseLength } from '../lib/units'
import { liftTag, useStore } from '../store'
import { useLive } from './useLive'

// Tape-measure fractions to the eighth; the parser reads a glyph glued to a number ("3½").
const FRACTIONS = ['⅛', '¼', '⅜', '½', '⅝', '¾', '⅞']
// Digits with feet / inches marks; a physical keyboard can still type space and / for "3 1/2".
const KEYS = ['7', '8', '9', '⌫', '4', '5', '6', "'", '1', '2', '3', '"', '0', '.']
const KEY_LABEL: Record<string, string> = { "'": "' ft", '"': '" in' }

/**
 * The tape-measure pad: slides up under the cards when a winch is picked. The picked card's
 * height is the field; this is just the keys and the parsed readout.
 */
export function Keypad() {
  const { rig, session, heightsIn } = useLive()
  const selected = useStore((s) => s.selected)
  const text = useStore((s) => s.entryText)
  const { select, setEntry, setAll, setEntryText } = useStore.getState()

  const i = selected
  const maxIn = rig.towerHeightFt * 12
  const type = (next: string) => {
    if (i === null) return
    setEntryText(next)
    const inches = parseLength(next, rig.towerHeightFt)
    if (inches !== null && inches <= maxIn) setEntry(i, inches)
  }
  const press = (key: string) => type(key === '⌫' ? text.slice(0, -1) : text + key)
  const next = (step: number) => i !== null && select((i + step + rig.towers.length) % rig.towers.length)

  useEffect(() => {
    if (i === null) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return
      if (/^[0-9.'"/ ]$/.test(e.key) || FRACTIONS.includes(e.key)) press(e.key)
      else if (e.key === 'Backspace') press('⌫')
      else if (e.key === 'Enter' || e.key === 'Tab') next(e.shiftKey ? -1 : 1)
      else if (e.key === 'Escape') select(null)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (i === null) return null
  const parsed = text ? parseLength(text, rig.towerHeightFt) : null
  const bad = text !== '' && (parsed === null || parsed > maxIn)
  const measured = session.enteredIn[i] !== null
  const n = rig.towers.length

  return (
    <div className="pad">
      <div className="pad-head">
        <span className="winch-num">{liftTag(rig)}{rig.towers[i].label}</span>
        <small>{text ? '' : measured ? 'measured · type to change' : session.runSeconds > 0 ? 'sim estimate · type what the tape says' : "e.g. 23'4½"}</small>
        <b className={bad ? 'bad' : ''}>{bad ? 'not a length' : text ? `= ${formatCompact(parsed!, 8)}` : formatCompact(heightsIn[i], 8)}</b>
      </div>
      <div className="fractions">
        {FRACTIONS.map((f) => <button key={f} onClick={() => press(f)}>{f}</button>)}
      </div>
      <div className="keys">
        {KEYS.map((k) => <button key={k} className={KEY_LABEL[k] ? 'unit' : k === '⌫' ? 'unit' : ''} onClick={() => press(k)}>{KEY_LABEL[k] ?? k}</button>)}
        <button className="primary" onClick={() => next(1)}>NEXT ▶</button>
      </div>
      <div className="pad-foot">
        <button onClick={() => { setEntry(i, null); setEntryText('') }} disabled={!measured}>CLEAR</button>
        <button disabled={bad} title={`Every ${rig.lift} gets this height`} onClick={() => { setAll(heightsIn[i]); setEntryText('') }}>SET ALL {n}</button>
        <button onClick={() => select(null)}>DONE</button>
      </div>
    </div>
  )
}
