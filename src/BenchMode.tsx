import { lazy, useEffect, useMemo, useState } from 'react'
import { Player, usePlayback, type Speed } from './Playback.tsx'
import LineChart from './LineChart.tsx'
import SceneSlot from './SceneSlot.tsx'
import BenchCell2D from './BenchCell2D.tsx'
import type { OvenView } from './BenchCell3D.tsx'
import type { BenchPart } from './App.tsx'
import { BENCH, BENCH_COLORS } from './config.ts'
import { colorAt } from './sim.ts'
import { benchLink, markBenchLinkUsed } from './url.ts'
import { DEFAULTS, DEFAULT_CUTOFF_MIN, delayed, evaluate, mmss, runawayAt, type ArcRun, type OvenRun, type Result } from './bench.ts'
import ovenRaw from './data/bench/oven.json'
import arcIndex from './data/bench/arc-index.json'

// Sheffield LFP 18650 data, converted by scripts/prepare-bench.mjs. ARC runs load one at a time.
const OVEN = ovenRaw as OvenRun[]
const ARC_FILES = import.meta.glob<ArcRun>('./data/bench/arc/*.json', { import: 'default' })
const BenchCell3D = lazy(() => import('./BenchCell3D.tsx'))
const RUNAWAY = new Map(OVEN.map((r) => [r, runawayAt(r)])) // does not depend on the alarm settings
const OVEN_TEMPS = [...new Set(OVEN.map((r) => r.ovenC))]
const SOCS = [...new Set(arcIndex.map((r) => r.soc))].sort((a, b) => a - b)
const OVEN_Y: [number, number] = [0, Math.ceil(OVEN.reduce((m, r) => r.cell.reduce((a, v) => Math.max(a, v), m), 0) / 50) * 50]
const RATE_FLOOR = -2 // °C/min; ARC cool-down after each test drops far lower and is drawn at this edge
const CAPTION = 'One cell, one measured temperature. Not a scooter pack.'
const SCALE_MIN = BENCH_COLORS[0][0]
const SCALE_MAX = BENCH_COLORS[BENCH_COLORS.length - 1][0]

const hmm = (min: number) => `${Math.floor(min / 60)}:${String(Math.floor(min % 60)).padStart(2, '0')}`
const hmmH = (min: number) => `${hmm(min)} h`
const runName = (r: OvenRun) => `${r.ovenC} °C, run ${r.run}`
const c1 = (v: number) => `${v.toFixed(1)} °C`

function Picker<T extends number>({ label, options, value, onChange, format }: {
  label: string; options: T[]; value: T; onChange: (v: T) => void; format: (v: T) => string
}) {
  return (
    <div className="group" role="group" aria-label={label}>
      <span className="glabel">{label}</span>
      {options.map((o) => (
        <button key={o} className="seg" aria-pressed={value === o} onClick={() => onChange(o)}>{format(o)}</button>
      ))}
    </div>
  )
}

// The 3D cell (2D if WebGL is missing) and its fixed colour legend, with the temperature used for the colour.
function CellView({ cellC, oven, label }: { cellC: number; oven?: OvenView; label: string }) {
  const pos = Math.min(Math.max((cellC - SCALE_MIN) / (SCALE_MAX - SCALE_MIN), 0), 1) * 100
  const gradient = BENCH_COLORS.map(([v, c]) => `${c} ${((v - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100}%`).join(', ')
  return (
    <>
      <div className="benchstage">
        <SceneSlot label={label} three={<BenchCell3D cellC={cellC} oven={oven} />} flat={<BenchCell2D cellC={cellC} oven={oven} />} hint={CAPTION} />
      </div>
      <div className="legend">
        <span className="legendtext">Cell colour: <strong>{c1(cellC)}</strong> <span className="muted">(measured cell temperature)</span></span>
        <div className="legendbar" style={{ background: `linear-gradient(to right, ${gradient})` }}>
          <i style={{ left: `${pos}%` }} />
        </div>
        <div className="legendticks">
          {BENCH_COLORS.map(([v]) => <span key={v} style={{ left: `${((v - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100}%` }}>{v}</span>)}
        </div>
      </div>
    </>
  )
}

const OVEN_SPEEDS: Speed[] = [{ label: '10×', rate: 10 }, { label: '60×', rate: 60 }, { label: '300×', rate: 300 }]

