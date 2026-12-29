// Scrolls through every page size and mode and checks that no part of the buddy's body is ever in front of text or a button.
export const BODY = { left: 0.16, right: 0.84, top: 0.1, bottom: 0.96 }
/** Text and buttons under the buddy's body right now, as short descriptions. */
export const under = (page) => page.evaluate((B) => {
  const el = document.querySelector('.buddy')
  if (!el) return null
  const r = el.getBoundingClientRect()
  // While it peeks, what is behind the edge is cut off and not drawn.
  const cut = [...el.querySelectorAll('*')].map((n) => /^inset\(\S+ \S+ ([\d.]+)%/.exec(n.style?.clipPath ?? '')?.[1]).find(Boolean)
  B = { ...B, bottom: Math.min(B.bottom, cut ? 1 - cut / 100 : 1) }
  const b = { left: r.left + r.width * B.left, right: r.left + r.width * B.right, top: r.top + r.height * B.top, bottom: r.top + r.height * B.bottom }
  const hit = (q) => q.width > 1 && q.height > 1 && q.left < b.right - 1 && q.right > b.left + 1 && q.top < b.bottom - 1 && q.bottom > b.top + 1
  // What has scrolled behind the bar at the top is covered by the bar and not by the buddy standing in it.
  const bar = document.querySelector('.top')
  const over = bar && getComputedStyle(bar).position === 'sticky' ? bar.getBoundingClientRect().bottom : 0
  const covered = (n, q) => !bar?.contains(n) && Math.min(q.bottom, b.bottom) <= over + 1
  const seen = (n) => { const s = getComputedStyle(n); return s.visibility !== 'hidden' && s.opacity !== '0' && s.display !== 'none' }
  const out = []
  for (const n of document.querySelectorAll('button, a, input, textarea, select, [role=button]')) if (!el.contains(n) && !n.closest('dialog, .toasts') && seen(n) && hit(n.getBoundingClientRect()) && !covered(n, n.getBoundingClientRect())) out.push(`button ${n.getAttribute('aria-label') ?? n.textContent.trim().slice(0, 24)}`)
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  while (walk.nextNode()) {
    const t = walk.currentNode
    if (!t.data.trim() || el.contains(t) || t.parentElement.closest('.buddy, dialog, .toasts, .sr, script, style') || !seen(t.parentElement)) continue
    range.selectNodeContents(t)
    for (const q of range.getClientRects()) if (hit(q) && !covered(t.parentElement, q)) { out.push(`text ${t.data.trim().slice(0, 24)}`); break }
  }
  return { docked: el.hasAttribute('data-docked'), inside: b.left >= -1 && b.right <= innerWidth + 1 && b.top >= -1 && b.bottom <= innerHeight + 10, size: Math.round(r.width), at: [b.left, b.top, b.right, b.bottom].map(Math.round), out }
}, BODY)
