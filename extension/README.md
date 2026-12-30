# Pharos for Chromium

Open chrome://extensions, turn on Developer mode, choose Load unpacked and select this extension directory. No build is needed. Reload any open https://cardin-ia.github.io/pharos/ tab after installation. The site must include the receiver from this worktree.

Pin Pharos and click it to edit the page title, paste a selection or start focus. For selected text directly, right-click the selection and choose a Pharos command. A shelf link uses a selected HTTP(S) URL or the source address. The extension cannot read selections automatically from the toolbar with these permissions.

Pending items (including URLs and selected text) stay in local extension storage in plain text until Pharos acknowledges saving them. Avoid sensitive pages. Opening or reloading Pharos retries delivery. Queued timers start upon delivery. A ! badge indicates a failed operation.
