# Handoff

Paste everything under "Prompt" into Codex (gpt-6.3-astra), opened in a clone of this repository.

## Where it stands

- Work happens on the branch `claude/inspiring-goldberg-cm98cc`. `main` is the live site: a push there runs every check and then puts the site online.
- Done and on the branch: the crew (16 buddies, up to 8 at once, jobs with yes and undo, scenes, clothes, friendships), nine new backgrounds, the Harbor, eight themes, about 30 new widgets, mail tabs, one press sign-in for Google, guides for the others, desktop roaming, clipboard tools, encrypted sync, the browser extension, grouped signals, activity history, the crew on the desktop overlay, voice input, everybody aboard, hanging from the top bar, play in rain and snow.
- `docs/ROADMAP.md` is the full list, `docs/PLAN.md` has the decisions.

## Known problems

1. The first push of all this failed on GitHub, so the live site is still 2.0.1. Causes: `src/world/harbor.ts` clashed with `Harbor.tsx` on Windows and Mac (fixed, it is `town.ts` now), and in browser part 4 the check "what a rule wants said waits for the signal in its hand" failed once on the slow machine. Look for the cause in `src/buddies/useTalk.ts`, do not weaken the check.
2. The live Inbox widget shows sent mail, because its search matched applications the person sent. Fixed on the branch in `src/connect/sources/gmailweb.ts` (`waitsFor`), with a test.
3. In 2D the check "it peeks over one too, and leaves what is below free" can fail when somebody of the crew stands where the main buddy lands (`src/crew/Crew.tsx`, `crowded`).

## Left to do

- Get `main` green and live, then a release: version in `package.json` and the lock file, `docs/releases/v3.0.0.md`, tag `v3.0.0`. The tag builds the Windows and Mac apps.
- Desktop: a widget for local servers, layouts that follow the app in front (`src/store/front.ts`), a security look at everything added in `electron/` since 1583376. Nothing of the desktop part was run on a real computer yet.
- "Everyone, start my coding setup" for a buddy, by way of `findRoutine` and `runRoutine`.
- Clothes in pixel mode, clothes to unlock, app volume mixer, window workspaces, freeform placement.
- Mark `docs/ROADMAP.md` honestly: only what works in the built app.

## Prompt

```
Continue Pharos (React 19, TypeScript, zustand, three, Vite web app plus Electron for Windows and Mac). Check out the branch claude/inspiring-goldberg-cm98cc and read docs/HANDOFF.md, docs/ROADMAP.md, docs/PLAN.md and README.md first. HANDOFF.md says what is done, what is broken and what is left. Work through its "Known problems" first, then "Left to do", then what is still open in ROADMAP.md.

Rules:
- Make decisions yourself and write them down in docs/PLAN.md.
- Before a push: npx tsc --noEmit, npx vitest run, npm run build, and only the browser parts you touched (node scripts/e2e-web.mjs <part>). Leave the full set to GitHub and keep working meanwhile. Put several changes in one push, since a new push can cancel a running build.
- Push finished work to main, that is the live site. Publish each feature once it is ready.
- If a GitHub check fails, read the log once. A hiccup of a slow machine may be run again once. If it fails twice it is a real bug: reproduce it with SLOW=3 and fix the cause. Never delete or weaken a check.
- No AI attribution anywhere: not in commits, code, docs or pull requests. Commit as Cardin-Ia <Cardin-Ia@users.noreply.github.com>.
- The repository is public: no keys, no personal data.
- Do not break saved layouts, settings or connections. Do not rewrite the history of main.
- Plain English in the interface, no em dashes, terse code like what is there. Usable without an account. Nothing is sent, deleted or run without a yes. Respect reduced motion and phones.
- Buddies never cover text, buttons or a field being typed in.
- Before your usage limit, push finished work and update docs/HANDOFF.md.
- Keep updates short: what is live, what is next, what was not tested.
```
