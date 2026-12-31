import { Vector3 } from 'three'

// Three reads the pivot in local model units. Ignore the tail of the eased roll
// so later poses once again scale and lean from the feet.
const middle = new Vector3(0, 1.15, 0)
export const rollPivot = (amount: number) => amount > 0.01 ? middle : null
