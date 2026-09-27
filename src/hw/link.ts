import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { displayHeights, effectiveRig, useStore } from '../store'
import { formatDeltaCompact } from '../lib/units'
import { alarmPair } from './interlock'
import { armAlarm, soundAlarm } from './alarm'
import { linkQuality, prune } from './signal'
import { recordSample } from '../recorder'
import type { Switch } from '../lib/sim'
import { decode, encode, lineSplitter, type Command, type HubEvent, type HubStatus, type TowerState } from './protocol'

// The link to the scale model's hub. One connection at a time, over USB (Web Serial) or Wi-Fi
// (WebSocket). Telemetry lands in a plain map as it arrives and is pushed to the UI and the lift
// session ten times a second, so a chatty radio can't flood React.

export interface LiveTower {
  h: number
  mm: number
  s: TowerState
  d: -1 | 0 | 1
  q: number
  max: number
  mon: boolean
  /** 0 = heard directly; n = relayed by tower n. */
  via: number
  /** Share of expected reports arriving over the last few seconds, 0-100 (in the UI snapshot). */
  sig?: number
  /** Date.now() of the last report. */
  at: number
}

export type LinkStatus = 'off' | 'connecting' | 'live'

interface HwState {
  status: LinkStatus
  via: 'usb' | 'wifi' | null
  error: string | null
  hub: HubStatus | null
  /** Snapshot of the latest report per tower number, refreshed at 10 Hz. */
  towers: Record<number, LiveTower>
  /** Why the last run was stopped by the app, shown until the next run. */
  notice: string | null
  log: string[]
  /**
   * Driving the model: stop a master run when neighbours with live lasers reach the stop tolerance and
   * are getting worse. Monitor only: sound the alarm when they reach it.
   */
  interlock: boolean
  /** Monitor only on the model too (full-size rigs always are): the app never sends a motor command. */
  monitor: boolean
  /** A pair is at the stop tolerance right now (monitor alarm). */
  alarm: string | null
  wsUrl: string
}

export const useHw = create<HwState>()(
  persist(
    (): HwState => ({ status: 'off', via: null, error: null, hub: null, towers: {}, notice: null, log: [], interlock: true, monitor: false, alarm: null, wsUrl: 'ws://selfriser-hub.local:81' }),
    { name: 'selfriser-hw', partialize: (s) => ({ interlock: s.interlock, monitor: s.monitor, wsUrl: s.wsUrl }) },
  ),
)

/** A tower that hasn't reported in this long is treated as unplugged. */
export const STALE_MS = 1000
/** RUN frames go out this often while a run is held; the towers' deadman is 400 ms. */
const RUN_EVERY_MS = 100

interface Transport {
  write(text: string): void
  close(): Promise<void>
}
let transport: Transport | null = null
const reports = new Map<number, LiveTower>()
/** Per tower number: when recent reports arrived, and when it was first heard this connection. */
const arrivals = new Map<number, number[]>()
const firstSeen = new Map<number, number>()
let lastRunSent = 0

export const hwLive = () => useHw.getState().status === 'live' && transport !== null

export function send(cmd: Command) {
  // Belt and braces: in monitor mode no motion command leaves the app, whoever asks.
  if ((cmd.t === 'run' || cmd.t === 'goto') && monitorMode()) return
  transport?.write(encode(cmd))
}

/** One frame of a held run. Call every animation frame; it throttles itself. */
export function sendRun(dirs: Switch[]) {
  const now = performance.now()
  if (now - lastRunSent < RUN_EVERY_MS) return
  lastRunSent = now
  send({ t: 'run', d: dirs })
}

export function sendStop() {
  lastRunSent = 0
  send({ t: 'stop' })
}

/** Tower number for rig tower index i. */
export const towerNumber = (i: number) => i + 1

/** Report for rig tower index i, if it is recent and the laser is reading. */
export function freshReport(i: number, now = Date.now()): LiveTower | null {
  const r = reports.get(towerNumber(i))
  return r && now - r.at < STALE_MS && r.s !== 'nosensor' ? r : null
}

export const liveMask = (n: number, now = Date.now()) => Array.from({ length: n }, (_, i) => freshReport(i, now) !== null)

/**
 * Monitor only: the app measures and never sends RUN / GOTO. Always on a full-size rig, on the model
 * when switched on in LINK, and whenever a tower reports it was built without motor outputs.
 */
export function monitorMode(): boolean {
  if (!activeRig().hardwareControl || useHw.getState().monitor) return true
  return [...reports.values()].some((r) => r.mon && Date.now() - r.at < STALE_MS)
}

/** The same, for components: re-renders on the 10 Hz snapshot. */
export function useMonitorMode(): boolean {
  const rigControl = useStore((s) => !!effectiveRig(s.rigId, s.settings[s.rigId]).hardwareControl)
  const monitor = useHw((s) => s.monitor)
  const monTower = useHw((s) => Object.values(s.towers).some((r) => r.mon && Date.now() - r.at < STALE_MS))
  return !rigControl || monitor || monTower
}

function onEvent(e: HubEvent) {
  if (e.t === 'tel') {
    const now = Date.now()
    reports.set(e.n, { h: e.h, mm: e.mm, s: e.s, d: e.d, q: e.q, max: e.max, mon: e.mon, via: e.via, at: now })
    if (!firstSeen.has(e.n)) firstSeen.set(e.n, now)
    const list = arrivals.get(e.n) ?? []
    list.push(now)
    arrivals.set(e.n, prune(list, now))
  } else if (e.t === 'hub') {
    useHw.setState({ hub: e })
  } else {
    useHw.setState((s) => ({ log: [...s.log, e.m].slice(-30) }))
  }
}

