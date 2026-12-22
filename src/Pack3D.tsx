import { useLayoutEffect, useMemo, useRef } from 'react'
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber'
import { ContactShadows, Html, Line, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { PACK_COLORS } from './config.ts'
import { CELLS, COLS, ROWS, type Cell } from './pack.ts'
import type { PackView } from './Pack2D.tsx'
import { colorAt } from './sim.ts'

// Illustration of a 12S4P pack of 18650 cells, built to scale in centimetres. Temperatures are model estimates.
// Each column is 4 cells in parallel; columns are joined in series by nickel strips, with every other column
// turned upside down (positive end down). No flames, smoke, explosion or swelling: there is no model or data for them.
const PITCH = 1.9 // cm, cell centre to centre in the holder
const R = 0.9 // 18 mm diameter
const H = 6.5 // 65 mm long
const X = (c: number) => (c - (COLS - 1) / 2) * PITCH
const Z = (r: number) => (r - (ROWS - 1) / 2) * PITCH
const up = (c: number) => c % 2 === 0 // positive end up
const BACK = Z(0) - PITCH / 2 - 1.3 // BMS board, behind row 0
const WRAP = '#2b7a8c'
const NICKEL = { color: '#c9c6bd', metalness: 0.85, roughness: 0.35 }
const STEEL = { color: '#d0d4d8', metalness: 0.9, roughness: 0.3 }
const PLASTIC = { color: '#2d333b', metalness: 0, roughness: 0.75 }
const CASE = { color: '#3a4049', metalness: 0.15, roughness: 0.6 }

// One instanced part per cell; y is the offset from the cell centre on the positive side (mirrored for flipped cells).
function CellPart({ geo, y, mat, colors, onCell }: {
  geo: THREE.BufferGeometry; y: number; mat: THREE.MeshStandardMaterialParameters; colors?: string[]; onCell?: (c: Cell) => void
}) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    for (let i = 0; i < CELLS; i++) {
      const r = Math.floor(i / COLS)
      const c = i % COLS
      ref.current.setMatrixAt(i, m.makeTranslation(X(c), H / 2 + (up(c) ? y : -y), Z(r)))
    }
    ref.current.instanceMatrix.needsUpdate = true
  }, [y])
  useLayoutEffect(() => {
    if (!colors) return
    const col = new THREE.Color()
    colors.forEach((c, i) => ref.current.setColorAt(i, col.set(c)))
    ref.current.instanceColor!.needsUpdate = true
  }, [colors])
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (!onCell || e.instanceId === undefined || e.delta > 6) return // a drag to rotate is not a click
    e.stopPropagation()
    onCell([Math.floor(e.instanceId / COLS), e.instanceId % COLS])
  }
  return (
    <instancedMesh
      ref={ref}
      args={[geo, undefined, CELLS]}
      onClick={click}
      onPointerOver={onCell && (() => (document.body.style.cursor = 'pointer'))}
      onPointerOut={onCell && (() => (document.body.style.cursor = ''))}
    >
      <meshStandardMaterial {...mat} color={colors ? '#ffffff' : mat.color} />
    </instancedMesh>
  )
}

// Nickel strips as ladders: a rail along each column (its 4 parallel cells) and a rung per row between paired columns.
function strips(): [number, number, number, number, number][] {
  const out: [number, number, number, number, number][] = []
  const ladder = (c0: number, c1: number, y: number) => {
    for (const c of new Set([c0, c1])) out.push([X(c), y, 0, 0.6, ROWS * PITCH - 0.7])
    if (c1 !== c0) for (let r = 0; r < ROWS; r++) out.push([(X(c0) + X(c1)) / 2, y, Z(r), PITCH, 0.6])
  }
  for (let c = 0; c < COLS; c += 2) ladder(c, c + 1, H + 0.12) // top: + of an up column to - of the next
  for (let c = 1; c < COLS - 1; c += 2) ladder(c, c + 1, -0.1) // bottom: + of a down column to - of the next
  ladder(0, 0, -0.1) // pack -
  ladder(COLS - 1, COLS - 1, -0.1) // pack +
  return out
}
const STRIPS = strips()

