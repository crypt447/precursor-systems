// Scooter pack what-if model: 48 LFP 18650 cells, 12S4P, laid out as 4 rows x 12 columns.
// Model estimate with assumed values. Not measured, not validated. It does not show that a real pack is safe.

export const MODEL_NOTE = 'Model estimate with assumed values. Not measured, not validated. It does not show that a real pack is safe.'
export const STOP_TEXT = 'Self-heating point reached. The model stops here and does not predict what happens next.'
export const CUTOFF_NOTE = 'Assumes the fault ends when current is cut. An internal short may keep heating.'
export const FALSE_ALARM = 'Alarm with no fault (false alarm in this model)'

export const ROWS = 4
export const COLS = 12
export const CELLS = ROWS * COLS
export type Cell = [row: number, col: number]

/** Assumed values, all editable. */
export type PackParams = {
  massKg: number
  cpJPerKgK: number
  resOhm: number // per cell
  hWPerM2K: number
  gWPerK: number // cell-to-cell conductance
  lagS: number // sensor lag
  stopC: number // stop temperature: start of measured self-heating
  limitC: number // alarm: sensor above this
  riseCPerMin: number // alarm: sensor rose more than this over 60 s
  faultStopsAtCutoff: boolean
}

export const PACK_DEFAULTS: PackParams = {
  massKg: 0.0398,
  cpJPerKgK: 1100,
  resOhm: 0.03,
  hWPerM2K: 5,
  gWPerK: 0.2,
  lagS: 30,
  stopC: 94.3, // mean first _Exo temperature of the 7 ARC runs at 100% charge (82.7 to 101.8)
  limitC: 50,
  riseCPerMin: 2,
  faultStopsAtCutoff: false,
}

/** Earliest measured start of self-heating (ARC 100% charge, run 1). */
export const EARLIEST_EXO_C = 82.7
export const FAULT_START_S = 600
export const AREA_M2 = Math.PI * 0.018 * 0.065 + 2 * Math.PI * 0.009 ** 2 // side + both ends of an 18650

export type Scenario = { id: string; label: string; currentA: number; ambientC: number; durationS: number }
export const SCENARIOS: Scenario[] = [
  { id: 'charge', label: 'Charge 3 A, 25 °C, 2 h', currentA: 3, ambientC: 25, durationS: 7200 },
  { id: 'ride', label: 'Ride 12 A, 25 °C, 30 min', currentA: 12, ambientC: 25, durationS: 1800 },
  { id: 'hotride', label: 'Hot ride 12 A, 40 °C, 30 min', currentA: 12, ambientC: 40, durationS: 1800 },
  { id: 'fault', label: 'Fault during charging (up to 2 h)', currentA: 3, ambientC: 25, durationS: 7200 },
]
export const scenario = (id: string) => SCENARIOS.find((s) => s.id === id)!

export const LAYOUTS: Record<number, Cell[]> = {
  2: [[1, 2], [2, 9]],
  4: [[1, 1], [2, 4], [1, 7], [2, 10]],
  8: [1, 2].flatMap((r) => [1, 4, 7, 10].map((c): Cell => [r, c])),
  12: [[0, 1], [0, 5], [0, 9], [1, 3], [1, 7], [1, 11], [2, 0], [2, 4], [2, 8], [3, 2], [3, 6], [3, 10]],
}

export type Fault = { cell: Cell; powerW: number } | null

export type PackResult = {
  alarm: number | null // s, latched
  stop: number | null // s, first time any cell >= stopC
  stopCell: Cell | null
  hottest: number // °C, highest cell temperature in the run
  hottestCell: Cell
  end: number // s, last time simulated
  temps?: Float32Array // with record: (end + 1) frames x 48 cells, index t * CELLS + row * COLS + col
  sensors?: Float32Array // with record: (end + 1) frames x sensor count
}

const idx = (c: Cell) => c[0] * COLS + c[1]
const cellOf = (i: number): Cell => [Math.floor(i / COLS), i % COLS]

