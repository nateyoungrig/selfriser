import { beforeEach, describe, expect, it } from 'vitest'
import { useStore } from '../store'
import { monitorMode, useHw } from './link'

// The safety rule: the app can only ever drive motors on a rig that says it may (the tabletop model).
describe('monitorMode', () => {
  beforeEach(() => useHw.setState({ monitor: false }))

  it('is always on for the full-size roofs', () => {
    for (const id of ['edco-stage2', 'zedds-dead', 'niteharts']) {
      useStore.getState().setRig(id)
      expect(monitorMode()).toBe(true)
    }
  })

  it('is a choice on the scale model', () => {
    useStore.getState().setRig('scale-model')
    expect(monitorMode()).toBe(false)
    useHw.setState({ monitor: true })
    expect(monitorMode()).toBe(true)
  })
})
