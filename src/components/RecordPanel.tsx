import { deleteRecording, exportRecording, setRecording, useRecorder } from '../recorder'
import { getRig } from '../rigs'
import { liftTag, useActive, useStore } from '../store'

const when = (t: number) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const span = (a: number, b: number) => {
  const m = Math.round((b - a) / 60000)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
}

/** RECORD DATA: off for practice, on for real lifts. Only recorded lifts teach the sim. */
export function RecordPanel() {
  const { rig, session } = useActive()
  const { recordings, current } = useRecorder()
  const resetCalibration = useStore((s) => s.resetCalibration)
  const tag = liftTag(rig)
  const learned = session.calibration
    .map((c, i) => ({ label: `${tag}${rig.towers[i].label}`, pct: (c - 1) * 100 }))
    .filter((x) => Math.abs(x.pct) >= 0.5)

  return (
    <>
      <h3>Record data</h3>
      <div className="seg">
        <button className={!current ? 'on' : ''} onClick={() => setRecording(false)}>OFF · PRACTICE</button>
        <button className={current ? 'on rec' : ''} onClick={() => setRecording(true)}>● RECORD THIS LIFT</button>
      </div>
      <p className="hint">
        Off (the default), nothing you do changes what the app has learned: run the sim, bump, type heights, reset.
        On for a real lift: every stop is kept with what the sim predicted and what was measured, laser readings are
        logged while towers are linked, and the sim learns each {rig.lift}'s speed from the stops. REC shows in the
        header while it's on. Turn it off when the lift is done.
      </p>

      <p className="hint">
        <b>Learned for {rig.short}:</b>{' '}
        {learned.length ? learned.map((x) => `${x.label} ${x.pct > 0 ? '+' : ''}${x.pct.toFixed(1)}%`).join(', ') : `nothing yet (every ${rig.lift} runs at its modeled speed)`}
        {learned.length > 0 && <> <button className="danger inline" onClick={() => confirm(`Forget the learned ${rig.lift} speeds for ${rig.short}? The sim goes back to the modeled speeds.`) && resetCalibration()}>FORGET LEARNED SPEEDS</button></>}
      </p>

      {recordings.length > 0 && (
        <div className="rec-list">
            {[...recordings].reverse().map((r) => {
              const rigs = [...new Set([...r.stops.map((s) => s.rigId), ...r.samples.map((s) => s.rigId)])].map((id) => getRig(id).short)
              return (
                <div className="rec-item" key={r.id}>
                  <div>
                    <b>{when(r.startedAt)}</b>{r.id === current ? <span className="rec-live"> ● recording</span> : r.endedAt ? <span className="dim"> · {span(r.startedAt, r.endedAt)}</span> : null}
                    <div className="dim">{rigs.length ? `${rigs.join(', ')} · ` : ''}{r.stops.length} stops · {r.samples.length} laser readings</div>
                  </div>
                  <div className="row">
                    <button onClick={() => exportRecording(r.id)}>EXPORT</button>
                    {r.id !== current && <button className="danger" onClick={() => confirm(`Delete the recording from ${when(r.startedAt)}? This can't be undone.`) && deleteRecording(r.id)}>DELETE</button>}
                  </div>
                </div>
              )
            })}
        </div>
      )}
    </>
  )
}
