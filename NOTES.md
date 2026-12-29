# Work notes

Heartbeat: 2026-12-29T13:19:14Z
Status: IN PROGRESS

## Exact next step
main=3c9ca14 building (run 52529150628). Next: review+merge phase-2-buddies, then phase-3-base (fix grid.test load), then phase 4. Second engineer at 77% short limit, back 17:57 UTC; queue: review phase-2-buddies, phase-3-base, phase-3-everyday, then sign-in module + Spotify + Gmail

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

## In progress
- Phase 0. Owner: A. Reviewer: a second reader, then B when it is back.

## Branches and who owns which files
- `main`: released code only. `phase-N`: one per phase, owner A unless listed here.

## Open reviews
- B: everything built while it was away (from commit 44ac606 on), plus the desktop part of 1.0.0.

## Known problems
- Pushing tags from the build session is refused (403). The final release needs another route, see RULES.
