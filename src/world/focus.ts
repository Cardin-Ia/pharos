import type { Timer } from '../store/data'
/** While a focus block runs. A break, a plain timer and a paused block leave the world as it is. */
export const focusing = (t: Pick<Timer, 'kind' | 'endsAt'> | null, now: number) => t?.kind === 'work' && !!t.endsAt && t.endsAt > now
