import { useEffect } from 'react'
import { startRun, stopRun } from '../hold'
import { getRig } from '../rigs'
import { useStore } from '../store'

const typing = (e: KeyboardEvent) => ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)

/**
 *  Up / Down     hold to run: the selected winch if one is picked, otherwise every winch switched on
 *  Left / Right  pick the previous / next winch        Esc  back to master
 *  T             switch the picked winch on or off      Shift+T  all on
 *  Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z)  undo / redo
 */
export function Hotkeys() {
  useEffect(() => {
    let runKey: string | null = null
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return
      const st = useStore.getState()
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()

      if (mod && key === 'z') { e.shiftKey ? st.redo() : st.undo(); e.preventDefault(); return }
      if (mod && key === 'y') { st.redo(); e.preventDefault(); return }
      if (mod || e.altKey || st.sheet) return

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        if (e.repeat || runKey) return
        runKey = e.key
        startRun(e.key === 'ArrowUp' ? 1 : -1)
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        const n = getRig(st.rigId).towers.length
        const step = e.key === 'ArrowRight' ? 1 : -1
        st.select(st.selected === null ? (step === 1 ? 0 : n - 1) : (st.selected + step + n) % n)
      } else if (key === 't') {
        if (e.shiftKey) st.setAllWinches(true)
        else if (st.selected !== null) st.toggleWinch(st.selected)
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === runKey) { runKey = null; stopRun() }
    }
    const blur = () => { runKey = null; stopRun() }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      stopRun()
    }
  }, [])
  return null
}
