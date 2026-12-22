/**
 * Precursor Systems: every scenario value lives in this file.
 *
 * ALL NUMBERS HERE ARE ILLUSTRATIVE. They were chosen to explain the idea
 * visually. They are not measurements, test results or datasheet values.
 * The 3D scene, the 2D fallback, the captions and the chart all read from here.
 */

export type PartId = 'cell' | 'charger' | 'switch' | 'temp' | 'voc' | 'voltage' | 'current' | 'controller' | 'cnn' | 'alarm'

// Generic pouch cell, NOT TO SCALE. These are placeholder sizes, not Kokam datasheet values.
// When you have verified datasheet dimensions (mm), put them here and set verified: true
// to remove the "not to scale" wording from the labels.
export const CELL = { widthMm: 200, heightMm: 250, thicknessMm: 15, verified: false }

// Label, optional second label line, and one-sentence explanation shown when a part is clicked.
export const PARTS: Record<PartId, { label: string; note?: string; info: string }> = {
  cell: {
    label: 'Pouch cell',
    info: 'A lithium-ion pouch cell standing in for the 46Ah Kokam cell we study.',
  },
  charger: {
    label: 'Charger',
    info: 'Charges the cell; it is the power source the cutoff disconnects.',
  },
  switch: {
    label: 'Latched cutoff switch',
    info: 'Sits between the charger and the cell; once it opens, it stays open until a person resets it.',
  },
  temp: {
    label: 'Temperature sensor',
    info: 'Sits on the cell surface; crossing its temperature limit triggers the cutoff.',
  },
  voc: {
    label: 'VOC gas sensor',
    info: 'Watches the air next to the cell for gases a failing cell can release; crossing its gas limit triggers the cutoff.',
  },
  voltage: {
    label: 'Voltage sensor',
    note: 'input for the optional CNN',
    info: 'Measures the cell voltage for the optional CNN; it does not trigger the cutoff on its own.',
  },
  current: {
    label: 'Current sensor',
    note: 'input for the optional CNN',
    info: 'Measures the current in and out of the cell for the optional CNN; it does not trigger the cutoff on its own.',
  },
  controller: {
    label: 'Controller',
    info: 'Compares the temperature and gas readings with fixed limits; if either is crossed, it sounds the alarm and opens the cutoff.',
  },
  cnn: {
    label: 'CNN',
    note: 'optional: may add an alarm, never cancels one',
    info: 'An optional 1D CNN reads voltage, current and temperature; it may add an alarm but can never cancel one from the temperature or gas limits.',
  },
  alarm: {
    label: 'Alarm',
    info: 'A light and sound alarm that warns people as soon as the controller raises a warning.',
  },
}

// Cell colour by temperature: [°C, colour]. Colours in between are blended. Illustrative.
export const TEMP_COLORS: [number, string][] = [
  [25, '#3fb950'], // normal: green
  [45, '#d29922'], // warm: amber
  [80, '#f0883e'], // hot: orange
  [150, '#da3633'], // runaway: red
]

// Above this temperature (°C, illustrative) the cell is drawn in thermal runaway: pulsing and swollen.
export const RUNAWAY_C = 150

// Fixed top of the chart's y-axis (°C), so guard ON and OFF are drawn on the same scale.
export const CHART_MAX_C = 320

/**
 * One step of a scenario. A step starts at `at` seconds and lasts until the next one.
 * detected / alarm / switchOpen carry forward to later steps until a step changes them.
 * highlight only applies to its own step: those parts' labels glow while the step is shown.
 * The optional CNN never fires in these scenarios: we have no real CNN output to show.
 */
export type Step = {
  at: number
  caption: string
  highlight?: PartId[]
  detected?: boolean // controller has raised a warning (temperature or gas limit crossed)
  alarm?: boolean
  switchOpen?: boolean // latched cutoff open: charger disconnected
}

// temp: [seconds, °C] points; the chart and the cell colour follow straight lines between them.
export type Scenario = { duration: number; steps: Step[]; temp: [number, number][] }

