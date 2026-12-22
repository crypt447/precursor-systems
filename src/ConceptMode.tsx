import { lazy, useEffect, useState } from 'react'
import { CHART_MAX_C, PARTS, RUNAWAY_C, SCENARIOS, type PartId } from './config.ts'
import { interp, stateAt, type SimState } from './sim.ts'
import LineChart from './LineChart.tsx'
import Scene2D from './Scene2D.tsx'
import SceneSlot from './SceneSlot.tsx'

const Scene3D = lazy(() => import('./Scene3D.tsx'))

export type SceneProps = {
  sim: SimState
  temp: number
  t: number
  guard: boolean
  selected: PartId | null
  onSelect: (id: PartId | null) => void
}

type ScenarioId = keyof typeof SCENARIOS

export default function ConceptMode() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>('slow')
  const [guard, setGuard] = useState(true)
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [selected, setSelected] = useState<PartId | null>(null)

  const sc = SCENARIOS[scenarioId][guard ? 'on' : 'off']
  const sim = stateAt(sc, t)
  const temp = interp(sc.temp, t)
  const started = playing || t > 0
  const finished = t >= sc.duration

  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let id = requestAnimationFrame(function tick(now) {
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.5)) // first frame time can precede last (negative dt); cap so returning to a backgrounded tab does not skip ahead; 0.5 keeps slow devices real-time
      last = now
      setT((prev) => Math.min(prev + dt, sc.duration))
      id = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(id)
  }, [playing, sc.duration])

  useEffect(() => {
    if (finished) setPlaying(false)
  }, [finished])

  const reset = (play: boolean) => {
    setT(0)
    setPlaying(play)
  }
  const choose = (id: ScenarioId, g: boolean) => {
    setScenarioId(id)
    setGuard(g)
    reset(false)
  }

  const sceneProps: SceneProps = { sim, temp, t, guard, selected, onSelect: setSelected }

  return (
    <>

      <p className="banner concept">Concept: an illustrative animation of the planned guard system. Values are not measured.</p>

      <main>
        <SceneSlot
          label="System diagram"
          three={<Scene3D {...sceneProps} />}
          flat={<Scene2D {...sceneProps} />}
          hint="Click any part to learn what it does."
        />

        <aside className="panel">
          <div className="group" role="group" aria-label="Scenario">
            <span className="glabel">Scenario</span>
            {(Object.keys(SCENARIOS) as ScenarioId[]).map((id) => (
              <button key={id} className="seg" aria-pressed={scenarioId === id} onClick={() => choose(id, guard)}>
                {SCENARIOS[id].name}
              </button>
            ))}
          </div>
          <div className="group" role="group" aria-label="Guard system">
            <span className="glabel">Guard system</span>
            <button className="seg" aria-pressed={guard} onClick={() => choose(scenarioId, true)}>ON</button>
            <button className="seg" aria-pressed={!guard} onClick={() => choose(scenarioId, false)}>OFF</button>
          </div>

          <div className="controls">
            {!started ? (
              <button className="primary" onClick={() => reset(true)}>Start fault</button>
            ) : (
              <>
                <button className="primary" disabled={finished} onClick={() => setPlaying(!playing)}>
                  {playing ? 'Pause' : 'Resume'}
                </button>
                <button onClick={() => reset(true)}>Restart</button>
              </>
            )}
          </div>

          <p className="caption" aria-live="polite">
            {started ? (
              <>
                <span className="stepno">Step {sim.index + 1} of {sc.steps.length}</span>
                {sim.step.caption}
              </>
            ) : (
              'Press "Start fault" to play the scenario step by step.'
            )}
          </p>

          <div className="chartbox">
            <div className="charthead">
              <span>Cell temperature (°C)</span>
              <span className="temp">{temp.toFixed(1)} °C · illustrative</span>
            </div>
            <LineChart
              series={[{ points: sc.temp, color: '#f0883e' }]}
              t={t}
              end={sc.duration}
              yRange={[0, CHART_MAX_C]}
              refLine={{ y: RUNAWAY_C, label: 'runaway zone', color: '#da3633' }}
              label={`Cell temperature, illustrative: ${temp.toFixed(1)} °C at ${t.toFixed(0)} seconds`}
            />
          </div>

          <div className="info" aria-live="polite">
            {selected ? (
              <>
                <strong>{PARTS[selected].label}</strong>
                <p>{PARTS[selected].info}</p>
              </>
            ) : (
              <p>Click any part in the picture to see what it does.</p>
            )}
          </div>
        </aside>
      </main>

      <section className="text">
        <div>
          <h2>How it works</h2>
          <ol>
            <li><strong>Sense.</strong> A temperature sensor on the cell and a VOC gas sensor beside it are read all the time.</li>
            <li><strong>Warn.</strong> The controller compares them with fixed limits. If either is crossed, it raises a warning and sounds the alarm.</li>
            <li><strong>Cut off.</strong> A latched switch between the charger and the cell opens. It stays open until a person resets it.</li>
            <li><strong>Optional CNN.</strong> A 1D CNN may also read voltage, current and temperature. It may add an alarm, but it never cancels one and never controls the cutoff.</li>
          </ol>
        </div>
        <div>
          <h2>Limits</h2>
          <ul>
            <li>This is a concept demo of a planned design. The animations and temperatures are illustrative, not measured, and the cutoff has not been tested.</li>
            <li>Optional CNN, our earlier V1 result (not from this demo or the Real experiment test): precision 1.0 and recall 0.313. It raised no false alarms but caught only about 1 in 3 early faults.</li>
            <li>Some faults give little or no warning, and cutting the charger may not stop a fault that has already started. The system cannot guarantee prevention.</li>
            <li>The cell is drawn as a generic pouch cell, not to scale.</li>
          </ul>
        </div>
      </section>
    </>
  )
}
