// Desktop app (Windows, and a Mac test build): runs the same local server as `npm start` (phone remote, OBS, outputs) and shows it in a window.
import { app, BrowserWindow, screen, shell } from 'electron'
import { fileURLToPath } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import updater from 'electron-updater'
import { keepOnProjector } from './projector.mjs'

const PORT = (process.env.PORT ||= '5174')
const home = `http://localhost:${PORT}/`
// No background slowdown: the presenter keeps listening (and countdowns keep time) while another window is in front.
const win = { backgroundColor: '#0b0d12', autoHideMenuBar: true, webPreferences: { backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }, icon: fileURLToPath(new URL('../build/icon.png', import.meta.url)) }

/** A window asked for with left/top and 'fullscreen' (Outputs › a screen) fills that display. */
function onScreen(features = '') {
  const f = Object.fromEntries(features.split(',').map(kv => kv.trim().split('=')))
  if (!('fullscreen' in f) || f.left === undefined) return {}
  const d = screen.getDisplayNearestPoint({ x: Number(f.left) + 10, y: Number(f.top) + 10 })
  return { x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height, fullscreen: true }
}

function open() {
  const w = new BrowserWindow({ ...win, width: 1440, height: 900, minWidth: 900, minHeight: 600, title: 'SMΛT Church' })
  // Projector, stage and lower-third windows open as app windows; any other site opens in the browser.
  w.webContents.setWindowOpenHandler(({ url, features }) => url.startsWith(home) ? { action: 'allow', overrideBrowserWindowOptions: { ...win, ...onScreen(features) } } : (shell.openExternal(url), { action: 'deny' }))
  w.webContents.on('did-create-window', keepOnProjector(screen))
  w.on('closed', () => app.quit()) // the projector and stage windows close with the presenter
  w.maximize()
  w.loadURL(home)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { const [w] = BrowserWindow.getAllWindows(); if (w) { w.restore(); w.focus() } })
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(async () => {
    // one PIN per computer, kept across launches, so phones paired last Sunday still work
    const pinFile = join(app.getPath('userData'), 'remote-pin.txt')
    try { process.env.SC_PIN ||= readFileSync(pinFile, 'utf8').trim() } catch {}
    const { ready, PIN } = await import('../server.mjs')
    try { writeFileSync(pinFile, PIN) } catch {}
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
