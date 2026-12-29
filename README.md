# Pharos

A lookout for your day: a notification center, a widget dashboard, a shortcut deck and a token tracker, watched over by a lighthouse and a small 3D buddy.

**[Open it in your browser](https://cardin-ia.github.io/pharos/)** and choose "Look around with demo data" to see it filled in.

![The dashboard at night, with demo data](docs/screens/dashboard.jpg)

| Pixel sprites and flat scenes in 2D mode | On a phone | The desktop app's phone deck |
| --- | --- | --- |
| ![2D mode](docs/screens/regatta-2d.jpg) | <img src="docs/screens/phone.jpg" width="200" alt="On a phone"> | <img src="docs/screens/phone-deck.jpg" width="200" alt="Phone deck"> |

There is no account and no server. What you put in stays on your device.

## Get the desktop app

Download it from [Releases](https://github.com/Cardin-Ia/pharos/releases). The installers are not signed with a paid certificate, so the first start shows a warning.

- **Windows:** in the blue box, choose *More info*, then *Run anyway*.
- **Mac:** open it once, then go to System Settings, Privacy & Security, and choose *Open Anyway*. Use the arm64 file for Apple chips and x64 for Intel.

## What it does

| | Web | Desktop |
| --- | --- | --- |
| Widgets on a grid: clock, weather, tasks, notes, deadlines, calendar, focus timer, GitHub and more | yes | yes |
| Pages, stacks, layouts and profiles, with import and export | yes | yes |
| Signals with snooze, quiet hours, grouping and history | yes | yes |
| Eleven themes, a color, photo, font and corners for each widget, an editor, 3D and shader backgrounds, your own picture or video | yes | yes |
| Four buddies, in 3D or as pixel sprites | yes | yes, floating over other apps |
| Dashboard, minimal, island, dock and deck modes | yes, and each can open in a small window on top of other tabs (Chrome and Edge) | yes, and pop-outs float on top |
| Deck buttons: websites, web requests, timers, sounds, themes | yes | yes |
| Your own widgets in the island, dock, deck and tray panel | yes | yes |
| Deck buttons: apps, files, commands, scripts and macros with them | apps that have a link, like `spotify:` | yes |
| Token use and cost for Claude, Codex, Gemini and Grok | from files you pick, or a folder it reads again (Chrome and Edge) | reads the logs by itself |
| Official usage figures with your own admin key | OpenAI | OpenAI, Anthropic and xAI |
| Tray or menu bar, global hotkeys, start at login, system notifications | | yes |
| Processor, memory and disk, now playing, Gmail | | yes |
| Phone as a deck and second screen, and a webhook for your scripts | | yes |
| Buttons, switches and sliders, folders, and a recorder that turns what you do in Pharos into a button | yes | yes, with apps, files, commands and volume |
| Deck of the desktop app in a browser on the same computer | with the desktop app running | |

Desktop features show a "Desktop app" badge in the browser.

## Connect your things

Everything is optional and lives in Settings, under Connections and Desktop. Nothing is shared with anyone but the service it belongs to.

| | How | Web |
| --- | --- | --- |
| Weather | Type your town in Settings, General. No key is needed | yes |
| Calendar | Paste your private iCal link. In Google Calendar it is under Settings, your calendar, Integrate calendar, *Secret address in iCal format*. Outlook and Apple have a similar link. Or open an .ics file | Most calendars refuse links in a browser, so open the file there |
| GitHub | Type your user name. A classic token with `read:user` and `notifications` adds unread notifications, and `repo` adds private activity | yes |
| Gmail replies | Needs your own free Google client. Settings walks through it in four steps, about five minutes. Pharos can only read | desktop app |
| Claude, Codex, Gemini and Grok logs | The desktop app finds them by itself. It follows `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME` and `GROK_HOME`, and never changes a log | choose the files or their folder |
| Official usage | An Anthropic or OpenAI **admin** key, or an xAI management key with your team ID. Personal accounts usually cannot make one | OpenAI only |
| Your own scripts | The local webhook, below | desktop app |
| Phone or tablet as a deck and second screen | Turn it on in Settings, Phone, then point the camera of a device on the same Wi-Fi at the code. Mark each button you want there with "Show on paired phones" | desktop app |
| The website pressing buttons of the desktop app | In the desktop app, Settings, Phone, switch on "The website on this computer". In the browser, Settings, Phone, press Pair. Chrome, Edge and Firefox can do this, Safari cannot | both |
| A copy of your tasks and dates on a phone, without the desktop app | Settings, Phone, Show the code, then scan it. It is a copy and does not stay in step | web app |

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
