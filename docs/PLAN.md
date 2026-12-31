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
- *Buddy.* It stands where nothing is: on a clear stretch of floor, or on top of a widget with empty space there. Without either it waits, small, in the bar at the top. If that place is taken too, it steps out of sight and still brings what comes in.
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

**Phase 2, decided along the way**

- *What a buddy says* comes only from what is saved or loaded, and it says each thing once. What is not connected is named, never guessed at. It says less when it was sent away and nothing in quiet hours.
- *Pointing.* It walks to the widget it talks about and lights it up, but never scrolls by itself. It offers "Show me" when the widget is further down.
- *Voices* are the ones on the device, off until switched on. A voice that sends words over the internet is only used when it is picked by hand, and a copied file can never switch speaking on. Natural voices (Kokoro 82M) are downloaded on request and run in a worker, in one window at a time. A robotic voice only speaks when it was asked for.
- *Asking for a pause.* A water or break nudge can come after a while without a mouse move in Pharos, because most work happens in other windows. It then stays quiet until there is a sign of somebody.

**Phase 3, decided along the way**

- *Connections only read.* A page can name a connection and an address, never send a change. The few things that change something, like pausing music, are written into the app.
- *Keys* go only to the host and port they were saved for. A key is tried under a name of its own, so a wrong one never replaces one that works. If an answer repeats a key, it is taken out before anything else sees the answer.
- *Not known is not zero.* A missing score, price change or train time is left out. A part that fails is named, and its last good copy stays up. After half an hour without an answer nothing is told as true right now.
- *One window asks* a service for all of them, and they share the answer.
- *Private addresses* of feeds, services and web pages stay out of files. So do pictures.
- *Two windows, one text.* Changes in different places are both kept. In the same place both versions stay, one after the other.
- *Command bar.* The full name of a command always means that command. After that a direct answer comes first.
- *Signing in* happens in a page of its own, with an id the person made with the service and no secret. That page is never kept offline. Mail and calendars are asked for reading only.
- *Calendars* from accounts, addresses and files are one calendar. The same event from two of them shows once. A tab that opens asks the ones already open first, so a service is asked once.
- *Music.* One set of buttons steers whatever is playing: Spotify, or in the desktop app the player of the system. When the same song comes from both, it shows once. Windows has no way to set the volume of a player, so the card says so. Lyrics are off until switched on, because the name of the song goes to a public library of lyrics. They are not saved.
- *What the computer is doing.* The list of programs is only looked up while somebody has it open.

**Phase 4, decided along the way**

- *Pop-outs.* In the desktop app each one is a window of its own that stays on top, up to six, and it remembers its place. A browser allows one floating window at a time, only after a click. Where it has none, an ordinary window opens and says that it cannot stay in front.
- *Moving a video* into another window starts it over at its beginning, because a frame cannot be moved between windows while it plays. The place it left says so.
- *Framed pages* get no storage of their own. Only the players of YouTube and Spotify do, since they do not work without it.
- *What each mode shows* is chosen for each mode by itself. The small preview of the dashboard opens in place.
- *Links to apps* come from a fixed list of kinds of address. Anything else is refused.
- *Mini player.* The bar, the small window and the widget are three views of one player, so none of them can be out of step.

**Phase 5, decided along the way**

- *Sharing a button* also shares what it runs, because that is what the deck on a phone is for. A press from a paired device on a button with a command, a script or a file still asks at the computer first. That can be switched off for each button. Known destructive steps always ask.
- *Where a press came from* is remembered in the desktop part and not by the page. Each press from a phone or a hotkey gets a number of its own that the page hands back, and it counts once. One that turns up late is refused.
- *A rule that presses buttons* can only be switched on from a phone when each of those buttons is shared and needs no question. The rule remembers that, and each button is looked at again when it goes off. Switching the rule on at the computer ends that. Switching off always works.
- *A rule in a question.* The desktop part asks with the name and the effects that the rule has at that moment.
- *A website in a browser* needs its own switch on the computer, over the Wi-Fi as well. Switched off, it is cut off at once and stays paired for later. The question that comes up lists everything a device will see and may do.
- *Added means saved.* A phone says "added" only after the computer has written it down. When there is no answer in time it says that this is not certain, and asking again is never a second time.
- *Removing a device* holds at once, also for the steps that are left of a button it pressed. If the disk refuses, saving is tried again and Settings says so.
- *Old phones* have to be paired once more, because the link is encrypted now.

