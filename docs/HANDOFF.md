# Handoff

Paste everything under "Prompt" into Codex (gpt-6.3-astra), opened in a clone of this repository.

## Where it stands

- Work happens on the branch `claude/inspiring-goldberg-cm98cc`. `main` is the live site: a push there runs every check and then puts the site online.
- Done and on the branch: the crew (16 buddies, up to 8 at once, jobs with yes and undo, scenes, clothes, friendships), nine new backgrounds, the Harbor, eight themes, about 30 new widgets, mail tabs, one press sign-in for Google, guides for the others, desktop roaming, clipboard tools, encrypted sync, the browser extension, grouped signals, activity history, the crew on the desktop overlay, voice input, everybody aboard, hanging from the top bar, play in rain and snow.
- `docs/ROADMAP.md` is the full list, `docs/PLAN.md` has the decisions.

## Build and screen review

- The original main build b1bd4a9 failed twice. Run 52723325893 reported a collision with Mochi and a slow buddy start, then Escape leaving Deck and a missed calendar swipe. Windows and Mac passed. Pages skipped. Check the new main run and Pages before calling it live.
- SLOW=3 reproduced the bubble startup timeout on the old build. The old phone test passed locally. The fixes keep the crew away from the lead buddy and page controls, let vertical swipes through and handle Escape while speech fades. See PLAN for the software rendering measurements.
- Reviewed routines, the tutorial and larger text in Chromium at 390 and 1360 pixels. The branch includes pinned and recent commands, trial layouts and meeting mode. Confirm before deleting a routine.
- Run the unit checks without competing graphics tests on a small machine. All 93 files passed in isolation. No physical phone or native desktop checks here.

- d840de2 passed the original slow checks. Run 52758469149 caught two command search regressions. The fixes restore the colon in pop-out search terms and put direct actions before pop-outs. This batch includes the desktop review, tests, version change and release notes.

## Left to do

In this order. The boxes in `docs/ROADMAP.md` marked `[~]` and `[ ]` are the whole list.

1. Verify the new main build and Pages. Read any new failure once and reproduce with SLOW=3 after a second failure.
2. Wait for all checks and Pages on the version commit. Only then tag that commit v3.0.0. Verify release assets and notes.
3. Complete the open entries in all eleven roadmap sections.
