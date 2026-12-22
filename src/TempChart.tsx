import { CHART_MAX_C, RUNAWAY_C, type Scenario } from './config.ts'
import { interp } from './sim.ts'

const W = 320
const H = 150
const L = 34 // left margin for axis labels
const B = 20 // bottom margin

// Temperature drawn up to the current time t.
export default function TempChart({ sc, t }: { sc: Scenario; t: number }) {
  const x = (s: number) => L + (s / sc.duration) * (W - L - 6)
  const y = (c: number) => H - B - (c / CHART_MAX_C) * (H - B - 8)
  const pts = [...sc.temp.filter(([s]) => s < t), [t, interp(sc.temp, t)]]
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Cell temperature, illustrative: ${Math.round(interp(sc.temp, t))} °C at ${t.toFixed(0)} seconds`}>
      {[0, 100, 200, 300].map((c) => (
        <g key={c}>
          <line x1={L} x2={W - 6} y1={y(c)} y2={y(c)} stroke="#21262d" />
          <text x={L - 5} y={y(c) + 4} textAnchor="end">{c}</text>
        </g>
      ))}
      <line x1={L} x2={W - 6} y1={y(RUNAWAY_C)} y2={y(RUNAWAY_C)} stroke="#da3633" strokeDasharray="4 4" opacity="0.6" />
      <text x={W - 8} y={y(RUNAWAY_C) - 4} textAnchor="end" fill="#da3633">runaway zone</text>
      <text x={L} y={H - 4}>0 s</text>
      <text x={W - 6} y={H - 4} textAnchor="end">{sc.duration} s</text>
      <polyline points={pts.map(([s, c]) => `${x(s)},${y(c)}`).join(' ')} fill="none" stroke="#f0883e" strokeWidth="2.5" />
    </svg>
  )
}