**Phase 6, decided along the way**

- *The scenes follow the day.* The lamp shows how urgent the most urgent thing is, the sky follows the weather at the saved place, and radar, aurora and sea chart show real appointments and use. Where there is nothing true to show, nothing is drawn. Each of the four has a switch.
- *Focus* slows the scene down and dims what is around it.
- *Codes* carry a theme or a layout. Opening one shows a preview and asks. A code can never bring a button that runs something, a key or an address.
- *Sounds* are made on the device, without files, and are off at first.
- *Dressing a widget.* Each one can have its own color, fade, photo, letters and corners. The ink is picked by contrast, at least 4.5 to 1 for any color. The Aesthetic theme deals out pastels by kind of widget.
- *Three more themes* came with it: Aesthetic, Harbor Arcade and Ferry Ticket.
- *A model for the command bar* is off until there is a key. Local answers come first, a question is only sent with its own button, and an answer is only a suggestion until it is saved. It cannot run anything.

**Pharos 3, decided along the way**

- *The crew* is the chosen buddy and up to seven others: two on a phone, four on a small window, seven on a wide one. All of them are drawn in 3D by one hidden canvas, one after the other, and copied to a small picture each. They walk on the top edges of widgets, keep apart, and make room for the main buddy. They stay in sight while they do: somebody in front of a thing goes to the nearest clear place (`clearSpot` in `src/crew/places.ts`), or to one spot on the floor when there is none, stays behind the main buddy, and lets presses through. They are only hidden while the main buddy carries one, while the layout is edited or a dialog is open, and during focus when that is set to hide them. What is drawn glides after the real place (`glide` in `src/crew/move.ts`), and nobody sets off for another ledge until a scroll has settled.
- *Their jobs* are worked out on the device. Nothing changes before a yes, everything they did is in a list, and undoing leaves alone what was changed by hand since. An offer that no longer fits the day is refused and has to be asked for again.
- *Clothes, names and friendships* are kept in a store of their own, so older settings stay as they were.
- *Signing in.* Google works with one press, and so does a school's Canvas in the desktop app. Where a service only talks to a registered app, there is a guide with numbered steps next to the fields.
- *Mail* has tabs for the inbox, sent mail and drafts. Only what waits in the inbox makes a signal. Sent mail and drafts are read, never written.
- *The browser extension* only talks to the Pharos website, needs no access to all pages, and keeps what was saved until Pharos is open. It is loaded by hand from the `extension` folder.
- *Encrypted sync* is a file and not a server. A merge never deletes, and makes a backup first.
- *Service status* pages of twelve companies are the only new addresses the desktop app may reach.

**Crew and phone review**

- On a 390 by 844 Chromium preview with software graphics, animation callbacks averaged about 59 frames a second without the crew or lighthouse, 25 with the crew, 33 with the lighthouse and 4 with both. These are short development samples, not phone hardware measurements. Auto uses the lighter artwork on software graphics. High keeps the 3D option. No renderer name is saved or sent. With both on, the same preview reached about 49 frames a second.
- Keep the lead buddy's space clear during jumps and while others move away. Hide the overlapping button immediately. Reserve the tutorial and layout prompts when looking for a perch.
- Routine suggestions use the width of the drawer. Adding a suggestion saves it for later. Deleting a saved routine asks first.
- Keep Escape with a fading line until it is gone. Otherwise a second press during the exit animation can switch from Deck to the dashboard. Touch users can scroll vertically through the crew and start a drag sideways.
- Check the crew against page text and controls along the whole path, including after the page moves. Reuse the measured rectangles between updates.

**Desktop review before version 3**

