import { useEffect, useRef } from 'react'
import { useActive, useStore } from './store'
import { Scene } from './components/Scene'
import { Legend, ViewBar } from './components/ViewBar'
import { Summary } from './components/Summary'
import { TowerGrid } from './components/TowerGrid'
import { Keypad } from './components/Keypad'
import { Paddle } from './components/Paddle'
import { Settings } from './components/Settings'
import { Hotkeys } from './components/Hotkeys'

const Gear = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
)

export default function App() {
  const { rig } = useActive()
  const sheet = useStore((s) => s.sheet)
  const selected = useStore((s) => s.selected)
  const { openSheet, masterReset } = useStore.getState()
  const top = useRef<HTMLDivElement>(null)
  // Opening the keypad should never leave the towers scrolled out of sight.
  useEffect(() => { if (selected !== null) top.current?.scrollTo({ top: 0 }) }, [selected])

  return (
    <div className="app">
      <Hotkeys />
      <header>
        <h1>{rig.name}</h1>
        <nav>
          <button
            className="danger"
            onClick={() => confirm('Master reset: roof back on the deck, learned winch speeds forgotten, all switches up, camera reset. Settings are kept. (Ctrl+Z brings the lift back.)') && masterReset()}
          >RESET</button>
          <button className="icon" title="Settings" aria-label="Settings" onClick={() => openSheet('settings')}><Gear /></button>
        </nav>
      </header>

      <section className="stage">
        <Scene />
        <ViewBar />
        <Legend />
        <div className="keys-hint">Space GO &middot; ↑↓ master run, or bump/run the picked winch &middot; ←→ pick winch (Esc = master) &middot; T switch ▲/○/▼ &middot; Ctrl+Z / Y undo redo &middot; WASD fly, Q/E height &middot; drag pan, right-drag orbit</div>
      </section>

      <section className={`controls ${selected !== null ? 'entering' : ''}`}>
        <div className="controls-top" ref={top}>
          <Summary />
          {/* While entering, the keypad sits above the cards so it is on screen the moment a winch is tapped. */}
          {selected !== null && <Keypad />}
          <TowerGrid />
        </div>
        <Paddle />
      </section>

      {sheet === 'settings' && (
        <div className="sheet">
          <div className="sheet-head">
            <h2>Settings</h2>
            <button onClick={() => openSheet(null)}>CLOSE ✕</button>
          </div>
          <Settings />
        </div>
      )}
    </div>
  )
}
