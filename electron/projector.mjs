/**
 * Keeps projector windows on their projector. When its cable drops out, Windows moves the full-screen window over the
 * operator's own screen; it is put away instead, and goes back up by itself when the projector returns.
 */
export function keepOnProjector(screen, wait = 1000) {
  const placed = new Map() // window → { id: its display, full }
  const away = new Set()
  const here = id => screen.getAllDisplays().some(d => d.id === id)
  screen.on('display-removed', (_e, d) => {
    for (const [w, p] of placed) if (p.id === d.id && !w.isDestroyed()) {
      away.add(w)
      if (p.full) w.setFullScreen(false)
      w.minimize()
    }
  })
  screen.on('display-added', () => setTimeout(() => {
    for (const w of away) {
      if (w.isDestroyed()) { away.delete(w); continue }
      const p = placed.get(w), d = screen.getAllDisplays().find(x => x.id === p.id) ?? screen.getAllDisplays().find(x => x.id !== screen.getPrimaryDisplay().id)
      if (!d) continue
      away.delete(w); placed.set(w, { ...p, id: d.id })
      w.restore()
      w.setBounds(d.bounds)
      if (p.full) w.setFullScreen(true)
    }
  }, wait))
  return w => {
    const note = () => setTimeout(() => {
      if (w.isDestroyed() || away.has(w) || w.isMinimized()) return
      const d = screen.getDisplayMatching(w.getBounds())
      if (d.id !== screen.getPrimaryDisplay().id) placed.set(w, { id: d.id, full: w.isFullScreen() })
      else if (placed.has(w) && here(placed.get(w).id)) placed.delete(w) // moved back by hand
    }, wait)
    note()
    for (const e of ['moved', 'enter-full-screen', 'leave-full-screen']) w.on(e, note)
    w.on('closed', () => { placed.delete(w); away.delete(w) })
  }
}
