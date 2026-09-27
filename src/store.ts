import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { defaultRigId, getRig } from './rigs'
import type { PowerSpec, Rig, WinchSpec } from './rigs/types'
import { corrections, type LevelTarget } from './lib/level'
import { setDisplayDenom } from './lib/units'
import { towerLoads, type LoadOverrides } from './lib/loads'
import { calibrate, runTravel, step, type SimModel, type Switch } from './lib/sim'
import type { Direction } from './lib/winch'
import { isRecording, recordStop } from './recorder'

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
  /** Some of this run wasn't every winch moving the same way (bumps, switches off or mixed). */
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
  bumpIn?: number
  towers?: Record<string, { label?: string; feederFt?: number; ropeOnDrumAtZeroFt?: number; partsOfLine?: number; motors?: number }>
  loads?: LoadOverrides
  /** Lengths on screen round to 1/denom inch for this rig. */
  denom?: number
}

export type ViewName = 'iso' | 'front' | 'side' | 'plan'
export type SheetName = 'level' | 'settings' | 'link' | null

interface Ui {
  view: ViewName
  /** Bumped to re-frame the camera even when the view name doesn't change. */
  viewNonce: number
  /** Out-of-level drawn this many times bigger than life in the 3D view (1 = true scale). */
  exaggeration: number
  /** Sim clock multiplier while holding GO or a switch. */
  timeScale: number
  /** Which height the bump list levels to. */
  levelTarget: LevelTarget
  /** Fallback display precision for a rig with none of its own (1 = nearest inch, 8 = eighths). */
  denom: number
}

interface State {
  rigId: string
  sessions: Record<string, Session>
  settings: Record<string, RigSettings>
  /** Per rig: each winch's selector switch (1 up, 0 off, -1 down). Missing = all up. */
  winchSwitch: Record<string, Switch[]>
  /** Undo / redo stacks per rig (not persisted). */
  past: Record<string, Session[]>
  future: Record<string, Session[]>
  ui: Ui
  selected: number | null
  /** What has been typed for the selected winch since it was picked (not persisted). */
  entryText: string
  sheet: SheetName
  /** Paddle is being held right now. */
  running: boolean

  setRig(id: string): void
  select(i: number | null): void
  setEntryText(text: string): void
  openSheet(s: SheetName): void
  setUi(patch: Partial<Ui>): void
  setEntry(i: number, inches: number | null): void
  setAll(inches: number): void
  simStep(dirs: Switch[], dtSec: number): void
  setRunning(running: boolean): void
  setSwitch(i: number, sw: Switch): void
  setAllSwitches(sw: Switch): void
  /** One tap on a winch's local switch: run that winch alone by the rig's bump distance. */
  bump(i: number, dir: Direction): void
  /** Scale model: laser heights for each tower (null = no reading), folded in as measurements. */
  setLive(heightsIn: (number | null)[]): void
  /** Scale model: close out the stop before real motors move. Everything until the next one undoes as a step. */
  liveRunStart(): void
  /** Scale model: the paddle clock while real motors run. */
  liveRun(dirs: Switch[], dtSec: number): void
  undo(): void
  redo(): void
  masterReset(): void
  newLift(): void
  /** Pretend the bump list was done: heights jump to level and the stop is logged. */
  applyCorrection(target: LevelTarget): void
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
    bumpIn: s.bumpIn ?? base.bumpIn,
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

export function winchSwitches(rig: Rig, stored: Switch[] | undefined): Switch[] {
  return stored && stored.length === rig.towers.length ? stored : rig.towers.map(() => 1)
}

/** Sign of a run for the log: 1 / -1 when every moving winch went the same way, else 0 (mixed). */
const runSign = (dirs: Switch[]): Direction | 0 => {
  const moving = dirs.filter(Boolean)
  return moving.length && moving.every((d) => d === moving[0]) ? moving[0] : 0
}
const afterRun = (s: Session, heightsIn: number[], seconds: number, dirs: Switch[]): Session => ({
  ...s,
  predictedIn: heightsIn,
  runSeconds: s.runSeconds + seconds,
  dir: s.runSeconds > 0 && s.dir !== runSign(dirs) ? 0 : runSign(dirs),
  soloRun: s.soloRun || !dirs.every((d) => d === dirs[0]),
})

/** Slider ranges for the 3D magnifier and the sim clock. */
export const MAGNIFY_MAX = 20
/** Sim clock runs at least 5x real time; the slider steps by 5 up to 50x. */
export const TIME_SCALE_MIN = 5
export const TIME_SCALE_MAX = 50
export const TIME_SCALE_STEP = 5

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

