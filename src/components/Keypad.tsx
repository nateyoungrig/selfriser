import { useEffect, useState } from 'react'
import { formatLength, parseLength } from '../lib/units'
import { displayHeights, useActive, useStore } from '../store'

const KEYS = ['7', '8', '9', '⌫', '4', '5', '6', "'", '1', '2', '3', '␣', '0', '.', '/', '"']
const NUDGES: [string, number][] = [['-1"', -1], ['-¼"', -0.25], ['+¼"', 0.25], ['+1"', 1]]

/** Glove-sized tape-measure keypad. Every valid keystroke updates the render immediately. */
export function Keypad() {
  const { rig, session } = useActive()
  const selected = useStore((s) => s.selected)
  const select = useStore((s) => s.select)
  const setEntry = useStore((s) => s.setEntry)
  const setAll = useStore((s) => s.setAll)
  const [text, setText] = useState('')

  useEffect(() => setText(''), [selected])

  const i = selected
  const maxIn = rig.towerHeightFt * 12
  const type = (next: string) => {
    if (i === null) return
    setText(next)
    const inches = parseLength(next, rig.towerHeightFt)
    if (inches !== null && inches <= maxIn) setEntry(i, inches)
  }
  const press = (key: string) => {
    if (key === '⌫') type(text.slice(0, -1))
    else if (key === '␣') type(text + ' ')
    else type(text + key)
  }
  const next = (step: number) => i !== null && select((i + step + rig.towers.length) % rig.towers.length)

  useEffect(() => {
    if (i === null) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (/^[0-9.'"/ ]$/.test(e.key)) press(e.key === ' ' ? '␣' : e.key)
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
  const current = displayHeights(session)[i]
  const parsed = text ? parseLength(text, rig.towerHeightFt) : null
  const bad = text !== '' && (parsed === null || parsed > maxIn)
  const measured = session.enteredIn[i] !== null

  return (
    <div className="keypad">
      <div className="keypad-head">
        <button onClick={() => next(-1)}>◀</button>
        <div className="keypad-readout">
          <b>{rig.towers[i].label}</b>
          <span className={`typed ${bad ? 'bad' : ''}`}>{text || <em>{formatLength(current)}</em>}</span>
          <small>
            {bad ? 'not a length' : text ? `= ${formatLength(parsed!)}` : measured ? 'measured' : session.runSeconds > 0 ? 'sim estimate - type the real number' : "type e.g. 23'4 1/2"}
          </small>
        </div>
        <button onClick={() => next(1)}>▶</button>
      </div>
      <div className="keypad-body">
        <div className="keys">
          {KEYS.map((k) => <button key={k} onClick={() => press(k)}>{k === "'" ? "' ft" : k === '"' ? '" in' : k}</button>)}
        </div>
        <div className="keys side">
          {NUDGES.map(([label, d]) => (
            <button key={label} onClick={() => { setEntry(i, Math.min(maxIn, Math.max(0, current + d))); setText('') }}>{label}</button>
          ))}
        </div>
      </div>
      <div className="keypad-foot">
        <button onClick={() => { setEntry(i, null); setText('') }} disabled={!measured}>CLEAR</button>
        <button onClick={() => { setAll(current); setText('') }}>SET ALL TO THIS</button>
        <button onClick={() => select(null)}>DONE</button>
        <button className="primary" onClick={() => next(1)}>NEXT ▶</button>
      </div>
    </div>
  )
}
