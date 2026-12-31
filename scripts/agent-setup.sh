#!/usr/bin/env bash
# Safe to run many times. Used by Claude, Codex and Antigravity.
cd "$(git rev-parse --show-toplevel)" || exit 0
git config user.name "Cardin-Ia"
git config user.email "Cardin-Ia@users.noreply.github.com"
chmod +x .githooks/commit-msg 2>/dev/null
git config core.hooksPath .githooks
