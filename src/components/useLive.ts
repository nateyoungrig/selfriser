import { useMemo } from 'react'
import { analyzeLevel } from '../lib/level'
import { coupledLoads } from '../lib/loads'
import { displayHeights, useActive } from '../store'

/** The active rig plus everything derived from the heights on screen right now. */
export function useLive() {
  const active = useActive()
  const { rig, session, model } = active
  const heightsIn = useMemo(() => displayHeights(session), [session])
  const report = useMemo(() => analyzeLevel(rig, heightsIn), [rig, heightsIn])
  // Tower positions -> who is carrying more or less than their level-roof share.
  const loadsLb = useMemo(() => coupledLoads(rig, model.staticLb, heightsIn), [rig, model, heightsIn])
  const overPct = loadsLb.map((w, i) => (model.staticLb[i] > 0 ? (w / model.staticLb[i] - 1) * 100 : 0))
  // Tower capacity = lifter rating x parts of line at that tower (a double reeve carries twice the load at half the speed).
  const ratedPct = loadsLb.map((w, i) => (w / (rig.winch.ratedLinePullLb * (rig.towers[i].partsOfLine ?? rig.winch.partsOfLine))) * 100)
  return { ...active, heightsIn, report, loadsLb, overPct, ratedPct }
}
