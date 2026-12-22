import { useRef } from 'react'
import { Canvas, type ThreeEvent } from '@react-three/fiber'
import { Bounds, Html, Line, OrbitControls, RoundedBox } from '@react-three/drei'
import { CELL, PARTS, RUNAWAY_C, type PartId } from './config.ts'
import { tempColor } from './sim.ts'
import type { SceneProps } from './ConceptMode.tsx'

type V3 = [number, number, number]

const MM = 0.01 // scene units per mm
const GREY = '#484f58'
const SIGNAL = '#58a6ff'
const POWER = '#f0883e'
const GUARD_PARTS: PartId[] = ['switch', 'temp', 'voc', 'voltage', 'current', 'controller', 'cnn', 'alarm']

export default function Scene3D(p: SceneProps) {
  const W = CELL.widthMm * MM
  const H = CELL.heightMm * MM
  const runaway = p.temp >= RUNAWAY_C
  const T = CELL.thicknessMm * MM * (runaway ? 1.8 : 1) // the pouch swells in runaway
  const front = T / 2 + 0.03

  // Part anchor points, laid out around the cell.
  const cx = -W / 2 - 1.5 // controller, CNN and alarm column
  const sx = W / 2 + 1.5 // latched switch
  const chx = W / 2 + 2.6 // charger
  const vx = W / 2 + 0.85 // VOC gas sensor
  const vy = H * 0.3
  const top = H + 0.35 // + power line height
  const plusTab: V3 = [W * 0.25, H + 0.12, 0]
  const minusTab: V3 = [-W * 0.25, H + 0.12, 0]
  const labels = useRef<HTMLDivElement>(null!)
  const narrow = window.innerWidth < 600 // phone: a few labels move so none cover each other

  const dim = (id: PartId) => !p.guard && GUARD_PARTS.includes(id)
  const select = (id: PartId) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    p.onSelect(id)
  }
  const label = (id: PartId, pos: V3) => (
    <Html portal={labels} position={pos} center zIndexRange={[10, 0]}>
      <button
        className={`plabel${p.sim.step.highlight?.includes(id) ? ' on' : ''}${p.selected === id ? ' sel' : ''}${dim(id) ? ' dim' : ''}`}
        onClick={() => p.onSelect(id)}
      >
        {PARTS[id].label}
        {id === 'cell' && !CELL.verified ? ' (not to scale)' : ''}
        {PARTS[id].note && <><br /><small>{PARTS[id].note}</small></>}
      </button>
    </Html>
  )
  const mat = (id: PartId, color: string, emissive = '#000000', glow = 0) => (
    <meshStandardMaterial color={color} emissive={emissive} emissiveIntensity={glow} transparent={dim(id)} opacity={dim(id) ? 0.2 : 1} />
  )
  const wire = (points: V3[], color: string, faded = false) => (
    <Line points={points} color={color} lineWidth={color === GREY ? 1.5 : 3} transparent={faded} opacity={faded ? 0.2 : 1} />
  )

  const cellColor = tempColor(p.temp)
  const pulse = runaway ? 0.5 + 0.4 * Math.sin(p.t * 8) : 0.15
  const alarmLit = p.sim.alarm && Math.sin(p.t * 12) > 0
  const powerColor = p.sim.switchOpen ? GREY : POWER // orange while the charger is connected
  const sensing = (id: PartId) => (p.guard && p.sim.step.highlight?.includes(id) ? SIGNAL : GREY)

  return (
    // Labels mount into this div. Without a fixed portal, drei picks its target from events.connected, which is set
    // one render late; the label then remounts onto a second React root and tab switches throw removeChild.
    <div ref={labels} className="canvaswrap">
      <Canvas camera={{ position: [0, 2.5, 9], fov: 40 }} dpr={[1, 2]}>
        <color attach="background" args={['#0d1117']} />
        <ambientLight intensity={0.7} />
        <directionalLight position={[4, 6, 5]} intensity={1.4} />
        <OrbitControls makeDefault enablePan={false} minDistance={3} maxDistance={20} />
        <Bounds fit clip observe margin={window.innerWidth < 600 ? 0.82 : 1.05}>
          <group>
            {/* floor */}
            <mesh position={[(cx - 0.7 + chx + 0.6) / 2, -0.03, 0]}>
              <boxGeometry args={[chx + 0.6 - (cx - 0.7), 0.05, 2.2]} />
              <meshStandardMaterial color="#161b22" />
            </mesh>

            {/* cell + tabs */}
            <group onClick={select('cell')}>
              <RoundedBox args={[W, H, T]} radius={Math.min(0.03, T / 2.1)} position={[0, H / 2, 0]}>
                <meshStandardMaterial color={cellColor} emissive={cellColor} emissiveIntensity={pulse} />
              </RoundedBox>
              {[plusTab, minusTab].map((pos, i) => (
                <mesh key={i} position={pos}>
                  <boxGeometry args={[0.3, 0.24, 0.02]} />
                  <meshStandardMaterial color="#c9d1d9" metalness={0.8} roughness={0.3} />
                </mesh>
              ))}
            </group>
            {label('cell', narrow ? [0, -0.45, front + 0.3] : [0, H * 0.07, front])}

            {/* charging loop: + tab -> current sensor -> latched switch -> charger; - tab -> charger */}
            {wire([[plusTab[0], H + 0.24, 0], [plusTab[0], top, 0], [sx - 0.3, top, 0]], powerColor)}
            {wire([[sx + 0.3, top, 0], [chx - 0.2, top, 0], [chx - 0.2, 0.8, 0]], powerColor)}
            {wire([[minusTab[0], H + 0.24, 0], [minusTab[0], H + 0.95, 0], [chx + 0.2, H + 0.95, 0], [chx + 0.2, 0.8, 0]], powerColor)}

            {/* charger */}
            <group position={[chx, 0.4, 0]} onClick={select('charger')}>
              <mesh>
                <boxGeometry args={[0.9, 0.8, 0.6]} />
                {mat('charger', '#30363d')}
              </mesh>
              <mesh position={[0.25, 0.25, 0.31]}>
                <sphereGeometry args={[0.05]} />
                {mat('charger', p.sim.switchOpen ? '#484f58' : '#3fb950', p.sim.switchOpen ? '#000000' : '#3fb950', 1.5)}
              </mesh>
            </group>
            {label('charger', [chx, -0.2, 0.4])}

            {/* temperature sensor on the cell face -> controller */}
            <mesh position={[0, H * 0.55, front]} onClick={select('temp')}>
              <boxGeometry args={[0.25, 0.15, 0.04]} />
              {mat('temp', '#e6edf3')}
            </mesh>
            {label('temp', [narrow ? 0.3 : 0, H * 0.55 - 0.25, front])}
            {wire([[0, H * 0.55, front], [-W / 2 - 0.4, H * 0.55, front], [-W / 2 - 0.4, 0.3, 0], [cx + 0.5, 0.3, 0]], sensing('temp'), dim('temp'))}

            {/* VOC gas sensor beside the cell -> controller (along the floor) */}
            <group position={[vx, vy, 0.3]} onClick={select('voc')}>
              <mesh>
                <boxGeometry args={[0.32, 0.32, 0.2]} />
                {mat('voc', '#8b949e')}
              </mesh>
              <mesh position={[0, 0, 0.11]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.1, 0.1, 0.02, 20]} />
                {mat('voc', '#21262d')}
              </mesh>
            </group>
            {label('voc', [vx, vy - 0.4, 0.3])}
            {wire([[vx, vy - 0.16, 0.3], [vx, 0.03, 0.3], [vx, 0.03, 0.7], [cx, 0.03, 0.7], [cx, 0.03, 0], [cx, 0.15, 0]], sensing('voc'), dim('voc'))}

            {/* voltage sensor across the tabs -> CNN */}
            <mesh position={[0, H + 0.55, 0]} onClick={select('voltage')}>
              <boxGeometry args={[0.4, 0.22, 0.15]} />
              {mat('voltage', '#8b949e')}
            </mesh>
            {wire([[-0.15, H + 0.44, 0], [minusTab[0] + 0.05, H + 0.24, 0]], GREY, dim('voltage'))}
            {wire([[0.15, H + 0.44, 0], [plusTab[0] - 0.05, H + 0.24, 0]], GREY, dim('voltage'))}
            {label('voltage', [0, H + 1.35, 0])}
            {wire([[-0.2, H + 0.55, 0], [-W / 2 - 0.7, H + 0.55, 0], [-W / 2 - 0.7, 0.9, 0], [cx + 0.4, 0.9, 0]], sensing('voltage'), dim('voltage'))}

            {/* current sensor: a ring on the + cable -> CNN */}
            <mesh position={[W / 2 + 0.5, top, 0]} rotation={[0, Math.PI / 2, 0]} onClick={select('current')}>
              <torusGeometry args={[0.13, 0.05, 12, 24]} />
              {mat('current', '#8b949e')}
            </mesh>
            {label('current', [W / 2 + 0.5, top - 0.35, 0])}
            {wire([[W / 2 + 0.5, top + 0.18, 0], [W / 2 + 0.5, H + 1.2, 0], [-W / 2 - 0.55, H + 1.2, 0], [-W / 2 - 0.55, 0.84, 0], [cx + 0.4, 0.84, 0]], sensing('current'), dim('current'))}

            {/* latched cutoff switch between charger and cell: lever lifts when open */}
            <group position={[sx, top, 0]} onClick={select('switch')}>
              <mesh position={[0, -0.12, 0]}>
                <boxGeometry args={[0.7, 0.12, 0.3]} />
                {mat('switch', '#30363d')}
              </mesh>
              {[-0.3, 0.3].map((x) => (
                <mesh key={x} position={[x, 0, 0]}>
                  <sphereGeometry args={[0.05]} />
                  {mat('switch', '#c9d1d9')}
                </mesh>
              ))}
              <group position={[-0.3, 0, 0]} rotation={[0, 0, p.sim.switchOpen ? 0.7 : 0]}>
                <mesh position={[0.3, 0, 0]}>
                  <boxGeometry args={[0.6, 0.04, 0.06]} />
                  {mat('switch', p.sim.switchOpen ? '#da3633' : '#c9d1d9')}
                </mesh>
              </group>
            </group>
            {label('switch', narrow ? [sx + 0.5, top + 0.95, 0] : [sx, top + 0.45, 0])}

            {/* controller: compares temperature and gas with fixed limits */}
            <group position={[cx, 0.45, 0]} onClick={select('controller')}>
              <mesh>
                <boxGeometry args={[1, 0.6, 0.6]} />
                {mat('controller', '#21262d')}
              </mesh>
              <mesh position={[0.3, 0.15, 0.31]}>
                <sphereGeometry args={[0.05]} />
                {mat('controller', p.sim.detected ? '#ff7b72' : '#3fb950', p.sim.detected ? '#ff7b72' : '#3fb950', 1.5)}
              </mesh>
            </group>
            {label('controller', [cx, -0.2, 0.4])}

            {/* optional CNN module on top of the controller */}
            <mesh position={[cx, 0.87, 0]} onClick={select('cnn')}>
              <boxGeometry args={[0.8, 0.24, 0.5]} />
              {mat('cnn', '#30363d')}
            </mesh>
            {label('cnn', [cx + 0.15, 0.95, 0.45])}

            {/* alarm beacon */}
            <group position={[cx, 1.35, 0]} onClick={select('alarm')}>
              <mesh>
                <cylinderGeometry args={[0.15, 0.18, 0.12, 24]} />
                {mat('alarm', '#30363d')}
              </mesh>
              <mesh position={[0, 0.15, 0]}>
                <sphereGeometry args={[0.14, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
                {mat('alarm', alarmLit ? '#ff3b30' : '#6e2a28', '#ff3b30', alarmLit ? 2 : 0)}
              </mesh>
            </group>
            {alarmLit && <pointLight position={[cx, 1.7, 0.3]} color="#ff3b30" intensity={4} distance={3} />}
            {label('alarm', [cx, 1.95, 0])}
            {wire([[cx - 0.45, 0.75, 0], [cx - 0.45, 1.35, 0], [cx - 0.18, 1.35, 0]], p.sim.alarm ? SIGNAL : GREY, dim('alarm'))}

            {/* control wire: controller -> latched switch (along the floor) */}
            {wire([[cx, 0.15, 0], [cx, 0.03, 0], [cx, 0.03, 0.9], [sx + 0.45, 0.03, 0.9], [sx + 0.45, 0.03, 0], [sx + 0.45, top - 0.18, 0]], p.sim.switchOpen ? SIGNAL : GREY, dim('switch'))}
          </group>
        </Bounds>
      </Canvas>
    </div>
  )
}
