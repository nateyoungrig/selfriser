import { getRig, rigs } from '../rigs'
import type { PowerSpec, WinchSpec } from '../rigs/types'
import { towerLoads } from '../lib/loads'
import { activeDenom, useActive, useStore } from '../store'
import { NumberField } from './NumberField'
import { RecordPanel } from './RecordPanel'

type NumericWinchKey = Exclude<keyof WinchSpec, 'kind'>
const WINCH_FIELDS: [NumericWinchKey, string, string][] = [
  ['lineFpmNoLoad', 'Line / chain speed, no load', 'fpm'],
  ['partsOfLine', 'Parts of line (default per tower)', ''],
  ['ratedLinePullLb', 'Rated line pull', 'lb'],
  ['ratedSlip', 'Motor slip at rated load', '0-1'],
  ['mechEfficiency', 'Gear + sheave efficiency', '0-1'],
  ['ratedVolts', 'Motor rated volts', 'V'],
  ['fullLoadAmps', 'Motor full-load amps', 'A'],
  ['drumDiaIn', 'Drum diameter', 'in'],
  ['drumWidthIn', 'Drum width', 'in'],
  ['ropeDiaIn', 'Rope diameter', 'in'],
]
const DRUM_FIELDS: NumericWinchKey[] = ['drumDiaIn', 'drumWidthIn', 'ropeDiaIn']
const PRECISION: [number, string][] = [[1, 'NEAREST INCH'], [2, '½"'], [4, '¼"'], [8, '⅛"']]
const POWER_FIELDS: [keyof PowerSpec, string, string][] = [
  ['supplyVolts', 'Volts at the distro', 'V'],
  ['feederOhmsPerKft', 'Feeder resistance (#10=1.24, #8=0.78, #6=0.49)', 'Ω/kft'],
]

