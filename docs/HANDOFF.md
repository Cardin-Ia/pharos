# Handoff

## Version 3.1.2

[Desktop buddies](releases/v3.1.2.md) use optional `roam.count` and the new `surfaces` area. An absent count keeps the existing screen and crew rules. No store migration is needed. Electron chooses the host window. `Crew.tsx` fits seats to the rendered edge using the clock foot line. The passive Windows ledge stays click-through. Keep the native focus assertion in the desktop tests because a renderer can accept simulated typing even while its window lacks focus.

## Version 3.1.1

The [mirror](releases/v3.1.1.md) is a separate instance of createPhone on private port 4274. Its build has its own asset list, CSP and request budget. Review src/mirror/project.ts whenever adding a widget. A value absent from the schema stays on the desktop.

### Upgrade audit

- Keep io.github.cardin-ia.pharos, productName Pharos, Electron's default userData and app://pharos/index.html. PHAROS_DATA is for unpackaged tests. A different origin, OS account or profile can look like a fresh install.
- IndexedDB pharos:state, object store stores, keeps revisioned documents. settings includes appearance and preferences. layout v3 keeps profiles, pages, widget IDs, options and responsive positions. links holds connection configuration and key names including calendars. bulk holds imported data including ICS. The media and backups databases are separate. Demo uses pharos-demo:. Keep document migrations independent of the package version. Feed results are in memory.
- Browser secrets use pharos:secret: in sessionStorage or localStorage when remembered. pharos:linked stores the website pairing and pharos:paired is on the phone's LAN origin. The mirror uses pharos:mirror:v1 for its credential only. Clearing site data, changing the LAN address or changing ports can require pairing again.
- Under userData, desktop.json v2 adds mirror. The unversioned v1 file inherits the disabled default while retaining existing ports and permissions. approvals.json, pops.json and apptime.json hold approvals, window placement and activity. keys.json uses Electron safeStorage for secrets including the webhook, account credentials and saved Canvas cookies. phones.json keeps phone and website keys. mirrors.json is separate. Both keep encrypted records through a temporary decrypt failure. Revoke and erase remove them. New pairings without secure storage last only for the session.
- tests/fixtures/upgrade.json and phones.json came from 51e700f with fake data and the test vault. tests/upgrade.test.ts and desktop-phone.test.ts exercise document loading and device recovery. They do not exercise installer replacement, real credentials or OS key stores. Browser Google access expires after about an hour. An unsigned Mac build may need Keychain approval again.

## Version 3.1.0

