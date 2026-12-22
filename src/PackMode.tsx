import { lazy, useEffect, useMemo, useRef, useState } from 'react'
import SceneSlot from './SceneSlot.tsx'
import Pack2D from './Pack2D.tsx'
import { Player, usePlayback, type Speed } from './Playback.tsx'
import { PACK_COLORS } from './config.ts'
import { mmss } from './bench.ts'
import {
  COLS, CUTOFF_NOTE, EARLIEST_EXO_C, FALSE_ALARM, LAYOUTS, MAP_G, MODEL_NOTE, OUTCOME_TEXT, PACK_DEFAULTS, ROWS, SCENARIOS, STOP_TEXT,
  outcome, simulate, type Cell, type Outcome, type PackParams, type PackResult,
} from './pack.ts'

const Pack3D = lazy(() => import('./Pack3D.tsx'))
const CAPTION = 'The 3D pack is an illustration. Temperatures are model estimates.'
const SPEEDS: Speed[] = [{ label: '10×', rate: 10 }, { label: '60×', rate: 60 }, { label: '300×', rate: 300 }]
const MAP_STOPS = [PACK_DEFAULTS.stopC, EARLIEST_EXO_C]
const MAP_COLORS: Record<Outcome, string> = { warned: '#238636', missed: '#da3633', 'inside measured range': '#f0883e', 'not reached': '#484f58' }
const key = (c: Cell) => `${c[0]},${c[1]}`
const c1 = (v: number) => `${v.toFixed(1)} °C`
const cellName = (c: Cell) => `(${c[0]}, ${c[1]})`
type Mini = Pick<PackResult, 'alarm' | 'stop' | 'hottest'>

// Sliders for the assumed values and alarm limits that the plan lists as editable here.
const SLIDERS: { k: keyof PackParams; label: string; min: number; max: number; step: number; fmt: (v: number) => string }[] = [
  { k: 'limitC', label: 'Alarm: sensor above', min: 30, max: 90, step: 1, fmt: (v) => `${v} °C` },
  { k: 'riseCPerMin', label: 'Alarm: sensor rise over 60 s above', min: 0.5, max: 10, step: 0.5, fmt: (v) => `${v} °C` },
  { k: 'gWPerK', label: 'G, cell-to-cell conductance (assumed)', min: 0.05, max: 1, step: 0.05, fmt: (v) => `${v.toFixed(2)} W/K` },
  { k: 'hWPerM2K', label: 'h, cooling to air (assumed)', min: 1, max: 30, step: 0.5, fmt: (v) => `${v} W/m²/K` },
  { k: 'resOhm', label: 'Cell resistance (assumed)', min: 0.01, max: 0.1, step: 0.005, fmt: (v) => `${v.toFixed(3)} Ω` },
]

function Legend({ hottest }: { hottest: number }) {
  const [lo, hi] = [PACK_COLORS[0][0], PACK_COLORS[PACK_COLORS.length - 1][0]]
  const pos = (v: number) => (Math.min(Math.max((v - lo) / (hi - lo), 0), 1) * 100)
  return (
    <div className="legend">
      <span className="legendtext">Thermal colours (model): hottest cell <strong>{c1(hottest)}</strong></span>
      <div className="legendbar" style={{ background: `linear-gradient(to right, ${PACK_COLORS.map(([v, c]) => `${c} ${pos(v)}%`).join(', ')})` }}>
        <i style={{ left: `${pos(hottest)}%` }} />
      </div>
      <div className="legendticks">
        {PACK_COLORS.map(([v]) => <span key={v} style={{ left: `${pos(v)}%` }}>{v}</span>)}
      </div>
    </div>
  )
}

// Side view of a scooter, to show where such a pack usually sits (in the deck).
function ScooterOutline() {
  return (
    <figure className="scooter">
      <svg viewBox="0 0 220 110" role="img" aria-label="Scooter outline with the battery pack inside the deck">
        <g fill="none" stroke="#8b949e" strokeWidth="3" strokeLinecap="round">
          <circle cx="38" cy="86" r="17" />
          <circle cx="182" cy="86" r="17" />
          <path d="M38 86 L58 74 H160 L182 86" />
          <path d="M170 74 L150 12 M138 12 H164" />
        </g>
        <rect x="66" y="64" width="82" height="9" rx="2" fill="#f0883e" />
      </svg>
      <figcaption className="muted small">Orange: where the pack sits, in the deck (illustration).</figcaption>
    </figure>
  )
}