      /**
       * Close out a stop: the heights on screen become the new baseline. With RECORD DATA on, the stop
       * is kept and the sim learns from what was measured; with it off, nothing is learned.
       */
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
        const recording = isRecording()
        if (recording) recordStop(get().rigId, entry)
        return {
          ...session,
          baselineIn: heightsIn,
          predictedIn: heightsIn,
          enteredIn: heightsIn.map(() => null),
          runSeconds: 0,
          dir: 0,
          soloRun: false,
          // Individual bumps say nothing about how the winches track each other on a master run.
          calibration: recording && learn && ran && !session.soloRun ? calibrate(session.calibration, session.baselineIn, session.predictedIn, session.enteredIn) : session.calibration,
          log: [...session.log, entry].slice(-50),
        }
      }
      /** The paddle always starts from reality: fold pending measurements in before moving. */
      const readyToRun = (session: Session): Session =>
        session.enteredIn.some((e) => e !== null) ? committed(session, '', true) : session

      return {
        rigId: defaultRigId,
        sessions: {},
        settings: {},
        winchSwitch: {},
        past: {},
        future: {},
        ui: { view: 'iso', viewNonce: 0, exaggeration: 5, timeScale: TIME_SCALE_MIN, levelTarget: 'median', denom: 1 },
        selected: null,
        entryText: '',
        sheet: null,
        running: false,

        setRunning: (running) => {
          if (running) runCounter++
          set({ running })
        },
        setRig: (id) => set({ rigId: id, selected: null, entryText: '' }),
        select: (i) => set({ selected: i, entryText: '' }),
        setEntryText: (entryText) => set({ entryText }),
        openSheet: (sheet) => set({ sheet, selected: null }),
        setUi: (patch) => set((st) => ({ ui: { ...st.ui, ...patch } })),
        setSwitch: (i, sw) => set((st) => {
          const c = ctx()
          const cur = winchSwitches(c.rig, st.winchSwitch[c.rigId])
          return { winchSwitch: { ...st.winchSwitch, [c.rigId]: cur.map((v, k) => (k === i ? sw : v)) } }
        }),
        setAllSwitches: (sw) => set((st) => {
          const c = ctx()
          return { winchSwitch: { ...st.winchSwitch, [c.rigId]: c.rig.towers.map(() => sw) } }
        }),
        bump: (i, dir) => {
          get().setSwitch(i, dir)
          edit(null, (session, c) => {
            const dirs = c.rig.towers.map((_, k): Switch => (k === i ? dir : 0))
            const s = readyToRun(session)
            const r = runTravel(c.model, s.predictedIn, dirs, c.rig.bumpIn)
            return afterRun(s, r.heightsIn, r.seconds, dirs)
          })
        },
        /** Back to a roof on the deck: heights, log, winch switches and camera. Setup and learned speeds are kept. */
        masterReset: () => {
          edit(null, (s, c) => ({ ...freshSession(c.rig), calibration: s.calibration }))
          const c = ctx()
          set((st) => ({
            winchSwitch: { ...st.winchSwitch, [c.rigId]: c.rig.towers.map(() => 1) },
            selected: null,
            ui: { ...st.ui, view: 'iso', viewNonce: st.ui.viewNonce + 1, timeScale: TIME_SCALE_MIN },
          }))
        },
        undo: () => travel('past', 'future'),
        redo: () => travel('future', 'past'),

        setEntry: (i, inches) => edit(`entry:${i}`, (s) => ({ ...s, enteredIn: s.enteredIn.map((e, k) => (k === i ? inches : e)) })),
        setAll: (inches) => edit(null, (s) => ({ ...s, enteredIn: s.enteredIn.map(() => inches) })),
        setLive: (live) => edit(`live:${runCounter}`, (s) => {
          let changed = false
          const predictedIn = [...s.predictedIn]
          const enteredIn = s.enteredIn.map((e, i) => {
            const v = live[i]
            if (v === null || v === undefined) return e
            // The deck is the floor; a hair of laser noise below it reads as on the deck.
            const h = Math.round(Math.max(0, v) * 64) / 64
            // Ignore laser jitter under 1/32" so an idle model isn't a stream of new sessions.
            if (e !== null && Math.abs(e - h) < 1 / 32) return e
            changed = true
            // The laser is where the tower is: the run's travel readout follows it too.
            predictedIn[i] = h
            return h
          })
          return changed ? { ...s, predictedIn, enteredIn } : null
        }),
        liveRunStart: () => {
          runCounter++
          edit(`live:${runCounter}`, (s) => (s.enteredIn.some((e) => e !== null) ? committed(s, 'Live', false) : s))
        },
        liveRun: (dirs, dtSec) => edit(`live:${runCounter}`, (s) => (dirs.some(Boolean) ? afterRun(s, s.predictedIn, dtSec, dirs) : null)),
        simStep: (dirs, dtSec) => edit(`run:${runCounter}`, (session, c) => {
          if (!dirs.some(Boolean)) return null
          const s = readyToRun(session)
          return afterRun(s, step(c.model, s.predictedIn, dirs, dtSec), dtSec, dirs)
        }),
        applyCorrection: (target) => edit(null, (session) => {
          const h = displayHeights(session)
          const fix = corrections(h, target)
          const leveled = h.map((v, i) => v + fix[i])
          return committed({ ...session, predictedIn: leveled, enteredIn: leveled.map(() => null), runSeconds: 0 }, `Leveled to ${target} (sim)`, false)
        }),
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
      version: 1,
      migrate: migratePersisted,
      partialize: (st) => ({ rigId: st.rigId, sessions: st.sessions, settings: st.settings, winchSwitch: st.winchSwitch, ui: st.ui }),
      merge: (saved, current) => {
        const persisted = (saved ?? {}) as Partial<State>
        const ui = { ...current.ui, ...persisted.ui }
        // Older saves could hold a slower clock than the slider now allows.
        ui.timeScale = Math.max(TIME_SCALE_MIN, ui.timeScale)
        return { ...current, ...persisted, ui }
      },
    },
  ),
)

