# Rules for every agent in this repo (Claude, Codex, Antigravity)

## Before your first commit
Run `bash scripts/agent-setup.sh` once. It sets the author and turns on the commit hook.

## Commits
- Author and committer: Cardin-Ia <Cardin-Ia@users.noreply.github.com>
- No AI attribution anywhere: no Co-authored-by lines, no session links, no "Generated with",
  no tool names in commit messages, PR text, branch names, code comments or docs you add.

## Branches and pull requests
- Never push to main. One task = one branch from the latest main = one pull request.
- Name branches after the task: feat/phone-sync, fix/drag-gap, chore/tests.
- Before starting, list open pull requests. If one touches the same files, say so and stop.
- Keep PRs small. In the PR text write: what changed, how you checked it, what you did not check.
- Do not merge your own PR. Never delete or weaken a test to get a green run.

## Review
When asked to review a PR: read the diff against main, run the tests if you can, and list
problems by severity with file and line. Do not edit the author's branch unless asked.

## Handoff
If you are close to a usage limit, commit, push your branch and write what is left in the PR text.