function Strips() {
  const ref = useRef<THREE.InstancedMesh>(null!)
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    STRIPS.forEach(([x, y, z, sx, sz], i) => ref.current.setMatrixAt(i, m.makeScale(sx, 0.04, sz).setPosition(x, y, z)))
    ref.current.instanceMatrix.needsUpdate = true
  }, [])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, STRIPS.length]}>
      <boxGeometry />
      <meshStandardMaterial {...NICKEL} />
    </instancedMesh>
  )
}

// Where each series junction sits (balance tap k: 0 = pack -, 12 = pack +), at the back edge of its strip.
const tap = (k: number): [number, number, number] => {
  if (k === 0) return [X(0), -0.1, Z(0) - 0.6]
  if (k === COLS) return [X(COLS - 1), -0.1, Z(0) - 0.6]
  const top = (k - 1) % 2 === 0
  return [(X(k - 1) + X(k)) / 2, top ? H + 0.14 : -0.1, Z(0) - 0.6]
}
const header = (k: number, n: number): [number, number, number] => [-7.5 + (15 * k) / Math.max(n - 1, 1), 5.5, BACK + 0.3]
const FLAT = H + 0.25 // wires run flat just above the top strips
const EDGE = Z(0) - PITCH / 2 - 0.25 // back edge of the cell block, in front of the BMS
type P3 = [number, number, number]
// Flat along the top (or bottom) to the back edge, across to the board, then onto its header.
const route = (a: P3, b: P3, top: boolean): P3[] => {
  const y = top ? FLAT : 0.15
  return [a, [a[0], y, a[2]], [a[0], y, EDGE], [b[0], y, b[2] + 0.15], b]
}

