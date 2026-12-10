import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fonts are bundled, not loaded from a CDN, so the app works offline.
import '@fontsource-variable/onest'
import '@fontsource-variable/literata'
import './index.css'
import App from './App.tsx'
import { Lower, Output, Remote, Stage } from './views'

const view = new URLSearchParams(location.search).get('view')
const views = { output: [Output, 'Projector'], stage: [Stage, 'Stage'], lower: [Lower, 'Lower third'], remote: [Remote, 'Remote'] } as const
const [View, name] = views[view as keyof typeof views] ?? [App, '']
document.title = name ? `Smart Church · ${name}` : 'Smart Church'

createRoot(document.getElementById('root')!).render(<StrictMode><View /></StrictMode>)
