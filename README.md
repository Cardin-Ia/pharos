# Pharos

A lookout for your day: a notification center, a widget dashboard, a shortcut deck and a token tracker, watched over by a lighthouse and a small 3D buddy.

**[Open it in your browser](https://cardin-ia.github.io/pharos/)** and choose "Look around with demo data" to see it filled in.

![The dashboard at night, with demo data](docs/screens/dashboard.jpg)

| The Aesthetic theme | Pixel sprites and flat scenes in 2D mode | On a phone | The desktop app's phone deck |
| --- | --- | --- | --- |
| ![The Aesthetic theme](docs/screens/aesthetic.jpg) | ![2D mode](docs/screens/regatta-2d.jpg) | <img src="docs/screens/phone.jpg" width="200" alt="On a phone"> | <img src="docs/screens/phone-deck.jpg" width="200" alt="Phone deck"> |

There is no account and no server. What you put in stays on your device.

## Get the desktop app

Download it from [Releases](https://github.com/Cardin-Ia/pharos/releases). The installers are unsigned. Your system may show a warning on first launch.

- **Windows:** in the blue box, choose *More info*, then *Run anyway*.
- **Mac:** open it once, then go to System Settings, Privacy & Security, and choose *Open Anyway*. Use the arm64 file for Apple chips and x64 for Intel.

## New in 3.1.2

In **Settings → Desktop**, choose how many buddies stay with you while Pharos is minimized or in the tray, including none or just the main buddy. Choose **Surfaces only** under **Where they walk** to fit them to the floating island, side dock or taskbar. Your current setup stays the default.

You can type in **Ask or tell** without bringing the dashboard back. See the [3.1.2 notes](docs/releases/v3.1.2.md).

## New in 3.1.1

Use a phone, computer or Raspberry Pi as a read-only dashboard on trusted Wi-Fi. Pharos keeps sending changes while it runs in the tray.

1. In the desktop app, open **Settings → Phone** and turn on **Mirror to another screen**.
2. On the other screen, scan the mirror QR code or open the address beside it and enter the six digits. The phone deck has its own code.
3. Choose a page and scroll. Select **Low power / 2D** for a slower device.

A mirror can see private dashboard content including notes, messages, calendar entries and tasks. It cannot press buttons or edit anything. Custom photos and videos may show a placeholder. The browser keeps its pairing credential. Use Remove to revoke access. No account or cloud relay is needed. Keep the port private and never forward or tunnel it. Pairing and updates are encrypted, but the browser loads the app over HTTP. Use a network you trust.

## New in 3.1.0

Meet Wisp and try a gentle throw. Drop a buddy above a large clock digit in Dashboard or Minimal view. Watch two crew members finish Catch with a high-five. All 17 buddies have new gestures, work movements and expressions in pixel and 3D modes.

Drag a task onto a day or use its menu. Find old Kanban boards under Custom board > Shared task board. Try free placement on wide screens, one-handed controls on phones and Battery saver in Settings. The [3.1.0 notes](docs/releases/v3.1.0.md) cover desktop window controls, platform limits and checks still needed on real devices.

## New in 3.0.0

Choose a crew of up to eight buddies, give them jobs and save routines. Try the new backgrounds, widgets, larger text and layout previews. See the [release notes](docs/releases/v3.0.0.md) for setup and desktop details.

## From version 2

- **Buddies that help.** They read you the day in the morning and in the evening, walk to the widget that matters and point at it, and bring up signals with buttons such as Done, Later and Start focus. You choose how much they talk. They can speak out loud too, with natural voices that are made on your own device after one download of about 120 MB. Off at first, and no account needed.
- **Connections** to music, calendars, mail, school, markets, news, trains, matches and any service with an address, listed below.
- **Pop-outs.** Any widget, a buddy, the island, a music player or a video in a small window of its own.
- **Every mode is yours to fill.** The island, dock, deck and tray panel each hold the widgets you choose, on every device.
- **A phone that keeps up** with the desktop app over an encrypted link, or works alone as an app on the home screen.
- **A better deck:** folders, switches that show how things are, sliders, pages that follow the app in front, and a recorder.
- **A command bar** (Ctrl or ⌘ and K) that answers "what is due this week", does math and units, sets reminders and finds anything.
- **Rules:** when a deadline comes close, a build fails or a song changes, let something happen.
- **Your day** on one line, with planned focus blocks. Press A.
- **A scene that follows your day.** The lamp shows how urgent things are, and the sky follows your weather.
- **Looks:** three more themes, among them the pastel *Aesthetic*, and a color, photo, letters and corners for each widget. Themes and layouts can be shared as a code.
- **Backups** by themselves on your device, undo, and full use without the internet.

## What it does

| | Web | Desktop |
| --- | --- | --- |
| Widgets on a grid, and a builder for your own | yes | yes |
| Pages, stacks, layouts and profiles, with import and export | yes | yes |
| Signals with snooze, quiet hours, grouping and history | yes | yes |
| Nineteen themes, an editor, 3D and shader backgrounds, your own picture or video | yes | yes |
| 17 buddies, in 3D or as pixel sprites | yes | yes, floating over other apps |
| Dashboard, minimal, island, dock and deck modes | yes | yes |
| Pop-outs | one at a time, on top of other tabs in Chrome and Edge. Other browsers open an ordinary window that cannot stay on top | up to six, on top of other apps |
| Music player | Spotify | Spotify, and whatever the system is playing |
| Deck buttons: websites, web requests, timers, sounds, themes, rules, music | yes | yes |
| Deck buttons: apps, files, commands, scripts | apps that have a link, like `spotify:`. The rest through the desktop app, when it runs on the same computer | yes |
| Token use and cost for Claude, Codex, Gemini and Grok | from files you pick, or a folder it reads again (Chrome and Edge). Cloud sessions from a small usage file | reads the logs by itself |
| Official usage figures with your own admin key | OpenAI | OpenAI, Anthropic and xAI |
| Reminders while Pharos is closed | no, a browser stops the page | in the tray |

**Only on the desktop,** because a browser cannot do it: starting apps, files and commands, the tray or menu bar, hotkeys that work everywhere, start at login, processor and memory, the music of other apps, pages of the deck that follow the app in front, and the webhook. These carry a "Desktop app" badge in the browser.

## Connect your things

Everything is optional and lives in Settings, under Connections. Each one shows its steps, a test button, when it was last read, and what went wrong if something did. Pharos only reads, except for the playback buttons of a music player. Nothing is shared with anyone but the service it belongs to.

| | How | Web |
| --- | --- | --- |
| Weather | Type your town in Settings, General. No key is needed | yes |
| Google Calendar, Gmail | Press Sign in with Google. It lasts about an hour. The desktop app stays signed in with a free Google client of your own, and Settings walks through it. Read only. Gmail takes several accounts, like personal and school | yes |
| Outlook and Microsoft 365 calendar | Make your own free app registration. A school or workplace may have to allow it | yes |
| Apple and other calendars | Paste the calendar link, or open an .ics file | many calendars refuse links in a browser, so use the file there |
| Canvas | In the desktop app, sign in on your school's own page, or use an access token | the calendar file only, since Canvas does not let other websites read it |
| Spotify | Make your own free Spotify app and sign in. No secret is needed. Playback buttons need Premium, and Spotify limits such an app to a few people | yes |
| GitHub | Type your user name. Builds and notifications have a connection of their own. Public builds need no token | yes |
| Stocks and crypto | Coins need nothing. Stocks need a free Finnhub key | yes. The desktop app also works without a key |
| News, blogs, podcasts | The address of any RSS or Atom feed | feeds that allow it. The others work in the desktop app |
| BART, sports, Valorant | Pick your station, league or teams | yes |
| Discord | A server's public widget: who is online and who is in voice. Discord does not let other apps see more | yes |
| Any web service | An address that answers with JSON, and a header if it needs one. Then pick the fields in the widget "My data" | services that allow it |
| Claude, Codex, Gemini and Grok logs | The desktop app finds them by itself. It follows `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME` and `GROK_HOME`, and never changes a log | choose the files or their folder |
| Official usage | An Anthropic or OpenAI **admin** key, or an xAI management key with your team ID. Personal accounts usually cannot make one | OpenAI only |
| A model for the command bar | Off until you add a key for Anthropic, Gemini or any server that speaks the OpenAI format, such as Ollama on your own computer. Everything works without it | yes |
| Your own scripts | The local webhook, below | desktop app |

The sign-ins for Google, Microsoft and Spotify, and the keys for Canvas, GitHub and the models, were built from the documentation and tested with stand-ins. They have not been tried with real accounts yet.

## Pair a phone

1. In the desktop app, open Settings, Phone, and switch on the phone deck.
2. Point the camera of a phone or tablet on the same Wi-Fi at the code, or type the address and the six digits.
3. Open a deck button for editing and switch on "Show on paired phones" for each one you want there.

A button with a command, a script or a file asks at the computer when a phone presses it. You can switch that off for each button. What looks destructive always asks.

**The website and the desktop app on one computer:** in the desktop app, Settings, Phone, switch on "The website in a browser". In the browser, Settings, Phone, press Pair. Chrome, Edge and Firefox can do this, Safari cannot.

**Without a computer:** open the website on the phone and add it to the home screen. It works alone, also offline. To bring your tasks and dates along, press "Show the code" in Settings, Phone, and scan it. That is a copy and does not stay in step.

## Tokens and cost

Cost is tokens times the list price of each model. A subscription is not billed per token, so the figure is what the same use would cost through the API. A model without a price is flagged and never counted as $0. Prices can be edited, and changes over time are respected.

Google has no way to look up past use with a Gemini key, so for Gemini there are only your local logs. `docs/token-check.md` shows a worked example that you can repeat.

## Safety

- Only buttons you made can run. A notification, the webhook, an imported file or a phone cannot add or change one.
- The desktop app keeps its own copy of each approved command, asks in a system dialog that shows the exact text, and runs only that copy. Changing a button ends its approval.
- Commands that look destructive ask every time.
- Imported layouts arrive with their buttons switched off, for you to read first.
- Keys are encrypted by your operating system in the desktop app. In the browser they last until you close the tab, unless you choose to keep them.
- The webhook and the phone deck are off until you turn them on. The webhook listens only on your own computer. What a paired phone and the computer say to each other is encrypted, and each device has a key of its own that you can take away. The page a phone opens comes over plain HTTP, so somebody who controls the network could change it on its way. Use it on a network you trust. Phones paired with an earlier version have to be paired once more.

## Send a signal from a script

Turn on the local webhook in Settings, Desktop, and copy the token:

```sh
curl -X POST http://127.0.0.1:4271/notify \
  -H "Authorization: Bearer YOUR_TOKEN" -H "Content-Type: application/json" \
  -d '{"title":"Build finished","priority":"high"}'
```

Priority is `low`, `normal`, `high` or `urgent`.

## Not possible

Pharos does not mirror notifications from other apps. Neither Windows nor macOS offers a dependable way for an ordinary app to read them.

## Build it yourself

You need Node 22 or newer.

```sh
npm install
npm run dev            # the web app, at http://localhost:5173
npm test               # unit tests
npm run build          # the website, in dist
npm run test:e2e       # uses the built site in a real browser
npm start              # the desktop app
npm run test:desktop   # drives the built desktop app
npm run dist:win       # Windows installer, in release
npm run dist:mac       # Mac disk images, on a Mac
```

MIT licensed. Fonts, libraries and artwork are listed in [LICENSES.md](LICENSES.md).
