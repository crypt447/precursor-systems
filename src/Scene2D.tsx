import type { ReactNode } from 'react'
import { CELL, PARTS, RUNAWAY_C, type PartId } from './config.ts'
import { tempColor } from './sim.ts'
import type { SceneProps } from './ConceptMode.tsx'

// Flat fallback used when 3D cannot load. Same parts, states and clicks as Scene3D.
const GREY = '#484f58'
const SIGNAL = '#58a6ff'
const POWER = '#f0883e'

export default function Scene2D(p: SceneProps) {
  const runaway = p.temp >= RUNAWAY_C
  const alarmLit = p.sim.alarm && Math.sin(p.t * 12) > 0
  const lit = (id: PartId) => p.sim.step.highlight?.includes(id)
  const dim = (id: PartId) => !p.guard && id !== 'cell' && id !== 'charger'
  const sensing = (id: PartId) => (p.guard && lit(id) ? SIGNAL : GREY)
  const power = p.sim.switchOpen ? GREY : POWER

  // lines: label lines drawn under each other, starting at (lx, ly)
  const part = (id: PartId, lx: number, ly: number, shape: ReactNode, lines = [PARTS[id].label, PARTS[id].note]) => (
    <g
      className={`p2${lit(id) ? ' on' : ''}${p.selected === id ? ' sel' : ''}`}
      opacity={dim(id) ? 0.25 : 1}
      role="button"
      tabIndex={0}
      aria-label={PARTS[id].label}
      onClick={(e) => {
        e.stopPropagation()
        p.onSelect(id)
      }}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && p.onSelect(id)}
    >
      {shape}
      {lines.filter(Boolean).map((line, k) => (
        <text key={k} x={lx} y={ly + k * 15} textAnchor="middle" className={k ? 'small2' : undefined}>
          {line}
          {id === 'cell' && !CELL.verified && !k ? ' (not to scale)' : ''}
        </text>
      ))}
    </g>
  )
  const wire = (pts: string, color: string, faded = false) => (
    <polyline points={pts} fill="none" stroke={color} strokeWidth={color === GREY ? 2 : 3.5} opacity={faded ? 0.25 : 1} />
  )

  return (
    <svg className="scene2d" viewBox="0 0 640 400" onClick={() => p.onSelect(null)}>
      {/* wires first so parts sit on top */}
      {wire('350,115 350,100 428,100', power)}
      {wire('452,100 500,100', power)}
      {wire('560,100 595,100 595,150', power)}
      {wire('290,115 290,30 620,30 620,150', power)}
      {wire('300,71 200,71 200,185 160,185', sensing('voltage'), dim('voltage'))}
      {wire('440,112 440,205 160,205', sensing('current'), dim('current'))}
      {wire('310,216 230,216 230,290 160,290', sensing('temp'), dim('temp'))}
      {wire('450,272 450,365 90,365 90,320', sensing('voc'), dim('voc'))}
      {wire('100,260 100,160', p.sim.alarm ? SIGNAL : GREY, dim('alarm'))}
      {wire('130,320 130,385 565,385 565,114', p.sim.switchOpen ? SIGNAL : GREY, dim('switch'))}

      {part('cell', 320, 345, <>
        <rect x="280" y="115" width="20" height="15" fill="#c9d1d9" />
        <rect x="340" y="115" width="20" height="15" fill="#c9d1d9" />
        <rect x={runaway ? 252 : 260} y="130" width={runaway ? 136 : 120} height="190" rx="6" fill={tempColor(p.temp)}
          opacity={runaway ? 0.75 + 0.25 * Math.sin(p.t * 8) : 1} />
      </>)}
      {part('temp', 320, 245, <rect x="310" y="210" width="20" height="12" fill="#e6edf3" stroke="#0d1117" />)}
      {part('voltage', 320, 38, <>
        <line x1="305" y1="82" x2="292" y2="115" stroke={GREY} strokeWidth="2" />
        <line x1="335" y1="82" x2="348" y2="115" stroke={GREY} strokeWidth="2" />
        <rect x="300" y="60" width="40" height="22" rx="3" fill="#8b949e" />
      </>)}
      {part('current', 440, 66, <circle cx="440" cy="100" r="12" fill="none" stroke="#8b949e" strokeWidth="6" />)}
      {part('switch', 530, 132, <>
        <rect x="490" y="104" width="80" height="10" fill="#30363d" />
        <circle cx="500" cy="100" r="4" fill="#c9d1d9" />
        <circle cx="560" cy="100" r="4" fill="#c9d1d9" />
        <line x1="500" y1="100" x2="560" y2="100" stroke={p.sim.switchOpen ? '#da3633' : '#c9d1d9'} strokeWidth="4"
          transform={p.sim.switchOpen ? 'rotate(-35 500 100)' : undefined} />
      </>, ['Latched cutoff', 'switch'])}
      {part('charger', 607, 230, <>
        <rect x="580" y="150" width="55" height="60" rx="4" fill="#30363d" />
        <circle cx="622" cy="162" r="4" fill={p.sim.switchOpen ? '#484f58' : '#3fb950'} />
      </>)}
      {part('voc', 450, 292, <>
        <rect x="428" y="228" width="44" height="44" rx="4" fill="#8b949e" />
        <circle cx="450" cy="250" r="12" fill="#21262d" />
      </>)}
      {part('controller', 100, 340, <>
        <rect x="40" y="260" width="120" height="60" rx="4" fill="#21262d" stroke="#30363d" />
        <circle cx="140" cy="272" r="4" fill={p.sim.detected ? '#ff7b72' : '#3fb950'} />
      </>)}
      {part('cnn', 100, 197, <rect x="40" y="172" width="120" height="66" rx="4" fill="#30363d" />, ['CNN (optional):', 'may add an alarm,', 'never cancels one'])}
      {part('alarm', 100, 132, <path d="M84,160 A16,16 0 0 1 116,160 Z" fill={alarmLit ? '#ff3b30' : '#6e2a28'} />)}
    </svg>
  )
}