function BlindSpotMap({ p, sensors, powerW, needS, setFault }: {
  p: PackParams; sensors: Cell[]; powerW: number; needS: number | null; setFault: (c: Cell) => void
}) {
  const [stopC, setStopC] = useState(PACK_DEFAULTS.stopC)
  const [reply, setReply] = useState<{ key: string; maps: Mini[][] } | null>(null)
  const worker = useRef<Worker | null>(null)
  useEffect(() => {
    const w = new Worker(new URL('./pack.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e) => setReply(e.data)
    worker.current = w
    return () => w.terminate()
  }, [])
  const req = { p: { ...p, stopC }, sensors, powerW }
  const reqKey = JSON.stringify(req)
  useEffect(() => {
    const id = setTimeout(() => worker.current?.postMessage({ key: reqKey, ...req }), 200) // wait for slider moves to settle
    return () => clearTimeout(id)
  }, [reqKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const maps = reply?.key === reqKey ? reply.maps : null
  const isSensor = new Set(sensors.map(key))

  return (
    <section className="scoreboard blindmap">
      <h2>Blind spot map: the fault in each of the 48 cells</h2>
      <p className="modelnote">{MODEL_NOTE}</p>
      <p className="muted small">
        Fault during charging, {powerW} W, your sensors, alarm limits, h and resistance. Each grid uses a different G. Click a cell to
        put the fault there.
      </p>
      <div className="group" role="group" aria-label="Stop temperature for the map">
        <span className="glabel">Stop temperature for the map:</span>
        {MAP_STOPS.map((s) => (
          <button key={s} className="seg" aria-pressed={stopC === s} onClick={() => setStopC(s)}>
            {s} °C {s === EARLIEST_EXO_C ? '(earliest measured)' : '(mean measured)'}
          </button>
        ))}
      </div>
      <p className="mapnow">
        Showing: stop at <strong>{stopC} °C</strong>,{' '}
        {needS === null ? <strong>enter seconds of warning needed to colour the map</strong> : <>colours for <strong>{needS} s</strong> of warning</>}
        {maps ? '' : ' · working…'}
      </p>
      <div className="maps">
        {MAP_G.map((g, gi) => {
          const res = maps?.[gi]
          const count = (need: number) => res?.filter((r) => outcome(r, need) === 'warned').length
          return (
            <figure key={g} className="map">
              <figcaption>
                G = {g} W/K{g === p.gWPerK ? ' (yours)' : ''}
              </figcaption>
              <svg viewBox="-0.5 -0.5 121 41" role="img" aria-label={`Blind spot map for G ${g}`}>
                {Array.from({ length: ROWS * COLS }, (_, i) => {
                  const cell: Cell = [Math.floor(i / COLS), i % COLS]
                  const o = res && needS !== null ? outcome(res[i], needS) : null
                  return (
                    <g key={i} onClick={() => setFault(cell)} style={{ cursor: 'pointer' }}>
                      <rect x={cell[1] * 10} y={cell[0] * 10} width={9.2} height={9.2} rx={2} fill={o ? MAP_COLORS[o] : '#21262d'}>
                        <title>{`${cellName(cell)}: ${o ? OUTCOME_TEXT[o] : '…'}`}</title>
                      </rect>
                      {isSensor.has(key(cell)) && <circle cx={cell[1] * 10 + 4.6} cy={cell[0] * 10 + 4.6} r={1.8} fill="#f2cc60" pointerEvents="none" />}
                    </g>
                  )
                })}
              </svg>
              <div className="mapcounts">
                <span>≥ 60 s: <strong>{count(60) ?? '…'} of 48</strong></span>
                <span>≥ 300 s: <strong>{count(300) ?? '…'} of 48</strong></span>
              </div>
            </figure>
          )
        })}
      </div>
      <p className="maplegend small">
        {(Object.keys(MAP_COLORS) as Outcome[]).map((o) => (
          <span key={o}><i style={{ background: MAP_COLORS[o] }} />{OUTCOME_TEXT[o]}</span>
        ))}
        <span><i className="dot" />sensor</span>
      </p>
    </section>
  )
}

export default function PackMode() {
  const [p, setP] = useState<PackParams>(PACK_DEFAULTS)
  const [scId, setScId] = useState('fault')
  const [fault, setFault] = useState<Cell>([1, 5])
  const [powerW, setPowerW] = useState(40)
  const [sensors, setSensors] = useState<Cell[]>(LAYOUTS[4])
  const [clickTo, setClickTo] = useState<'fault' | 'sensor'>('fault')
  const [needText, setNeedText] = useState('60')
  const [thermal, setThermal] = useState(true)
  const [lid, setLid] = useState(false)
  const [speed, setSpeed] = useState(1)

  const sc = SCENARIOS.find((s) => s.id === scId)!
  const hasFault = sc.id === 'fault'
  const v = Number(needText)
  const needS = needText.trim() !== '' && Number.isFinite(v) && v >= 0 ? v : null
  const set = <K extends keyof PackParams>(k: K, val: PackParams[K]) => setP((q) => ({ ...q, [k]: val }))
  const run = useMemo(() => simulate(p, sc, sensors, hasFault ? { cell: fault, powerW } : null, true), [p, sc, sensors, hasFault, fault, powerW])
  const pb = usePlayback(run.end, SPEEDS[speed].rate)
  const i = Math.floor(Math.min(pb.t, run.end))
  const temps = run.temps!.subarray(i * 48, i * 48 + 48)
  const sensorC = Array.from(run.sensors!.subarray(i * sensors.length, (i + 1) * sensors.length))
  const reached = run.stop !== null && i >= run.stop
  const cut = run.alarm !== null && i >= run.alarm + 1
  let hot = 0
  for (let k = 1; k < 48; k++) if (temps[k] > temps[hot]) hot = k
  const layout = Object.entries(LAYOUTS).find(([, l]) => l.length === sensors.length && l.every((c, k) => key(c) === key(sensors[k])))?.[0]

  const onCell = (c: Cell) => {
    if (clickTo === 'fault' && hasFault) setFault(c)
    else setSensors((s) => (s.some((x) => key(x) === key(c)) ? s.filter((x) => key(x) !== key(c)) : [...s, c]))
  }
  const o = outcome(run, needS ?? 0)
  const verdict = hasFault
    ? needS === null && (o === 'warned' || o === 'missed') ? 'enter seconds' : OUTCOME_TEXT[o]
    : run.alarm !== null ? FALSE_ALARM : o === 'inside measured range' ? OUTCOME_TEXT[o] : 'No alarm in this normal-use run'
  const verdictTone = hasFault ? (verdict === OUTCOME_TEXT.warned ? 'ok' : verdict === 'enter seconds' ? '' : 'bad') : run.alarm !== null ? 'bad' : ''

  return (
    <>
      <div className="banner pack">
        <strong>{MODEL_NOTE}</strong>
        <span className="credit">
          48 LFP 18650 1.5 Ah cells, 12S4P, 4 rows × 12 columns, written (row, col) from 0. The stop temperature 94.3 °C is the
          mean first "_Exo" temperature of the 7 Test bench ARC runs at 100% charge (82.7 to 101.8 °C).
        </span>
      </div>
      <main className="bench pack">
        <section className="panel">
          <div className="group" role="group" aria-label="3D view">
            <button className="seg" aria-pressed={!thermal} onClick={() => setThermal(false)}>Real look</button>
            <button className="seg" aria-pressed={thermal} onClick={() => setThermal(true)}>Thermal view</button>
            {!thermal && (
              <label className="check inline"><input type="checkbox" checked={lid} onChange={(e) => setLid(e.target.checked)} /> Show lid</label>
            )}
          </div>
          <div className="packstage">
            <SceneSlot
              label="Scooter pack model, 48 cells"
              three={<Pack3D temps={temps} sensors={sensors} fault={hasFault ? fault : null} stopCell={reached ? run.stopCell : null} thermal={thermal} lid={lid} onCell={onCell} />}
              flat={<Pack2D temps={temps} sensors={sensors} fault={hasFault ? fault : null} stopCell={reached ? run.stopCell : null} thermal lid={false} onCell={onCell} />}
              hint={`${CAPTION} Click a cell to ${clickTo === 'fault' && hasFault ? 'put the fault there' : 'add or remove a sensor'}.`}
            />
          </div>
          <Legend hottest={temps[hot]} />
          {reached && <p className="stopbox">{STOP_TEXT}</p>}
          <div className="readings">
            <div><span>Time</span><strong>{mmss(i)}</strong></div>
            <div><span>Pack current</span><strong>{cut ? `0 A (cut at ${mmss(run.alarm! + 1)})` : `${sc.currentA} A`}</strong></div>
            <div><span>Hottest cell</span><strong>{c1(temps[hot])} {cellName([Math.floor(hot / COLS), hot % COLS])}</strong></div>
            <div><span>Alarm</span><strong>{run.alarm !== null && i >= run.alarm ? `ON since ${mmss(run.alarm)}` : 'off'}</strong></div>
          </div>
          <div className="sensorchips" aria-label="Sensor readings">
            {sensors.length === 0 ? (
              <span className="muted">No sensors placed: no alarm is possible.</span>
            ) : (
              sensors.map((c, k) => (
                <span key={key(c)} className="chip">S{k + 1} {cellName(c)} <strong>{c1(sensorC[k])}</strong></span>
              ))
            )}
          </div>
          <Player p={pb} end={run.end} step={1} speeds={SPEEDS} speed={speed} setSpeed={setSpeed} label="Model time" />
        </section>

        <aside className="panel">
          <div className="group" role="group" aria-label="Scenario">
            <span className="glabel">Scenario</span>
            {SCENARIOS.map((s) => (
              <button key={s.id} className="seg" aria-pressed={scId === s.id} onClick={() => { setScId(s.id); pb.reset() }}>{s.label}</button>
            ))}
          </div>
          {hasFault && (
            <div className="group" role="group" aria-label="Click a cell to">
              <span className="glabel">Click a cell to</span>
              <button className="seg" aria-pressed={clickTo === 'fault'} onClick={() => setClickTo('fault')}>put the fault</button>
              <button className="seg" aria-pressed={clickTo === 'sensor'} onClick={() => setClickTo('sensor')}>add/remove a sensor</button>
            </div>
          )}
          <div className="group" role="group" aria-label="Sensor layout">
            <span className="glabel">Sensors</span>
            {[2, 4, 8, 12].map((n) => (
              <button key={n} className="seg" aria-pressed={layout === String(n)} onClick={() => setSensors(LAYOUTS[n])}>{n}</button>
            ))}
            <span className="muted small">{layout ? '' : `your own: ${sensors.length}`}</span>
          </div>
          <div className="limits">
            {hasFault && (
              <>
                <div className="faultcell">
                  <span>Fault cell (extra heat from 10:00)</span>
                  <select aria-label="Fault row" value={fault[0]} onChange={(e) => setFault([Number(e.target.value), fault[1]])}>
                    {Array.from({ length: ROWS }, (_, r) => <option key={r} value={r}>row {r}</option>)}
                  </select>
                  <select aria-label="Fault column" value={fault[1]} onChange={(e) => setFault([fault[0], Number(e.target.value)])}>
                    {Array.from({ length: COLS }, (_, c) => <option key={c} value={c}>col {c}</option>)}
                  </select>
                </div>
                <label>
                  <span>Fault power (assumed): <b>{powerW} W</b></span>
                  <input type="range" min={1} max={60} step={1} value={powerW} onChange={(e) => setPowerW(Number(e.target.value))} />
                </label>
                <label className="check">
                  <input type="checkbox" checked={p.faultStopsAtCutoff} onChange={(e) => set('faultStopsAtCutoff', e.target.checked)} /> Fault stops at cutoff
                </label>
                {p.faultStopsAtCutoff && <p className="cutnote">{CUTOFF_NOTE}</p>}
              </>
            )}
            {SLIDERS.map((s) => (
              <label key={s.k}>
                <span>{s.label}: <b>{s.fmt(p[s.k] as number)}</b></span>
                <input type="range" min={s.min} max={s.max} step={s.step} value={p[s.k] as number} onChange={(e) => set(s.k, Number(e.target.value))} />
              </label>
            ))}
            <label>
              <span>Warning time needed <em className="muted">(our assumption)</em>, seconds</span>
              <input className="num" type="number" min={0} step={10} value={needText} placeholder="enter seconds" onChange={(e) => setNeedText(e.target.value)} />
            </label>
            <button onClick={() => { setP(PACK_DEFAULTS); setPowerW(40) }}>Reset assumed values</button>
          </div>

          <dl className="result" aria-live="polite">
            <div><dt>Alarm</dt><dd>{run.alarm === null ? 'no alarm' : mmss(run.alarm)}</dd></div>
            <div><dt>{p.stopC} °C reached</dt><dd>{run.stop === null ? 'not reached' : `${mmss(run.stop)} ${cellName(run.stopCell!)}`}</dd></div>
            <div><dt>Warning</dt><dd>{run.stop !== null && run.alarm !== null ? `${run.stop - run.alarm} s` : '–'}</dd></div>
            <div className={verdictTone}><dt>Verdict</dt><dd>{verdict}{hasFault && needS !== null && (o === 'warned' || o === 'missed') ? ` (needs ${needS} s)` : ''}</dd></div>
          </dl>
          <p className="modelnote small">{MODEL_NOTE}</p>
          <ScooterOutline />
        </aside>
      </main>
      <BlindSpotMap p={p} sensors={sensors} powerW={powerW} needS={needS} setFault={(c) => { setScId('fault'); setFault(c) }} />
    </>
  )
}
