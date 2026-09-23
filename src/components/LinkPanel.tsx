import { useState } from 'react'
import { connectUsb, connectWifi, disconnect, hasWebSerial, send, sendStop, STALE_MS, towerNumber, useHw } from '../hw/link'
import { formatCompact, formatDeltaCompact } from '../lib/units'
import { useActive } from '../store'

const STATE_TEXT: Record<string, string> = { idle: 'ready', run: 'running', goto: 'moving to target', limit: 'AT LIMIT', stall: 'STALLED', nosensor: 'NO LASER' }

/** Connect to the scale model's hub and see what every tower controller is saying. */
export function LinkPanel() {
  const { rig } = useActive()
  const { status, via, error, hub, towers, log, interlock, wsUrl, notice } = useHw()
  const [url, setUrl] = useState(wsUrl)
  const live = status === 'live'
  const now = Date.now()

  return (
    <div className="panel link">
      <h3>Hub</h3>
      <p className="hint">
        One hub on USB (or Wi-Fi) talks to a controller on every tower. While linked, GO and the switches run the real
        motors, bumps and the bump list send each tower to a height, and the lasers fill in the heights. Firmware and
        wiring: <code>hardware/</code> in the repo.
      </p>
      {live ? (
        <div className="row">
          <span className="link-state on">LINKED over {via === 'usb' ? 'USB' : 'Wi-Fi'}{hub ? ` · hub ${hub.fw} · ch ${hub.ch}${hub.ip ? ` · ${hub.ip}` : ''}` : ' · waiting for the hub'}</span>
          <button onClick={() => disconnect()}>DISCONNECT</button>
        </div>
      ) : (
        <>
          <div className="row">
            <button className="primary" disabled={status === 'connecting' || !hasWebSerial()} onClick={() => connectUsb()}>CONNECT USB HUB</button>
            {!hasWebSerial() && <span className="hint">No Web Serial here: Chrome or Edge on a computer or Android has it.</span>}
          </div>
          <div className="row">
            <input className="text" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Wi-Fi hub address" />
            <button disabled={status === 'connecting'} onClick={() => connectWifi(url)}>CONNECT WI-FI HUB</button>
          </div>
          <p className="hint">Wi-Fi works from the dev server (<code>npm run dev</code>, http) on the same network; an https page can't open ws://.</p>
        </>
      )}
      {status === 'connecting' && <p className="hint">Connecting…</p>}
      {error && <p className="hint bad">{error}</p>}
      {notice && <p className="hint bad">{notice}</p>}

      {live && (
        <>
          <div className="row">
            <button className="danger" onClick={() => sendStop()}>■ STOP ALL</button>
            <button onClick={() => confirm('Frame sitting on the deck at every tower? Every laser takes its reading right now as 0.') && send({ t: 'zero', n: 0 })}>ZERO ALL (FRAME ON DECK)</button>
          </div>

          <h3>Towers</h3>
          <div className="scroll-x">
            <table className="tower-table">
              <thead><tr><th>Tower</th><th>Controller</th><th>Height</th><th>Laser</th><th>Motor</th><th>Top limit</th><th></th></tr></thead>
              <tbody>
                {rig.towers.map((t, i) => {
                  const r = towers[towerNumber(i)]
                  const fresh = r && now - r.at < STALE_MS
                  const bad = fresh && ['limit', 'stall', 'nosensor'].includes(r.s)
                  return (
                    <tr key={t.id} className={bad ? 'over' : ''}>
                      <td><span className="winch-num">{t.label}</span></td>
                      <td>{fresh ? STATE_TEXT[r.s] : <span className="dim">not heard from (set it to "tower {towerNumber(i)}")</span>}</td>
                      <td><b>{fresh && r.s !== 'nosensor' ? formatCompact(Math.max(0, r.h), 16) : '-'}</b></td>
                      <td className="dim">{fresh ? `${r.mm} mm${r.q ? ` · status ${r.q}` : ''}` : ''}</td>
                      <td>{fresh ? (r.d > 0 ? '▲' : r.d < 0 ? '▼' : '○') : ''}</td>
                      <td className="dim">{fresh ? formatCompact(r.max, 8) : ''}</td>
                      <td>{fresh && <button onClick={() => confirm(`Tower ${t.label}: take its laser reading right now as 0?`) && send({ t: 'zero', n: towerNumber(i) })}>ZERO</button>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="hint">Towers stop on their own if the app goes quiet for 0.4 s, at 0 and at max trim ({formatCompact(rig.maxTrimFt * 12, 8)}, sent from Settings), and if they drive for 1.5 s without the laser seeing them move (stall: let go and press again to retry).</p>
        </>
      )}

      <h3>Interlock</h3>
      <label className="field check">
        <input type="checkbox" checked={interlock} onChange={(e) => useHw.setState({ interlock: e.target.checked })} />
        <span>Stop a GO run when two neighbouring towers reach the stop tolerance ({formatDeltaCompact(rig.tolerance.stopIn, 8).replace('+', '')}) and the gap is still growing. Runs that close the gap keep going.</span>
      </label>

      {log.length > 0 && (
        <>
          <h3>Hub log</h3>
          <pre className="hub-log">{log.join('\n')}</pre>
        </>
      )}
    </div>
  )
}
