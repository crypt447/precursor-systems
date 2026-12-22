import { lazy, useEffect, useMemo, useState } from 'react'
import { CELL, REAL } from './config.ts'
import { findEvents, tempColor, type RealSeries } from './sim.ts'
import LineChart, { type Series } from './LineChart.tsx'
import SceneSlot from './SceneSlot.tsx'
import raw from './data/thermal-fault-uniform-1s.json'

const RealCell3D = lazy(() => import('./RealCell3D.tsx'))

// Klink 2024 heater test, merged to 1-second steps by scripts/prepare-data.mjs.
const D = raw as RealSeries
const EV = findEvents(D)
const END = EV.end
const TRIP = Math.min(...[EV.warnRate, EV.warnTemp].filter((v): v is number => v !== null)) // first warning (Infinity if none)

const pts = (a: (number | null)[]): [number, number | null][] => a.slice(0, END + 1).map((v, i) => [i, v])
const span = (a: (number | null)[], step: number): [number, number] => {
  const v = a.slice(0, END + 1).filter((x): x is number => x !== null)
  return [Math.floor(Math.min(...v) / step) * step, Math.ceil(Math.max(...v) / step) * step]
}
const T_SERIES: Series[] = [
  { points: pts(D.T1), color: '#f0883e', label: 'T_1 cell' },
  { points: pts(D.T5), color: '#8b949e', label: 'T_5 surroundings' },
]
const U_SERIES: Series[] = [{ points: pts(D.U), color: '#a371f7' }]
const I_SERIES: Series[] = [{ points: pts(D.I), color: '#58a6ff' }]
const T_RANGE: [number, number] = [0, span(D.T1, 50)[1]]
const U_RANGE = span(D.U, 0.1)
const I_RANGE = span(D.I, 50)

type Event = { t: number | null; color: string; label: string; warning: boolean }
// Warnings come from the slider limits; charging start and runaway always come from the default run (EV).
const eventsFor = (tempLimit: number, rateLimit: number): Event[] => {
  const w = findEvents(D, { ...REAL, warnTempC: tempLimit, warnRateCPerMin: rateLimit })
  return [
    { t: w.warnRate, color: '#d29922', label: `Warning: T_1 rising faster than ${rateLimit} °C/min`, warning: true },
    { t: w.warnTemp, color: '#f0883e', label: `Warning: T_1 above ${tempLimit} °C`, warning: true },
    { t: EV.charge, color: '#58a6ff', label: 'Charging starts', warning: false },
    { t: EV.runaway, color: '#da3633', label: `Runaway: T_1 rising faster than ${REAL.runawayRateCPerMin} °C/min`, warning: false },
  ]
}
const timed = (e: Event): e is Event & { t: number } => e.t !== null

const SPEEDS = [10, 60, 300]
const ZOOM_START = Math.max(0, (EV.runaway ?? END) - 600) // "Last 10 min" chart view
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const before = (s: number) => {
  const d = Math.round((EV.runaway ?? 0) - s)
  return d >= 60 ? `${Math.floor(d / 60)} min ${d % 60} s` : `${d} s`
}
const fmt = (v: number | null, unit: string, digits: number) => (v === null ? 'no reading' : `${v.toFixed(digits)} ${unit}`)
// Display only: a gap in the log shows the last earlier value if it is recent enough; the data itself is untouched.
const recent = (a: (number | null)[], i: number, unit: string, digits: number) => {
  for (let k = 0; k <= REAL.readingMaxAgeS && i - k >= 0; k++) {
    const v = a[i - k]
    if (v !== null) return `${v.toFixed(digits)} ${unit}${k ? ` (${k} s earlier)` : ''}`
  }
  return 'no reading'
}

