import { useId, useMemo } from 'react'

export type Series = { points: [number, number | null][]; color: string; label?: string }
export type Marker = { t: number; color: string; label: string }

type Props = {
  series: Series[]
  t: number // cursor: the line is solid up to here
  start?: number // x axis runs start..end seconds
  end: number
  yRange: [number, number]
  label: string // accessible description
  markers?: Marker[]
  refLine?: { y: number; label: string; color: string }
  future?: boolean // also draw the part after the cursor, faded
  xLabel?: (s: number) => string
}

const W = 320
const H = 140
const L = 38 // left margin for axis labels
const R = 6
const B = 18 // bottom margin
const TOP = 8

// About 4 round tick values between lo and hi.
function ticks(lo: number, hi: number) {
  const step = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => (hi - lo) / s <= 5) ?? 1000
  const out = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000)
  return out
}

export default function LineChart({ series, t, start = 0, end, yRange: [lo, hi], label, markers = [], refLine, future, xLabel = (s) => `${Math.round(s)} s` }: Props) {
  const clip = useId()
  const x = (s: number) => L + ((s - start) / (end - start)) * (W - L - R)
  const y = (v: number) => H - B - ((v - lo) / (hi - lo)) * (H - B - TOP)
  // Paths are memoized: during playback only the clip rectangle moves.
  const paths = useMemo(
    () =>
      series.map((s) => {
        let d = ''
        let pen = false
        for (const [px, v] of s.points) {
          if (px < start) continue
          if (px > end) break
          if (v === null) pen = false
          else {
            d += `${pen ? 'L' : 'M'}${x(px).toFixed(1)},${y(Math.min(Math.max(v, lo), hi)).toFixed(1)}`
            pen = true
          }
        }
        return d
      }),
    [series, start, end, lo, hi],
  )
  const cx = x(Math.min(Math.max(t, start), end))

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <clipPath id={clip}>
        <rect x={0} y={0} width={cx} height={H} />
      </clipPath>
      {ticks(lo, hi).map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#21262d" />
          <text x={L - 5} y={y(v) + 3.5} textAnchor="end">{v}</text>
        </g>
      ))}
      {refLine && (
        <>
          <line x1={L} x2={W - R} y1={y(refLine.y)} y2={y(refLine.y)} stroke={refLine.color} strokeDasharray="4 4" opacity="0.6" />
          <text x={L + 4} y={y(refLine.y) - 4} fill={refLine.color}>{refLine.label}</text>
        </>
      )}
      {markers.filter((m) => m.t >= start && m.t <= end).map((m) => (
        <line key={m.label} x1={x(m.t)} x2={x(m.t)} y1={TOP} y2={H - B} stroke={m.color} strokeDasharray="3 3" strokeWidth="1.5">
          <title>{m.label}</title>
        </line>
      ))}
      <text x={L} y={H - 4}>{xLabel(start)}</text>
      <text x={W - R} y={H - 4} textAnchor="end">{xLabel(end)}</text>
      {paths.map((d, i) => (
        <g key={i}>
          {future && <path d={d} fill="none" stroke={series[i].color} strokeWidth="1.5" opacity="0.25" />}
          <path d={d} fill="none" stroke={series[i].color} strokeWidth="2" clipPath={`url(#${clip})`} />
        </g>
      ))}
      {future && <line x1={cx} x2={cx} y1={TOP} y2={H - B} stroke="#e6edf3" strokeWidth="1" />}
    </svg>
  )
}