export const SCENARIOS: Record<'slow' | 'sudden', { name: string; on: Scenario; off: Scenario }> = {
  // Scenario 1: a slow fault that gives early signs before it gets out of hand.
  slow: {
    name: 'Slow fault',
    on: {
      duration: 26,
      steps: [
        { at: 0, caption: 'Charging normally. The controller watches the temperature and gas sensors against fixed limits.', highlight: ['temp', 'voc'] },
        { at: 3, caption: 'A slow internal fault starts inside the cell.', highlight: ['cell'] },
        { at: 6, caption: 'The cell warms up and starts to release gas.', highlight: ['temp', 'voc'] },
        { at: 10, caption: 'A reading crosses its limit, and the controller raises a warning.', highlight: ['controller'], detected: true },
        { at: 12, caption: 'Alarm: the system warns people nearby.', highlight: ['alarm'], alarm: true },
        { at: 14, caption: 'The latched switch opens and cuts the charger off.', highlight: ['switch', 'charger'], switchOpen: true },
        { at: 17, caption: 'The charger stays off until a person resets the switch.', highlight: ['switch'] },
        { at: 21, caption: 'In this illustration, cutting the charger was enough. That is not guaranteed.', highlight: ['cell'] },
      ],
      temp: [[0, 25], [3, 25], [10, 40], [14, 46], [17, 44], [22, 32], [26, 30]],
    },
    off: {
      duration: 26,
      steps: [
        { at: 0, caption: 'Charging normally. This time there is no guard system.' },
        { at: 3, caption: 'The same slow internal fault starts inside the cell.', highlight: ['cell'] },
        { at: 6, caption: 'Warning signs appear, but nothing is watching for them.' },
        { at: 12, caption: 'The charger keeps charging, and the cell keeps heating up.', highlight: ['charger', 'cell'] },
        { at: 17, caption: 'Thermal runaway: the cell overheats out of control.', highlight: ['cell'] },
      ],
      temp: [[0, 25], [3, 25], [10, 40], [14, 60], [17, 150], [19, 280], [22, 300], [26, 300]],
    },
  },

  // Scenario 2: a sudden fault, where the warning comes with the fast rise and the cutoff may not stop it.
  sudden: {
    name: 'Sudden fault',
    on: {
      duration: 16,
      steps: [
        { at: 0, caption: 'Charging normally. The controller watches the temperature and gas sensors.', highlight: ['temp', 'voc'] },
        { at: 3, caption: 'A sudden fault strikes.', highlight: ['cell'] },
        { at: 4, caption: 'The temperature shoots up within seconds.', highlight: ['temp'] },
        { at: 5, caption: 'The warning arrives at almost the same moment, with little or no time to act.', highlight: ['controller', 'alarm'], detected: true, alarm: true },
        { at: 6.5, caption: 'The charger is cut, but the temperature keeps rising into thermal runaway.', highlight: ['switch'], switchOpen: true },
        { at: 9, caption: 'The warning may come too late, and cutting the charger may not stop it.', highlight: ['cell'] },
      ],
      temp: [[0, 25], [3, 25], [4, 30], [6, 90], [7.5, 150], [9, 260], [11, 300], [16, 300]],
    },
    off: {
      duration: 16,
      steps: [
        { at: 0, caption: 'Charging normally. This time there is no guard system.' },
        { at: 3, caption: 'The same sudden fault strikes.', highlight: ['cell'] },
        { at: 4, caption: 'The temperature shoots up within seconds.' },
        { at: 7.5, caption: 'Thermal runaway: in this illustration, the same outcome as with the guard system on.', highlight: ['cell'] },
      ],
      temp: [[0, 25], [3, 25], [4, 30], [6, 90], [7.5, 150], [9, 260], [11, 300], [16, 300]],
    },
  },
}

/**
 * REAL EXPERIMENT MODE: thresholds used to mark events in the Klink 2024 data.
 * These were CHOSEN AFTER SEEING THIS DATA, so the warning times they give are optimistic.
 * The events themselves are computed from the data in sim.ts (findEvents).
 */
export const REAL = {
  rateWindowS: 60, // a "rise rate" is the T_1 change over the last 60 s, in °C per minute
  warnRateCPerMin: 2, // warning 1: T_1 rising faster than this
  warnTempC: 50, // warning 2: T_1 above this
  runawayRateCPerMin: 10, // runaway: T_1 rising faster than this
  chargeA: 20, // charging start: current above this (positive = charging)...
  chargeHoldS: 60, // ...every second for this long, so short charge pulses don't count
  endAfterRunawayS: 20, // graphs stop this long after runaway; later readings are erratic
  // Alarm-limit sliders on the Real experiment tab. They start at the proposed limits above
  // and only move the two warnings; runaway and charging start never change.
  tempSlider: { min: 40, max: 80, step: 1 }, // °C
  rateSlider: { min: 1, max: 10, step: 1 }, // °C/min
  readingMaxAgeS: 4, // a missing voltage/current shows the last value if at most this old (display only)
}

/**
 * TEST BENCH (Sheffield LFP 18650 data). Slider ranges, shared by the sliders and by ?tab=bench links,
 * and the fixed 3D colour scale. The data reaches 420.7 °C, so the scale runs 0–450 °C.
 */
export const BENCH = {
  limitC: { min: 40, max: 200, step: 1 },
  riseCPerMin: { min: 1, max: 30, step: 1 },
  delayS: { min: 0, max: 60, step: 1 },
}
export const BENCH_COLORS: [number, string][] = [
  [0, '#58a6ff'], // cold: blue
  [150, '#d29922'], // amber
  [300, '#f0883e'], // orange
  [450, '#da3633'], // hottest in the data (420.7 °C) is near here: red
]

// Scooter pack thermal view: fixed scale with marks at the default alarm limit (50 °C) and the earliest measured self-heating start (82.7 °C).
export const PACK_COLORS: [number, string][] = [
  [20, '#58a6ff'], [50, '#d29922'], [82.7, '#f0883e'], [100, '#da3633'],
]
