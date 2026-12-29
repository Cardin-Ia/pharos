// Draws the app icon from one SVG: the three-tier tower with its lamp lit. Run with: npm run icons
import { mkdirSync, writeFileSync } from 'node:fs'
import pngToIco from 'png-to-ico'
import sharp from 'sharp'

const tower = 'M382 806 424 566h176l42 240zM446 536l18-150h96l18 150zM470 360V238h84v122z'
const roof = 'M512 168 568 240H456z'
/** `inset` leaves the margin Mac icons are drawn with. `full` fills the square, for phones that cut their own shape. */
const icon = ({ inset = 0, full = false } = {}) => {
  const s = (1024 - inset * 2) / 1024
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#031216"/><stop offset=".62" stop-color="#0c3a41"/><stop offset="1" stop-color="#14555a"/></linearGradient>
    <linearGradient id="r" x1="0" x2="1"><stop offset="0" stop-color="#ffd98a"/><stop offset="1" stop-color="#ffc861" stop-opacity=".12"/></linearGradient>
    <linearGradient id="l" x1="1" x2="0"><stop offset="0" stop-color="#ffd98a" stop-opacity=".9"/><stop offset="1" stop-color="#ffc861" stop-opacity=".06"/></linearGradient>
    <linearGradient id="stone" x1="0" x2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset=".55" stop-color="#e9e4d8"/><stop offset="1" stop-color="#a9b3ae"/></linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#ffe3a1" stop-opacity=".85"/><stop offset="1" stop-color="#ffc861" stop-opacity="0"/></radialGradient>
    <clipPath id="c"><rect width="1024" height="1024" rx="${full ? 0 : 228}"/></clipPath>
  </defs>
  <g transform="translate(${inset} ${inset}) scale(${s})" clip-path="url(#c)">
    <rect width="1024" height="1024" fill="url(#sky)"/>
    <path d="M540 292 1024 96v392L540 336z" fill="url(#r)"/><path d="M484 292 0 190v248l484-102z" fill="url(#l)"/>
    <circle cx="512" cy="312" r="230" fill="url(#glow)"/>
    <path d="M0 800q128-44 256 0t256 0 256 0 256 0v224H0z" fill="#07262b"/>
    <path d="M410 536h204v32H410zM448 358h128v30H448z" fill="#c9b27c"/><path d="${tower}" fill="url(#stone)"/><path d="${roof}" fill="#fffaf0"/>
    <rect x="484" y="278" width="56" height="70" rx="8" fill="#ffc861"/>
    <path d="M0 866q128-40 256 0t256 0 256 0 256 0v158H0z" fill="#041a1e"/>
  </g></svg>`
}
/** One flat shape, for a menu bar that colors it itself, and with a lamp color for the Windows tray. */
const flat = (ink, lamp) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="M27 11.5 48 4v15L27 14z" fill="${lamp}"/><path d="M21 11.5 0 7v11l21-4z" fill="${lamp}"/><path d="M13 45l3-15h16l3 15zM18 27.5l1.200-9.500h9.600l1.200 9.500zM20 15.600V9.800h8v5.800zM24 2.500 29 8H19z" fill="${ink}"/></svg>`

const png = (svg, size) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toBuffer()
mkdirSync('build', { recursive: true })
const out = async (file, svg, size) => writeFileSync(file, await png(svg, size))
await out('build/icon.png', icon(), 1024)
await out('build/icon-mac.png', icon({ inset: 100 }), 1024)
writeFileSync('build/icon.ico', await pngToIco(await Promise.all([16, 24, 32, 48, 64, 128, 256].map((n) => png(icon(), n)))))
await out('build/tray.png', flat('#ffffff', '#ffc861'), 16)
await out('build/tray@2x.png', flat('#ffffff', '#ffc861'), 32)
await out('build/trayTemplate.png', flat('#000', '#000'), 18)
await out('build/trayTemplate@2x.png', flat('#000', '#000'), 36)
writeFileSync('public/icon.svg', icon())
await out('public/icon-180.png', icon({ full: true }), 180)
await out('public/icon-192.png', icon(), 192)
await out('public/icon-512.png', icon(), 512)
await out('public/icon-maskable.png', icon({ full: true }), 512)
