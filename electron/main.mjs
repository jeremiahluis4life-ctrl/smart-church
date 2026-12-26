// Desktop app (Windows, and a Mac test build): runs the same local server as `npm start` (phone remote, OBS, outputs) and shows it in a window.
import { app, BrowserWindow, screen, session, shell } from 'electron'
import { fileURLToPath } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import updater from 'electron-updater'
import { keepOnProjector } from './projector.mjs'

const PORT = (process.env.PORT ||= '5174')
const home = `http://localhost:${PORT}/`
// No background slowdown: the presenter keeps listening (and countdowns keep time) while another window is in front.
const win = { backgroundColor: '#0b0d12', autoHideMenuBar: true, webPreferences: { backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }, icon: fileURLToPath(new URL('../build/icon.png', import.meta.url)) }

const isObs = url => new URL(url).searchParams.get('for') === 'obs'
// Windows stops drawing a window that others cover, and OBS would film a frozen picture.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
/** Every output fills its display: the one asked for with left/top, else the projector on the second display, the stage on a third, and otherwise the main one. */
function onScreen(url, features = '') {
  const f = Object.fromEntries(features.split(',').map(kv => kv.trim().split('=')))
  const view = new URL(url).searchParams.get('view')
  if (view === 'stream') return { show: false, useContentSize: true, enableLargerThanScreen: true, minimizable: false } // films itself out of sight, see src/Broadcast.tsx
  if (isObs(url)) return { width: 1280, height: 720, useContentSize: true, minimizable: false } // OBS films it, so it is never minimised
  if (!['output', 'stage', 'lower'].includes(view)) return {}
  const main = screen.getPrimaryDisplay(), others = screen.getAllDisplays().filter(x => x.id !== main.id)
  const d = f.left !== undefined ? screen.getDisplayNearestPoint({ x: Number(f.left) + 10, y: Number(f.top) + 10 }) : others[['output', 'stage'].indexOf(view)] ?? main
  return { x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height, fullscreen: true }
}

const isStream = url => url.startsWith(home) && new URL(url).searchParams.get('view') === 'stream'
/** Filming may only start with a click; the operator's click on Start stream is passed on here. */
function startStream(o) {
  o.webContents.on('did-finish-load', async () => {
    try {
      await o.webContents.executeJavaScript('new Promise(ok => { const t = setInterval(() => { if (window.scGo) { clearInterval(t); ok() } }, 50) })')
      await o.webContents.executeJavaScript('scGo()', true)
    } catch { /* closed already */ }
  })
}

function open() {
  const w = new BrowserWindow({ ...win, width: 1440, height: 900, minWidth: 900, minHeight: 600, title: 'SMΛT Church' })
  // Projector, stage and lower-third windows open as app windows; any other site opens in the browser.
  w.webContents.setWindowOpenHandler(({ url, features }) => url.startsWith(home) ? { action: 'allow', overrideBrowserWindowOptions: { ...win, ...onScreen(url, features) } } : (shell.openExternal(url), { action: 'deny' }))
  const onProjector = keepOnProjector(screen)
  w.webContents.on('did-create-window', (o, { url }) => (isStream(url) ? startStream(o) : isObs(url) || onProjector(o)))
  w.webContents.on('did-create-window', o => o.webContents.on('before-input-event', (_e, k) => { if (k.type === 'keyDown' && k.key === 'Escape' && o.isFullScreen()) o.setFullScreen(false) })) // F11 fills it again
  w.on('closed', () => app.quit()) // the projector and stage windows close with the presenter
  w.maximize()
  w.loadURL(home)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { const [w] = BrowserWindow.getAllWindows(); if (w) { w.restore(); w.focus() } })
  app.on('window-all-closed', () => app.quit())
  // A page that crashed (often: out of memory) stays black for good: open it again, everything on it was saved. The pause is for a page that crashes every time.
  app.on('render-process-gone', (_e, page, { reason }) => { if (reason !== 'clean-exit') setTimeout(() => page.isDestroyed() || page.reload(), 1000) })
  app.whenReady().then(async () => {
    // one PIN per computer, kept across launches, so phones paired last Sunday still work
    const pinFile = join(app.getPath('userData'), 'remote-pin.txt')
    try { process.env.SC_PIN ||= readFileSync(pinFile, 'utf8').trim() } catch {}
    const { ready, PIN } = await import('../server.mjs')
    try { writeFileSync(pinFile, PIN) } catch {}
    // The stream window may film itself and nothing else; no other page may film at all.
    session.defaultSession.setDisplayMediaRequestHandler((ask, answer) => (ask.frame && isStream(ask.frame.url) ? answer({ video: ask.frame, audio: ask.frame }) : answer({})))
    await ready // if the port is taken, the window opens whatever is serving it (usually SMΛT Church started with npm start)
    open()
    // Updates: download new releases from GitHub in the background and install them the next time the app closes.
    // shortcut: no automatic updates on Mac, they only work once the app is signed with an Apple developer account
    if (app.isPackaged && process.platform !== 'darwin') {
      const check = () => updater.autoUpdater.checkForUpdatesAndNotify().catch(() => {}) // offline or GitHub down: try again later
      check()
      setInterval(check, 4 * 60 * 60 * 1000)
    }
  })
}