/**
 * v0 -> v1: EDCO towers were stored upstage row first (US1-6, DS1-6); they are now numbered
 * 1-12 downstage first, so every per-tower array in a saved session swaps halves. The old
 * x50 stretch is gone too.
 */
function migratePersisted(saved: unknown, from: number): Partial<State> {
  const st = (saved ?? {}) as Partial<State> & { ui?: Partial<Ui> }
  if (from < 1) {
    const swap = <T,>(v: T[] | null | undefined) => (Array.isArray(v) && v.length === 12 ? [...v.slice(6), ...v.slice(0, 6)] : v)
    const s = st.sessions?.['edco-stage2']
    if (s) {
      st.sessions = {
        ...st.sessions,
        'edco-stage2': {
          ...s,
          baselineIn: swap(s.baselineIn)!, predictedIn: swap(s.predictedIn)!, enteredIn: swap(s.enteredIn)!, calibration: swap(s.calibration)!,
          log: (s.log ?? []).map((e) => ({ ...e, heightsIn: swap(e.heightsIn)!, entered: swap(e.entered)!, predictedIn: swap(e.predictedIn) ?? null })),
        },
      }
    }
    const sw = st.winchSwitch?.['edco-stage2']
    if (sw) st.winchSwitch = { ...st.winchSwitch, 'edco-stage2': swap(sw)! }
    if (st.ui && !(st.ui.exaggeration! >= 1 && st.ui.exaggeration! <= MAGNIFY_MAX)) st.ui = { ...st.ui, exaggeration: 5 }
  }
  return st
}

/** Display precision for the active rig: its own setting, the rig file's default, then the old global one. */
export const activeDenom = (s: Pick<State, 'rigId' | 'settings' | 'ui'>) => s.settings[s.rigId]?.denom ?? getRig(s.rigId).displayDenom ?? s.ui.denom

// The formatters read the precision straight from the store so every length on screen agrees.
setDisplayDenom(activeDenom(useStore.getState()))
useStore.subscribe((s) => setDisplayDenom(activeDenom(s)))

/** One-letter prefix for a lifter's name on the paddle and pad: W9 on a winch roof, M9 on a motor roof. */
export const liftTag = (rig: Rig) => (rig.lift === 'motor' ? 'M' : 'W')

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
  const switches = winchSwitches(rig, useStore((s) => s.winchSwitch[rigId]))
  return { rig, session, settings: settings ?? {}, model: simModel(rig, settings?.loads, session.calibration), switches }
}
