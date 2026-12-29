/** What the converter offers, by the names that src/core/sums.ts knows. */
export const UNIT_KINDS = {
  length: { name: 'Length', units: ['m', 'km', 'cm', 'mm', 'mi', 'ft', 'in', 'yd', 'nmi'], first: ['km', 'mi'] },
  weight: { name: 'Weight', units: ['g', 'kg', 'mg', 'lb', 'oz', 'st'], first: ['kg', 'lb'] },
  heat: { name: 'Temperature', units: ['C', 'F', 'K'], first: ['F', 'C'] },
  volume: { name: 'Volume', units: ['l', 'ml', 'cups', 'tbsp', 'tsp', 'gal', 'pt', 'qt', 'fl oz'], first: ['cups', 'ml'] },
  speed: { name: 'Speed', units: ['km/h', 'mph', 'm/s', 'knots'], first: ['km/h', 'mph'] },
  area: { name: 'Area', units: ['m2', 'ft2', 'acres', 'ha'], first: ['m2', 'ft2'] },
  time: { name: 'Time', units: ['seconds', 'minutes', 'hours', 'days', 'weeks'], first: ['hours', 'minutes'] },
  data: { name: 'Data', units: ['B', 'KB', 'MB', 'GB', 'TB', 'MiB', 'GiB', 'Mbit', 'Gbit'], first: ['GB', 'MB'] },
} as const
export type UnitKind = keyof typeof UNIT_KINDS
export const unitName = (u: string) => (/^[CF]$/.test(u) ? `°${u}` : u === 'm2' ? 'm²' : u === 'ft2' ? 'ft²' : u)
