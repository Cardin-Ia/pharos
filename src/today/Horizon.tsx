/** A quiet sea. By day the sun stands over it where it is by the clock, and after dark a light turns on the shore. */
export function Horizon({ now, today }: { now: number; today: boolean }) {
  const d = new Date(now), h = d.getHours() + d.getMinutes() / 60
  const part = today ? (h - 6) / 14 : 0.3
  const up = part >= 0 && part <= 1
  return (
    <svg className="horizon" viewBox="0 0 320 84" preserveAspectRatio="xMidYMax slice" aria-hidden>
      {up ? <circle className="sun" cx={24 + part * 272} cy={58 - Math.sin(part * Math.PI) * 40} r="9" /> : <><path className="beam" d="M262 34 20 14v26Z" /><path className="tower" d="M258 60l2-24h6l2 24Z" /><circle className="sun" cx="263" cy="33" r="3.5" /></>}
      <path className="sea" d="M0 60q20-4 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0V84H0Z" /><path className="sea" d="M0 69q26-4 52 0t52 0 52 0 52 0 52 0 60 0V84H0Z" /><path className="sea" d="M0 77q18-3 36 0t36 0 36 0 36 0 36 0 36 0 36 0 36 0 32 0V84H0Z" />
    </svg>
  )
}
