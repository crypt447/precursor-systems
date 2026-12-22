// Link parameters, for testing: ?tab=start|real|concept|bench|pack picks the tab. With tab=bench, these open an exact
// paused state: run (an oven or ARC run name), t (seconds), limit (°C), rise (°C/min or off), delay (s), cutoff (min).
// Values that are out of range are not used, and the page lists them.
import { BENCH } from './config.ts'

export const TABS = ['start', 'real', 'concept', 'bench', 'pack'] as const
export type Tab = (typeof TABS)[number]
export type BenchLink = {
  run: string | null // checked against the data in BenchMode
  t: number | null
  limit: number | null
  rise: number | 'off' | null
  delay: number | null
  cutoff: number | null
}
export type Link = { tab: Tab | null; bench: BenchLink | null; notUsed: string[] }

const BENCH_KEYS = ['run', 't', 'limit', 'rise', 'delay', 'cutoff']

export function parseLink(search: string): Link {
  const q = new URLSearchParams(search)
  const notUsed: string[] = []
  const num = (name: string, r: { min: number; max: number; step?: number }) => {
    const raw = q.get(name)
    if (raw === null) return null
    const v = Number(raw)
    const whole = r.step === 1
    if (raw.trim() === '' || !Number.isFinite(v) || v < r.min || v > r.max || (whole && !Number.isInteger(v))) {
      notUsed.push(`${name}=${raw} (allowed ${r.min}–${r.max}${whole ? ', whole numbers' : ''})`)
      return null
    }
    return v
  }

  const rawTab = q.get('tab')
  const tab = rawTab === null ? null : (TABS as readonly string[]).includes(rawTab) ? (rawTab as Tab) : null
  if (rawTab !== null && tab === null) notUsed.push(`tab=${rawTab} (use ${TABS.join(', ')})`)

  if (tab !== 'bench') {
    for (const k of BENCH_KEYS) if (q.has(k)) notUsed.push(`${k}=${q.get(k)} (only with tab=bench)`)
    return { tab, bench: null, notUsed }
  }
  const rise = q.get('rise')?.toLowerCase() === 'off' ? 'off' : num('rise', BENCH.riseCPerMin)
  const bench: BenchLink = {
    run: q.get('run'),
    t: num('t', { min: 0, max: 1e7 }),
    limit: num('limit', BENCH.limitC),
    rise,
    delay: num('delay', BENCH.delayS),
    cutoff: num('cutoff', { min: 0, max: 1000 }),
  }
  return { tab, bench, notUsed }
}

// Read once per page load. The bench applies its part only on first open, so tab switches start fresh.
export const LINK: Link = parseLink(typeof location === 'undefined' ? '' : location.search)
let benchLinkUsed = false
export const benchLink = () => (benchLinkUsed ? null : LINK.bench)
export const markBenchLinkUsed = () => {
  benchLinkUsed = true
}
