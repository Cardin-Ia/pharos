# Plan

**The idea.** Pharos is a lookout. A lamp on the horizon keeps watch, and when something needs you, its beam sweeps across the screen and a buddy brings the message. The whole look comes from that: sea, sky, lamp, signal flags.

**One UI, two platforms.** React and TypeScript, built by Vite. The UI only ever talks to `src/platform`. The browser version does what a browser can. The desktop version is an Electron bridge with a fixed list of calls. Settings, layouts and notes stay on the device.

**Order of work**

1. Core logic with tests: tokens, notifications, deck rules, calendar, themes.
2. App shell, grid with stacks, widgets, notification center, deck, command palette, settings.
3. Six modes: dashboard, minimal, tray, island, side dock, deck.
4. 3D scenes, shader backgrounds and four buddies, all built in code.
5. Desktop: windows, tray, hotkeys, approved actions, encrypted keys, log reader, webhook, phone deck.
6. Icon, installers for Windows and Mac, a GitHub workflow that builds both, README.
7. Proof for every item, from a clean clone.

**Security, in one paragraph.** Buttons are run by id, never by content, so a message, a webhook or a phone can only ever point at something already saved. In the desktop app the main process keeps its own copy of every approved command, asks for approval in a system dialog that shows the exact text, and runs only that copy. Imported decks arrive switched off.

**What was picked from the design reference list, and why**

- Motion for interface animation, and three.js with React Three Fiber for 3D. One of each.
- Paper Shaders for two of the backgrounds. The rest are written for Pharos.
- Atropos and the React Bits spotlight cards for the idea of cards that lean and catch light. Written from scratch here.
- 60fps and Dark Design for how a notification should arrive and how dark surfaces should separate.
- Lucide icons, and Google Fonts through Fontsource.
- Magic UI and Animate UI for numbers and lists that move when they change, Hover.dev and Cult UI for the dock and the island that grows out of its pill. The ideas only, no code was copied.
- Bklit UI for how a chart answers the pointer.
- Poly Haven, Sketchfab and the three.js examples for how light and stone should look on the lighthouse. No model or texture was brought in.

**Not opened.** These sites on the list refused an automated visit, so nothing here is based on them: Uiverse, Blender, Poly Pizza, Meshy, Tripo, Smithsonian 3D, Shadertoy, Awwwards, Land-book, Siteinspire, Lapa Ninja, Behance, Codrops, CodePen, Unsplash and Pexels.

**Decisions made along the way**

- Everything is saved in the browser's own database (IndexedDB), because several windows write at once and pictures are too big for local storage.
- Buttons with more than one step run in the desktop app only, as the brief lists multi-step actions there.
- Commands whose effect cannot be read from their text ask before running unless that is turned off for the button. Ones that look destructive always ask.
- Prices belong to a company and a model together, so two companies can use the same model name.
- The phone deck uses plain HTTP on the home network. A certificate for a private address would mean a browser warning on every phone.
- Windows and Mac installers are made, installed and started by GitHub on real machines.
