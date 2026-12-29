/** Where the lamp and the moon should sit on the screen, so that cards and clocks do not cover them. */
export function spot(mode: string, w: number): { lamp: [number, number]; orb: [number, number] } {
  const phone = w < 700
  if (mode === 'dashboard') return phone ? { lamp: [0.84, 0.2], orb: [0.6, 0.11] } : { lamp: [0.46, 0.165], orb: [0.36, 0.23] }
  if (mode === 'minimal') return phone ? { lamp: [0.78, 0.2], orb: [0.3, 0.12] } : { lamp: [0.8, 0.27], orb: [0.62, 0.14] }
  return phone ? { lamp: [0.76, 0.2], orb: [0.3, 0.12] } : { lamp: [0.76, 0.34], orb: [0.55, 0.17] }
}
