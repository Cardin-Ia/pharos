import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './theme/fonts'
import './styles/index.css'
import { platform } from './platform'
import { ready } from './store/persist'
import { startEngine } from './engine'
import { App } from './app/App'

document.documentElement.dataset.role = platform.role
document.documentElement.dataset.os = platform.os
// Nothing is drawn or started before the saved state is in, so no default ever flashes by or gets acted on.
void ready().then(() => {
  startEngine()
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
})