const activeRig = () => {
  const st = useStore.getState()
  return effectiveRig(st.rigId, st.settings[st.rigId])
}

/** Keep the towers' top soft limit on the rig's max trim. */
function pushLimits() {
  send({ t: 'cfg', n: 0, max: activeRig().maxTrimFt * 12 })
}

let pump: number | null = null
let unsubscribe: (() => void) | null = null
let lastBeep = 0

/** Monitor only: keep the alarm in step with the lasers, and beep every few seconds while it holds. */
function checkAlarm(now: number) {
  const st = useStore.getState()
  const session = st.sessions[st.rigId]
  const rig = activeRig()
  const trip = monitorMode() && useHw.getState().interlock && session ? alarmPair(rig, displayHeights(session), liveMask(rig.towers.length, now)) : null
  if (!trip) {
    if (useHw.getState().alarm) useHw.setState({ alarm: null })
    return
  }
  const label = (id: string) => rig.towers.find((t) => t.id === id)?.label ?? id
  const text = `STOP: ${label(trip.a)}-${label(trip.b)} are ${formatDeltaCompact(Math.abs(trip.diffIn)).replace('+', '')} apart`
  if (useHw.getState().alarm !== text) useHw.setState({ alarm: text })
  if (now - lastBeep > 3000) {
    lastBeep = now
    soundAlarm()
  }
}

function attached(t: Transport, via: 'usb' | 'wifi') {
  transport = t
  reports.clear()
  arrivals.clear()
  firstSeen.clear()
  useHw.setState({ status: 'live', via, error: null, hub: null, towers: {}, notice: null })
  send({ t: 'stop' })
  pushLimits()
  let lastMax = activeRig().maxTrimFt
  unsubscribe = useStore.subscribe(() => {
    const max = activeRig().maxTrimFt
    if (max !== lastMax) { lastMax = max; pushLimits() }
  })
  pump = window.setInterval(() => {
    const now = Date.now()
    useHw.setState({
      towers: Object.fromEntries([...reports].map(([n, r]) => [n, { ...r, sig: linkQuality(prune(arrivals.get(n) ?? [], now), now, firstSeen.get(n) ?? now) }])),
    })
    const rig = activeRig()
    const live = rig.towers.map((_, i) => freshReport(i, now)?.h ?? null)
    useStore.getState().setLive(live)
    recordSample(useStore.getState().rigId, live, now)
    checkAlarm(now)
  }, 100)
}

function detached(error: string | null) {
  if (pump !== null) clearInterval(pump)
  pump = null
  unsubscribe?.()
  unsubscribe = null
  transport = null
  reports.clear()
  arrivals.clear()
  firstSeen.clear()
  useHw.setState({ status: 'off', via: null, error, hub: null, towers: {}, alarm: null })
}

export async function disconnect() {
  const t = transport
  if (!t) return
  send({ t: 'stop' })
  detached(null)
  await t.close().catch(() => {})
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err))

export const hasWebSerial = () => typeof navigator !== 'undefined' && 'serial' in navigator

/** Pick the hub's USB port (Chrome / Edge on a computer or Android). */
export async function connectUsb() {
  armAlarm()
  if (!hasWebSerial()) {
    useHw.setState({ error: 'This browser has no Web Serial. Use Chrome or Edge on a computer or Android, or the Wi-Fi hub.' })
    return
  }
  await disconnect()
  useHw.setState({ status: 'connecting', error: null })
  let port: SerialPort
  try {
    port = await navigator.serial.requestPort()
    await port.open({ baudRate: 115200 })
  } catch (err) {
    useHw.setState({ status: 'off', error: (err as DOMException)?.name === 'NotFoundError' ? null : message(err) })
    return
  }
  const reader = port.readable!.getReader()
  const writer = port.writable!.getWriter()
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()
  const split = lineSplitter((line) => { const e = decode(line); if (e) onEvent(e) })
  let closing = false
  const t: Transport = {
    write: (text) => { writer.write(encoder.encode(text)).catch(() => {}) },
    close: async () => {
      closing = true
      await reader.cancel().catch(() => {})
      await writer.close().catch(() => {})
      await port.close().catch(() => {})
    },
  }
  attached(t, 'usb')
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      split(decoder.decode(value, { stream: true }))
    }
  } catch (err) {
    if (!closing) detached(`USB hub dropped: ${message(err)}`)
  } finally {
    reader.releaseLock()
  }
  if (!closing && transport === t) detached('USB hub disconnected')
}

/** Connect to a Wi-Fi hub. Browsers only allow ws:// from a page served over http (npm run dev). */
export async function connectWifi(url: string) {
  armAlarm()
  await disconnect()
  useHw.setState({ status: 'connecting', error: null, wsUrl: url })
  let ws: WebSocket
  try {
    ws = new WebSocket(url)
  } catch (err) {
    const https = location.protocol === 'https:' && url.startsWith('ws:')
    useHw.setState({ status: 'off', error: https ? 'This page is on https, so the browser blocks ws://. Open the app from npm run dev (http) on the same Wi-Fi, or use USB.' : message(err) })
    return
  }
  const split = lineSplitter((line) => { const e = decode(line); if (e) onEvent(e) })
  let t: Transport | null = null
  ws.onopen = () => {
    t = { write: (text) => { if (ws.readyState === WebSocket.OPEN) ws.send(text) }, close: async () => ws.close() }
    attached(t, 'wifi')
  }
  ws.onmessage = (m) => split(String(m.data) + '\n')
  ws.onclose = () => {
    if (t && transport === t) detached('Wi-Fi hub disconnected')
    else if (!t) useHw.setState({ status: 'off', error: `Could not reach ${url}` })
  }
}
