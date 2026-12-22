import { REAL, TEMP_COLORS, type Scenario, type Step } from './config.ts'

// Linear interpolation through [time, value] points, clamped at both ends.
export function interp(pts: [number, number][], t: number): number {
  if (t <= pts[0][0]) return pts[0][1]
  for (let i = 1; i < pts.length; i++) {
    const [t1, v1] = pts[i]
    if (t <= t1) {
      const [t0, v0] = pts[i - 1]
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0)
    }
  }
  return pts[pts.length - 1][1]
}

export type SimState = { index: number; step: Step; detected: boolean; alarm: boolean; switchOpen: boolean }

// Current step at time t, with the carried-forward device flags.
export function stateAt(sc: Scenario, t: number): SimState {
  const s = { index: 0, detected: false, alarm: false, switchOpen: false }
  sc.steps.forEach((st, i) => {
    if (st.at > t) return
    s.index = i
    for (const k of ['detected', 'alarm', 'switchOpen'] as const) if (st[k] !== undefined) s[k] = st[k]
  })
  return { ...s, step: sc.steps[s.index] }
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

// Cell colour for a temperature, blended between the TEMP_COLORS stops.
export const tempColor = (temp: number) => colorAt(TEMP_COLORS, temp)

// Colour for a value, blended between [value, '#rrggbb'] stops and clamped at both ends.
export function colorAt(s: [number, string][], temp: number): string {
  if (temp <= s[0][0]) return s[0][1]
  for (let i = 1; i < s.length; i++) {
    if (temp > s[i][0]) continue
    const f = (temp - s[i - 1][0]) / (s[i][0] - s[i - 1][0])
    const a = rgb(s[i - 1][1])
    const b = rgb(s[i][1])
    return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * f)).join(',')})`
  }
  return s[s.length - 1][1]
}

export type RealSeries = { T1: number[]; T5: (number | null)[]; U: (number | null)[]; I: (number | null)[] }
export type RealEvents = { warnRate: number | null; warnTemp: number | null; charge: number | null; runaway: number | null; end: number }

// Marks warnings, charging start and runaway (in seconds) from 1-second data, using the REAL thresholds.
export function findEvents(d: RealSeries, cfg = REAL): RealEvents {
  const W = cfg.rateWindowS
  const rate = (s: number) => (s < W ? 0 : ((d.T1[s] - d.T1[s - W]) * 60) / W)
  const first = (test: (s: number) => boolean) => {
    for (let s = 0; s < d.T1.length; s++) if (test(s)) return s
    return null
  }
  const charging = (s: number) => d.I[s] !== null && (d.I[s] as number) > cfg.chargeA
  const runaway = first((s) => rate(s) > cfg.runawayRateCPerMin)
  return {
    warnRate: first((s) => rate(s) > cfg.warnRateCPerMin),
    warnTemp: first((s) => d.T1[s] > cfg.warnTempC),
    charge: first((s) => s + cfg.chargeHoldS <= d.I.length && Array.from({ length: cfg.chargeHoldS }, (_, k) => s + k).every(charging)),
    runaway,
    end: runaway === null ? d.T1.length - 1 : Math.min(runaway + cfg.endAfterRunawayS, d.T1.length - 1),
  }
}