function Bms({ real }: { real: boolean }) {
  return (
    <group>
      <mesh position={[0, 3.3, BACK]} castShadow>
        <boxGeometry args={[17, 4.8, 0.16]} />
        <meshStandardMaterial color="#1a7f37" roughness={0.55} />
      </mesh>
      {[-4.5, 0, 4.5].map((x) => (
        <mesh key={x} position={[x, 3, BACK + 0.14]}>
          <boxGeometry args={[1.6, 1.1, 0.12]} />
          <meshStandardMaterial color="#111418" roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[0, 5.4, BACK + 0.2]}>
        <boxGeometry args={[15.6, 0.45, 0.25]} />
        <meshStandardMaterial color="#e6e1d6" roughness={0.6} />
      </mesh>
      {real &&
        Array.from({ length: COLS + 1 }, (_, k) => {
          const a = tap(k)
          const b = header(k, COLS + 1)
          return <Line key={k} points={route(a, b, a[1] > 1)} color="#d0d7de" lineWidth={1} />
        })}
      {real && (
        <>
          <Line points={route(tap(0), [-8.6, 1.4, BACK + 0.15], false)} color="#111" lineWidth={3.5} />
          <Line points={route(tap(COLS), [8.6, 1.4, BACK + 0.15], false)} color="#da3633" lineWidth={3.5} />
        </>
      )}
    </group>
  )
}

const GEO = {
  wrap: new THREE.CylinderGeometry(R, R, 6.36, 32),
  shoulder: new THREE.CylinderGeometry(R * 0.97, R * 0.97, 0.06, 32),
  ring: new THREE.CylinderGeometry(0.78, 0.78, 0.03, 32),
  button: new THREE.CylinderGeometry(0.32, 0.32, 0.14, 20),
  base: new THREE.CylinderGeometry(R * 0.95, R * 0.95, 0.03, 32),
}

// Cell labels sit beside and above their cell, toward the middle of the pack, joined to it by a short leader line.
const aside = (c: Cell, lift: boolean): P3 => [X(c[1]) + (c[1] < COLS / 2 ? 3.4 : -3.4), H + 3.4 + (lift ? 2.6 : 0), Z(c[0])]
function Leader({ c, lift }: { c: Cell; lift: boolean }) {
  return <Line points={[[X(c[1]), lift ? 8 : H + 0.6, Z(c[0])], aside(c, lift)]} color="#e6edf3" lineWidth={1.2} />
}

// Places the camera so the whole pack fits the frame at any width: the pack's width across, and its height
// as seen from the camera's angle (plus room for the labels above it) up and down.
const TARGET = new THREE.Vector3(0, 3.6, 0)
const VIEW = new THREE.Vector3(0, 24, 17).normalize()
const FIT_W = 25.5 // cm, case width plus a little room
const FIT_H = 17.5 // cm, case and BMS seen from above at the camera angle, plus label room
function Fit() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const size = useThree((s) => s.size)
  useLayoutEffect(() => {
    const t = Math.tan((camera.fov * Math.PI) / 360)
    const d = 1.1 * Math.max(FIT_H / 2 / t, FIT_W / 2 / (t * (size.width / size.height))) // 1.1: near corners look bigger
    camera.position.copy(VIEW).multiplyScalar(d).add(TARGET)
    camera.lookAt(TARGET)
  }, [camera, size])
  return null
}

export default function Pack3D({ temps, sensors, fault, stopCell, thermal, lid, onCell }: PackView) {
  const labels = useRef<HTMLDivElement>(null!)
  const colors = useMemo(() => Array.from({ length: CELLS }, (_, i) => (thermal ? colorAt(PACK_COLORS, temps[i]) : WRAP)), [temps, thermal])
  const real = !thermal
  const W = COLS * PITCH + 0.8
  const D0 = BACK - 0.7
  const D1 = Z(ROWS - 1) + PITCH / 2 + 0.6
  const at = (c: Cell, dy = 0): [number, number, number] => [X(c[1]), H + 2.8 + dy, Z(c[0])]
  let hot = 0
  let cold = 0
  for (let i = 1; i < CELLS; i++) {
    if (temps[i] > temps[hot]) hot = i
    if (temps[i] < temps[cold]) cold = i
  }
  const hotCell: Cell = [Math.floor(hot / COLS), hot % COLS]
  const even = temps[hot] - temps[cold] < 0.05
  const isFault = (c: Cell) => !!fault && fault[0] === c[0] && fault[1] === c[1]
  const stopHere = stopCell && fault && isFault(stopCell)

  return (
    <div ref={labels} className="canvaswrap">
      <Canvas camera={{ position: [0, 24, 17], fov: 35 }} dpr={[1, 2]}>
        <Fit />
        <color attach="background" args={['#0d1117']} />
        <hemisphereLight args={['#ffffff', '#30363d', 0.9]} />
        <directionalLight position={[10, 22, 14]} intensity={1.7} />
        <directionalLight position={[-14, 8, -8]} intensity={0.45} />
        <OrbitControls makeDefault target={TARGET} enablePan={false} minDistance={10} maxDistance={90} maxPolarAngle={Math.PI * 0.62} />
          <group position={[0, 0, -(D0 + D1) / 2]}>
            {/* cells: wrapper coloured by model temperature in the thermal view; click picks a cell */}
            <CellPart geo={GEO.wrap} y={0} mat={{ roughness: 0.45, metalness: 0.05 }} colors={colors} onCell={onCell} />
            {real && (
              <>
                <CellPart geo={GEO.shoulder} y={3.19} mat={STEEL} />
                <CellPart geo={GEO.ring} y={3.23} mat={{ color: '#e8dcc0', roughness: 0.8 }} />
                <CellPart geo={GEO.button} y={3.29} mat={STEEL} />
                <CellPart geo={GEO.base} y={-3.2} mat={STEEL} />
                <Strips />
                {/* holders, top and bottom */}
                <mesh position={[0, H - 0.25, 0]}>
                  <boxGeometry args={[COLS * PITCH + 0.3, 0.36, ROWS * PITCH + 0.3]} />
                  <meshStandardMaterial {...PLASTIC} />
                </mesh>
              </>
            )}
            <mesh position={[0, 0.55, 0]}>
              <boxGeometry args={[COLS * PITCH + 0.3, 1.1, ROWS * PITCH + 0.3]} />
              <meshStandardMaterial {...PLASTIC} />
            </mesh>

            <Bms real={real} />

            {/* sensor beads on top of their cells, wired to the BMS */}
            {sensors.map((c, k) => {
              const p: [number, number, number] = [X(c[1]) + 0.35, H + 0.42, Z(c[0]) + 0.35]
              const h = header(k, sensors.length)
              return (
                <group key={`${c[0]},${c[1]}`}>
                  <mesh position={p}>
                    <sphereGeometry args={[0.3, 16, 12]} />
                    <meshStandardMaterial color="#f2cc60" roughness={0.35} />
                  </mesh>
                  <Line points={route(p, [h[0] * 0.6, 4.4, BACK + 0.3], true)} color="#e3b341" lineWidth={1.2} />
                </group>
              )
            })}

            {fault && (
              <mesh position={[X(fault[1]), H + 0.5, Z(fault[0])]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[R + 0.08, 0.07, 8, 40]} />
                <meshStandardMaterial color="#ff3b30" emissive="#ff3b30" emissiveIntensity={0.6} />
              </mesh>
            )}

            {/* case: a tray, and a lid that can be shown */}
            <mesh position={[0, -0.45, (D0 + D1) / 2]}>
              <boxGeometry args={[W + 0.5, 0.25, D1 - D0 + 0.5]} />
              <meshStandardMaterial {...CASE} />
            </mesh>
            {[
              [0, D1 + 0.12, W + 0.5, 0.25],
              [0, D0 - 0.12, W + 0.5, 0.25],
            ].map(([x, z, sx, sz]) => (
              <mesh key={z} position={[x, 0.9, z]}>
                <boxGeometry args={[sx, 2.8, sz]} />
                <meshStandardMaterial {...CASE} />
              </mesh>
            ))}
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * (W / 2 + 0.12), 0.9, (D0 + D1) / 2]}>
                <boxGeometry args={[0.25, 2.8, D1 - D0 + 0.5]} />
                <meshStandardMaterial {...CASE} />
              </mesh>
            ))}
            {lid && real && (
              <mesh position={[0, 5.3, (D0 + D1) / 2]}>
                <boxGeometry args={[W + 0.5, 5.2, D1 - D0 + 0.5]} />
                <meshStandardMaterial {...CASE} />
              </mesh>
            )}

            {fault && <Leader c={fault} lift={lid && real} />}
            {fault && (
              <Html portal={labels} position={aside(fault, lid && real)} center zIndexRange={[10, 0]}>
                <span className={`plabel${stopHere ? ' runawaytag' : ' faulttag'}`}>
                  Fault cell {temps[fault[0] * COLS + fault[1]].toFixed(1)} °C{stopHere ? <><br /><small>self-heating point</small></> : null}
                </span>
              </Html>
            )}
            {even ? (
              <Html portal={labels} position={[0, H + (lid && real ? 6 : 2.4), Z(ROWS - 1) + 1]} center zIndexRange={[10, 0]}>
                <span className="plabel">All cells {temps[0].toFixed(1)} °C</span>
              </Html>
            ) : (
              !isFault(hotCell) && (
                <>
                  <Leader c={hotCell} lift={lid && real} />
                  <Html portal={labels} position={aside(hotCell, lid && real)} center zIndexRange={[10, 0]}>
                    <span className={`plabel${stopCell ? ' runawaytag' : ''}`}>
                      Hottest {temps[hot].toFixed(1)} °C{stopCell ? <><br /><small>self-heating point</small></> : null}
                    </span>
                  </Html>
                </>
              )
            )}
          </group>
        <ContactShadows position={[0, -0.6, 0]} scale={42} blur={2.6} opacity={0.55} far={14} frames={1} />
      </Canvas>
    </div>
  )
}