export default function RealMode() {
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(60)
  const [cutAt, setCutAt] = useState<number | null>(null)
  const [zoom, setZoom] = useState(false)
  const [tempLimit, setTempLimit] = useState(REAL.warnTempC)
  const [rateLimit, setRateLimit] = useState(REAL.warnRateCPerMin)
  const events = useMemo(() => eventsFor(tempLimit, rateLimit), [tempLimit, rateLimit])
  const shown = events.filter(timed)
  const markers = useMemo(() => events.filter(timed).map(({ t, color, label }) => ({ t, color, label })), [events])
  const i = Math.floor(t)

  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let id = requestAnimationFrame(function tick(now) {
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.5)) // same clamp as the concept clock
      last = now
      setT((prev) => Math.min(prev + dt * speed, END))
      id = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(id)
  }, [playing, speed])

  useEffect(() => {
    if (t >= END) setPlaying(false)
  }, [t])

  const play = () => {
    if (t >= END) setT(0)
    setPlaying(!playing)
  }
  const seek = (s: number) => {
    setT(s)
    setPlaying(false)
  }
  const latest = [...shown].reverse().find((e) => e.t <= i)
  const chartProps = { t, start: zoom ? ZOOM_START : 0, end: END, markers, future: true, xLabel: clock }

  return (
    <>
      <div className="banner real">
        <strong>Real lab data.</strong> One heater-triggered test on one 46Ah cell, not an e-scooter pack. The warning thresholds
        were chosen after seeing this data.
        <span className="credit">
          Data: Klink (2024), <a href="https://doi.org/10.5281/zenodo.13903526">doi:10.5281/zenodo.13903526</a>,{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Changed by us: merged into 1-second steps, heater
          readings not shown, cut off {REAL.endAfterRunawayS} s after runaway.
        </span>
      </div>

      <main>
        <SceneSlot
          label="Battery cell coloured by measured temperature"
          three={<RealCell3D temp={D.T1[i]} />}
          flat={
            <svg className="scene2d" viewBox="0 0 400 300" role="img" aria-label={`Cell at ${D.T1[i].toFixed(1)} °C`}>
              <rect x="150" y="40" width="100" height="200" rx="6" fill={tempColor(D.T1[i])} />
              <rect x="190" y="125" width="20" height="12" fill="#e6edf3" />
              <text x="200" y="96" textAnchor="middle">T_1 sensor: {D.T1[i].toFixed(1)} °C</text>
              <text x="200" y="114" textAnchor="middle" className="small2">sensor position is illustrative</text>
              <text x="200" y="270" textAnchor="middle">46Ah pouch cell{CELL.verified ? '' : ' (not to scale)'}</text>
            </svg>
          }
          hint="Colour follows the measured T_1."
        />

        <aside className="panel">
          <div className="readings">
            <div><span>Test time</span><strong>{clock(i)}</strong></div>
            <div><span>T_1 cell</span><strong>{fmt(D.T1[i], '°C', 1)}</strong></div>
            <div><span>Voltage</span><strong>{recent(D.U, i, 'V', 2)}</strong></div>
            <div><span>Current</span><strong>{recent(D.I, i, 'A', 0)}</strong></div>
          </div>

          <div className="scrub">
            <input type="range" min={0} max={END} step={1} value={i} onChange={(e) => seek(Number(e.target.value))} aria-label="Test time" />
            <div className="ticks" aria-hidden="true">
              {shown.map((e) => (
                <span key={e.label} style={{ left: `${(e.t / END) * 100}%`, background: e.color }} />
              ))}
            </div>
          </div>
          <div className="controls">
            <button className="primary" onClick={play}>{playing ? 'Pause' : t >= END ? 'Replay' : 'Play'}</button>
            <div className="group" role="group" aria-label="Playback speed">
              {SPEEDS.map((s) => (
                <button key={s} className="seg" aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}×</button>
              ))}
            </div>
          </div>
          <p className="caption" aria-live="polite">
            <span className="stepno">Latest event</span>
            {latest ? `${latest.label} (at ${clock(latest.t)})` : 'None yet. Press Play or drag the slider.'}
          </p>

          <ol className="events">
            {events.map((e) => (
              <li key={e.label} className={e.t !== null && e.t <= i ? 'past' : ''}>
                <button disabled={e.t === null} onClick={() => e.t !== null && seek(e.t)}>
                  <i style={{ background: e.color }} />
                  <span>
                    <b>{e.t === null ? 'no warning' : clock(e.t)}</b> {e.label}
                    {e.warning && e.t !== null && EV.runaway !== null && <em>{before(e.t)} before runaway</em>}
                  </span>
                </button>
              </li>
            ))}
          </ol>

          <div className="limits">
            <label>
              <span>Temperature limit: <b>{tempLimit} °C</b></span>
              <input type="range" {...REAL.tempSlider} value={tempLimit} onChange={(e) => setTempLimit(Number(e.target.value))} />
            </label>
            <label>
              <span>Rise-rate limit: <b>{rateLimit} °C/min</b></span>
              <input type="range" {...REAL.rateSlider} value={rateLimit} onChange={(e) => setRateLimit(Number(e.target.value))} />
            </label>
            <p className="muted">Changes when we would alarm, not what the battery did.</p>
            <button
              disabled={tempLimit === REAL.warnTempC && rateLimit === REAL.warnRateCPerMin}
              onClick={() => {
                setTempLimit(REAL.warnTempC)
                setRateLimit(REAL.warnRateCPerMin)
              }}
            >
              Reset to proposed limits
            </button>
          </div>
        </aside>
      </main>

      <div className="group charttoggle" role="group" aria-label="Graph time range">
        <span className="glabel">Graphs show</span>
        <button className="seg" aria-pressed={!zoom} onClick={() => setZoom(false)}>Whole test</button>
        <button className="seg" aria-pressed={zoom} onClick={() => setZoom(true)}>Last 10 min</button>
      </div>
      <section className="charts">
        <div className="chartbox">
          <div className="charthead">
            <span>Temperature (°C): <b style={{ color: '#f0883e' }}>T_1 cell</b> · <b style={{ color: '#8b949e' }}>T_5 surroundings</b></span>
          </div>
          <LineChart series={T_SERIES} yRange={T_RANGE} label={`T_1 ${fmt(D.T1[i], '°C', 1)} at ${clock(i)}`} {...chartProps} />
        </div>
        <div className="chartbox">
          <div className="charthead"><span>Voltage (V)</span></div>
          <LineChart series={U_SERIES} yRange={U_RANGE} label={`Voltage ${recent(D.U, i, 'V', 2)} at ${clock(i)}`} {...chartProps} />
        </div>
        <div className="chartbox">
          <div className="charthead"><span>Current (A, positive = charging)</span></div>
          <LineChart series={I_SERIES} yRange={I_RANGE} label={`Current ${recent(D.I, i, 'A', 0)} at ${clock(i)}`} {...chartProps} />
        </div>
      </section>

      <section className="cutoff">
        <h2>Proposed solution: a latched charger cutoff</h2>
        <p>
          Cut charger power at the first warning and keep it off until a person resets it. This panel always uses our{' '}
          <b>proposed limits</b>: T_1 rising faster than {REAL.warnRateCPerMin} °C/min, or above {REAL.warnTempC} °C. The sliders above do
          not change it.
        </p>
        <p className="status">
          {i < TRIP
            ? 'At this point in the test: armed, no warning yet.'
            : `At this point in the test: it would have tripped at ${clock(TRIP)}${EV.runaway !== null ? `, ${before(TRIP)} before runaway` : ''}, and stayed off. In the real test nothing was cut off.`}
        </p>
        <button onClick={() => setCutAt(i)}>What if we cut off here? ({clock(i)})</button>
        {cutAt !== null && (
          <p className="whatif" aria-live="polite">
            <strong>Cut off at {clock(cutAt)} (proposed limits): </strong>
            {EV.runaway !== null && cutAt >= EV.runaway
              ? 'runaway had already started by then. '
              : `${EV.runaway !== null ? `${before(cutAt)} before runaway in this test. ` : ''}${cutAt < TRIP ? 'No warning had been raised yet, so the proposed cutoff would not have tripped here on its own. ' : ''}`}
            <strong>The outcome was not tested.</strong> Nothing was cut off in this experiment, so we do not know whether cutting off
            here would have prevented thermal runaway. The fault in this test was started by a heater, which a charger cutoff would
            not switch off.
          </p>
        )}
      </section>

      <section className="text">
        <div>
          <h2>What the data shows <span className="muted">(proposed limits)</span></h2>
          <ul>
            <li>The cell was charged and discharged in pulses throughout the test. Partway through, a heater started warming it (heater readings are not shown). T_1 is the main sensor on the cell; T_5 measures the surroundings.</li>
            <li>T_1 started rising faster than {REAL.warnRateCPerMin} °C/min at {EV.warnRate !== null ? clock(EV.warnRate) : '–'} and passed {REAL.warnTempC} °C at {EV.warnTemp !== null ? clock(EV.warnTemp) : '–'}.</li>
            <li>Continuous charging started at {EV.charge !== null ? clock(EV.charge) : '–'}, and runaway followed at {EV.runaway !== null ? clock(EV.runaway) : '–'}.</li>
          </ul>
        </div>
        <div>
          <h2>Limits</h2>
          <ul>
            <li>One heater-triggered test on one 46Ah cell. It is not an e-scooter pack, and other cells or faults may give less warning.</li>
            <li>The thresholds were chosen after seeing this data, so the warning times shown here are optimistic.</li>
            <li>A cutoff was not tested. We do not know whether it would have prevented runaway, and the system cannot guarantee prevention.</li>
            <li>No CNN alarm is shown, because we have no model outputs for this test.</li>
            <li>Sensor readings become erratic after runaway, so the graphs stop {REAL.endAfterRunawayS} s after it.</li>
          </ul>
        </div>
      </section>
    </>
  )
}
