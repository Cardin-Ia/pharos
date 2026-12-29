# Work notes

Heartbeat: 2026-12-29T12:14:16Z
Status: IN PROGRESS

## Exact next step
Phase 0 review in (9 should-fix). A fixes them on phase-0 in worktree pharos-0, then merges into phase-1. New reviewer reads phase-1 f425372..c03f2db in pharos-r

## Done
- Version 1.0.0 is released and live. Its tag stays as it is. This work ships as v2.0.0, once, at the very end.
- Scroll trap, quiet hours, command bar answers, task dates, demo strip, dock clock written on phase-0 (uncommitted until tests)
- Grid reflow with undo and tidy, buddy finds free floor or docks, five step setup, web runs multi-step buttons; browser test split in parts
- Phase 0 complete on branch phase-0, pushed; unit 379 pass, web and desktop browser tests pass
- Phase 1 core: repeats, rules, statistics, search, sums, keys (tests green)
- Phase 0 review done, no blockers

## In progress
- Phase 0. Owner: A. Reviewer: a second reader, then B when it is back.

## Branches and who owns which files
- `main`: released code only. `phase-N`: one per phase, owner A unless listed here.

## Open reviews
- B: everything built while it was away (from commit 44ac606 on), plus the desktop part of 1.0.0.

## Known problems
- Pushing tags from the build session is refused (403). The final release needs another route, see RULES.
