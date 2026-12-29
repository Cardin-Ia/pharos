import { Suspense, type ReactNode } from 'react'
import type { WidgetRef } from '../store/layout'
import { WIDGETS } from '../widgets'
import { ThisWidget } from '../widgets/options'
import { Guard } from './Guard'
import { cx } from './kit'
import { useSkin } from './useSkin'

/** One widget on a card, outside the dashboard: in a mode or in a pop-out. */
export function WidgetCard({ w, className, children }: { w: WidgetRef; className?: string; children?: ReactNode }) {
  const def = WIDGETS[w.type]
  const skin = useSkin(w)
  if (!def) return null
  const { title } = skin
  return (
    <section className={cx('card', skin.bare && 'bare', skin.loose && 'loose', title && 'named', `w-${w.type}`, className)} aria-label={title || def.name} {...skin.attrs}>
      <div className="card-in">
        {title && <h2 className="card-title">{title}</h2>}
        <div className="card-body">
          <Guard instead={(again) => <p className="fine">{def.name} ran into a problem. Everything else still works. <button type="button" className="link" onClick={again}>Try again</button></p>}><ThisWidget value={w}><Suspense fallback={<div className="loading" role="status" aria-label="Loading"><i /><i /><i /></div>}><def.view /></Suspense></ThisWidget></Guard>
        </div>
      </div>
      {children}
    </section>
  )
}
