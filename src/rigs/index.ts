import type { Rig } from './types'
import { edcoStage2 } from './edco-stage2'

// Add a file per system and register it here.
export const rigs: Rig[] = [edcoStage2]

export const defaultRigId = edcoStage2.id

export function getRig(id: string): Rig {
  return rigs.find((r) => r.id === id) ?? edcoStage2
}

export type { Rig } from './types'