/** Runs the model with a 1 s step until the scenario ends or a cell reaches the stop temperature. */
export function simulate(p: PackParams, sc: Scenario, sensorCells: Cell[], fault: Fault, record = false): PackResult {
  const hA = p.hWPerM2K * AREA_M2
  const heatCap = p.massKg * p.cpJPerKgK
  const ns = sensorCells.length
  const sIdx = sensorCells.map(idx)
  const fIdx = fault ? idx(fault.cell) : -1
  const amb = sc.ambientC
  let T = new Float64Array(CELLS).fill(amb)
  let next = new Float64Array(CELLS)
  const S = new Float64Array(ns).fill(amb)
  const hist = new Float64Array((sc.durationS + 1) * ns) // S at the start of each step, for the 60 s rise
  const temps = record ? new Float32Array((sc.durationS + 1) * CELLS) : undefined
  const sens = record ? new Float32Array((sc.durationS + 1) * ns) : undefined
  let alarm: number | null = null
  let stop: number | null = null
  let stopCell: Cell | null = null
  let hottest = amb
  let hottestI = 0

  const save = (t: number) => {
    hist.set(S, t * ns)
    temps?.set(T, t * CELLS)
    sens?.set(S, t * ns)
  }
  const checkAlarm = (t: number) => {
    if (alarm !== null) return
    for (let k = 0; k < ns; k++) {
      if (S[k] > p.limitC || (t >= 60 && S[k] - hist[(t - 60) * ns + k] > p.riseCPerMin)) {
        alarm = t
        return
      }
    }
  }

  let t = 0
  save(0)
  while (t < sc.durationS) {
    checkAlarm(t) // a
    const cut = alarm !== null && t >= alarm + 1
    const current = cut ? 0 : sc.currentA // b
    const joule = (current / 4) ** 2 * p.resOhm // c: 4 cells in parallel share the pack current
    const faultW = fault && t >= FAULT_START_S && !(cut && p.faultStopsAtCutoff) ? fault.powerW : 0
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c
        const Ti = T[i]
        let flow = 0
        if (r > 0) flow += T[i - COLS] - Ti
        if (r < ROWS - 1) flow += T[i + COLS] - Ti
        if (c > 0) flow += T[i - 1] - Ti
        if (c < COLS - 1) flow += T[i + 1] - Ti
        const q = joule + (i === fIdx ? faultW : 0) + p.gWPerK * flow - hA * (Ti - amb)
        next[i] = Ti + q / heatCap // d: all cells from the same old temperatures
      }
    }
    ;[T, next] = [next, T]
    for (let k = 0; k < ns; k++) S[k] += (T[sIdx[k]] - S[k]) / p.lagS // e
    t++
    save(t)
    let hotI = 0
    for (let i = 1; i < CELLS; i++) if (T[i] > T[hotI]) hotI = i
    if (T[hotI] > hottest) {
      hottest = T[hotI]
      hottestI = hotI
    }
    if (T[hotI] >= p.stopC) {
      // f
      stop = t
      stopCell = cellOf(hotI)
      checkAlarm(t)
      break
    }
  }
  return {
    alarm,
    stop,
    stopCell,
    hottest,
    hottestCell: cellOf(hottestI),
    end: t,
    temps: temps?.subarray(0, (t + 1) * CELLS),
    sensors: sens?.subarray(0, (t + 1) * ns),
  }
}

export type Outcome = 'warned' | 'missed' | 'inside measured range' | 'not reached'

/** Warned: the alarm came at least needS before the stop temperature. "Not reached" never means safe. */
export function outcome(r: Pick<PackResult, 'alarm' | 'stop' | 'hottest'>, needS: number): Outcome {
  if (r.stop !== null) return r.alarm !== null && r.stop - r.alarm >= needS ? 'warned' : 'missed'
  return r.hottest >= EARLIEST_EXO_C ? 'inside measured range' : 'not reached'
}

export const OUTCOME_TEXT: Record<Outcome, string> = {
  warned: 'Warned in time',
  missed: 'Missed',
  'inside measured range': 'Inside the measured self-heating range. Not safe.',
  'not reached': 'Stop temperature not reached in this run. This does not mean safe.',
}

/** G values the blind spot map always shows side by side. */
export const MAP_G = [0.1, 0.2, 0.5]

/** Fault in each of the 48 cells, one run each (blind spot map). */
export function faultInEachCell(p: PackParams, sensorCells: Cell[], powerW: number): PackResult[] {
  const sc = scenario('fault')
  return Array.from({ length: CELLS }, (_, i) => simulate(p, sc, sensorCells, { cell: cellOf(i), powerW }))
}
