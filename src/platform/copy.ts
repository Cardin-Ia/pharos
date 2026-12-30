/** Check the desktop switch even when Chromium would allow a write after a click.
 * Keep the browser call inside the original gesture on the web. */
export async function withClipboard<T>(use: (board: Clipboard) => Promise<T>) {
  const local = window.pharos?.local
  if (local && !await local.canUseClipboard()) throw new Error('Clipboard access is off in Settings under Desktop.')
  return use(navigator.clipboard)
}
export const copyTextToClipboard = (text: string) => withClipboard(board => board.writeText(text))
