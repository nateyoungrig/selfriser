import type { Rig, StageDesign } from '../types'
import { extentOf } from '../geometry'
import { edcoStage2 } from './edco-stage2'
import { zeddsDead } from './zedds-dead'
import { niteharts } from './niteharts'
import { scaleModel } from './scale-model'

// The stage designs a fresh install starts with: three Stage FX roofs measured off their drawings by
// hand, and the tabletop scale model for the Lab. They are ordinary designs once seeded: edit them,
// attach their drawings, or remove them (Stage designs → RESTORE EXAMPLES brings them back).

const EXAMPLE_RIGS: Rig[] = [edcoStage2, zeddsDead, niteharts, scaleModel]

/** The roof outline of a hand-written rig: wherever its truss runs reach. */
function roofOf(rig: Rig) {
  return extentOf([...rig.members.flatMap((m) => [{ x: m.a[0], y: m.a[1] }, { x: m.b[0], y: m.b[1] }]), ...rig.towers])
}

export function exampleDesign(rig: Rig, now = Date.now()): StageDesign {
  return { ...structuredClone(rig), roof: roofOf(rig), example: rig.id, createdAt: now, updatedAt: now }
}

export const exampleDesigns = (now = Date.now()) => EXAMPLE_RIGS.map((r) => exampleDesign(r, now))

export { edcoStage2, zeddsDead, niteharts, scaleModel }
