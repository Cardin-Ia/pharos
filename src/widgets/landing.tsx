import './landing.css'
import { Ban, Download } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/** What the thing in the hand would do here: words when it can land, `no` when it cannot, and null when it is none of our business. */
export type Lands = { says: string; no?: boolean } | null
/** What shows where it would land. */
export const Sign = ({ says, no }: { says: string; no?: boolean }) => <div className="landing" data-no={no || undefined} role="status">{no ? <Ban size={22} /> : <Download size={22} />}<b>{says}</b></div>
/** Makes the whole card a place to let go of something. `ref` goes on anything inside the card, and `sign` somewhere in it. */
export function useLanding(what: (d: DataTransfer) => Lands, take: (d: DataTransfer) => void, on = true) {
  const [at, ref] = useState<HTMLElement | null>(null)
  const card = at?.closest<HTMLElement>('.card') ?? at
  const [sees, setSees] = useState<Lands>(null)
  const now = useRef({ what, take })
  now.current = { what, take }
  useEffect(() => {
    if (!card || !on) return
    const over = (e: DragEvent) => {
      const d = e.dataTransfer, is = d && d.effectAllowed !== 'move' ? now.current.what(d) : null
      setSees((was) => (was?.says === is?.says ? was : is))
      if (!d || !is) return
      // Also when it cannot land: otherwise the browser would leave Pharos to open the file.
      e.preventDefault(); d.dropEffect = is.no ? 'none' : 'copy'
    }
    const leave = (e: DragEvent) => { if (!card.contains(e.relatedTarget as Node | null)) setSees(null) }
    const drop = (e: DragEvent) => { setSees(null); const is = e.dataTransfer && now.current.what(e.dataTransfer); if (!is) return; e.preventDefault(); if (!is.no) now.current.take(e.dataTransfer!) }
    card.addEventListener('dragover', over); card.addEventListener('dragleave', leave); card.addEventListener('drop', drop)
    return () => { setSees(null); card.removeEventListener('dragover', over); card.removeEventListener('dragleave', leave); card.removeEventListener('drop', drop) }
  }, [card, on])
  return { ref, sign: sees && card ? createPortal(<Sign {...sees} />, card) : null }
}

export const hasFiles = (d: DataTransfer) => d.types.includes('Files')
/** Whether one of the files in the hand can be a picture. Some browsers only tell once it is dropped. */
export const maybePicture = (d: DataTransfer) => { const f = [...d.items].filter((i) => i.kind === 'file'); return !f.length || f.some((i) => !i.type || i.type.startsWith('image/')) }
export const hasLink = (d: DataTransfer) => d.types.includes('text/uri-list')
export const hasText = (d: DataTransfer) => d.types.includes('text/plain')
/** Tasks from dropped text: one for each line, without the marks of a list. */
export const linesOf = (text: string) => text.split(/\r?\n/).map((l) => l.trim().replace(/^(?:[-*\u2022]|\d{1,3}[.)])\s+/, '').replace(/^\[[ xX]?\]\s+/, '').trim().slice(0, 300)).filter(Boolean)
