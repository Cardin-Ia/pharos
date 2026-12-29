# Work notes

Heartbeat: 2026-12-29T11:11:59Z
Status: IN PROGRESS

## Exact next step
Phase 0: fix what the browser test finds, picture check, merge helper branch, review, merge to main.

## Done
- Version 1.0.0 is released and live. Its tag stays as it is. This work ships as v2.0.0, once, at the very end.
- Scroll trap, quiet hours, command bar answers, task dates, demo strip, dock clock written on phase-0 (uncommitted until tests)
- Grid reflow with undo and tidy, buddy finds free floor or docks, five step setup, web runs multi-step buttons; browser test split in parts

## In progress
- Phase 0. Owner: A. Reviewer: a second reader, then B when it is back.

## Branches and who owns which files
- `main`: released code only. `phase-N`: one per phase, owner A unless listed here.

## Open reviews
- B: everything built while it was away (from commit 44ac606 on), plus the desktop part of 1.0.0.

## Known problems
- Pushing tags from the build session is refused (403). The final release needs another route, see RULES.
