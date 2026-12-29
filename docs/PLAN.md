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

**Not opened.** These sites on the list refused an automated visit, so nothing here is based on them: Uiverse, Blender, Poly Pizza, Meshy, Tripo, Smithsonian 3D, Shadertoy, Awwwards, Land-book, Siteinspire, Lapa Ninja, Behance, Codrops, CodePen, Unsplash and Pexels.

**Decisions made along the way**

- Everything is saved in the browser's own database (IndexedDB), because several windows write at once and pictures are too big for local storage.
- Buttons with several steps run on the web too. Only a step a browser cannot do, such as opening an app or running a command, needs the desktop app.
- Commands whose effect cannot be read from their text ask before running unless that is turned off for the button. Ones that look destructive always ask.
- Prices belong to a company and a model together, so two companies can use the same model name.
- The phone page comes over plain HTTP on the home network. A certificate for a private address would mean a browser warning on every phone. Everything after that is encrypted by the app itself: the QR code or the six digits start a password-based key exchange (CPace), which gives each device its own key, and each connection gets fresh keys from that. A message that was changed or sent before is refused. Listening does not help anybody, and neither does trying codes. Somebody who can change the page on its way to the phone is not stopped by this, and Settings says so.
- The website reaches the desktop app at 127.0.0.1 with the same exchange. It is off by default, answers only the address Pharos is published at, and asks on the computer before a browser is paired.
- A paired device sends the id of a button, never what is in it. It can also tick and add tasks, add notes and reminders, start the timer and answer signals.
- Two browsers cannot find each other without a server. So a phone stays in step only with the desktop app. Without it there is a copy by QR code, which holds the data itself.
- Windows and Mac installers are made, installed and started by GitHub on real machines.

## Version 2

It ships as 2.0.0, because 1.0.0 is already out and stays as it is. Nothing is tagged or released before every phase is done and both installers are built from the final commit.

**Phase 0, decided while fixing what was broken**

- *Quiet hours.* What the person set themselves (reminders, timers, dated tasks, a snoozed signal, a test) carries a mark that only the app can give, and nothing holds it. Everything else waits and comes back as one summary. Ending quiet hours early lasts until the next time they start.
- *Deadlines at night.* "In 2 days" does not wake anybody. Only the last alert of a deadline is urgent and comes through. A dated task or a reminder rings at its time. Reminders from an imported copy ring too, since the person agreed to bring them in. What a phone press sends is held like everything from outside.
- *Sounds.* Reminders and timers make a sound even when other sounds are off, with a switch of its own.
- *Command bar.* It looks for a question first, then for a clear command. For anything else it offers choices, and Enter does nothing until one is picked.
- *Dragging widgets.* The page is always worked out from how it was when the card was picked up. Several places near the pointer are tried, and the one that moves the fewest others and leaves the fewest holes wins. What shows while dragging is what stays.
- *Undo* lasts until the app closes. It is kept in memory, not saved. It only takes back its own step: what another window added or removed since stays that way.
- *Buddy.* It stands only on a stretch of floor as wide as its body with nothing on it. Without one it waits, small, in the bar at the top, where a place is kept free for it. If that place is taken too, it steps out of sight and still brings what comes in.
- *Demo.* The label is a strip that takes its own room above the page. Connections shows the real page, switched off.
- *Setup.* Five steps, each can be passed over, and each choice counts at once. At the end it offers to leave out widgets that have nothing to show yet.

**Phase 1, decided along the way**

- *Reminders* are read from plain language on the device, and can repeat or go by the date of a task or a deadline. A repeat that was missed rings once and moves to its next time ahead. More than two that were missed arrive as one signal with a list. A reminder for something that is done waits, in case it is opened again before its time.
- *What can wake a closed website.* Nothing, without a push server. The app says so and makes a calendar file instead, with an alarm for each item. A monthly reminder on the 29th or 30th becomes two entries, because calendars skip short months.
- *Offline.* A small worker keeps the files of the app and nothing else. The parts needed to start come first, the rest once the page is quiet. A new version is offered, never loaded by itself.
- *Rules* run in one window at a time. Only the clock and opening Pharos can start an app, a file, a website or a command by themselves. Every other trigger might come from outside, also through a second rule, so it brings a button to press. A rule stops after six runs in a minute.
- *Statistics* count what is on record and say "No data" for what is not. A finish date is never guessed. GitHub's public feed goes back 90 days, so nothing older is shown.
- *Backups* stay on the device: one for each of the last seven days, one made by hand, and one from right before an import or a restore. Keys are never in them.
- *Settings of a widget* are kept only when they differ from how it comes. Closing the panel makes one step to undo.
- *Shortcuts* that belong to a browser or the system cannot be picked.
