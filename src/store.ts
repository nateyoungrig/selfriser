import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { defaultRigId, getRig } from './rigs'
import type { PowerSpec, Rig, WinchSpec } from './rigs/types'
import { corrections, type LevelTarget } from './lib/level'
import { towerLoads, type LoadOverrides } from './lib/loads'
import { calibrate, runTravel, step, type SimModel } from './lib/sim'
import type { Direction } from './lib/winch'

export interface LogEntry {
  id: string
  t: number
  heightsIn: number[]
  /** Which towers were actually measured at this stop (the rest are sim estimates). */
  entered: boolean[]
  /** What the sim expected at this stop, if it ran. */
  predictedIn: number[] | null
  runSeconds: number
  dir: Direction | 0
  note: string
}

export interface Session {
  /** Heights at the last committed stop. */
  baselineIn: number[]
  /** Baseline carried forward by the sim. */
  predictedIn: number[]
  /** Measurements typed in since the last commit. */
  enteredIn: (number | null)[]
  runSeconds: number
  dir: Direction | 0
  calibration: number[]
  log: LogEntry[]
}

export interface RigSettings {
  tolerance?: { warnIn: number; stopIn: number }
  winch?: Partial<WinchSpec>
  power?: Partial<PowerSpec>
  couplingLbPerIn?: number
  maxTrimFt?: number
  towers?: Record<string, { label?: string; feederFt?: number; ropeOnDrumAtZeroFt?: number }>
  loads?: LoadOverrides
}

export type ViewName = 'iso' | 'front' | 'side' | 'plan'
export type SheetName = 'log' | 'level' | 'winches' | 'settings' | null

interface Ui {
  view: ViewName
  exaggeration: number
  timeScale: number
  levelTarget: LevelTarget
  showSurface: boolean
}

interface State {
  rigId: string
  sessions: Record<string, Session>
  settings: Record<string, RigSettings>
  ui: Ui
  selected: number | null
  sheet: SheetName
  /** Paddle is being held right now. */
  running: boolean

  setRig(id: string): void
  select(i: number | null): void
  openSheet(s: SheetName): void
  setUi(patch: Partial<Ui>): void
  setEntry(i: number, inches: number | null): void
  setAll(inches: number): void
  commit(note?: string, learn?: boolean): void
  simStep(dir: Direction, dtSec: number): void
  simJump(dir: Direction, travelIn: number): void
  applyCorrection(target: LevelTarget): void
  setRunning(running: boolean): void
  discardRun(): void
  setNote(entryId: string, note: string): void
  restore(entryId: string): void
  deleteEntry(entryId: string): void
  newLift(): void
  resetCalibration(): void
  patchSettings(patch: RigSettings): void
  resetSettings(): void
}

function freshSession(rig: Rig): Session {
  const zeros = rig.towers.map(() => 0)
  return { baselineIn: zeros, predictedIn: zeros, enteredIn: rig.towers.map(() => null), runSeconds: 0, dir: 0, calibration: rig.towers.map(() => 1), log: [] }
}

/** Base rig with the user's Settings folded in. One-slot cache so selectors stay referentially stable. */
let rigCache: { id: string; settings: RigSettings | undefined; rig: Rig } | null = null
export function effectiveRig(rigId: string, settings: RigSettings | undefined): Rig {
  if (rigCache && rigCache.id === rigId && rigCache.settings === settings) return rigCache.rig
  const base = getRig(rigId)
  const s = settings ?? {}
  const rig: Rig = {
    ...base,
    tolerance: s.tolerance ?? base.tolerance,
    winch: { ...base.winch, ...s.winch },
    power: { ...base.power, ...s.power },
    couplingLbPerIn: s.couplingLbPerIn ?? base.couplingLbPerIn,
    maxTrimFt: s.maxTrimFt ?? base.maxTrimFt,
    towers: base.towers.map((t) => ({ ...t, ...s.towers?.[t.id] })),
  }
  rigCache = { id: rigId, settings, rig }
  return rig
}

let modelCache: { rig: Rig; loads: LoadOverrides | undefined; calibration: number[]; model: SimModel } | null = null
export function simModel(rig: Rig, loads: LoadOverrides | undefined, calibration: number[]): SimModel {
  if (modelCache && modelCache.rig === rig && modelCache.loads === loads && modelCache.calibration === calibration) return modelCache.model
  const staticLb = modelCache && modelCache.rig === rig && modelCache.loads === loads ? modelCache.model.staticLb : towerLoads(rig, loads).towerLb
  const model = { rig, staticLb, calibration }
  modelCache = { rig, loads, calibration, model }
  return model
}

export const displayHeights = (s: Session) => s.enteredIn.map((e, i) => e ?? s.predictedIn[i])