// Verdicts "enough" / "not enough" depend on the cutoff minutes; without a valid number they are not decided.
const shown = (y: Result, cutoff: number | null) =>
  cutoff === null && (y.verdict === 'enough' || y.verdict === 'not enough') ? 'enter minutes' : y.verdict
const tone = (y: Result, cutoff: number | null) => (y.enough === null || shown(y, cutoff) === 'enter minutes' ? '' : y.enough ? 'ok' : 'bad')

function TestMyAlarm() {
  // Start state: defaults, or the ?tab=bench link on first open.
  const [init] = useState(() => {
    const l = benchLink()
    const found = l?.run ? OVEN.find((r) => r.name === l.run) : undefined
    const r = found ?? OVEN.find((x) => x.ovenC === 200 && x.run === 1)!
    const end = r.cell.length - 1
    return {
      r,
      t: l?.t != null ? Math.min(Math.floor(l.t), end) : 0,
      note: [
        l?.run && !found && !l.run.startsWith('ARC_') ? `run=${l.run} is not an oven or ARC run name` : '',
        l?.t != null && l.t > end ? `t=${l.t} is past the end of this run (${end} s), so the end is shown` : '',
      ].filter(Boolean),
      limit: l?.limit ?? DEFAULTS.limitC,
      rise: typeof l?.rise === 'number' ? l.rise : DEFAULTS.riseCPerMin!,
      riseOn: l?.rise !== 'off',
      delay: l?.delay ?? DEFAULTS.delayS,
      cutoff: String(l?.cutoff ?? DEFAULT_CUTOFF_MIN),
    }
  })
  const [ovenC, setOvenC] = useState(init.r.ovenC)
  const [run, setRun] = useState(init.r.run)
  const [limitC, setLimitC] = useState(init.limit)
  const [rise, setRise] = useState(init.rise)
  const [riseOn, setRiseOn] = useState(init.riseOn)
  const [delayS, setDelayS] = useState(init.delay)
  const [cutoffText, setCutoffText] = useState(init.cutoff)
  const [speed, setSpeed] = useState(1)

  const v = Number(cutoffText)
  const cutoff = cutoffText.trim() !== '' && Number.isFinite(v) && v >= 0 ? v : null // never falls back to an old value

  const runs = OVEN.filter((r) => r.ovenC === ovenC)
  const r = runs.find((x) => x.run === run) ?? runs[0]
  const end = r.cell.length - 1
  const p = usePlayback(end, OVEN_SPEEDS[speed].rate, init.t)
  const i = Math.floor(p.t)

  const board = useMemo(
    () => OVEN.map((x) => ({ r: x, res: evaluate(x, { limitC, riseCPerMin: riseOn ? rise : null, delayS }, cutoff ?? 0, RUNAWAY.get(x)) })),
    [limitC, rise, riseOn, delayS, cutoff],
  )
  const res = board.find((b) => b.r === r)!.res
  const withRunaway = board.filter((b) => b.res.runaway !== null)
  const without = board.filter((b) => b.res.runaway === null)

  const pick = (c: number, n: number) => {
    setOvenC(c)
    setRun(n)
    p.reset()
  }
  const series = useMemo(
    () => [
      { points: r.oven.map((v, k): [number, number] => [k, v]), color: '#8b949e' },
      { points: r.cell.map((v, k): [number, number] => [k, v]), color: '#f0883e' },
    ],
    [r],
  )
  const markers = [
    ...(res.alarm !== null ? [{ t: res.alarm, color: '#d29922', label: `Alarm at ${mmss(res.alarm)}` }] : []),
    ...(res.runaway !== null ? [{ t: res.runaway, color: '#da3633', label: `Runaway at ${mmss(res.runaway)}` }] : []),
  ]
  const warning =
    res.warningMin === null ? '–' : res.warningMin < 0 ? `alarm ${(-res.warningMin).toFixed(1)} min after runaway` : `${res.warningMin.toFixed(1)} min`
  const sensorC = delayed(r.cell, i, delayS)
  const oven: OvenView = {
    ovenC: r.oven[i],
    sensorC,
    delayS,
    alarm: res.alarm !== null && i >= res.alarm,
    runaway: res.runaway !== null && i >= res.runaway,
  }

  return (
    <>
      {init.note.length > 0 && <p className="linknote">Link: {init.note.join('; ')}.</p>}
      <main className="bench">
        <section className="panel">
          <CellView cellC={r.cell[i]} oven={oven} label={`${runName(r)}: one 18650 cell in the oven`} />
          <div className="readings">
            <div><span>Test time</span><strong>{mmss(i)}</strong></div>
            <div><span>Cell (true)</span><strong>{c1(r.cell[i])}</strong></div>
            <div><span>Sensor reads{delayS ? ` (${delayS} s late)` : ''}</span><strong>{c1(sensorC)}</strong></div>
            <div><span>Oven</span><strong>{c1(r.oven[i])}</strong></div>
          </div>
          <div className="chartbox">
            <div className="charthead">
              <span>Temperature (°C): <b style={{ color: '#f0883e' }}>cell</b> · <b style={{ color: '#8b949e' }}>oven</b></span>
              <span><b style={{ color: '#d29922' }}>alarm</b> · <b style={{ color: '#da3633' }}>runaway</b></span>
            </div>
            <LineChart
              series={series}
              t={p.t}
              end={end}
              yRange={OVEN_Y}
              markers={markers}
              refLine={{ y: limitC, label: `limit ${limitC} °C`, color: '#d29922' }}
              future
              xLabel={mmss}
              label={`${runName(r)}: cell ${c1(r.cell[i])} at ${mmss(i)}`}
            />
          </div>
          <Player p={p} end={end} step={1} speeds={OVEN_SPEEDS} speed={speed} setSpeed={setSpeed} label="Test time" />
        </section>

        <aside className="panel">
          <Picker label="Oven temperature" options={OVEN_TEMPS} value={ovenC} onChange={(c) => pick(c, 1)} format={(c) => `${c} °C`} />
          <Picker label="Run" options={runs.map((x) => x.run)} value={r.run} onChange={(n) => pick(ovenC, n)} format={(n) => `${n}`} />
          <div className="limits">
            <label>
              <span>Temperature limit: <b>{limitC} °C</b></span>
              <input type="range" {...BENCH.limitC} value={limitC} onChange={(e) => setLimitC(Number(e.target.value))} />
            </label>
            <label>
              <span>Rise limit: <b>{riseOn ? `${rise} °C/min` : 'Off'}</b></span>
              <input type="range" {...BENCH.riseCPerMin} value={rise} disabled={!riseOn} onChange={(e) => setRise(Number(e.target.value))} />
            </label>
            <label className="check">
              <input type="checkbox" checked={!riseOn} onChange={(e) => setRiseOn(!e.target.checked)} /> Rise limit off
            </label>
            <label>
              <span>Sensor delay: <b>{delayS} s</b></span>
              <input type="range" {...BENCH.delayS} value={delayS} onChange={(e) => setDelayS(Number(e.target.value))} />
            </label>
            <label>
              <span>Minutes our cutoff needs to act <em className="muted">(our assumption, not measured)</em></span>
              <input className="num" type="number" min={0} step={0.5} value={cutoffText} placeholder="enter minutes" onChange={(e) => setCutoffText(e.target.value)} />
            </label>
          </div>

          <dl className="result" aria-live="polite">
            <div><dt>Alarm</dt><dd>{res.alarm === null ? 'no alarm' : mmss(res.alarm)}</dd></div>
            <div><dt>Runaway</dt><dd>{res.runaway === null ? 'no runaway' : mmss(res.runaway)}</dd></div>
            <div><dt>Warning</dt><dd>{warning}</dd></div>
            <div className={tone(res, cutoff)}>
              <dt>Verdict</dt>
              <dd>{shown(res, cutoff)}{res.enough !== null && cutoff !== null && ` (needs ${cutoff} min)`}</dd>
            </div>
          </dl>
        </aside>
      </main>

      <section className="scoreboard">
        <h2>All 12 oven runs, same settings</h2>
        <p className="tally">
          {cutoff === null ? (
            <><strong>enter minutes</strong> to count runaway runs warned in time</>
          ) : (
            <>
              <strong>{withRunaway.filter((b) => b.res.enough).length} of {withRunaway.length}</strong> runaway runs warned in time
              <span className="muted"> (warning ≥ {cutoff} min)</span>
            </>
          )}
          <br />
          <strong>{without.filter((b) => b.res.alarm !== null).length} of {without.length}</strong> no-runaway runs alarmed
        </p>
        <table>
          <thead>
            <tr><th>Run</th><th>Alarm</th><th>Runaway</th><th>Warning</th><th>Verdict</th></tr>
          </thead>
          <tbody>
            {board.map(({ r: x, res: y }) => (
              <tr key={x.name} className={x === r ? 'sel' : ''}>
                <td className="c-run"><button onClick={() => pick(x.ovenC, x.run)}>{runName(x)}</button></td>
                <td className="c-alarm" data-label="Alarm">{y.alarm === null ? '–' : mmss(y.alarm)}</td>
                <td className="c-runaway" data-label="Runaway">{y.runaway === null ? '–' : mmss(y.runaway)}</td>
                <td className="c-warning" data-label="Warning">{y.warningMin === null ? '–' : `${y.warningMin.toFixed(1)} min`}</td>
                <td className={`c-verdict ${tone(y, cutoff)}`}>{shown(y, cutoff)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="cutnote">
          Runaway cut is our choice. While hotter than the oven, the 180 °C cells still rose up to 8.2 °C in 60 s, so 'no
          runaway' does not mean safe.
        </p>
        <p className="muted small">
          Runaway: the true cell temperature rose more than 10 °C over 60 s while the cell was hotter than the oven. Alarm: the
          sensor reading (true temperature delayed by the sensor delay) went above the limit, or rose faster than the rise limit
          over 60 s.
        </p>
      </section>
    </>
  )
}

function WatchSelfHeating() {
  const [init] = useState(() => {
    const l = benchLink()
    const found = l?.run ? arcIndex.find((r) => r.name === l.run) : undefined
    return { soc: found?.soc ?? 100, run: found?.run ?? 1, tMin: found && l?.t != null ? l.t / 60 : 0 }
  })
  const [soc, setSoc] = useState(init.soc)
  const [run, setRun] = useState(init.run)
  const [data, setData] = useState<ArcRun | null>(null)
  const [speed, setSpeed] = useState(2)
  const runs = arcIndex.filter((r) => r.soc === soc)
  const name = (runs.find((r) => r.run === run) ?? runs[0]).name

  useEffect(() => {
    let live = true
    setData(null)
    ARC_FILES[`./data/bench/arc/${name}.json`]().then((d) => live && setData(d))
    return () => {
      live = false
    }
  }, [name])

  const end = data ? data.t[data.t.length - 1] : 1
  const speeds: Speed[] = [
    { label: '60×', rate: 1 }, // t is in minutes: 1 min of test per second
    { label: '600×', rate: 10 },
    { label: 'Whole run in ~30 s', rate: end / 30 },
  ]
  const p = usePlayback(end, speeds[speed].rate, init.tMin)
  const cursor = Math.min(p.t, end) // a link time past the end shows the end
  const pick = (s: number, n: number) => {
    setSoc(s)
    setRun(n)
    p.reset()
  }

  const view = useMemo(() => {
    if (!data) return null
    const rates = data.rate.filter((v): v is number => v !== null)
    return {
      temp: [{ points: data.t.map((t, k): [number, number] => [t, data.cell[k]]), color: '#f0883e' }],
      rate: [{ points: data.t.map((t, k): [number, number | null] => [t, data.rate[k]]), color: '#a371f7' }],
      tempY: [0, Math.ceil(Math.max(...data.cell) / 50) * 50] as [number, number],
      rateY: [RATE_FLOOR, Math.max(1, Math.ceil(Math.max(...rates)))] as [number, number],
      gaps: data.rate.length - rates.length,
      repeats: data.t.filter((t, k) => k > 0 && t === data.t[k - 1]).length,
    }
  }, [data])

  // Row shown at the cursor: the last row at or before it (rows with the same time stamp are all kept in the charts).
  let k = 0
  if (data) {
    let lo = 0
    let hi = data.t.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (data.t[mid] <= cursor) lo = mid
      else hi = mid - 1
    }
    k = lo
  }
  const exo = data ? `${c1(data.exoFirst.cell)} at ${hmmH(data.exoFirst.t)}` : ''
  const marker = data ? [{ t: data.exoFirst.t, color: '#3fb950', label: `First _Exo row: ${exo}` }] : []

  return (
    <main className="bench">
      <section className="panel">
        {!data || !view ? (
          <p className="loading">Loading {name}…</p>
        ) : (
          <>
            <CellView cellC={data.cell[k]} label={`${name}: one 18650 cell in the calorimeter (not drawn)`} />
            <div className="readings">
              <div><span>Test time (h:mm)</span><strong>{hmm(data.t[k])}</strong></div>
              <div><span>Cell</span><strong>{c1(data.cell[k])}</strong></div>
              <div><span>Rate</span><strong>{data.rate[k] === null ? 'no value' : `${data.rate[k]!.toFixed(2)} °C/min`}</strong></div>
              <div><span>First _Exo row</span><strong>{c1(data.exoFirst.cell)}</strong></div>
            </div>
            <div className="chartbox">
              <div className="charthead">
                <span>Cell temperature (°C)</span>
                <span><b style={{ color: '#3fb950' }}>first _Exo row</b></span>
              </div>
              <LineChart
                series={view.temp}
                t={cursor}
                end={end}
                yRange={view.tempY}
                markers={marker}
                refLine={{ y: data.exoFirst.cell, label: c1(data.exoFirst.cell), color: '#3fb950' }}
                future
                xLabel={hmmH}
                label={`${name}: cell ${c1(data.cell[k])} at ${hmm(data.t[k])}`}
              />
            </div>
            <div className="chartbox">
              <div className="charthead"><span>Rate (°C/min), gaps = no value in the file</span></div>
              <LineChart series={view.rate} t={cursor} end={end} yRange={view.rateY} markers={marker} future xLabel={hmmH} label={`${name} rate`} />
            </div>
            <Player p={p} end={end} step={0.01} speeds={speeds} speed={speed} setSpeed={setSpeed} label="Test time" />
          </>
        )}
      </section>
      <aside className="panel">
        <Picker label="State of charge" options={SOCS} value={soc} onChange={(s) => pick(s, 1)} format={(s) => `${s}%`} />
        <Picker label="Run" options={runs.map((r) => r.run)} value={run} onChange={(n) => pick(soc, n)} format={(n) => `${n}`} />
        <p className="caption">
          <span className="stepno">Replay only</span>
          No oven, no alarm and no runaway verdict for these runs. The green line marks the first row of the run's "_Exo" file
          (its self-heating part){data ? `: ${exo}` : ''}.
        </p>
        {view && (
          <p className="muted small">
            Every row of the file is kept in order: {data!.t.length} rows, {view.repeats} repeated time stamps, {view.gaps} empty
            rate values (shown as gaps). The rate axis stops at {RATE_FLOOR} °C/min; lower values (cool-down) are drawn at the
            bottom edge.
          </p>
        )}
      </aside>
    </main>
  )
}

export default function BenchMode({ part }: { part: BenchPart | null }) {
  const [current, setPart] = useState<BenchPart>(() => part ?? (benchLink()?.run?.startsWith('ARC_') ? 'arc' : 'oven'))
  useEffect(markBenchLinkUsed, []) // the link sets the start state once; later visits start fresh
  return (
    <>
      <div className="banner bench">
        <strong>
          Replay of real lab tests on one small LFP cell, heated from outside. Not a scooter pack. Temperature only: no gas,
          voltage, current or AI is tested here. An alarm does not mean cutting power would stop the battery.
        </strong>
        <span className="credit">
          Oven tests heat the cell fast, so early alarms here say nothing about false alarms in normal use.
        </span>
        <span className="credit">
          Data: Bugryniec and Brown, University of Sheffield,{' '}
          <a href="https://doi.org/10.15131/shef.data.29604494">doi:10.15131/shef.data.29604494</a>,{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. ENix LFP 18650 1.5 Ah cells. Changed by us:
          converted to JSON; oven "cell rate" column not used; empty ARC rate values shown as gaps.
        </span>
      </div>
      <div className="group subtabs" role="group" aria-label="Test bench part">
        <button className="seg" aria-pressed={current === 'oven'} onClick={() => setPart('oven')}>Test my alarm</button>
        <button className="seg" aria-pressed={current === 'arc'} onClick={() => setPart('arc')}>Watch self-heating</button>
      </div>
      {current === 'oven' ? <TestMyAlarm /> : <WatchSelfHeating />}
    </>
  )
}
