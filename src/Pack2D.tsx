import { PACK_COLORS } from './config.ts'
import { COLS, ROWS, type Cell } from './pack.ts'
import { colorAt } from './sim.ts'

/** What the pack views draw at the current playback time. */
export type PackView = {
  temps: ArrayLike<number> // 48 model temperatures, index row * 12 + col
  sensors: Cell[]
  fault: Cell | null
  stopCell: Cell | null // set once the stop temperature is reached
  thermal: boolean
  lid: boolean
  onCell: (c: Cell) => void
}

const same = (a: Cell | null, r: number, c: number) => !!a && a[0] === r && a[1] === c

// Flat fallback when WebGL is missing: the 4 x 12 grid, coloured by model temperature.
export default function Pack2D({ temps, sensors, fault, stopCell, onCell }: PackView) {
  return (
    <svg className="scene2d pack2d" viewBox="-1 -1 122 42" role="img" aria-label="Pack seen from above, 4 rows by 12 columns, coloured by model temperature">
      {Array.from({ length: ROWS * COLS }, (_, i) => {
        const r = Math.floor(i / COLS)
        const c = i % COLS
        return (
          <g key={i} onClick={() => onCell([r, c])} style={{ cursor: 'pointer' }}>
            <rect x={c * 10} y={r * 10} width={9.2} height={9.2} rx={4.6} fill={colorAt(PACK_COLORS, temps[i])} />
            {same(fault, r, c) && <rect x={c * 10 - 0.6} y={r * 10 - 0.6} width={10.4} height={10.4} rx={5.2} fill="none" stroke="#ff3b30" strokeWidth={1} />}
            {same(stopCell, r, c) && <text x={c * 10 + 4.6} y={r * 10 + 6} textAnchor="middle" className="small2">!</text>}
          </g>
        )
      })}
      {sensors.map(([r, c]) => (
        <circle key={`${r},${c}`} cx={c * 10 + 4.6} cy={r * 10 + 4.6} r={1.6} fill="#f2cc60" stroke="#0d1117" strokeWidth={0.5} pointerEvents="none" />
      ))}
    </svg>
  )
}
