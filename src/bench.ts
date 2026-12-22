// Test bench rules, used by the page and by npm run check. Oven runs have one row per second,
// so a row index is a time in seconds.

export type OvenRun = { name: string; ovenC: number; run: number; cell: number[]; oven: number[] }
export type ArcRun = {
  name: string
  soc: number
  run: number
  t: number[] // minutes; may repeat, never goes backwards
  cell: number[]
  rate: (number | null)[] // null where the file says NaN
  exoFirst: { t: number; cell: number } // first row of the _Exo file
}
export type Settings = { limitC: number; riseCPerMin: number | null; delayS: number } // riseCPerMin null = Off

export const DEFAULTS: Settings = { limitC: 50, riseCPerMin: 2, delayS: 0 }
export const DEFAULT_CUTOFF_MIN = 5 // our assumption, not measured
export const RUNAWAY_RISE_C = 10 // over the past 60 s

// Delayed reading at time t = true temperature at (t - delay); before that exists, the first value.
export const delayed = (cell: number[], t: number, delayS: number) => cell[Math.max(0, t - delayS)]

// Alarm: first time the delayed reading is above the limit, or its rise over 60 s is above the rise limit.
export function alarmAt(r: OvenRun, s: Settings): number | null {
  for (let t = 0; t < r.cell.length; t++) {
    const now = delayed(r.cell, t, s.delayS)
    if (now > s.limitC) return t
    if (s.riseCPerMin !== null && t >= 60 && now - delayed(r.cell, t - 60, s.delayS) > s.riseCPerMin) return t
  }
  return null
}

// Runaway: first time the true temperature rose more than 10 °C over 60 s while the cell is hotter than the oven.
export function runawayAt(r: OvenRun): number | null {
  for (let t = 60; t < r.cell.length; t++) {
    if (r.cell[t] - r.cell[t - 60] > RUNAWAY_RISE_C && r.cell[t] > r.oven[t]) return t
  }
  return null
}

export type Result = {
  alarm: number | null
  runaway: number | null
  warningMin: number | null // only when both exist; negative if the alarm came after runaway
  enough: boolean | null // null when there is no runaway
  verdict: string
}

export function evaluate(r: OvenRun, s: Settings, cutoffMin: number, runaway = runawayAt(r)): Result {
  const alarm = alarmAt(r, s)
  if (runaway === null)
    return { alarm, runaway, warningMin: null, enough: null, verdict: `no runaway, ${alarm === null ? 'no alarm' : `alarm at ${mmss(alarm)}`}` }
  if (alarm === null) return { alarm, runaway, warningMin: null, enough: false, verdict: 'no alarm, not enough (missed)' }
  const warningMin = (runaway - alarm) / 60
  if (warningMin < 0) return { alarm, runaway, warningMin, enough: false, verdict: 'alarm after runaway, not enough' }
  const enough = warningMin >= cutoffMin
  return { alarm, runaway, warningMin, enough, verdict: enough ? 'enough' : 'not enough' }
}

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