- Reviewed the changes in the eleven Electron files since 1583376. Checked which windows can request an action, local system queries, service addresses, mail headers, device sign-in, screen choice, clipboard and app activity retention, and file moves. This was a source review with automated checks. Real accounts, multiple physical monitors and removable drives still need hands-on testing.
- A cancelled GitHub request must not reopen the browser. A screenshot must match the selected screen on a multiple display system. Keep it in memory until the person confirms the task.
- Downloads checks the file again after approval and on undo. Create the new name exclusively before releasing the old name, so a name collision cannot overwrite another file. Skip unsupported file systems. If a move is interrupted between those two operations, both names can remain.
- Keep the existing release workflow. Wait for all required jobs on the version commit and the Pages deployment before tagging that exact commit. Check the release and all five installer and archive assets afterwards.
- Preserve the punctuation shown in a command's name. Searching for "pop out: mini" must match the mini player. Put direct actions ahead of floating copies so "token" opens the log first.

**Crew after 3.0**

- A job schedule checks on the chosen weekdays in local time while Pharos runs. It skips missed minutes and leaves pending offers alone. Only the main engine checks schedules. Approval is still needed to act.
- Mail replies start with an editable local template. They use the displayed name and subject. The person copies the draft and sends it in their own mail app. There is no new mail permission.
- Mood draws on recent scenes, energy and the existing job log. Remember only the latest activity and energy, never a transcript. Energy returns while Pharos is closed. Favorite activities change the chances of a scene. Sunset follows the weather location when available.
- Important only reads high priority and urgent signals aloud. It respects quiet hours and leaves every other message on screen.

**Movement and clothes**

- The crew uses the existing 19 actions, nine basic sprite clips and 26 short performances. A performance joins existing poses with different timing. It is not a new set of hand-drawn frames. Each buddy has its own step rate, lift, roll and shoulder turn. Accessories make related performances more likely.
- The dressing room shows the actual pixel sprite in flat and low power modes. Pixel hats, glasses, neckwear, outfits and backpacks follow the face. Keep a small shared wardrobe and unlock the regatta shirt after three different scenes. The count never falls for missing a day.

**Dashboard and access**

- Keep the day overview off until requested. It counts unfinished tasks and deadlines through the end of the local day, including overdue items. Keep the existing phone layout and drag guides. Wider screens can preserve empty rows. Placement still snaps to the grid.
- Keep widget presets local. Copy fixed choices, colors, numbers and switches. Leave free text, photos, connections and dynamic lists alone. Applying one uses the widget's existing undo step.
- A source can choose a messenger for the duration of a signal. The messenger uses the safe space of the lead buddy, then returns. Reuse the buddy window for the whole crew. On a narrow screen keep the usual cap.
- Offer separate detail settings and a battery saver that overrides both. Preserve the existing reduced motion and software rendering safeguards. Permissions disable individual Pharos tools, without granting system access or clearing existing data. Keep those choices on the device.
- Send typed routine names through the same confirmation as other crew requests. The old form listener skipped the question.

**A crew on the clock**

- Daily routine reminders are local suggestions while the app is open. Review starts no steps. Use existing start and end of day templates and the existing foreground application rule for layout changes.
- A paired phone can ask for three kinds of review. These are off by default. Only the job name travels to the computer. Results stay in Crew. Do not replace an outstanding offer or approve anything remotely.
- A memory question draws on the last activity and job log already on this computer. Do not send the question to a model. Summarizing selected or copied text locally picks up to two source sentences. No clipboard replacement.
- Keep a lighthouse keeper optional. Place the 3D body behind the balcony rails, and use a small portrait in pixel mode. Pause the patrol during focus and reduced motion. Let a crew member hang from the top bar on request only where there is room. Choose an unobstructed shared side when climbing, otherwise jump.
- A slow trace showed automatic quality changes stopped widget visits. Preserve idle visits at the slower frame rate, except when someone explicitly chose Low, battery saver or reduced movement. Ignore gaps of ten seconds or more when estimating rendering cost.

