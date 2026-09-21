import { useActive, useStore, type SheetName } from './store'
import { Scene } from './components/Scene'
import { Legend, ViewBar } from './components/ViewBar'
import { Summary } from './components/Summary'
import { TowerGrid } from './components/TowerGrid'
import { Keypad } from './components/Keypad'
import { Paddle } from './components/Paddle'
import { LogPanel } from './components/LogPanel'
import { LevelPanel } from './components/LevelPanel'
import { WinchPanel } from './components/WinchPanel'
import { Settings } from './components/Settings'

const SHEETS: [Exclude<SheetName, null>, string][] = [['level', 'BUMPS'], ['log', 'LOG'], ['winches', 'WINCHES'], ['settings', 'SETUP']]
const TITLES: Record<Exclude<SheetName, null>, string> = { level: 'Level it out', log: 'Lift log', winches: 'Winch model', settings: 'Setup' }

export default function App() {
  const { rig, session } = useActive()
  const sheet = useStore((s) => s.sheet)
  const selected = useStore((s) => s.selected)
  const openSheet = useStore((s) => s.openSheet)

  return (
    <div className="app">
      <header>
        <h1>{rig.name}</h1>
        <nav>
          {SHEETS.map(([id, label]) => (
            <button key={id} onClick={() => openSheet(id)}>{label}{id === 'log' && session.log.length ? ` ${session.log.length}` : ''}</button>
          ))}
        </nav>
      </header>

      <section className="stage">
        <Scene />
        <ViewBar />
        <Legend />
      </section>

      <section className="controls">
        <Summary />
        <TowerGrid />
        {selected !== null ? <Keypad /> : <Paddle />}
      </section>

      {sheet && (
        <div className="sheet">
          <div className="sheet-head">
            <h2>{TITLES[sheet]}</h2>
            <button onClick={() => openSheet(null)}>CLOSE ✕</button>
          </div>
          {sheet === 'log' && <LogPanel />}
          {sheet === 'level' && <LevelPanel />}
          {sheet === 'winches' && <WinchPanel />}
          {sheet === 'settings' && <Settings />}
        </div>
      )}
    </div>
  )
}
