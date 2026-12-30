/** The pennant hangs down in calm weather and lifts as the wind picks up. */
export function pennant(t: number, wind: number) {
  return .56 * (1 - wind) + (.06 + wind * .14) * Math.sin(t * 2.6)
}

export const buoy = { x: -5.6, z: 13 }

/** Follow the same three waves as the sea surface under the buoy. */
export function swell(sea: number, wind: number) {
  const { x, z } = buoy
  return (.7 + wind) * (
    .34 * Math.sin(x * .21 + z * .13 + sea * .8) +
    .2 * Math.sin(x * -.37 + z * .31 + sea * 1.15) +
    .1 * Math.sin(z * .83 - sea * 1.6 + x * .4)
  )
}