export function Settings() {
  const { rig, settings } = useActive()
  const rigId = useStore((s) => s.rigId)
  const denom = useStore(activeDenom)
  const { patchSettings: patch, resetSettings, setRig } = useStore.getState()
  const base = getRig(rigId)
  const loads = settings.loads ?? {}
  const band = loads.loadBandKips === undefined ? base.loadBandKips : loads.loadBandKips
  const report = towerLoads(rig, loads)

  return (
    <div className="panel settings">
      <RecordPanel />

      {rigs.length > 1 && (
        <>
          <h3>System</h3>
          <select value={rigId} onChange={(e) => setRig(e.target.value)}>{rigs.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        </>
      )}
      <p className="hint">{base.name} - from {base.source}. Highlighted fields differ from the rig file.</p>

      <h3>Display precision</h3>
      <p className="hint">Heights and deviations on screen round to this, for this system. Entry always keeps what you typed.</p>
      <div className="seg">
        {PRECISION.map(([d, label]) => <button key={d} className={denom === d ? 'on' : ''} onClick={() => patch({ denom: d })}>{label}</button>)}
      </div>

      <h3>Out-of-level tolerance (adjacent towers)</h3>
      <div className="fields">
        <NumberField label="Watch (yellow) at" unit="in" value={rig.tolerance.warnIn} base={base.tolerance.warnIn} onChange={(v) => patch({ tolerance: { ...rig.tolerance, warnIn: v } })} />
        <NumberField label="Stop (red) at" unit="in" value={rig.tolerance.stopIn} base={base.tolerance.stopIn} onChange={(v) => patch({ tolerance: { ...rig.tolerance, stopIn: v } })} />
        <NumberField label="Max trim" unit="ft" value={rig.maxTrimFt} base={base.maxTrimFt} onChange={(v) => patch({ maxTrimFt: v })} />
        <NumberField label={`One bump (tap on a ${rig.lift} switch)`} unit="in" value={rig.bumpIn} base={base.bumpIn} onChange={(v) => patch({ bumpIn: v })} />
      </div>

      <h3>{rig.lift === 'motor' ? 'Chain motors' : 'Winches'}</h3>
      <div className="fields">
        {WINCH_FIELDS.filter(([key]) => rig.winch.kind === 'winch' || !DRUM_FIELDS.includes(key)).map(([key, label, unit]) => (
          <NumberField key={key} label={label} unit={unit} value={rig.winch[key]} base={base.winch[key]} onChange={(v) => patch({ winch: { [key]: v } })} />
        ))}
      </div>

      <h3>Power</h3>
      <div className="fields">
        {POWER_FIELDS.map(([key, label, unit]) => (
          <NumberField key={key} label={label} unit={unit} value={rig.power[key]} base={base.power[key]} onChange={(v) => patch({ power: { [key]: v } })} />
        ))}
      </div>

      <h3>Per tower</h3>
      <p className="hint">Load override wins over the estimate - use it when you have engineering reactions or load-cell readings. Leave at 0 to use the estimate.</p>
      <div className="scroll-x">
        <table className="tower-table">
          <thead><tr><th>Tower</th><th>Label</th><th>Feeder ft</th><th>Parts of line</th><th>{rig.lift === 'motor' ? 'Motors' : 'Winches'}</th>{rig.winch.kind === 'winch' && <th>Rope on drum at deck, ft</th>}<th>Estimate</th><th>Override kips</th></tr></thead>
          <tbody>
            {rig.towers.map((t, i) => (
              <tr key={t.id}>
                <td><b>{t.id}</b></td>
                <td><input className="text" value={t.label} onChange={(e) => patch({ towers: { [t.id]: { ...settings.towers?.[t.id], label: e.target.value || base.towers[i].label } } })} /></td>
                <td><NumberField value={t.feederFt} base={base.towers[i].feederFt} onChange={(v) => patch({ towers: { [t.id]: { ...settings.towers?.[t.id], feederFt: v } } })} /></td>
                <td><NumberField value={t.partsOfLine ?? rig.winch.partsOfLine} base={base.towers[i].partsOfLine ?? base.winch.partsOfLine} onChange={(v) => patch({ towers: { [t.id]: { ...settings.towers?.[t.id], partsOfLine: v } } })} /></td>
                <td><NumberField value={t.motors ?? 1} base={base.towers[i].motors ?? 1} onChange={(v) => patch({ towers: { [t.id]: { ...settings.towers?.[t.id], motors: Math.max(1, Math.round(v)) } } })} /></td>
                {rig.winch.kind === 'winch' && <td><NumberField value={t.ropeOnDrumAtZeroFt} base={base.towers[i].ropeOnDrumAtZeroFt} onChange={(v) => patch({ towers: { [t.id]: { ...settings.towers?.[t.id], ropeOnDrumAtZeroFt: v } } })} /></td>}
                <td className="dim">{(report.estimatedLb[i] / 1000).toFixed(1)}k → {(report.towerLb[i] / 1000).toFixed(1)}k</td>
                <td>
                  <NumberField value={(loads.towerLb?.[t.id] ?? 0) / 1000} base={0} onChange={(v) => {
                    const next = { ...loads.towerLb }
                    if (v > 0) next[t.id] = v * 1000
                    else delete next[t.id]
                    patch({ loads: { towerLb: next } })
                  }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Load estimate</h3>
      <p className="hint">Weights below set the <i>pattern</i> (which towers are heavy). With the band on, that pattern is pinned so the lightest and heaviest towers land on the range you were given. Total now: {(report.totalLb / 1000).toFixed(0)} kips.</p>
      <div className="fields">
        <label className="field check">
          <input type="checkbox" checked={band !== null} onChange={(e) => patch({ loads: { loadBandKips: e.target.checked ? base.loadBandKips ?? [8, 16] : null } })} />
          <span>Pin tower loads to a known range</span>
        </label>
        {band && (
          <>
            <NumberField label="Lightest tower" unit="kips" value={band[0]} base={base.loadBandKips?.[0]} onChange={(v) => patch({ loads: { loadBandKips: [v, band[1]] } })} />
            <NumberField label="Heaviest tower" unit="kips" value={band[1]} base={base.loadBandKips?.[1]} onChange={(v) => patch({ loads: { loadBandKips: [band[0], v] } })} />
          </>
        )}
        {Object.entries(base.memberPlf).map(([kind, plf]) => (
          <NumberField key={kind} label={`Truss: ${kind}`} unit="lb/ft" value={loads.memberPlf?.[kind] ?? plf} base={plf} onChange={(v) => patch({ loads: { memberPlf: { ...loads.memberPlf, [kind]: v } } })} />
        ))}
        {base.areaLoads.map((a) => (
          <NumberField key={a.id} label={a.label} unit="psf" value={loads.areaPsf?.[a.id] ?? a.psf} base={a.psf} onChange={(v) => patch({ loads: { areaPsf: { ...loads.areaPsf, [a.id]: v } } })} />
        ))}
        {base.pointLoads.map((p) => (
          <NumberField key={p.id} label={p.label} unit="lb" value={loads.pointLbs?.[p.id] ?? p.lbs} base={p.lbs} onChange={(v) => patch({ loads: { pointLbs: { ...loads.pointLbs, [p.id]: v } } })} />
        ))}
        <NumberField label="Load picked up per inch a tower rides high" unit="lb/in" value={rig.couplingLbPerIn} base={base.couplingLbPerIn} onChange={(v) => patch({ couplingLbPerIn: v })} />
      </div>

      <h3>Reset</h3>
      <div className="row">
        <button className="danger" onClick={() => confirm('Put every setting back to the rig file values?') && resetSettings()}>RESET ALL SETTINGS</button>
      </div>
    </div>
  )
}
