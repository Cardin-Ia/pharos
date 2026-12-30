# Licenses

Pharos itself is under the MIT license, in `LICENSE`.

## Made for Pharos, under the same MIT license

No outside models, textures, pictures or recordings are used.

- **The four buddies**, Wick, Gus, Pinch and Bob: 3D figures built from code in `src/buddies`. Their pixel sheets and portraits in `public/buddies` are drawn from those figures by `scripts/make-sprites.mjs`.
- **The lighthouse** in 3D and as pixel art, the lens, and the shader backgrounds Aurora, Contours, Radar and Flags: `src/backgrounds`.
- **The app icon**: `scripts/make-icons.mjs`.
- **All sounds**: made on the fly in `src/core/sound.ts`.

## Fonts, all under the SIL Open Font License 1.1

Archivo, Barlow, Barlow Condensed, Figtree, Fredoka, Hanken Grotesk, Marcellus, Martian Mono, Mona Sans, Nunito, Outfit, Pixelify Sans, Shantell Sans, Unbounded, Young Serif. Packaged by Fontsource.

## Code that ships in the app

| Package | License |
| --- | --- |
| react, react-dom, scheduler, use-sync-external-store | MIT |
| three, @react-three/fiber | MIT |
| motion | MIT |
| zustand | MIT |
| react-grid-layout, react-draggable, react-resizable | MIT |
| cmdk and the Radix UI pieces it uses | MIT |
| fzstd | MIT |
| qrcode | MIT |
| @noble/ciphers, @noble/curves, @noble/hashes | MIT |
| lucide-react (icons) | ISC |
| @paper-design/shaders, @paper-design/shaders-react (God rays and Mesh backgrounds) | Apache-2.0 |
| ical.js | MPL-2.0, used unchanged |
| onnxruntime-web, runs the natural voices | MIT |
| Electron, desktop app only | MIT, with Chromium's own notices in the app folder |

The full text of each license is in that package's folder under `node_modules` after `npm install`.

## The natural voices, downloaded only by those who turn them on

| What | License |
| --- | --- |
| [Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M), model and voices by hexgrad, as converted in [Kokoro-82M-v1.0-ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) | Apache-2.0 |
| The American word lists of [Misaki](https://github.com/hexgrad/misaki), which also shaped `src/buddies/pronounce.ts` | Apache-2.0 |

They are fetched unchanged from huggingface.co and cdn.jsdelivr.net and are not part of the app's own files.

## Data

Weather and place search come from [Open-Meteo](https://open-meteo.com/), under CC BY 4.0. The app names it wherever the weather is shown.
