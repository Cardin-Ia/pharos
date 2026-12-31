# Roadmap: Pharos 3

Everything asked for, and where it stands. Whoever continues (a person or an agent) starts here. Marks were reviewed on 2026-12-31 by looking at the code and the checks. What only runs on the desktop was never tried on a real computer.
`[x]` done, `[~]` partly, `[ ]` open, `[!]` blocked by something outside the code.

Rules that hold for all of it: usable without an account or AI. Nothing is sent, deleted, bought or run without a yes. No guilt, no streak penalties. Buddies never cover text, buttons or a field being typed in. Reduced motion is respected. One assistant system behind all buddies, never one AI request per buddy. Connecting something takes one sign-in, without keys or links.

## 0 Upkeep
- [x] Keep the Shortcuts deck usable when repeated Shift+ArrowUp presses shrink it to the minimum height.
- [x] Keep the 60 ms full-page drag check repeatable and skip equivalent placements during grid reflow.
- [x] The page moved right after a widget was dropped, when the buddy had something to say, or its row changed height
- [x] Second review of the 2.0.1 fixes
- [x] The spoken line of a rule that is sometimes lost

## 1 The crew
- [x] Up to 8 buddies at once (2 on a phone, 4 on a small window), one primary
- [x] 17 characters in 3D and pixel mode, including Wisp the harbor ghost and a fog watch scene with Wick
- [x] Per buddy: nickname, look, job, own movement and chatter; own lines and own friendships
- [x] Mood, recovering energy and favorite activities. Ask about the last activity and job. No chat transcripts.
- [x] Relationships: friends, best friends, rivals, partners in mischief, guardians, grown from what they did together. Relationships change greetings and activity choices
- [x] Scenes: teasing, chat, argument, helping up, prank, photobomb, catch, tag, race, play fight, trading, fishing, working, dancing, nap, party
- [x] Movement: walk on widgets, jump, get picked up and dropped, follow or flee the cursor, umbrella, snowman, footprints
- [x] Gentle drag throw with an arc, landing squash in 3D and pixel, and screen bounds; sitting on big clock numbers without hiding the time. Both follow movement settings and stay still with reduced motion.
- [x] The main buddy greets crew members who walk past and now and then joins a scene from where it stands.
- [x] Hanging from the bar on request or spontaneously. Verified Pinch on screen with space under the bar.
- [x] Climb and slide along a clear widget side, ride the move handle, watch the sunset and walk behind the lighthouse.
- [x] Separate controls: movement, chatter, social, mischief, help, focus, roaming. Voice can read important signals only.

## 2 Workers
- [x] Ten jobs, a crew widget with history, yes or no, and undo
- [x] Menu on a buddy: ask, jobs, play, clothes; voice input (not tried with a real microphone)
- [x] Plan the day, split a task, move what is late, sum up signals, watch builds, money, breaks and habits
- [x] Local first, connected or local AI optional
- [x] "Everyone, start my coding setup": saved routines, including the coding suggestion, by name
- [x] Editable local replies to mail and jobs on chosen weekdays at a chosen time while Pharos runs.

## 3 Models and animation
- [x] All 17 buddies have new 3D and pixel movements. High-five in Catch, hug in Play fight, handshake in Trading and whisper in A chat. Facepalm, applause and dramatic faint are solo performances. Reduced motion keeps the buddies still.
- [x] New 3D bodies with faces, blinking, breathing and hats that move
- [x] 54 actions, clips and short performances including combinations, new eye expressions and 16 walks
- [x] Eight new hand-made animations for all 17 buddies in 3D and pixel (typing, hammering, drawing, cleaning glasses, crawl, slip, roll, sleepwalk) in a lazy `.more.png` sprite sheet, tied to jobs, focus, throws, and sleep.
- [x] Seven more hand-made animations for all 17 buddies in 3D and pixel (embarrassed, proud, confused, suspicious, waking up, snoring, playing a game) in `.more.png`, tied to existing scenes, conversations, focus jobs, and sleep transitions.

## 4 Wardrobe
- [x] 9 hats, 3 glasses, 4 for the neck, 10 things to hold, hats by season
- [x] Each held item has a matching short performance for roaming crew members
- [x] Outfits (hoodie, raincoat, pajamas), backpacks, clothes in pixel mode, things to unlock without penalties

## 5 Look and dashboard
- [x] 8 new themes, themes by day, night, focus and profile
- [x] Clock sizes, multi-select, bulk styling, tidy up
- [x] Command bar as the entry point; pinned and recent commands are available
- [x] A simpler bar at the top: command bar, Edit, Signals and one Menu, each with its name. Everything in the menus, also of layouts and pages, is in the command bar, and the keys are the same.
- [x] Day overview with greeting and shortcuts, alignment guides, optional empty rows on wide screens. The guides also cover the middle of widgets and of the page, and draw the card gently. Settings that change how something looks show it where the option is. Optional free placement between grid lines on wide screens keeps the grid intact.

## 6 Worlds
- [x] Bedroom, reef, space station, rainy city, Japanese garden, cabin, floating islands, aquarium, harbor
- [x] Optional lighthouse patrol, cottage and signal buoy in both styles. Optional Buddy visits in nine scenes, with a preview in General. Merged from worlds.
- [x] The Harbor: ships for tasks, buildings from focus, mail boats, departures, buildings that open widgets

