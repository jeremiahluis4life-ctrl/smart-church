import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fonts are bundled, not loaded from a CDN, so the app works offline.
import '@fontsource-variable/onest'
import '@fontsource-variable/literata'
import './index.css'
import App from './App.tsx'
import { Broadcast } from './Broadcast'
import { openLatest } from './latest'
import { Safe } from './Safe'
import { Lower, Output, Remote, Stage } from './views'

// A hidden window (see .doc-hidden in the CSS) pauses its animations.
const syncHidden = () => document.documentElement.classList.toggle('doc-hidden', document.hidden)
document.addEventListener('visibilitychange', syncHidden)
syncHidden()

// A file dropped where nothing takes it must not make the browser leave the app and open the file. Media sets its own effect after this.
for (const type of ['dragover', 'drop'] as const) addEventListener(type, e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'none' } })

const view = new URLSearchParams(location.search).get('view')
const views = { output: [Output, 'Projector'], stage: [Stage, 'Stage'], lower: [Lower, 'Lower third'], remote: [Remote, 'Remote'], stream: [Broadcast, 'Stream'] } as const
const [View, name] = views[view as keyof typeof views] ?? [App, '']
document.title = name ? `SMΛT Church · ${name}` : 'SMΛT Church'

if (view !== 'stream') void openLatest()
createRoot(document.getElementById('root')!).render(<StrictMode><Safe quiet={!!name}><View /></Safe></StrictMode>)
