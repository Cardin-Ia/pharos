# Handoff

Paste everything under "Prompt" into Codex (gpt-6.3-astra), opened in a clone of this repository.

## Where it stands

- Work happens on the branch `claude/inspiring-goldberg-cm98cc`. `main` is the live site: a push there runs every check and then puts the site online.
- Done and on the branch: the crew (16 buddies, up to 8 at once, jobs with yes and undo, scenes, clothes, friendships), nine new backgrounds, the Harbor, eight themes, about 30 new widgets, mail tabs, one press sign-in for Google, guides for the others, desktop roaming, clipboard tools, encrypted sync, the browser extension, grouped signals, activity history, the crew on the desktop overlay, voice input, everybody aboard, hanging from the top bar, play in rain and snow.
- `docs/ROADMAP.md` is the full list, `docs/PLAN.md` has the decisions.

## Published

- Main 72a7759 passed the full build and Pages in run 52760109016. Verified the live bundle. The desktop review and its changes are in this commit.
- v3.0.0 was tagged there. The drag preview check passed on the single rerun in 52761819929. Release notes, Windows x64 EXE, and Mac arm64 and x64 DMG and ZIP files are published and verified in the release listing.
- The software graphics fix, crew placement, routine suggestions, tutorial, larger text, command search and pop-outs are live. See PLAN for the measurements. Use separate time for local browser and unit checks on small machines.

## After 3.0

- Newer commits go to the website. The installers stay at 72a7759. Do not move the release tag.
- Pages published 1e8e76d with crew preferences, energy, job schedules, sunset, voice filtering and local reply drafts.
- The wardrobe batch adds walks, performances, pixel clothing, outfits and backpacks. Local type and build checks passed, 1156 tests passed with one skipped, and edit, buddy, looks and talk passed. Inspected both mirror styles. Test on physical phones and both desktop systems when available. See ROADMAP for remaining work.
