# Work notes

Heartbeat: 2026-12-30T07:03:40Z
Status: IN PROGRESS

## Exact next step
tag rerun of browser 4, then release and live check

## Done
- Version 1.0.0 is released and live. Its tag stays as it is. This work ships as v2.0.0, once, at the very end.
- Scroll trap, quiet hours, command bar answers, task dates, demo strip, dock clock written on phase-0 (uncommitted until tests)
- Grid reflow with undo and tidy, buddy finds free floor or docks, five step setup, web runs multi-step buttons; browser test split in parts
- Phase 0 complete on branch phase-0, pushed; unit 379 pass, web and desktop browser tests pass
- Phase 1 core: repeats, rules, statistics, search, sums, keys (tests green)
- Phase 0 review done, no blockers
- Phase 0 review fixes done and merged to main
- Phase 1: per-widget settings, my review findings fixed (500 tests)
- Phase 1: wording and sums fixes merged (522 tests)
- Connection system with setup screen, News, Canvas, 15 tests
- Phase 1 merged to main (633a83f)
- Seven more connections written and tried against the real services
- Two reviews of phases 0-1 received
- Second engineer's data fixes reviewed and merged
- Phase 1 fixes pushed to main
- Buddies branch reviewed
- Phase 1 green on web, Windows, Mac and live; buddies, connections and everyday widgets joined on phase-3-base, 709 tests
- Connections review fixed, 720 tests
- Review 32 fixed (rejected: second half of 21, see below), 739 tests, all browser parts and offline good
- main = 6540f6c, CI 52584211861 running
- Sign-in merged into phase-3-base; Astra on phase-3-calendars; main 6540f6c green and live
- Now-playing upgrade committed and pushed on phase-3-base
- Astra's calendars reviewed: 2 faults found and fixed; Astra out until 22:58 UTC
- Phase 3 calendars merged and pushed (5a941b5 + 1), offline list fixed; phase 6 world helper started in pharos-b
- Phase 4 reviewed
- Mini player done; phase 5 finished and reviewed
- Phases 3 and 4 pushed to main 3082745
- Both helpers resumed 22:52
- phase 6 world merged into local branch phase-6
- themes + widget styles done; day view, codes, sounds, keys merged; review 41 received (25 findings)
- phone fixes and the optional model for the command bar merged into phase-6
- phase 6, themes, widget colors, model key and the review 41 fixes merged and pushed to main
- Astra review 51 done (25 findings, list in scratchpad/astra/review-51.md); README for version 2 written
- Phase 6 build on GitHub finished, see ci-p6.txt
- main afe1f93 pushed (new README, tap fix, buddy check fix)
- own review of the review-51 fixes so far: electron, engine, link, phone, undo, photos, logs, Today: no findings. Brief phases 0 to 6 compared with the code: nothing missing
- fix-phone2 and fix-rest merged, version 2.0.0 set
- Windows check on afe1f93 failed only on the program list in a pop-out (12 s wait), wait made as long as the app's own
- all parts green here, pushed to main
- main 4694a1b build finished
- 4694a1b is live and checked at both sizes, web and Windows green, Mac failed one test, fixed
- final build finished
- gate passed on 4fa4d4c: web, Windows, Mac green, live checked, clean clone passed
- owner published v2.0.0 on 4fa4d4c
- release v2.0.0 has all five installers
- island steps aside
- gallery, deck and dock defaults, Gmail on the web, pop-out fix
- voices, drag gaps, buddy, Windows covers and volume
- one-button Google on desktop, Canvas school sign-in
- buddy and grid joined
- fixed what CI found: Windows cover, drag speed
- Windows job green
- review 9 fixed
- talk check fixed
- 2.0.1 live
- bubble, grid and flaky checks fixed
- checks hardened
- bubble row and floor fixed
- slow computers: 3D leaves time for the page
- tag moved
- bubble check fixed

## In progress
- Phase 0. Owner: A. Reviewer: a second reader, then B when it is back.

## Branches and who owns which files
- `main`: released code only. `phase-N`: one per phase, owner A unless listed here.

## Open reviews
- B: everything built while it was away (from commit 44ac606 on), plus the desktop part of 1.0.0.

## Known problems
- Pushing tags from the build session is refused (403). The final release needs another route, see RULES.
