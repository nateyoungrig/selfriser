import type { Rig } from './types'
import { edcoStage2 } from './edco-stage2'
import { zeddsDead } from './zedds-dead'
import { niteharts } from './niteharts'
import { scaleModel } from './scale-model'

// Add a file per system and register it here. Order = tab order.
export const rigs: Rig[] = [edcoStage2, zeddsDead, niteharts, scaleModel]

export const defaultRigId = edcoStage2.id

export function getRig(id: string): Rig {
  return rigs.find((r) => r.id === id) ?? edcoStage2
}

export type { Rig } from './types'
