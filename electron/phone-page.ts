/** The script and the styles of the phone page. The build script fills them in from src/phone/hosted.tsx. */
declare const __PHONE__: { js: string; css: string }
const { js, css } = typeof __PHONE__ === 'undefined' ? { js: '', css: '' } : __PHONE__

/** The whole phone page in one file, so that a phone needs nothing but this computer. */
export const phonePage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Pharos</title>
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Pharos"><meta name="theme-color" content="#04171c"><link rel="apple-touch-icon" href="/icon.png"><link rel="icon" href="/icon.png">
<style>${css}</style></head><body><div id="root"></div>
<script>${js}</script></body></html>`
