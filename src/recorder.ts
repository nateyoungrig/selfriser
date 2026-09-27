import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { LogEntry } from './store'

// RECORD DATA: off by default, on for real lifts. While it's on, every stop is kept (heights, what the
// sim predicted, what was measured) along with laser readings over time when towers are linked, and
// only then does the sim learn its per-winch speed corrections. Everything done with it off is
// practice and leaves no trace. Recordings live under their own storage key so the laser samples
// don't get rewritten with every tap in the app.

export interface RecordedStop extends LogEntry {
  rigId: string
}

export interface LaserSample {
  t: number
  rigId: string
  /** Per tower, inches; null = no reading from that tower. */
  heightsIn: (number | null)[]
}

export interface Recording {
  id: string
  startedAt: number
  endedAt: number | null
  stops: RecordedStop[]
  samples: LaserSample[]
}

interface RecorderState {
  recordings: Recording[]
  /** Id of the recording in progress, null when RECORD DATA is off. */
  current: string | null
}

export const useRecorder = create<RecorderState>()(
  persist((): RecorderState => ({ recordings: [], current: null }), { name: 'selfriser-recordings', version: 1 }),
)

/** Laser samples: at most one a second, and only when something moved 1/8" or 10 s went by. */
export const SAMPLE_MIN_MS = 1000
export const SAMPLE_IDLE_MS = 10000
export const SAMPLE_MOVE_IN = 1 / 8
/** Enough for about 5 hours of continuous motion at one a second; past it, samples stop (stops don't). */
export const MAX_SAMPLES = 20000

export function shouldSample(last: LaserSample | undefined, heightsIn: (number | null)[], now: number): boolean {
  if (!heightsIn.some((h) => h !== null)) return false
  if (!last) return true
  if (now - last.t < SAMPLE_MIN_MS) return false
  if (now - last.t >= SAMPLE_IDLE_MS) return true
  return heightsIn.some((h, i) => {
    const p = last.heightsIn[i]
    return (h === null) !== (p === null) || (h !== null && p !== null && Math.abs(h - p) >= SAMPLE_MOVE_IN)
  })
}

export const isRecording = () => useRecorder.getState().current !== null

const update = (id: string, change: (r: Recording) => Recording) =>
  useRecorder.setState((s) => ({ recordings: s.recordings.map((r) => (r.id === id ? change(r) : r)) }))

// Samples collect here and reach storage every few seconds, not ten times a second.
let pending: LaserSample[] = []
let flushTimer: ReturnType<typeof setInterval> | null = null
const lastSample = new Map<string, LaserSample>()

function flush() {
  const id = useRecorder.getState().current
  if (!id || !pending.length) return
  const batch = pending
  pending = []
  update(id, (r) => ({ ...r, samples: [...r.samples, ...batch].slice(0, MAX_SAMPLES) }))
}

function startFlushing() {
  if (flushTimer === null && typeof setInterval !== 'undefined') flushTimer = setInterval(flush, 5000)
}

export function setRecording(on: boolean) {
  const st = useRecorder.getState()
  if (on === (st.current !== null)) return
  if (on) {
    const rec: Recording = { id: `rec-${Date.now()}`, startedAt: Date.now(), endedAt: null, stops: [], samples: [] }
    lastSample.clear()
    useRecorder.setState({ recordings: [...st.recordings, rec], current: rec.id })
    startFlushing()
  } else {
    flush()
    update(st.current!, (r) => ({ ...r, endedAt: Date.now() }))
    useRecorder.setState({ current: null })
    if (flushTimer !== null) clearInterval(flushTimer)
    flushTimer = null
  }
}

/** A stop, while recording. */
export function recordStop(rigId: string, entry: LogEntry) {
  const id = useRecorder.getState().current
  if (id) update(id, (r) => ({ ...r, stops: [...r.stops, { ...entry, rigId }] }))
}

/** Live laser heights (null = no reading), while recording. Throttled by shouldSample. */
export function recordSample(rigId: string, heightsIn: (number | null)[], now = Date.now()) {
  if (!isRecording()) return
  const last = lastSample.get(rigId)
  if (!shouldSample(last, heightsIn, now)) return
  const sample: LaserSample = { t: now, rigId, heightsIn: heightsIn.map((h) => (h === null ? null : Math.round(h * 64) / 64)) }
  lastSample.set(rigId, sample)
  pending.push(sample)
  startFlushing()
}

export function deleteRecording(id: string) {
  useRecorder.setState((s) => ({ recordings: s.recordings.filter((r) => r.id !== id), current: s.current === id ? null : s.current }))
}

/** Download one recording as JSON. */
export function exportRecording(id: string) {
  flush()
  const rec = useRecorder.getState().recordings.find((r) => r.id === id)
  if (!rec) return
  const blob = new Blob([JSON.stringify(rec, null, 1)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `selfriser-${new Date(rec.startedAt).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// A reload mid-lift keeps recording: pick the flush timer back up.
if (useRecorder.getState().current) startFlushing()
