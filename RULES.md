# Rules and plan for this job

Two builders: A leads (architecture, integration, merges, design). B builds self-contained modules and reviews A.

## Resuming
1. Read NOTES.md. Finished: delete the scheduled task and this branch, stop. Heartbeat under 45 minutes old: stop.
2. Otherwise check git state on every branch, rerun the tests, then carry on from "Exact next step". Never redo finished work. Never put two builders on the same files.
3. Update NOTES.md after every finished unit and at least every 20 minutes. Commit and push code after every working unit.

## Working
- Do not stop for questions, approvals or choices. Decide, and record it in docs/PLAN.md on main.
- A feature that needs a private key or account: build it with its paste-in setup, test against fixtures, mark it "not tried with a real account".
- A blocked route: take another allowed one, or ship the rest and write down the gap.
- Read README.md and docs/PLAN.md first. Check current docs for every API and library. Extend what exists.
- At most two of A's helpers at once, always, also after B is back: they keep running. B returns 2026-12-29 13:00 UTC: first reviews everything built meanwhile, then builds its own modules per the split, and also reviews the helpers' work. Handing over before a limit stays as below.
- Shared contracts first (types, platform interface, connectors, notifications, actions). Then split by module, each builder on its own branch or worktree with a written list of files.
- Everything gets a real review by the other builder: run it, try to break it. A disagreement is settled by a test. No review after 30 minutes: do a strict second pass, merge, queue the review.
- Check B's limit before each task and every 20 minutes (app-server method account/rateLimits/read). At 80% of the short window or 90% of the week B finishes its small step, commits and writes a handoff; A takes over.
- Short output, screenshots only as proof, no polishing nobody sees.

## Always
- TypeScript, React, Vite, Electron, one codebase, through src/platform. Local first, no required account or backend.
- No keys or personal data in the repo, keys encrypted on desktop. The repo is public.
- No assistant attribution anywhere: code, comments, docs, app text, commits, branch names. Check git log before every push.
- Merge to main only when green. Main updates the live site.
- No `v*` tag and no release until every phase passes, the live site is checked, and Windows and Mac are green on the final commit.
- Saved layouts and settings of existing users are migrated, never lost.
- Nothing from a notification, webhook, feed, import or phone can create or run a command.
- 60 fps target, 3D paused when hidden, low idle use, performance mode, reduced motion, keyboard and screen reader friendly.
- No made-up data shown as real. Never weaken, skip or delete a test to make it pass.
- What could not be tried on real hardware or a real account is called "not verified".

## Phases
After each: tests green, cross-reviewed, merged, live site checked.

0. Fixes: page scroll over cards; own reminders always ring in quiet hours, with badge, held list and summary; command bar answers instead of making tasks; predictable grid reflow with preview and undo; buddy never covers content; task dates with times; clipped "Desktop app" badge, no dead starter button on web, demo banner, demo Connections preview, dock clock; short skippable setup; lighthouse whole in every theme, size and mode; Mac checks reliable; music toggle follows real playback.
1. Hub: one notification center (priority, groups, snooze, actions, history, search, mute, sounds per source); real reminders (natural language, repeats, before-due, catch-up); browser notifications, service worker, offline, calendar export; statistics page; command bar that answers locally, optional model key off by default; rules engine; customize everything, profiles by time or rule, backups, undo.
2. Buddies as assistants: many animations, varied dialogue, optional voice, briefings, walking to and pointing at widgets, action buttons, reactions, chattiness controls.
3. Connector system (steps, paste-in, test, status, last sync, disconnect, honest errors): Canvas, Spotify, Gmail, GitHub with builds, calendars, weather, stocks and crypto, RSS and news, Discord, BART, sports and Valorant, custom API widget, webhooks, embeds, deep links. Many widgets, lazy loaded. Music widget with cover, volume, lyrics where permitted.
4. Pop-outs (Document Picture-in-Picture, popup fallback, always-on-top on desktop); mini music player; mini browser and video player with blocked-embed fallback; every mode (island, deck, dock, taskbar) holds its own chosen widgets and has a mini dashboard preview; web does all a browser can.
5. Phone: designed for a phone; synced or standalone; stream deck for the computer extending electron/phone.ts (pages, folders, toggles, sliders, per-app profiles, macro recorder, haptics, QR); web page triggers the desktop app through a paired local link; strict, encrypted if possible.
6. Free rein: lighthouse as live status light, focus world, reactive scenes, transitions, sound, shareable codes, shortcut sheet, Today view.

## Finished means
Clean clone passes everything; CI green on web, Windows and Mac; live site checked on phone and desktop; each phase 0 item, each connector's setup and each headline feature demonstrated; README updated; reviews closed or listed; scheduled task and this branch deleted; release published and its files checked; short final report.
