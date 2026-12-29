/** Sums and units for the command bar. A small reader of its own: nothing typed there is ever run as code. */

const FUN: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, ln: Math.log, log: Math.log10,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp,
}
const CONST: Record<string, number> = { pi: Math.PI, e: Math.E }

/** The result of a sum, or null when the text is not one. */
export function calc(text: string): number | null {
  const s = text.toLowerCase().replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\bof\b/g, '*').replace(/\btimes\b/g, '*').replace(/\bplus\b/g, '+').replace(/\bminus\b/g, '-').replace(/\bdivided by\b/g, '/').replace(/(\d)\s*x\s*(?=\d)/g, '$1*').replace(/\*\*/g, '^')
    // "20% off 50" is what is left to pay.
    .replace(/(\d*\.?\d+)\s*%\s*off\s+(?:\*\s*)?[$€£]?(?=[\d.(])/g, '(100-$1)/100*')
  const parts = s.match(/\d*\.?\d+(?:e[+-]?\d+)?|[a-z]+|[-+*/^%()]|\S/g)
  if (!parts || parts.length > 200) return null
  let i = 0
  let deep = 0
  class Bad extends Error {}
  const eat = (t: string) => (parts[i] === t ? (i++, true) : false)
  // A percentage after + or - is part of what stands before it: 80 + 15% is 92.
  const sum = (): number => {
    let v = product()[0]
    for (;;) {
      const op = parts[i]
      if (op !== '+' && op !== '-') return v
      i++
      const [r, pct] = product()
      const x = pct ? v * r : r
      v = op === '+' ? v + x : v - x
    }
  }
  const product = (): [number, boolean] => {
    let [v, pct] = signed()
    for (;;) {
      if (eat('*')) { v *= signed()[0]; pct = false }
      else if (eat('/')) { v /= signed()[0]; pct = false }
      // 17 % 5 is what is left over. 15% on its own is a percentage, and that is read further down.
      else if (parts[i] === '%' && /^[\d.(a-z]/.test(parts[i + 1] ?? '')) { i++; v %= signed()[0]; pct = false }
      else return [v, pct]
    }
  }
  const signed = (): [number, boolean] => {
    if (++deep > 100) throw new Bad()
    try {
      if (eat('-')) { const [v, p] = signed(); return [-v, p] }
      if (eat('+')) return signed()
      let v = atom()
      if (eat('^')) v **= signed()[0]
      if (parts[i] === '%' && !/^[\d.(a-z]/.test(parts[i + 1] ?? '')) { i++; return [v / 100, true] }
      return [v, false]
    } finally { deep-- }
  }
  const atom = (): number => {
    const t = parts[i++]
    if (t === undefined) throw new Bad()
    if (t === '(') { const v = sum(); if (!eat(')')) throw new Bad(); return v }
    if (/^[\d.]/.test(t)) return Number(t)
    if (Object.hasOwn(FUN, t)) { if (!eat('(')) throw new Bad(); const v = FUN[t]!(sum()); if (!eat(')')) throw new Bad(); return v }
    if (Object.hasOwn(CONST, t)) return CONST[t]!
    throw new Bad()
  }
  // Only a sum counts: a number alone, or a word like "e", is just something typed.
  if (!/[-+*/^%(]/.test(s.replace(/^\s*-/, ''))) return null
  try {
    const v = sum()
    return i === parts.length && Number.isFinite(v) ? v : null
  } catch (e) {
    if (e instanceof Bad) return null
    throw e
  }
}

/** Every unit as so many of the first one of its kind. */
const UNITS: Record<string, [kind: string, size: number, name: string]> = {}
const put = (kind: string, size: number, name: string, ...also: string[]) => { for (const a of [name, ...also]) UNITS[a.toLowerCase()] = [kind, size, name] }
put('length', 1, 'm', 'meter', 'meters', 'metre', 'metres'); put('length', 1000, 'km', 'kilometer', 'kilometers', 'kilometre', 'kilometres', 'kms'); put('length', 0.01, 'cm', 'centimeter', 'centimeters', 'centimetre', 'centimetres')
put('length', 0.001, 'mm', 'millimeter', 'millimeters', 'millimetre', 'millimetres'); put('length', 1609.344, 'mi', 'mile', 'miles'); put('length', 0.3048, 'ft', 'foot', 'feet'); put('length', 0.0254, 'in', 'inch', 'inches'); put('length', 0.9144, 'yd', 'yard', 'yards'); put('length', 1852, 'nmi', 'nautical mile', 'nautical miles')
put('weight', 1, 'g', 'gram', 'grams'); put('weight', 1000, 'kg', 'kilo', 'kilos', 'kilogram', 'kilograms'); put('weight', 0.001, 'mg', 'milligram', 'milligrams'); put('weight', 453.59237, 'lb', 'lbs', 'pound', 'pounds'); put('weight', 28.349523125, 'oz', 'ounce', 'ounces'); put('weight', 6350.29318, 'st', 'stone')
put('volume', 1, 'l', 'liter', 'liters', 'litre', 'litres'); put('volume', 0.001, 'ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'); put('volume', 0.2365882365, 'cups', 'cup'); put('volume', 0.01478676478, 'tbsp', 'tablespoon', 'tablespoons'); put('volume', 0.00492892159, 'tsp', 'teaspoon', 'teaspoons')
put('volume', 3.785411784, 'gal', 'gallon', 'gallons'); put('volume', 0.473176473, 'pt', 'pint', 'pints'); put('volume', 0.946352946, 'qt', 'quart', 'quarts'); put('volume', 0.0295735295625, 'fl oz', 'fluid ounce', 'fluid ounces', 'floz')
put('speed', 1, 'm/s', 'mps'); put('speed', 1 / 3.6, 'km/h', 'kph', 'kmh'); put('speed', 0.44704, 'mph'); put('speed', 1852 / 3600, 'knots', 'knot', 'kn')
put('time', 1, 'seconds', 's', 'sec', 'secs', 'second'); put('time', 60, 'minutes', 'min', 'mins', 'minute'); put('time', 3600, 'hours', 'h', 'hr', 'hrs', 'hour'); put('time', 86400, 'days', 'd', 'day'); put('time', 604800, 'weeks', 'week', 'w')
put('data', 1, 'B', 'byte', 'bytes'); put('data', 1e3, 'KB', 'kilobyte', 'kilobytes'); put('data', 1e6, 'MB', 'megabyte', 'megabytes'); put('data', 1e9, 'GB', 'gigabyte', 'gigabytes'); put('data', 1e12, 'TB', 'terabyte', 'terabytes'); put('data', 1024, 'KiB'); put('data', 1048576, 'MiB'); put('data', 1073741824, 'GiB')
put('data', 1 / 8, 'bits', 'bit'); put('data', 125, 'Kbit', 'kilobit', 'kilobits'); put('data', 125e3, 'Mbit', 'megabit', 'megabits'); put('data', 125e6, 'Gbit', 'gigabit', 'gigabits'); put('data', 125e9, 'Tbit', 'terabit', 'terabits')
put('area', 1, 'm2', 'sqm', 'square meters', 'square metres'); put('area', 0.09290304, 'ft2', 'sqft', 'square feet'); put('area', 4046.8564224, 'acres', 'acre'); put('area', 10000, 'ha', 'hectare', 'hectares')
const HEAT: Record<string, 'C' | 'F' | 'K'> = { c: 'C', celsius: 'C', f: 'F', fahrenheit: 'F', k: 'K', kelvin: 'K' }

/** People write "mb" for megabytes, but "Mb" with that one capital is megabits. */
const unit = (raw: string) => { const u = /^[KMGT]b$/.test(raw) ? `${raw[0]}bit`.toLowerCase() : raw.toLowerCase(); return Object.hasOwn(UNITS, u) ? UNITS[u] : undefined }

export const tidyNumber = (n: number) => {
  const a = Math.abs(n)
  // Past these a number only holds its first digits, and showing the rest would make them up.
  if ((a >= 1e15 && !Number.isSafeInteger(n)) || (a > 0 && a < 1e-6)) return n.toExponential(4).replace(/\.?0+e/, 'e')
  return (Number.isSafeInteger(n) ? n : Number(n.toPrecision(15))).toLocaleString('en-US', { maximumFractionDigits: a >= 1 ? 4 : 6 })
}
/** All the digits there are, without commas or rounding, for pasting somewhere else. */
const allDigits = (n: number) => {
  if (Number.isSafeInteger(n)) return String(n)
  const p = n.toPrecision(15)
  return p.includes('e') ? p.replace(/\.?0+e/, 'e') : String(Number(p))
}

/** "5 km in miles", "72f to c", "convert 3 cups to ml". */
export function convert(text: string): { from: string; to: string; value: number } | null {
  const m = text.trim().replace(/[?]+$/, '').match(/^(?:convert\s+|what\s+is\s+|what's\s+|how\s+much\s+is\s+)?(-?[\d.,]+(?:\s*\/\s*\d+)?)\s*°?\s*([a-z][a-z0-9/ ]*?)\s+(?:in|to|into|as)\s+°?\s*([a-z][a-z0-9/ ]*)$/i)
  if (!m) return null
  const [a, b] = m[1]!.split('/')
  const n = Number(a!.replace(/,(?=\d{3})/g, '')) / (b ? Number(b) : 1)
  const [f, t] = [m[2]!.toLowerCase().trim(), m[3]!.toLowerCase().trim()]
  if (!Number.isFinite(n)) return null
  const hf = Object.hasOwn(HEAT, f) && HEAT[f]
  const ht = Object.hasOwn(HEAT, t) && HEAT[t]
  if (hf && ht) {
    const c = hf === 'C' ? n : hf === 'F' ? (n - 32) / 1.8 : n - 273.15
    // Nothing is colder than this, so the question was a slip.
    if (c < -273.15 - 1e-9) return null
    return { from: `${tidyNumber(n)} ${hf === 'K' ? 'K' : `°${hf}`}`, to: ht === 'K' ? 'K' : `°${ht}`, value: ht === 'C' ? c : ht === 'F' ? c * 1.8 + 32 : c + 273.15 }
  }
  const x = unit(m[2]!.trim())
  const y = unit(m[3]!.trim())
  if (!x || !y || x[0] !== y[0]) return null
  return { from: `${tidyNumber(n)} ${x[2]}`, to: y[2], value: (n * x[1]) / y[1] }
}

/** Text that starts by asking for a sum is one, whatever it looks like. */
const ASKED = /^(?:calculate|calc|=)\s*/i
function work(text: string): { value: number; unit: string; about: string } | null {
  const u = convert(text)
  if (u) return { value: u.value, unit: ` ${u.to}`, about: u.from }
  const s = text.trim().replace(ASKED, '').replace(/^(?:what\s+is|what's|how\s+much\s+is)\s*/i, '').replace(/[=?]+$/, '').trim()
  if (!s || (!ASKED.test(text.trim()) && looksLikeDate(s))) return null
  const v = calc(s)
  return v === null ? null : { value: v, unit: '', about: s }
}
/** Dates and phone numbers hold the same signs as a sum. "12/29" is a day far more often than a fraction, "10/3" and "50-8" are not. */
const looksLikeDate = (s: string) => /^\d{1,4}([-/])\d{1,2}\1\d{1,4}$/.test(s) || /^(?:0?[1-9]|1[0-2])\/(?:1[3-9]|2\d|3[01])$/.test(s) || /^(?:19|20)\d\d-(?:0[1-9]|1[0-2])$/.test(s)
  || (/^\+?\d[\d ()-]{8,}$/.test(s) && !/[*/^%+]/.test(s.slice(1)) && !/\s-\s/.test(s))

/** What the command bar shows for a sum or a unit, or null. */
export function reckon(text: string): { text: string; about: string } | null {
  const w = work(text)
  return w && { text: `${tidyNumber(w.value)}${w.unit}`, about: w.about }
}
/** What to copy for it: the number alone, with every digit. */
export function copyText(text: string): string | null {
  const w = work(text)
  return w && allDigits(w.value)
}
