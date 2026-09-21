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
  /** Some of this run moved only part of the winches (individual bumps). */
  soloRun?: boolean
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
export type SheetName = 'log' | 'level' | 'settings' | null

interface Ui {
  view: ViewName
  /** Bumped to re-frame the camera even when the view name doesn't change. */
  viewNonce: number
  exaggeration: number
  timeScale: number
  levelTarget: LevelTarget
  showSurface: boolean
}

interface State {
  rigId: string
  sessions: Record<string, Session>
  settings: Record<string, RigSettings>
  /** Per rig: which winches are switched on at the paddle. Missing = all on. */
  winchOn: Record<string, boolean[]>
  /** Undo / redo stacks per rig (not persisted). */
  past: Record<string, Session[]>
  future: Record<string, Session[]>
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
  toggleWinch(i: number): void
  setAllWinches(on: boolean): void
  undo(): void
  redo(): void
  masterReset(): void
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

export function winchMask(rig: Rig, stored: boolean[] | undefined): boolean[] {
  return stored && stored.length === rig.towers.length ? stored : rig.towers.map(() => true)
}

export const displayHeights = (s: Session) => s.enteredIn.map((e, i) => e ?? s.predictedIn[i])

const HISTORY_LIMIT = 200
/** Consecutive edits with the same key (typing into one tower, one paddle hold) undo as a single step. */
let lastEditKey: string | null = null
let runCounter = 0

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
      type Ctx = ReturnType<typeof ctx>

