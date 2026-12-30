# Roadmap: Pharos 3

Everything asked for, and where it stands. Whoever continues (a person or an agent) starts here. Marks were set on 2026-12-30 by looking at the code and the checks. What only runs on the desktop was never tried on a real computer.
`[x]` done, `[~]` partly, `[ ]` open, `[!]` blocked by something outside the code.

Rules that hold for all of it: usable without an account or AI. Nothing is sent, deleted, bought or run without a yes. No guilt, no streak penalties. Buddies never cover text, buttons or a field being typed in. Reduced motion is respected. One assistant system behind all buddies, never one AI request per buddy. Connecting something takes one sign-in, without keys or links.

## 0 Upkeep
- [x] Second review of the 2.0.1 fixes
- [x] The spoken line of a rule that is sometimes lost

## 1 The crew
- [x] Up to 8 buddies at once (2 on a phone, 4 on a small window), one primary
- [x] 16 characters in 3D, and a pixel mode
- [x] Per buddy: nickname, look, job, own movement and chatter; own lines and own friendships
- [~] Mood, energy recovery, favorite activities and last update per buddy. No private chat transcripts. More recall in conversation is open.
- [x] Relationships: friends, best friends, rivals, partners in mischief, guardians, grown from what they did together. Relationships change greetings and activity choices
- [x] Scenes: teasing, chat, argument, helping up, prank, photobomb, catch, tag, race, play fight, trading, fishing, working, dancing, nap, party
- [x] Movement: walk on widgets, jump, get picked up and dropped, follow or flee the cursor, umbrella, snowman, footprints
- [~] Hanging from the top bar: built, never seen happening
- [~] Climb and slide, ride the move handle and watch the sunset. Still open: hide behind the lighthouse and follow the exact widget edge.
- [x] Separate controls: movement, chatter, social, mischief, help, focus, roaming. Voice can read important signals only.

## 2 Workers
- [x] Ten jobs, a crew widget with history, yes or no, and undo
- [x] Menu on a buddy: ask, jobs, play, clothes; voice input (not tried with a real microphone)
- [x] Plan the day, split a task, move what is late, sum up signals, watch builds, money, breaks and habits
- [x] Local first, connected or local AI optional
- [x] "Everyone, start my coding setup": saved routines, including the coding suggestion, by name
- [x] Editable local replies to mail and jobs on chosen weekdays at a chosen time while Pharos runs.

## 3 Models and animation
- [x] New 3D bodies with faces, blinking, breathing and hats that move
- [x] 54 actions, clips and short performances including combinations, new eye expressions and 16 walks

## 4 Wardrobe
- [x] 9 hats, 3 glasses, 4 for the neck, 10 things to hold, hats by season
- [x] Each held item has a matching short performance for roaming crew members
- [x] Outfits (hoodie, raincoat, pajamas), backpacks, clothes in pixel mode, things to unlock without penalties

## 5 Look and dashboard
- [x] 8 new themes, themes by day, night, focus and profile
- [x] Clock sizes, multi-select, bulk styling, tidy up
- [x] Command bar as the entry point; pinned and recent commands are available
- [ ] Freeform placement, alignment guides, a header with greeting and what needs attention, simpler navigation, previews in the settings

## 6 Worlds
- [x] Bedroom, reef, space station, rainy city, Japanese garden, cabin, floating islands, aquarium, harbor
- [~] Buddies living inside them, Lighthouse 2.0
- [x] The Harbor: ships for tasks, buildings from focus, mail boats, departures, buildings that open widgets

## 7 Widgets
- [x] Everyday: kanban, projects, Eisenhower, time tracker, weekly planner, workload, wheel, meetings, garden
- [x] Development: GitHub center, deployments, AI forecast, model comparison, service status, snippets
- [x] Personal: aquarium, mood, sleep, water and meals, subscriptions, finance, reading, backlog, packages, sounds, vinyl, journal, milestones, desk toys, crew
- [~] Desktop: clipboard history, network, storage, graphics card, batteries, app time, downloads, local servers. Never run on a real computer
- [ ] Volume per app, window workspaces

## 8 Desktop
- [~] Several screens, chosen pieces, full screen makes way, shortcut to hide everybody, buddies only, the crew on the overlay. Never run on a real computer
- [~] Clipboard tools, screenshot to a task, meeting mode and routines
- [ ] Sitting on windows of other apps, layouts that follow the app in front, summary of selected text, suggestions for files, routines at start and end of the day
- [x] Reviewed the Electron additions since 1583376. Decisions and limits in PLAN.md.

## 9 Web and phone
- [x] Everybody aboard (crew drawer, also on the phone), swipe between pages, encrypted sync by file, browser extension
- [~] Long press, one hand, a simpler phone home, offline assistant
- [ ] Jobs for the desktop crew from the paired phone, a pop-out with the whole crew (only the main buddy has one)

## 10 Everyday
- [x] Search everything, shortcut list, activity history, duplicate a widget, context menus
- [x] Text size, pinned and recent, trying out a layout, tutorial by the buddy. Reviewed the tutorial, routines and larger text at 390 and 1360 pixels.
- [ ] Drag between any widgets (some take it), presets of a widget, better empty states. Check: previews before an import
- [x] Signals: piles, why this came, a task from a signal, summary after focus, urgent ones that come back
- [ ] Which buddy hears which signals. Check: a sound per source

## 11 Underneath
- [x] One 3D canvas for the crew, reserved places, history of what was done, connection health, older settings kept
- [~] Adaptive quality and pixel fallback for software rendering. Individual permissions still open
- [ ] Battery saver as a switch, separate quality for scene and buddies, a permission per ability
- [!] Signed installers: need a paid certificate
- [!] Real accounts: most connections were only tested with stand-ins. Several services need an app registered by the person
