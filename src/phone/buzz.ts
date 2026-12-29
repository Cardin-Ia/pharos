/** A short tap that can be felt. Android has it, iPhones do not let a website do this. */
export const canBuzz = () => typeof navigator !== 'undefined' && 'vibrate' in navigator
export const buzz = (how: 'tap' | 'good' | 'bad' = 'tap') => { try { navigator.vibrate?.(how === 'tap' ? 12 : how === 'good' ? [10, 40, 18] : [40, 50, 40]) } catch { /* Not allowed right now. */ } }
