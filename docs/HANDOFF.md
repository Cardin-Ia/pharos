# Handoff

Paste everything under "Prompt" into Codex (gpt-6.3-astra), opened in a clone of this repository.

## Where it stands

- Work happens on the branch `claude/inspiring-goldberg-cm98cc`. `main` is the live site: a push there runs every check and then puts the site online.
- Done and on the branch: the crew (16 buddies, up to 8 at once, jobs with yes and undo, scenes, clothes, friendships), nine new backgrounds, the Harbor, eight themes, about 30 new widgets, mail tabs, one press sign-in for Google, guides for the others, desktop roaming, clipboard tools, encrypted sync, the browser extension, grouped signals, activity history, the crew on the desktop overlay, voice input, everybody aboard, hanging from the top bar, play in rain and snow.
- `docs/ROADMAP.md` is the full list, `docs/PLAN.md` has the decisions.

## Known problems

1. See which commit of `main` last passed on GitHub (Actions, "build"). The push `8d8ac18` holds the crew, the widgets, the mail tabs and the fix for the Inbox that showed sent mail. Newer work is on the branch only.
2. The browser check "what a rule wants said waits for the signal in its hand" failed once on GitHub and passed 11 of 11 times here, down to a seventh of the speed. If it fails again, look for the cause in `src/buddies/useTalk.ts` and do not weaken the check.
3. "It peeks over one too, and leaves what is below free" failed now and then because somebody of the crew stood where the main buddy landed. `crowded` in `src/crew/Crew.tsx` was changed for that and it passed twice since.

## On the branch, not live yet

Routines with "Start my coding setup" (also by telling a buddy), pinned and recent commands, text size, trying out a layout, meeting mode and the tutorial led by the buddy. Typecheck, unit tests, build and the parts start, edit, phone and today pass. Nobody has looked at how the tutorial, the routines and the text sizes look, on a computer or a phone. Do that, then push to `main`.

## Left to do

- A release: version in `package.json` and the lock file, `docs/releases/v3.0.0.md`, tag `v3.0.0`. The tag builds the Windows and Mac apps.
- Desktop: a widget for local servers, layouts that follow the app in front (`src/store/front.ts`), and a security look at everything added in `electron/` since 1583376. Nothing of the new desktop part was run on a real computer yet.
- Hanging from the top bar was built and never seen happening. Rain, snow and voice input were not tried either.
- Clothes in pixel mode, clothes to unlock, app volume mixer, window workspaces, freeform placement.
- Go through `docs/ROADMAP.md` and mark honestly what works in the built app. Most boxes are still open although the work is done.
- 27 commits on `main` name "Claude" as their author. Taking that off means rewriting `main`, which only the owner may decide.

## Prompt

```
Continue Pharos (React 19, TypeScript, zustand, three, Vite web app plus Electron for Windows and Mac). Check out the branch claude/inspiring-goldberg-cm98cc and read docs/HANDOFF.md, docs/ROADMAP.md, docs/PLAN.md and README.md first. HANDOFF.md says what is done, what is broken and what is left. Work through its "Known problems" first, then "On the branch, not live yet", then "Left to do", then what is still open in ROADMAP.md.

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