- [Changes since 3.0.0](releases/v3.1.0.md). The release starts from main at aba7d12. Build 52918138751 passed including Pages. All three animation branches are in that commit. Keep the existing sprite sheets.
- Use the [main runs](https://github.com/Cardin-Ia/pharos/actions/workflows/build.yml?query=branch%3Amain) to check Pages. Settings shows the deployed version. The [3.1.0 release](https://github.com/Cardin-Ia/pharos/releases/tag/v3.1.0) should have the notes and five unsigned downloads. Check the tag run separately. Never move an existing tag.
- Native checks below remain open. Also try phone drag handles, voice and pairing on hardware, real sign-in and alerts, and battery use on a laptop. The earlier run numbers and installer versions below are historical.
- Calendar test timing: just before midnight Pacific on December 30, 2026, tests/calendars.test.ts counted 90 days instead of 91 across the spring clock change. All 15 calendar tests passed after midnight Pacific. The test rounds elapsed hours to days while plusDays uses local midnight. Check this boundary separately.

## Where it stands

- `main` is the live site: a push there runs every check and then puts the site online.
- On main: the crew (17 buddies, up to 8 at once, jobs with yes and undo, scenes, clothes, friendships), nine new backgrounds, the Harbor, eight themes, about 30 new widgets, mail tabs, one press sign-in for Google, guides for the others, desktop roaming, clipboard tools, encrypted sync, the browser extension, grouped signals, activity history, the crew on the desktop overlay, voice input, everybody aboard, hanging from the top bar, play in rain and snow.
- `docs/ROADMAP.md` is the full list, `docs/PLAN.md` has the decisions.

## Crew gestures

- Catch ends with a high-five, Play fight ends with a hug, and Trading starts with a handshake. A chat includes a whisper and a listening partner. Wick and Wisp still have their own fog watch scene.
- Facepalm, applause and dramatic faint are in the crew's short solo performances. They run when an active buddy has time to spare. No new settings or saved data.
- `src/buddies/gestures.ts` sets the paths, expressions and timing for both renderers. `src/crew/scenes.ts` brings pairs together and waits for both before contact. Sprite spacing uses the actual rounded width. Bob uses two rope ends from the ring.
- Run `node scripts/make-sprites.mjs --gestures` after changing these movements. Commit all 17 gesture sheets and `src/buddies/gestureFaces.json` together. The normal sprite command also makes them. `tests/gestures.test.ts` checks frame coverage, timing on a phone ledge and clear space around controls.

## Wisp the harbor ghost

- Choose Wisp under Looks > Buddy. Wisp handles signals and floats with a swinging bell. Reduced motion holds the pose still.
- A chat with Wick plays their fog watch scene. Bob is a fishing friend and Gus is a partner in pranks. Wisp has 185 lines across 37 situations.
- The model lives in `src/buddies/mates.tsx`. The sprite maker draws 62 regular frames, 106 action frames, and 90 extra frames in the lazy `.more.png` sheet (typing, hammering, drawing, cleaning glasses, crawl, slip, roll, sleepwalk, embarrassed, proud, confused, suspicious, waking up, snoring, playing a game). The buddy browser check selects Wisp with reduced motion on.

## Published at 3.0.0

- Main 72a7759 passed the full build and Pages in run 52760109016. Verified the live bundle. The desktop review and its changes are in this commit.
- v3.0.0 was tagged there. The drag preview check passed on the single rerun in 52761819929. Release notes, Windows x64 EXE, and Mac arm64 and x64 DMG and ZIP files are published and verified in the release listing.
- The software graphics fix, crew placement, routine suggestions, tutorial, larger text, command search and pop-outs are live. See PLAN for the measurements. Use separate time for local browser and unit checks on small machines.

## After 3.0

- Main pushes update the website. The 3.0.0 installers stay at 72a7759. Do not move the release tag.
- Pages published 1e8e76d with crew preferences, energy, job schedules, sunset, voice filtering and local reply drafts.
- The wardrobe batch adds walks, performances, pixel clothing, outfits and backpacks. Local type and build checks passed, 1156 tests passed with one skipped, and edit, buddy, looks and talk passed. Inspected both mirror styles. Test on physical phones and both desktop systems when available. See ROADMAP for remaining work.
- Run 52765517250 passed on all platforms. Wardrobe went to main at 1c195ed. The next batch covers optional dashboard controls, widget presets, crew pop-out, source messengers and permissions. Checked the overview at 390 and 1280 pixels and three companions in the pop-out. No physical device retest.
- The same batch adds local text extraction, daily routine prompts, the layout rule template, opt-in crew reviews from paired phones, recent activity questions, hanging by request, edge travel and a lighthouse keeper. Verified Pinch hanging and a small keeper on the balcony in a local browser. Real phone pairing, native windows and app rules still need hands-on checks.
- Local type check, production build and 1161 tests passed with one skipped. Browser parts passed for talk, edit, buddy, looks, signal, phone, modes, voice, dress, file, world, pocket and keys. Check the Pages step before calling a new push live.
- Run 52809454894 published 1c195ed after a single retry of the drag check. A local SLOW=3 trace gave identical preview and drop coordinates. Run 52813725125 for 4099d49 found the conflicting 2D controls in sign-in. The next commit separates them. Check the latest run and Pages.
- Window workspaces save Pharos pop-outs only. App volume uses Windows Core Audio. Both need hands-on desktop tests. The website cannot access native app levels. No new desktop release was tagged.
- Sign-in and calendars both reported the same duplicate radio labels. After separating them, local checks passed for both plus edit, phone, modes and looks. TypeScript, 1163 tests with one skipped, web build and Electron bundle passed.

## Battery saver

- Done: the switch in Settings, General. Off by default and saved. Still backgrounds, pixel buddies that do less, about 20 pictures a second, one pixel per point, endless animations end, nothing is drawn in a hidden window. Checked in the built web app.
- `src/store/quality.ts` is the only place that decides this. Draw with `pace` or `useFrames`, and write animations in the styles or with the motion library, and they follow it. `tests/quality.test.ts` fails when something goes around it.
- Not done: tried in the desktop app on a real computer, and measured on a battery.
- "The preview is where it lands" (part `edit`, group 4) stopped the last builds. It was a real bug and not a slow machine: when the buddy needs a row of its own for its words or a signal, the page moves, and that came 450 ms after a card was let go. The page now waits 1.5 seconds while the layout is being edited (`src/buddies/Buddy.tsx`, `pressing`), and words only begin their reading time when they can be seen. A second check in `edit` makes the buddy talk in the middle of a drag.
- Run 52830345940 failed at that second check, 39 pixels off. The first fix held back a row that opens or closes, and not one that only changes height, from 116 for a signal to 77 for the words after it. Now the row keeps its height until the pause after the drop is over. A third check has a short line follow a long one during a drag. It failed on the code before.

## Alignment guides

- `guidesFor` in `src/core/guides.ts` gives the lines for the edges and the middle a card shares with others, and for the middle of the page. `pulled` draws the held card to a line: on it within 5 pixels, drawn within 16, free after that.
- Only the picture of the card is moved, by a position strategy in `src/ui/Grid.tsx`. How far it was dragged stays as it is, so it never gets stuck, and where it lands is still the preview.
- Nothing is animated, so reduced motion needs no case of its own. It works with a finger as well.
- The lines used to be drawn off by the padding of the page. `.board` is now what they are measured from.
- The grid is still the default. Settings > General > Free placement allows movement between lines on wider screens. See docs/free-placement.md. Only edited cards get positions, by breakpoint. FreeBoard resolves collisions from current grid and saved positions on each change. The freePlacement browser part covers gaps, edits, undo, larger text and phone fallback. Store tests cover adding, stacking and removal.
- Inbox > Connect opens Gmail in Connect.tsx. The shared guide explains test users and the Google warning for the built-in sign-in. The personal registration steps stay separate. The signin check uses a simulated account at 390 px.
- Privacy and terms pages are on main and excluded from offline caching. Desktop test steps on Windows and Mac have a 12 minute limit. Check the Pages job separately.

## Settings previews

- `src/ui/Peek.tsx` has a small picture for every option under Settings, General and in Looks that changes how something looks. `Row` takes it as `peek`. They read the same settings, `useDetail` and `useQuality` as the app, so they also show when low power or reduced motion wins over a choice.
- The Crew page already had its mirror, and theme and background tiles are their own previews. The editor in Looks has a real card in the theme that stays in view above the sliders.
- A new option that changes a look needs a `peek`. The `peeks` part of `scripts/e2e-web.mjs` lists the ones that must have it.
- They are drawings, not the real scenes. A 3D canvas for each would be too heavy for a phone.

## Who brings what

- Settings, Alerts, "Who brings what" has one picker for each kind of alert and "Everything else" as the default. "Try" sends an example. Saved as `carriers` in the settings, empty for everybody so far, and it goes along in an export.
- `src/buddies/who.ts` is the only place that decides. `ALERTS` has the kinds, `alertOf` finds the one of a signal, and `carrierOf` goes from a pick for that single source (the older setting, still in the fold below) to the kind, to the default, to the main buddy.
- The pickers read `BUDDIES` in `src/buddies/list.ts`. A new buddy is there by itself, once it has its lines in `src/buddies/lines` and `public/buddies/<id>.webp`. `tests/who.test.ts` goes through the whole list and fails when one of those is missing.
- `wordsFor` gives the line in the buddy's own words above the title. It only uses what is known, so a signal it cannot place has just its title. "Quiet" and a hush leave the line out.
- What a buddy says without a signal, like rain on its way or something overdue, also comes from the one picked for it (`alertIn`). It takes the main one's place while it speaks (`guest` in `Buddy.tsx`). Greetings and small talk stay with the main buddy.
- Pharos has no weather signals of its own, only those remarks. A connection or webhook that sends the kind `weather` counts too.
- Browser check `brings`. Not tried: real alerts from connected accounts, and how the voices sound.

## The bar at the top

- On the right stand the command bar, Edit, Signals and Menu, with names. Settings, Looks, Statistics, Rules, All keys and the modes are in Menu, each with its key as it is set now. On a phone only Menu is there, since the bar at the bottom has the rest.
- With many pages there is less room. First the words of the command bar go, then the names of the buttons, never the tips. That goes by the room it has (`container` in `shell.css`) and not by the screen.
- `src/app/bar-items.tsx` has what the menus of a layout and a page hold. `Palette.tsx` reads the same lists, so something added there is in both. Something added to `BarMenu` needs a line in the command bar, and the `topbar` check fails without it.
- The bar is as high as before (64 pixels, two rows on a phone) and the buddy's place in it is still 44 wide. Browser checks `topbar`, and `hanging`, where one of the crew hangs from the bar at 1360 and 390 pixels.
- The other modes keep their own button for changing the mode (`ModeMenu`). The desktop checks were changed to go through Menu and only run on GitHub.

## The phone

- Everything here is for screens up to 760px (`useSmall`). `src/phone/Home.tsx` is the simple home. It stands in place of the widget board, not on top of it, so layouts are never touched. `phoneHome` turns it on, `ui.home` says whether it or a page shows right now, `useSimple` puts both together. Only the setup on a new phone turns it on by itself. `reveal` and arranging leave it.
- Long press is `useMenuAt` everywhere. Its second argument is for buttons. On a phone every such menu comes up from below. Holding Home lists the pages, plus gives a quick start, Signals gives do not disturb and read all, a page name gives what the editor has for it.
- Rows inside widgets use `HeldRow` (`src/ui/HeldRow.tsx`), and what their menus hold is in `src/widgets/rowmenu.tsx`. It covers tasks everywhere they show (Tasks, Your day, Eisenhower, Week plan, Custom board, the simple home), deadlines, notes, reminders, checklists, habits, links, the shelf, timers, countdowns, mail, news and assignments. A row takes the press, so the widget around it does not ask as well. Boards have "Move to" there, which spares a drag. Rows of other widgets, like finance, reading and projects, still open their form with a press and have no menu of their own.
- The Deck in one hand: pages, Edit and the buttons of the mode stand under the keys (`.deck-reach`, `useHand`). The keys keep their order. The buddy's place in the header of the Deck was hidden on every phone by a rule for the words next to it, and is back.
- One hand is `hand` in the settings and `data-hand` on the page, nearly all of it in `phone.css`. Page names move into the bottom bar, and titles with their cross go to the bottom of a sheet. Any sheet also closes by pulling its top down (`src/ui/pull.ts`), with or without it.
- The assistant is `src/phone/Ask.tsx` on top of `answer` in `src/crew/talk.ts`, the same one as when a buddy is pressed. It now also finds things, adds up, converts and ticks off after a yes. Without a connection a question for the model is not sent, and it says so. `src/crew/Reply.tsx` is shared by both.
- Browser checks `rows` and `onedeck` for the two above, `thumb` and `thumb2` for the rest, `thumb2` opens the app anew with the connection gone. Unit test `tests/phoneask.test.ts`. A real phone was not tried, and neither was the microphone there.

## Custom board

- Custom board is the only board widget for tasks and cards. Searching for Kanban finds it. To see the old Kanban columns on another page, choose Change this widget, then Cards, then Shared task board.
- The layout and mode stores upgrade saved Kanban widgets in place, including widgets inside stacks. Import uses the same `upgradeBoard` helper. Presets also follow the new name. IDs, settings and geometry stay with each widget.
- Shared task board reads and writes `life.columns` and `life.cards` directly. Existing views still share changes, including boards with more than 12 columns. The other three choices keep their per-widget columns and positions in a board paper in `src/core/things.ts`. Changing the choice leaves both sets of data intact. Full backups carry both. Layout-only exports still exclude task content.
- `tests/kanban-import.test.tsx` loads a saved stack and dock, renders a 15-column board, moves a task and undoes it, then checks an old backup and a fresh export. The browser parts `empties3`, `rows` and `across` select the shared option.
- A card of a deleted column falls back to the first one and keeps the old name of the column, so Undo puts it back.
- Dragging goes through `useCarry`, with `Sign` on the column. Text from elsewhere goes through `useLanding`. On a phone the form of a card has the column in it, as the next one is often off the screen.
- Browser checks `ownboard` and `owntasks`, unit test `tests/ownboard.test.ts`. A drag with a real finger was not tried.

## Dragging rows between widgets

- What goes where. The row stays where it was and the other widget gets it as well. A task that lands on a board, a day or the timer is the same task, not a copy.

  | From | To |
  | --- | --- |
  | Tasks, and tasks on any board, planner, calendar or Your day | Weekly planner (a day, or no day), Calendar (a day), Your day (today), Custom board (a column), Priority matrix (a box), Focus timer (starts it), Reminders and Deadlines (needs a date), Notes, Checklist, Shelf |
  | Deadlines, notes, checklist lines, reminders, cards of a Custom board | The same places, and Tasks. On a day or a task board they become a task |
  | Mail, news, assignments, Quick links, links on the Shelf | The same places, with the address kept in Notes, Checklist, Shelf, Custom board and Quick links |
  | A picture on the Shelf | Photo frame only |

- `src/widgets/across.ts` holds the pairs. `TAKES` has one entry for each widget that takes something: it gives the words, the reason when it cannot, and `run`, which returns the way back. A new pair is one entry there. The drag and the menu both go by it.
- `src/widgets/carry.ts` is the pointer, for `useCarry` too. It works with real pointer events, not the drag and drop of the browser, because a draggable row would lose its menu. A widget without places lights up as a whole, a day or column lights up on its own, and the words go along with the pointer. Escape lets go. Near the top or bottom edge the page scrolls along.
- A row passes `give` to `HeldRow`. With a mouse the whole row can be dragged. A finger scrolls, so only the handles on boards and lists carry with a finger. The menu of every such row has "Put it in another widget" (`src/widgets/put.tsx`), by long press, right click or the menu key. It lists only places on this page that would take it, and is not there when none would, or in a window of its own.
- The calendar has a new setting, Your tasks, which is off. The first drop turns it on and says so, and Undo turns it off again. Without a connected calendar it asks for one first.
- Left out: onto the Shortcuts deck, Scratchpad, Sticky note, Reading list and Time tracker, all of which say that they do not take it. Dragging to another page is not possible either.
- Checked in Chromium with a real mouse and with the keyboard, and the menu at 390 pixels (`across`, `across2`, `tests/across.test.ts`). Not tried on a real phone, and dragging a handle to another widget by finger was not tested.

## Drag targets and empty states

- Done for every widget that takes drops: Tasks, Notes, Photos, Quick links, Shelf and the Shortcuts deck. The deck only takes its own buttons, to put them in another order, so there the target is one key (`Sign`) and not the card. World clock, Habits, Checklist and the boards carry their rows with `useCarry`. How rows go from one widget to another is in the next section. Tasks and Notes took no drops at all before, and a file dropped on them could make the browser leave Pharos to open it.
- `useLanding` in `src/widgets/landing.tsx` makes the whole card the target. It says in words what a drop will do, and turns red with the reason when something cannot land. Other widgets can use it. It took the place of the older `useDrop`, which is gone.
- Tasks makes one task of each line, at most 50, and reads a day or time in it. Notes makes one note of a text, or of each text file up to 200 KB, 20 at a time. Photos takes pictures, Quick links one web address at a time, and Shelf text, links and pictures. Every drop can be undone, and on the Shelf that also brings back what had to make room.
- An open note and the form of a link are left alone, since their text boxes take text by themselves. A drag that only moves something, like a deck key, is ignored.
- The words about dropping are hidden where there is no mouse. The `landing`, `landing2` and `landing3` parts of `scripts/e2e-web.mjs` cover all of this with made-up drag events, not a real drag from another program. Only the deck is tested with a real mouse drag.
- Every widget was put on an empty account and read. Checklist said nothing, Time tracker only that nothing was on the clock, and Focus streak showed a bare 0, so those three got an empty state with a first step. The `empties` part of the browser checks covers them. The rest followed: `empties2` has Reminders, Timers, World clock, Your day and Signals, `empties3` the three task boards, `empties4` Journal, Scratchpad and Sticky note, `empties5` Mood, Sleep, Meals and Garden. All others already had one, or have nothing to be empty of (clock, calculator, stopwatch, focus timer, sounds, toys, Crew, Harbor, Aquarium, water and breaks).
- The boards, Mood, Sleep and Meals show the words in place of an empty grid, and the grid comes with the first entry. On paper to write on, the words lie over the text box, let every press through, and go with the first letter (`landing.css`).
- Two Mac builds in a row ended red for reasons outside the app: a speed limit in `tests/grid.test.ts` on a slow machine, and `hdiutil` that could not eject the disk image. The site does not wait for them.

## Scenes and desktop controls

- Run 52862155440 published free placement and the Inbox guide at 8e2c5d0. The simpler bar landed directly on main at e7ed303 and Pages passed. No separate navigation branch needs merging.
- Merged worlds (64ca973). Buddy visits is off by default. The nine backgrounds use the main buddy when visible. The lighthouse has its own keeper switch, cottage and buoy. VisitsPeek shows a reef in General. Backups now carry both switches and the nine backgrounds.
- Merged desktop-features (287e300). Settings > Desktop controls notifications, clipboard, file watching and window info. Clipboard history and app time still need separate opt-in. File suggestions uses Downloads, paths in clipboard history and recent opens. The main process checks the item again and asks before opening a file.
- The web and Electron builds passed, 1206 tests passed and one was skipped. Browser parts peeks, landing2, looks, world, signin and file passed. Real Windows and Mac checks for permissions, file suggestions and window behavior are outstanding. These changes do not replace the v3.0.0 installers.

## Window tools

- Pages published the worlds and desktop merges at 0f7cf11. The older phase branches and wip/notes were left alone.
- App volume now handles Music and Spotify independently on Mac. Window workspaces keeps the old named Pharos groups. Save positions makes a temporary group of other open applications. Restore positions asks in the main process. Window info must be on. See electron/app-windows.ts.
- The helper tests cover permission changes, refusal, display changes and player selection with stand-ins. Try a real Mac with Automation and Accessibility allowed and denied, and Windows with two displays. Test closed, minimized and maximized apps. There is no general Mac audio mixer.
- The desktop widgets, routine and meeting actions, clipboard tools and screenshot tasks already exist. Check them on hardware.

## On a window and app rules (partial, hardware checks still open)

Windows reuses the main buddy's opt-in overlay. It checks the front window about every 80 ms while needed, with only one request in flight. Other crew members sit in the same window and make room for the main buddy, messages and the taskbar. The whole overlay stays behind apps. It needs at least 400 by 240 points of clear work area above a captioned window on a selected display.

Mac window riding and hiding behind the Dock remain open. The Mac helper in electron/app-windows.ts takes a snapshot on request and may require Accessibility permission. It cannot continuously track the front window and guarantee a position behind apps and the Dock. Do not use the always-on-top overlay as a substitute.

### Check on a real Windows PC

1. On a clean install confirm On a window is off. Pick several buddies, enable Window info and choose Where they walk > On a window. Hide Pharos. With a restored app low on the screen, confirm the main buddy and crew sit above the title bar in pixel and 3D modes. Repeat with reduced motion, the crew off and a large main buddy.
2. Drag the app slowly and quickly. Resize it, move it across displays at different scales and negative coordinates, deselect a display and unplug it. Check the seats follow, spare buddies disappear as space runs out, and there is no stale or doubled overlay. Maximize and restore. Put the taskbar at different edges where supported, including auto-hide. The crew must never draw over it.
3. Move another window behind the crew, click and type through their positions and check that text, controls and the caret stay clear. Trigger a signal, take a screenshot and change foreground apps. Look for flashes or stolen focus. Check the global hide shortcut twice and open Pharos again. Revoke Window info while dragging. The overlay and tracking must stop.
4. With Make way for full screen enabled, enter and leave a full screen game or presentation. Verify the crew hides and returns only if it was visible before.

### Check on Windows and Mac

1. Enable Window info. In Rules choose An app opens or closes > comes to the front. Add a main buddy, two existing widgets including a Shortcuts deck, and a layout using And also. Save, restart and switch to the app. Verify its keyboard focus stays put, existing widget data and settings appear, and the chosen buddy and layout stay selected. Check the deck's existing app mapping. Add Switch mode and confirm the requested mode opens as usual. Select the app repeatedly. No duplicate pop-outs should appear. Close a widget and switch back. A full set of six pop-outs must not evict another window.
2. Delete a chosen widget and check the missing widget notice. Switch Window info off and confirm new switches do nothing. Test a windowed game with Hide the crew while in front. Switch to Pharos, then another app, then back. Disable the rule while active. Check the shortcut still wins if buddies were manually hidden. On Mac also test moving to and from a full screen Space. Confirm there is no On a window option.
3. Verify browser and phone copies of the rule stay inactive without desktop events. A rule selects the main buddy until changed. Widget windows stay open until closed. The game action only lasts while the matching app is in front.

## Combined checks

- Merged drag-between-widgets through be8b7c4. The combined web build and 1254 tests passed with one skipped. The across, across2, rows and landing2 browser checks passed. The earlier phase branches and wip/notes were left alone.

## Grid timing

- The 60 ms drag limit now uses the original full-page fixture even in isolation, one warm-up and three timed batches. See PLAN for the algorithm change. All 17 grid tests passed and the edit browser part passed at SLOW=3. The drag-between-widgets work also reached main independently at be8b7c4.

## Shortcuts deck resize

- Rapid Shift+ArrowUp presses could make the grid save an older height over a newer one. The deck kept switching between two and three rows until React stopped the page with error #185.
- Keyboard edits already update the layout. Grid.tsx now saves pointer changes on release and leaves the grid's layout reports out of the save path. The saved format is unchanged.
- Run `node scripts/e2e-web.mjs deckResize` to check six quick presses on the move button at 1440x900 and 1920x1080, retained focus and growing the deck again.

## The main buddy and the crew

- `src/crew/lead.ts` has the rules and no page in it. The main buddy waves at a crew member who walks past, at most every 4 minutes, and about one time in three with a short line. It joins at most one scene in five, with a matching act from where it stands. It never walks over, so it covers nothing. A joined scene counts toward their friendship, which shows on the card of a crew member.
- `Buddy.tsx` puts what it allows in `leader.now` and `Crew.tsx` asks. Alerts, its own words, being picked up and being pressed end a greeting or a joined scene. So do focus, quiet hours, a hush, a dialog, layout editing and social set to off. With reduced motion or the battery saver neither happens.
- A hello is never read aloud and never opens a row on the page. Without a free place for it, it is dropped.
- Checked with unit tests in `tests/crew.test.ts` and the browser part `company` (greeting and a dialog). A joined scene, a real phone and the desktop overlay were not watched on screen. Left for later: lines between the main buddy and one certain crew member, and running along in tag or catch.

## Gentle throw and clock perches

- Merged into main. Use a large Dashboard or Minimal clock with room above the digits. Compact clocks are excluded.
- `gentleThrow` in `src/buddies/brain.ts` scales and caps pointer velocity by `movement` (`still`, `relaxed`, `active`, `energetic`) and zeroes it under reduced motion (`calm`). Both the main buddy (`src/buddies/Buddy.tsx`, `src/buddies/brain.ts`) and the crew (`src/crew/Crew.tsx`, `src/crew/move.ts`) now clamp dragged and thrown positions inside the viewport bounds (horizontal edges and top ceiling), arc gently with shared gravity (`THROW_GRAVITY = 2200`), bounce softly off walls, skip hang ledges when falling, and squash on landing.
- In 3D (`src/buddies/pose.ts`, `src/crew/Stage3d.tsx`) and pixel (`src/buddies/Sprite.tsx`), landing squash widens horizontally while compressing vertically and is disabled under reduced motion (`still`). Frame rate stays smooth while `thud > 0`.
- `clockSeat` in `src/buddies/heads-up.ts` plus `digitInkBox`, `clockDigits`, `clockObstacles`, and `perchOnClock` in `src/buddies/page.ts` measure the visible ink top of big clock numbers (`.clock .clock-time > .roll`, excluding compact clocks) in both Dashboard and Minimal mode. Crew ledges (`src/crew/places.ts`) and the main buddy (`src/buddies/Buddy.tsx`) can sit on the digits with feet on the ink top and anything below clipped away (`data-clock` in `src/crew/crew.css`, `skin.current.style.clipPath` in `Buddy.tsx`) so no strokes of the time are hidden. Dropping the main buddy or a crew member above a clock digit seats them there. Minimal mode clock digits stay protected in crew `obstacles`.
- Spontaneous trips and throws follow the movement settings (`still` stays put, `calm` holds completely still with no arc, bounce, or squash). Saved layouts, settings, and connections are unchanged.

## Hand-made animations

- Main includes eight new hand-made animations in 3D and pixel for all 17 buddies: `typing`, `hammer`, `draw`, `polish` (cleaning glasses), `crawl`, `slip`, `roll`, and `sleepwalk`.
- Each has its own stance/pitch/roll motion, arm reach targets (`src/buddies/bodies.tsx`, `src/buddies/mates.tsx`), foot choreography (`src/buddies/parts.tsx`), eyes/gaze (`src/buddies/pose.ts`), and 3D props in `HandKit` / `HeadKit` (`src/buddies/props.tsx`): laptop for `typing`, wooden mallet for `hammer`, sketchpad and pencil for `draw`, glasses and wiping cloth for `polish`, and nightcap for `sleepwalk`.
- `src/buddies/clips.ts` places them in a separate lazy sheet (`MORE_CLIPS`, `public/buddies/<id>.more.png`, `faces[id].more` in `src/buddies/faces.json`) so existing `.acts.png` sheets stay compact on phones. `src/buddies/Sprite.tsx` loads `<id>.more.png` when one of the 15 extra actions plays. Run `ONLY_MORE=1 node scripts/make-sprites.mjs` to bake just the extra sheets.
- Triggers: crew jobs during focus play `typing` (`builds`), `hammer` (`tasks`/`deadlines`), `draw` (`notes`/`day`), and `polish` (`signals`). Sideways throw landings trigger `roll`; hard vertical landings trigger `slip` (and `crawl` recovery for crew). Nighttime/low-energy sleep occasionally starts with `sleepwalk`, and `fidget()` includes `polish`, `draw`, and nighttime `sleepwalk`. Tool performances in `src/crew/perform.ts` also use them. Reduced motion (`calm` / `still`) holds each pose still with no looping or sway.

## Expressions, sleep and games

- The same extra sheets include embarrassed, proud, confused, suspicious, wakeup, snore and gaming for all 17 buddies. Look in `src/crew/scenes.ts` for tag, race, prank, nap and party, and `src/buddies/brain.ts` for idle choices. Pixel and 3D share the action names.
- Check paired gestures in the roaming crew with space for two. Static previews, compact views and the desktop overlay do not show every scene. Reduced motion holds poses still.
