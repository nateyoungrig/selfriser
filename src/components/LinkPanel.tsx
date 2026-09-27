import { useState } from 'react'
import { connectUsb, connectWifi, disconnect, hasWebSerial, send, sendStop, STALE_MS, towerNumber, useHw, useMonitorMode } from '../hw/link'
import { formatCompact, formatDeltaCompact } from '../lib/units'
import { useActive } from '../store'

const STATE_TEXT: Record<string, string> = { idle: 'ready', run: 'running', goto: 'moving to target', limit: 'AT LIMIT', stall: 'STALLED', nosensor: 'NO LASER' }

/** Connect to the scale model's hub and see what every tower controller is saying. */
export function LinkPanel() {
  const { rig } = useActive()
  const { status, via, error, hub, towers, log, interlock, monitor: monitorSwitch, wsUrl, notice } = useHw()
  const monitor = useMonitorMode()
  const monTowers = Object.values(towers).some((r) => r.mon && Date.now() - r.at < STALE_MS)
  const [url, setUrl] = useState(wsUrl)
  const live = status === 'live'
  const now = Date.now()

  return (
    <div className="panel link">
      <h3>Hub</h3>
      <p className="hint">
        One hub on USB (or Wi-Fi) talks to a controller on every tower, and the lasers fill in the heights. On the
        scale model, GO, the switches, bumps and the bump list can also run its motors. Firmware and wiring:{' '}
        <code>hardware/</code> in the repo.
      </p>

      <h3>Mode</h3>
      {rig.hardwareControl ? (
        <>
          <div className="seg">
            <button className={!monitorSwitch ? 'on' : ''} onClick={() => useHw.setState({ monitor: false })}>DRIVE THE MODEL</button>
            <button className={monitorSwitch ? 'on' : ''} onClick={() => { sendStop(); useHw.setState({ monitor: true }) }}>MONITOR ONLY</button>
          </div>
          {monTowers && <p className="hint bad">A tower reports a monitor-only build (no motor outputs), so the whole link is monitor only.</p>}
        </>
      ) : (
        <p className="hint"><b>MONITOR ONLY.</b> {rig.short} is a real roof: its {rig.lift === 'motor' ? 'motors' : 'winches'} run from their own rated controls, never from this app. Linked, the app reads each tower's laser, shows the level live and sounds the alarm at the stop tolerance.</p>
      )}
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
            {!monitor && <button className="danger" onClick={() => sendStop()}>■ STOP ALL</button>}
            <button onClick={() => confirm('Roof sitting on the deck at every tower? Every laser takes its reading right now as 0.') && send({ t: 'zero', n: 0 })}>ZERO ALL (ROOF ON DECK)</button>
          </div>

          <h3>Towers</h3>
          <div className="scroll-x">
            <table className="tower-table">
              <thead><tr><th>Tower</th><th>Controller</th><th title="Share of the tower's reports reaching the hub over the last 5 s">Signal</th><th>Height</th><th>Laser</th>{!monitor && <><th>Motor</th><th>Top limit</th></>}<th></th></tr></thead>
              <tbody>
                {rig.towers.map((t, i) => {
                  const r = towers[towerNumber(i)]
                  const fresh = r && now - r.at < STALE_MS
                  const bad = fresh && ['limit', 'stall', 'nosensor'].includes(r.s)
                  return (
                    <tr key={t.id} className={bad ? 'over' : ''}>
                      <td><span className="winch-num">{t.label}</span></td>
                      <td>
                        {fresh ? `${STATE_TEXT[r.s]}${r.mon ? ' · monitor' : ''}` : <span className="dim">not heard from (set it to "tower {towerNumber(i)}")</span>}
                        {fresh && r.via > 0 && <span className="via" title="The hub can't hear this tower directly; a neighbour is repeating its reports"> · via tower {r.via}</span>}
                      </td>
                      <td>{r ? <b className={`sig ${(r.sig ?? 0) >= 80 ? 'good' : (r.sig ?? 0) >= 40 ? 'fair' : 'poor'}`}>{r.sig ?? 0}%</b> : <span className="dim">-</span>}</td>
                      <td><b>{fresh && r.s !== 'nosensor' ? formatCompact(Math.max(0, r.h), 16) : '-'}</b></td>
                      <td className="dim">{fresh ? `${r.mm} mm${r.q ? ` · status ${r.q}` : ''}` : ''}</td>
                      {!monitor && <>
                        <td>{fresh ? (r.d > 0 ? '▲' : r.d < 0 ? '▼' : '○') : ''}</td>
                        <td className="dim">{fresh ? formatCompact(r.max, 8) : ''}</td>
                      </>}
                      <td>{fresh && <button onClick={() => confirm(`Tower ${t.label}: take its laser reading right now as 0?`) && send({ t: 'zero', n: towerNumber(i) })}>ZERO</button>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {!monitor && <p className="hint">Towers stop on their own if the app goes quiet for 0.4 s, at 0 and at max trim ({formatCompact(rig.maxTrimFt * 12, 8)}, sent from Settings), and if they drive for 1.5 s without the laser seeing them move (stall: let go and press again to retry).</p>}
        </>
      )}

      <h3>{monitor ? 'Alarm' : 'Interlock'}</h3>
      <label className="field check">
        <input type="checkbox" checked={interlock} onChange={(e) => useHw.setState({ interlock: e.target.checked })} />
        {monitor
          ? <span>Beep, buzz and flash STOP when two neighbouring towers with live lasers are {formatDeltaCompact(rig.tolerance.stopIn, 8).replace('+', '')} (the stop tolerance) apart. Keep the phone's volume up; it repeats every 3 s until they're back inside.</span>
          : <span>Stop a GO run when two neighbouring towers reach the stop tolerance ({formatDeltaCompact(rig.tolerance.stopIn, 8).replace('+', '')}) and the gap is still growing. Runs that close the gap keep going.</span>}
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
