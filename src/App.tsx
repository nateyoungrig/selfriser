import { rigs } from './rigs'
import { activeDenom, useActive, useStore } from './store'
import { Scene } from './components/Scene'
import { Legend, ViewBar } from './components/ViewBar'
import { Summary } from './components/Summary'
import { TowerGrid } from './components/TowerGrid'
import { Keypad } from './components/Keypad'
import { Paddle } from './components/Paddle'
import { Settings } from './components/Settings'
import { LevelPanel } from './components/LevelPanel'
import { Hotkeys } from './components/Hotkeys'
import { LinkPanel } from './components/LinkPanel'
import { sendStop, useHw, useMonitorMode } from './hw/link'
import { useRecorder } from './recorder'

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
  const { openSheet, masterReset, setRig } = useStore.getState()
  const lift = rig.lift
  const link = useHw((s) => s.status)
  const notice = useHw((s) => s.notice)
  const alarm = useHw((s) => s.alarm)
  const monitor = useMonitorMode()
  const recording = useRecorder((s) => s.current !== null)
  // Re-render everything when the display precision changes; the formatters read it from the store.
  useStore(activeDenom)

  return (
    <div className="app">
      <Hotkeys />
      <header>
        {/* One tab per roof system; each keeps its own lift, switches and settings. */}
        <div className="rigtabs seg" role="tablist" aria-label="Roof system">
          {rigs.map((r) => (
            <button key={r.id} role="tab" aria-selected={r.id === rig.id} className={r.id === rig.id ? 'on' : ''} title={r.name} onClick={() => setRig(r.id)}>{r.short}</button>
          ))}
        </div>
        <nav>
          {/* Never recording by accident: this shows whenever RECORD DATA is on. */}
          {recording && <button className="rec-chip" title="Recording this lift (Settings)" onClick={() => openSheet('settings')}><i />REC</button>}
          <button
            className="danger"
            onClick={() => confirm(`Master reset: roof back on the deck, all switches up, camera reset. Settings and learned ${lift} speeds are kept. (Ctrl+Z brings the lift back.)`) && masterReset()}
          >RESET</button>
          <button onClick={() => openSheet('level')}>BUMPS</button>
          {/* The model's link: a dot that goes green when a hub is connected, and a hard stop beside it. */}
          <button className={`link-btn ${link}`} title="Scale model link" onClick={() => openSheet('link')}><i />LINK</button>
          {/* Only when the app drives motors: in monitor mode it can't stop a real hoist, so it doesn't pretend to. */}
          {link === 'live' && !monitor && <button className="danger stop-all" title="Stop every tower now" onClick={sendStop}>■ STOP</button>}
          <button className="icon" title="Settings" aria-label="Settings" onClick={() => openSheet('settings')}><Gear /></button>
        </nav>
      </header>

      <section className="stage">
        <Scene />
        <ViewBar />
        {alarm && <div className="hw-alarm" role="alert">{alarm}</div>}
        {notice && !alarm && <button className="hw-notice" onClick={() => useHw.setState({ notice: null })}>{notice} ✕</button>}
        <Legend />
        <div className="keys-hint">Space GO &middot; ↑↓ master run, or bump/run the picked {lift} &middot; ←→ pick {lift} (Esc = master) &middot; T switch ▲/○/▼ &middot; Ctrl+Z / Y undo redo &middot; WASD fly, Q/E height &middot; drag pan, right-drag orbit</div>
      </section>

      <section className={`controls ${selected !== null ? 'entering' : ''}`}>
        <div className="controls-top">
          <Summary />
          <TowerGrid />
        </div>
        {/* The pad slides up under the cards, pinned above the paddle, while a winch is picked. */}
        {selected !== null && <Keypad />}
        <Paddle />
      </section>

      {sheet && (
        <div className="sheet">
          <div className="sheet-head">
            <h2>{sheet === 'level' ? 'Bump list' : sheet === 'link' ? 'Tower lasers link' : 'Settings'}</h2>
            <button onClick={() => openSheet(null)}>CLOSE ✕</button>
          </div>
          {sheet === 'level' ? <LevelPanel /> : sheet === 'link' ? <LinkPanel /> : <Settings />}
        </div>
      )}
    </div>
  )
}
