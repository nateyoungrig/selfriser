import { useEffect, useRef } from 'react'
import { useActive, useStore, type SheetName } from './store'
import { Scene } from './components/Scene'
import { Legend, ViewBar } from './components/ViewBar'
import { Summary } from './components/Summary'
import { TowerGrid } from './components/TowerGrid'
import { Keypad } from './components/Keypad'
import { Paddle } from './components/Paddle'
import { WinchTable } from './components/WinchTable'
import { LogPanel } from './components/LogPanel'
import { LevelPanel } from './components/LevelPanel'
import { Settings } from './components/Settings'
import { Hotkeys } from './components/Hotkeys'

const SHEETS: [Exclude<SheetName, null>, string][] = [['level', 'LEVELING'], ['log', 'LOG'], ['settings', 'SETUP']]
const TITLES: Record<Exclude<SheetName, null>, string> = { level: 'Leveling plan', log: 'Lift log', settings: 'Setup' }

export default function App() {
  const { rig, session } = useActive()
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
            onClick={() => confirm('Master reset: roof back on the deck, log cleared, learned winch speeds forgotten, all winches on, camera reset. Setup values are kept. (Ctrl+Z brings the lift back.)') && masterReset()}
          >RESET</button>
          {SHEETS.map(([id, label]) => (
            <button key={id} onClick={() => openSheet(id)}>{label}{id === 'log' && session.log.length ? ` ${session.log.length}` : ''}</button>
          ))}
        </nav>
      </header>

      <section className="stage">
        <Scene />
        <ViewBar />
        <Legend />
        <div className="keys-hint">↑↓ run &middot; ←→ pick winch (Esc = master) &middot; T winch on/off &middot; Ctrl+Z / Y undo redo &middot; WASD fly, Q/E height &middot; drag pan, right-drag orbit</div>
      </section>

      <section className={`controls ${selected !== null ? 'entering' : ''}`}>
        <div className="controls-top" ref={top}>
          <Summary />
          <TowerGrid />
          {selected !== null && <Keypad />}
          <WinchTable />
        </div>
        <Paddle />
      </section>

      {sheet && (
        <div className="sheet">
          <div className="sheet-head">
            <h2>{TITLES[sheet]}</h2>
            <button onClick={() => openSheet(null)}>CLOSE ✕</button>
          </div>
          {sheet === 'log' && <LogPanel />}
          {sheet === 'level' && <LevelPanel />}
          {sheet === 'settings' && <Settings />}
        </div>
      )}
    </div>
  )
}
