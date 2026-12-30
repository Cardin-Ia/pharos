import { listenForExtension } from './platform/extension'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './theme/fonts'
import './styles/index.css'
import { platform } from './platform'
import { ready } from './store/persist'
import { startEngine } from './engine'
import { followAddress } from './app/address'
import { App } from './app/App'
import { startOffline } from './offline'
import { Guard } from './ui/Guard'
import { exportFile } from './ui/io'
import { lookAfter } from './store/pictures'
import { usedPictures } from './ui/picture'

document.documentElement.dataset.role = platform.role
document.documentElement.dataset.os = platform.os
// Nothing is drawn or started before the saved state is in, so no default ever flashes by or gets acted on.
void ready().then(() => {
  startEngine()
  listenForExtension()
  lookAfter(usedPictures)
  followAddress()
  void startOffline()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Guard instead={() => (
        <main className="mishap">
          <h1>Pharos ran aground</h1>
          <p>Something went wrong while drawing the page. What you saved is still here.</p>
          <p className="btn-line"><button type="button" className="btn main" onClick={() => location.reload()}>Load it again</button><button type="button" className="btn" onClick={() => exportFile(true)}>Save a copy of my data</button></p>
        </main>
      )}><App /></Guard>
    </StrictMode>,
  )
})