export const useStore = create<State>()(
  persist(
    (set, get) => {
      const ctx = () => {
        const { rigId, sessions, settings } = get()
        const rig = effectiveRig(rigId, settings[rigId])
        const stored = sessions[rigId]
        const session = stored && stored.baselineIn.length === rig.towers.length ? stored : freshSession(rig)
        return { rigId, rig, session, model: simModel(rig, settings[rigId]?.loads, session.calibration) }
      }
      const put = (rigId: string, session: Session) => set((st) => ({ sessions: { ...st.sessions, [rigId]: session } }))

      /** Close out the current stop: log it, learn from it, and make it the new baseline. */
      const committed = (session: Session, note: string, learn: boolean): Session => {
        const heightsIn = displayHeights(session)
        const ran = session.runSeconds > 0
        const entry: LogEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          t: Date.now(),
          heightsIn,
          entered: session.enteredIn.map((e) => e !== null),
          predictedIn: ran ? session.predictedIn : null,
          runSeconds: session.runSeconds,
          dir: session.dir,
          note,
        }
        return {
          ...session,
          baselineIn: heightsIn,
          predictedIn: heightsIn,
          enteredIn: heightsIn.map(() => null),
          runSeconds: 0,
          dir: 0,
          calibration: learn && ran ? calibrate(session.calibration, session.baselineIn, session.predictedIn, session.enteredIn) : session.calibration,
          log: [...session.log, entry],
        }
      }
      /** The paddle always starts from reality: fold pending measurements in before moving. */
      const readyToRun = (session: Session): Session =>
        session.enteredIn.some((e) => e !== null) ? committed(session, '', true) : session

      return {
        rigId: defaultRigId,
        sessions: {},
        settings: {},
        ui: { view: 'iso', exaggeration: 20, timeScale: 1, levelTarget: 'median', showSurface: true },
        selected: null,
        sheet: null,
        running: false,

        setRunning: (running) => set({ running }),
        discardRun: () => {
          const { rigId, session } = ctx()
          put(rigId, { ...session, predictedIn: session.baselineIn, enteredIn: session.enteredIn.map(() => null), runSeconds: 0, dir: 0 })
        },
        setNote: (entryId, note) => {
          const { rigId, session } = ctx()
          put(rigId, { ...session, log: session.log.map((e) => (e.id === entryId ? { ...e, note } : e)) })
        },
        setRig: (id) => set({ rigId: id, selected: null }),
        select: (i) => set({ selected: i }),
        openSheet: (sheet) => set({ sheet, selected: null }),
        setUi: (patch) => set((st) => ({ ui: { ...st.ui, ...patch } })),

        setEntry: (i, inches) => {
          const { rigId, session } = ctx()
          put(rigId, { ...session, enteredIn: session.enteredIn.map((e, k) => (k === i ? inches : e)) })
        },
        setAll: (inches) => {
          const { rigId, session } = ctx()
          put(rigId, { ...session, enteredIn: session.enteredIn.map(() => inches) })
        },
        commit: (note = '', learn = true) => {
          const { rigId, session } = ctx()
          put(rigId, committed(session, note, learn))
        },
        simStep: (dir, dtSec) => {
          const { rigId, model, session } = ctx()
          const s = readyToRun(session)
          put(rigId, { ...s, predictedIn: step(model, s.predictedIn, dir, dtSec), runSeconds: s.runSeconds + dtSec, dir })
        },
        simJump: (dir, travelIn) => {
          const { rigId, model, session } = ctx()
          const s = readyToRun(session)
          const r = runTravel(model, s.predictedIn, dir, travelIn)
          put(rigId, { ...s, predictedIn: r.heightsIn, runSeconds: s.runSeconds + r.seconds, dir })
        },
        applyCorrection: (target) => {
          const { rigId, session } = ctx()
          const h = displayHeights(session)
          const fix = corrections(h, target)
          const leveled = h.map((v, i) => v + fix[i])
          // Individual bumps are not a paddle run, so there is nothing to learn from this one.
          put(rigId, committed({ ...session, predictedIn: leveled, enteredIn: leveled.map(() => null), runSeconds: 0 }, `Leveled to ${target} (sim)`, false))
        },
        restore: (entryId) => {
          const { rigId, session } = ctx()
          const entry = session.log.find((e) => e.id === entryId)
          if (!entry) return
          put(rigId, { ...session, baselineIn: entry.heightsIn, predictedIn: entry.heightsIn, enteredIn: entry.heightsIn.map(() => null), runSeconds: 0, dir: 0 })
        },
        deleteEntry: (entryId) => {
          const { rigId, session } = ctx()
          put(rigId, { ...session, log: session.log.filter((e) => e.id !== entryId) })
        },
        newLift: () => {
          const { rigId, rig, session } = ctx()
          put(rigId, { ...freshSession(rig), calibration: session.calibration })
        },
        resetCalibration: () => {
          const { rigId, rig, session } = ctx()
          put(rigId, { ...session, calibration: rig.towers.map(() => 1) })
        },
        patchSettings: (patch) =>
          set((st) => {
            const cur = st.settings[st.rigId] ?? {}
            const next: RigSettings = {
              ...cur,
              ...patch,
              winch: { ...cur.winch, ...patch.winch },
              power: { ...cur.power, ...patch.power },
              towers: { ...cur.towers, ...patch.towers },
              loads: { ...cur.loads, ...patch.loads },
            }
            return { settings: { ...st.settings, [st.rigId]: next } }
          }),
        resetSettings: () => set((st) => ({ settings: { ...st.settings, [st.rigId]: {} } })),
      }
    },
    {
      name: 'selfriser-v1',
      partialize: (st) => ({ rigId: st.rigId, sessions: st.sessions, settings: st.settings, ui: st.ui }),
    },
  ),
)

const sessionCache = new Map<string, Session>()

/** Everything a component needs about the active rig, derived once per change. */
export function useActive() {
  const rigId = useStore((s) => s.rigId)
  const settings = useStore((s) => s.settings[rigId])
  const stored = useStore((s) => s.sessions[rigId])
  const rig = effectiveRig(rigId, settings)
  let session = stored
  if (!session || session.baselineIn.length !== rig.towers.length) {
    session = sessionCache.get(rigId) ?? freshSession(rig)
    sessionCache.set(rigId, session)
  }
  return { rig, session, settings: settings ?? {}, model: simModel(rig, settings?.loads, session.calibration) }
}