## 7 Widgets
- [x] Everyday: Custom board, projects, Eisenhower, time tracker, weekly planner, workload, wheel, meetings, garden
- [x] Development: GitHub center, deployments, AI forecast, model comparison, service status, snippets
- [x] Personal: aquarium, mood, sleep, water and meals, subscriptions, finance, reading, backlog, packages, sounds, vinyl, journal, milestones, desk toys, crew
- [x] Desktop: clipboard history, network, storage, graphics card, batteries, app time, downloads, local servers. Hands-on desktop checks pending.
- [x] Windows app volume and saved Pharos pop-out groups on Windows and Mac. Hands-on checks pending.
- [~] App volume on Mac controls Music and Spotify separately. Other apps are outside this player integration. Try both players and Automation consent on a Mac.
- [x] Window workspaces can remember other open apps until Pharos quits. Windows uses main windows. Mac uses apps with one standard window. Check on native systems, including permission denial and screen changes.

## 8 Desktop
- [x] Several screens, chosen pieces, full screen makes way, shortcut to hide everybody, buddies only, the crew on the overlay. Hands-on desktop checks pending.
- [x] Clipboard tools, screenshot to a task, meeting mode and routines. Hands-on desktop checks pending.
- [~] App layout rule template, local extraction from selected or copied text, daily routine prompts and Downloads category suggestions.
- [~] Windows crew rides above the front app behind other windows and the taskbar. Opt in under Where they walk > On a window with Window info on. Native checks pending. Mac perching and Dock behavior remain open.
- [~] App rules can select a main buddy, open existing widgets and a Shortcuts deck, switch layout or mode, and hide the crew for a windowed game. Full screen uses the existing controls. Check on Windows and Mac before marking complete.
- [x] File suggestions from recent downloads, copied local paths and recent opens, including project folders. Merged from desktop-features. Needs a native check.
- [x] Reviewed the Electron additions since 1583376. Decisions and limits in PLAN.md.

## 9 Web and phone
- [x] Privacy and terms pages. Inbox setup explains Google test users, the verification warning and how to grant read access. Real account check pending.
- [x] Everybody aboard (crew drawer, also on the phone), swipe between pages, encrypted sync by file, browser extension
- [x] Simple phone home (on for a new phone, a switch for everybody else), long press on tasks, page names and the bar, one hand left or right, an assistant that answers without a connection. Not tried on a real phone.
- [x] Long press on rows inside widgets (also the right mouse button), and the Deck laid out for one hand. Not tried on a real phone.
- [x] Crew pop-out with screen limits. Paired phones can request task, deadline and signal reviews after desktop opt-in. No remote approvals.

## 10 Everyday
- [x] Search everything, shortcut list, activity history, duplicate a widget, context menus
- [x] Text size, pinned and recent, trying out a layout, tutorial by the buddy. Reviewed the tutorial, routines and larger text at 390 and 1360 pixels.
- [x] Saved widget settings. Import shows included, replaced and skipped sections before confirmation. Tasks, Notes, Photos, Quick links and Shelf light up as a whole while something is held over them, say what a drop does or why it cannot land, and say what they are for while empty. The deck does the same for its own buttons, on the key where one lands. That is every widget that takes drops. Of the widgets that take none, Checklist, Time tracker and Focus streak say what they are for and what to do first while empty. So do Reminders, Timers, World clock, Your day, Signals, Custom board, Priority matrix, Weekly planner, Journal, Scratchpad, Sticky note, Mood tracker, Sleep schedule, Water and meals, and Focus garden. Every widget that waits for something of yours now has an empty state.
- [x] One Custom board widget. Existing Kanban widgets use Shared task board, keeping shared columns and task positions in saved layouts, modes and full backups. Existing Custom boards keep their own columns and cards. Search for Kanban to find the widget.
- [x] Drag rows between widgets: a task onto a day, a column, a box or the focus timer, a note or a mail onto Tasks, a link onto Quick links, and more. The target lights up, a red one says why not, every drop can be undone, and the menu of a row does the same without dragging. The full list is in `docs/HANDOFF.md`. Left: the deck, Scratchpad, Sticky note, Reading list and Time tracker as targets, and a try on a real phone.
- [x] Signals: piles, why this came, a task from a signal, summary after focus, urgent ones that come back
- [x] Messenger per signal source, alongside the existing sound and mute settings.
- [x] Who brings what: a buddy for each kind of alert (builds, code, deadlines, tasks, reminders, calendar, mail, weather, focus, token spending) and a default for the rest, in Settings, Alerts. It brings the alert in its own words and voice. Not heard with a real voice, and real mail, build and calendar alerts were not tried.

## 11 Underneath
- [x] One 3D canvas for the crew, reserved places, history of what was done, connection health, older settings kept
- [x] Adaptive quality and pixel fallback for software rendering.
- [x] Battery saver, by one quality setting (`src/store/quality.ts`) that every animation and 3D scene follows. The switch was not tried in the desktop app on a real computer.
- [x] Separate scene and buddy detail and controls for voice questions, location lookup, clipboard transformations and task pictures. Desktop now has switches for notifications, clipboard, file watching and window info. Merged from desktop-features. Needs a native check.
- [!] Signed installers: need a paid certificate
- [!] Real accounts: most connections were only tested with stand-ins. Several services need an app registered by the person