**Desktop window groups and sound**

- A workspace records the open Pharos pop-outs and their bounds on this computer. Restore only after confirmation. Do not close other windows. Reject a group that would exceed six or has duplicate or invalid windows. Fit saved rectangles into the work area when a screen disappears. Other applications' windows are outside this first version.
- Windows App volume uses a short-lived Core Audio query only on Show, Refresh or Apply. Target a playing process on the default output by its ID and start time. Take an integer percent only. Skip inaccessible sessions and system sounds. The app names are for display only. No window titles or executable paths are needed. Keep both new desktop calls in the main window. No Mac per-app control is claimed.
- The sign-in check found three indistinguishable 2D radio buttons. Use separate labeled selects for background and buddy detail. Keep the original look control and all tests.
- One quality setting answers how much may move and how sharp it is. The battery saver, Performance and dropped frames feed it, and nothing else reads those. A test keeps new drawing loops from going around it.

**Free placement and Inbox**

- Keep the grid as the source for untouched cards. Store the most recent edit order and row spacing with each edited card. Calculate temporary displacement from scratch for both preview and drop. Scale the height including its trailing gap so whole rows still line up at larger text sizes.
- Show the testing warning in the existing Gmail guide only for the shared registration. Google handles consent. The app registration form stays available.
- Limit the packaged desktop test step to 12 minutes so a stalled Windows or Mac test reports a failure. Keep every test.

**Scenes and desktop controls**

- Keep the keeper and visits independent. Use a still reef for the preview, with the selected buddy only when visible. Include the new and existing scene choices in settings backups.
- Preserve the Shelf drop behavior and row menus while routing explicit clipboard requests through the desktop permission check. Keep file paths in the desktop process.

**Window tools after the desktop merge**

- The Mac mixer controls Music and Spotify with the same player controls used by Now playing. Only playing apps qualify. Apply changes one player and checks the level. No system audio capture or driver.
- Keep named Pharos pop-out groups as they are. A separate session snapshot of up to 32 other app windows stays in the main process. Save only on request. Do not store titles, relaunch apps or restore across display changes. Windows matches the process start time and main window handle. Mac matches the running app by process and launch time and skips multiple windows. Ask in a native dialog before moving anything. Forget the snapshot when Window info is revoked, data is erased or the app quits.
- Custom board now includes the shared task view described below.

**Sitting on other windows**

- On Windows add an opt-in area to Where they walk. The existing helper reads just the front window rectangle for this option. Only draw above a captioned window on a selected screen with at least 400 by 240 points free. Keep the overlay transparent until Windows puts it behind apps, pass clicks through and stop when Window info is off. The main buddy uses the existing sitting pose.
- Leave Mac perching open. The Mac workspace helper runs on demand and can require Accessibility consent. It cannot safely give a continuously updated place behind other windows.

**Dragging between widgets**

- Include the finished drag-between-widgets branch. Keep its shared drop and menu actions with undo. Shared task positions remain separate from each widget’s own positions.

**Grid timing on shared runners**

- Run 52869330446 measured 89 ms per move against 60 on Mac. The retry passed that check. Keep the same 40-card page by setting its original seed explicitly. Warm it once, then use the median of three complete ten-move batches. A single scheduling pause cannot decide the result. Two slow batches still fail at 60 ms per move. Report every batch on failure.
- Profiling showed most time in close and drop. Reuse the heights and costs before each insertion across all horizontal positions. Swapping the insertion past a card in disjoint columns leaves heights and costs unchanged, so score only the first such position. Track placed IDs in a set. Compared 200 seeded moves and resizes against the previous implementation with identical outputs.

**One board widget**

- Upgrade Kanban references to Custom board with Cards set to Shared task board. Keep the original shared task data in the life store. Copying it into individual board papers would split shared views and could truncate boards with more than 12 columns.
- Upgrade saved layouts and mode contents when read, and recognize the old type before filtering imported widgets. Keep the task order, time estimates and done columns. Existing Custom boards continue to use their own papers. Switching between choices never clears either store.