      /** Every session change goes through here so it lands in the undo history. */
      const edit = (key: string | null, change: (session: Session, c: Ctx) => Session | null) => {
        const c = ctx()
        const next = change(c.session, c)
        if (!next || next === c.session) return
        const coalesce = key !== null && key === lastEditKey
        lastEditKey = key
        set((st) => {
          const past = st.past[c.rigId] ?? []
          return {
            sessions: { ...st.sessions, [c.rigId]: next },
            past: { ...st.past, [c.rigId]: coalesce ? past : [...past, c.session].slice(-HISTORY_LIMIT) },
            future: { ...st.future, [c.rigId]: [] },
          }
        })
      }
      const travel = (from: 'past' | 'future', to: 'past' | 'future') => {
        const c = ctx()
        const stack = get()[from][c.rigId] ?? []
        if (!stack.length) return
        lastEditKey = null
        set((st) => ({
          sessions: { ...st.sessions, [c.rigId]: stack[stack.length - 1] },
          [from]: { ...st[from], [c.rigId]: stack.slice(0, -1) },
          [to]: { ...st[to], [c.rigId]: [...(st[to][c.rigId] ?? []), c.session] },
        }) as Partial<State>)
      }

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
          soloRun: false,
          // Individual bumps say nothing about how the winches track each other on a master run.
          calibration: learn && ran && !session.soloRun ? calibrate(session.calibration, session.baselineIn, session.predictedIn, session.enteredIn) : session.calibration,
          log: [...session.log, entry],
        }
      }
      /** The paddle always starts from reality: fold pending measurements in before moving. */
      const readyToRun = (session: Session): Session =>
        session.enteredIn.some((e) => e !== null) ? committed(session, '', true) : session

      /** Which winches a run moves: just the selected tower, otherwise every winch that is switched on. */
      const runMask = (c: Ctx): boolean[] => {
        const { selected, winchOn } = get()
        if (selected !== null) return c.rig.towers.map((_, i) => i === selected)
        return winchMask(c.rig, winchOn[c.rigId])
      }

      return {
        rigId: defaultRigId,
        sessions: {},
        settings: {},
        winchOn: {},
        past: {},
        future: {},
        ui: { view: 'iso', viewNonce: 0, exaggeration: 20, timeScale: 1, levelTarget: 'median', showSurface: true },
        selected: null,
        sheet: null,
        running: false,

        setRunning: (running) => {
          if (running) runCounter++
          set({ running })
        },
        setRig: (id) => set({ rigId: id, selected: null }),
        select: (i) => set({ selected: i }),
        openSheet: (sheet) => set({ sheet, selected: null }),
        setUi: (patch) => set((st) => ({ ui: { ...st.ui, ...patch } })),
        toggleWinch: (i) => set((st) => {
          const c = ctx()
          const mask = winchMask(c.rig, st.winchOn[c.rigId])
          return { winchOn: { ...st.winchOn, [c.rigId]: mask.map((on, k) => (k === i ? !on : on)) } }
        }),
        setAllWinches: (on) => set((st) => {
          const c = ctx()
          return { winchOn: { ...st.winchOn, [c.rigId]: c.rig.towers.map(() => on) } }
        }),
        /** Back to a roof on the deck: heights, log, learned speeds, winch switches and camera. Setup is kept. */
        masterReset: () => {
          edit(null, (_, c) => freshSession(c.rig))
          const c = ctx()
          set((st) => ({
            winchOn: { ...st.winchOn, [c.rigId]: c.rig.towers.map(() => true) },
            selected: null,
            ui: { ...st.ui, view: 'iso', viewNonce: st.ui.viewNonce + 1, timeScale: 1 },
          }))
        },
        undo: () => travel('past', 'future'),
        redo: () => travel('future', 'past'),

        setEntry: (i, inches) => edit(`entry:${i}`, (s) => ({ ...s, enteredIn: s.enteredIn.map((e, k) => (k === i ? inches : e)) })),
        setAll: (inches) => edit(null, (s) => ({ ...s, enteredIn: s.enteredIn.map(() => inches) })),
        commit: (note = '', learn = true) => edit(null, (s) => committed(s, note, learn)),
        simStep: (dir, dtSec) => edit(`run:${runCounter}`, (session, c) => {
          const mask = runMask(c)
          if (!mask.some(Boolean)) return null
          const s = readyToRun(session)
          return { ...s, predictedIn: step(c.model, s.predictedIn, dir, dtSec, mask), runSeconds: s.runSeconds + dtSec, dir, soloRun: s.soloRun || !mask.every(Boolean) }
        }),
        simJump: (dir, travelIn) => edit(null, (session, c) => {
          const mask = runMask(c)
          if (!mask.some(Boolean)) return null
          const s = readyToRun(session)
          const r = runTravel(c.model, s.predictedIn, dir, travelIn, mask)
          return { ...s, predictedIn: r.heightsIn, runSeconds: s.runSeconds + r.seconds, dir, soloRun: s.soloRun || !mask.every(Boolean) }
        }),
        applyCorrection: (target) => edit(null, (session) => {
          const h = displayHeights(session)
          const fix = corrections(h, target)
          const leveled = h.map((v, i) => v + fix[i])
          return committed({ ...session, predictedIn: leveled, enteredIn: leveled.map(() => null), runSeconds: 0 }, `Leveled to ${target} (sim)`, false)
        }),
        setNote: (entryId, note) => edit(`note:${entryId}`, (s) => ({ ...s, log: s.log.map((e) => (e.id === entryId ? { ...e, note } : e)) })),
        restore: (entryId) => edit(null, (s) => {
          const entry = s.log.find((e) => e.id === entryId)
          return entry ? { ...s, baselineIn: entry.heightsIn, predictedIn: entry.heightsIn, enteredIn: entry.heightsIn.map(() => null), runSeconds: 0, dir: 0, soloRun: false } : null
        }),
        deleteEntry: (entryId) => edit(null, (s) => ({ ...s, log: s.log.filter((e) => e.id !== entryId) })),
        newLift: () => edit(null, (s, c) => ({ ...freshSession(c.rig), calibration: s.calibration })),
        resetCalibration: () => edit(null, (s, c) => ({ ...s, calibration: c.rig.towers.map(() => 1) })),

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
      partialize: (st) => ({ rigId: st.rigId, sessions: st.sessions, settings: st.settings, winchOn: st.winchOn, ui: st.ui }),
      merge: (saved, current) => {
        const persisted = (saved ?? {}) as Partial<State>
        return { ...current, ...persisted, ui: { ...current.ui, ...persisted.ui } }
      },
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
  const winchOn = winchMask(rig, useStore((s) => s.winchOn[rigId]))
  return { rig, session, settings: settings ?? {}, model: simModel(rig, settings?.loads, session.calibration), winchOn }
}
