import { beforeEach, describe, expect, it } from 'vitest'
import { allSwitches } from './lib/sim'
import { isRecording, setRecording, shouldSample, useRecorder } from './recorder'
import { useStore } from './store'

const RIG = 'edco-stage2'
const st = () => useStore.getState()
const session = () => st().sessions[RIG]

/** Run the sim, then type measurements that disagree with it the way real winches do, then run again (a stop). */
function liftWithMeasurements() {
  const n = 12
  st().simStep(allSwitches(n, 1), 120)
  session().predictedIn.forEach((p, i) => st().setEntry(i, p * (i % 2 ? 1.05 : 0.95)))
  st().simStep(allSwitches(n, 1), 1)
}

describe('RECORD DATA', () => {
  beforeEach(() => {
    setRecording(false)
    useRecorder.setState({ recordings: [], current: null })
    st().setRig(RIG)
    st().masterReset()
    st().resetCalibration()
  })

  it('is off by default', () => {
    expect(isRecording()).toBe(false)
  })

  it('practice teaches the sim nothing and keeps nothing', () => {
    liftWithMeasurements()
    expect(session().calibration.every((c) => c === 1)).toBe(true)
    expect(useRecorder.getState().recordings).toHaveLength(0)
  })

  it('a recorded lift keeps its stops and the sim learns from them', () => {
    setRecording(true)
    liftWithMeasurements()
    setRecording(false)
    expect(session().calibration.some((c) => c !== 1)).toBe(true)
    const [rec] = useRecorder.getState().recordings
    expect(rec.stops.length).toBeGreaterThan(0)
    expect(rec.stops[0].rigId).toBe(RIG)
    expect(rec.endedAt).not.toBeNull()
  })

  it('RESET keeps what recorded lifts taught; FORGET is its own button', () => {
    setRecording(true)
    liftWithMeasurements()
    setRecording(false)
    const learned = session().calibration
    st().masterReset()
    expect(session().calibration).toEqual(learned)
    st().resetCalibration()
    expect(session().calibration.every((c) => c === 1)).toBe(true)
  })
})

describe('shouldSample', () => {
  const s = (t: number, h: (number | null)[]) => ({ t, rigId: RIG, heightsIn: h })

  it('takes the first reading and skips empty ones', () => {
    expect(shouldSample(undefined, [10, 12], 0)).toBe(true)
    expect(shouldSample(undefined, [null, null], 0)).toBe(false)
  })

  it('at most once a second, and only when something moved 1/8" or 10 s went by', () => {
    const last = s(0, [10, 12])
    expect(shouldSample(last, [11, 12], 500)).toBe(false)
    expect(shouldSample(last, [10.05, 12], 2000)).toBe(false)
    expect(shouldSample(last, [10.2, 12], 2000)).toBe(true)
    expect(shouldSample(last, [10, 12], 10000)).toBe(true)
  })

  it('a tower dropping out or coming back counts as a change', () => {
    expect(shouldSample(s(0, [10, 12]), [10, null], 2000)).toBe(true)
  })
})
