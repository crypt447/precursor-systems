import { BENCH_COLORS } from './config.ts'
import { colorAt } from './sim.ts'
import type { OvenView } from './BenchCell3D.tsx'

// Flat fallback for BenchCell3D: same cell, colour and states.
export default function BenchCell2D({ cellC, oven }: { cellC: number; oven?: OvenView }) {
  return (
    <svg className="scene2d" viewBox="0 0 400 300" role="img" aria-label={`18650 cell, colour shows ${cellC.toFixed(1)} °C`}>
      {oven && (
        <>
          <rect x="110" y="40" width="180" height="230" rx="6" fill="none" stroke="#8b949e" strokeWidth="2" />
          <text x="200" y="290" textAnchor="middle">Oven: {oven.ovenC.toFixed(1)} °C</text>
          <path d="M248,40 A14,14 0 0 1 276,40 Z" fill={oven.alarm ? '#ff3b30' : '#6e2a28'} />
          <text x="262" y="26" textAnchor="middle" className={oven.alarm ? 'alarm2' : undefined}>{oven.alarm ? 'Alarm ON' : 'Alarm off'}</text>
          <rect x="190" y="140" width="20" height="12" fill="#e6edf3" />
          <text x="100" y="150" textAnchor="end">Sensor {oven.sensorC.toFixed(1)} °C</text>
          {oven.delayS > 0 && <text x="100" y="166" textAnchor="end" className="small2">{oven.delayS} s late</text>}
          {oven.runaway && <text x="200" y="66" textAnchor="middle" className="runaway2">runaway</text>}
        </>
      )}
      <rect x="175" y="80" width="50" height="180" rx="10" fill={colorAt(BENCH_COLORS, cellC)} />
    </svg>
  )
}
