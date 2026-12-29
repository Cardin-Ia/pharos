import { Suspense, type CSSProperties, type ReactNode } from 'react'
import { valuesOf } from '../core/options'
import type { WidgetRef } from '../store/layout'
import { inkOn } from '../theme/contrast'
import { WIDGETS } from '../widgets'
import { COMMON, ThisWidget } from '../widgets/options'
import { Guard } from './Guard'
import { cx } from './kit'

/** One widget on a card, outside the dashboard: in a mode or in a pop-out. */
export function WidgetCard({ w, className, children }: { w: WidgetRef; className?: string; children?: ReactNode }) {
  const def = WIDGETS[w.type]
  if (!def) return null
  const look = valuesOf(COMMON, w.set)
  const title = look.title.trim()
  const bare = look.look === 'auto' ? !!def.bare : look.look === 'bare'
  return (
    <section className={cx('card', bare && 'bare', bare && !def.bare && 'loose', title && 'named', `w-${w.type}`, className)} aria-label={title || def.name} style={look.accent ? { '--accent': look.accent, '--accent-ink': inkOn(look.accent) } as CSSProperties : undefined}>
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
