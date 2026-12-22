import { useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { Bounds, Html, Line, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { BENCH_COLORS } from './config.ts'
import { colorAt } from './sim.ts'

// One 18650 cell (18 mm × 65 mm proportions) with its metal ends. The wrapper, i.e. the cell body, is coloured as one
// piece by the measured cell temperature. With `oven`: a lab oven seen through its open door, the cell on a wire rack,
// the sensor with its lead, an alarm lamp on the control panel and a runaway tag.
// Nothing else is drawn (no flames, smoke or venting: they are not in the data).
export type OvenView = { ovenC: number; sensorC: number; delayS: number; alarm: boolean; runaway: boolean }
const CELL_D = 0.9
const CELL_H = (CELL_D * 65) / 18
const R = CELL_D / 2
const STEEL = { color: '#d0d4d8', metalness: 0.9, roughness: 0.3 }
const SHEET = { color: '#9aa1a8', metalness: 0.75, roughness: 0.45 } // oven stainless
const FRAME = { color: '#3a4049', metalness: 0.3, roughness: 0.6 }
const BASE = 0.3 // cell bottom: rack height inside the oven

function Cell18650({ color }: { color: string }) {
  return (
    <group>
      <mesh position={[0, BASE + CELL_H / 2, 0]}>
        <cylinderGeometry args={[R, R, CELL_H - 0.06, 48]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.15} roughness={0.45} />
      </mesh>
      <mesh position={[0, BASE + CELL_H - 0.03, 0]}>
        <cylinderGeometry args={[R * 0.97, R * 0.97, 0.03, 48]} />
        <meshStandardMaterial {...STEEL} />
      </mesh>
      <mesh position={[0, BASE + CELL_H - 0.005, 0]}>
        <cylinderGeometry args={[R * 0.86, R * 0.86, 0.02, 48]} />
        <meshStandardMaterial color="#e8dcc0" roughness={0.8} />
      </mesh>
      <mesh position={[0, BASE + CELL_H + 0.03, 0]}>
        <cylinderGeometry args={[R * 0.36, R * 0.36, 0.07, 32]} />
        <meshStandardMaterial {...STEEL} />
      </mesh>
      <mesh position={[0, BASE + 0.015, 0]}>
        <cylinderGeometry args={[R * 0.95, R * 0.95, 0.03, 48]} />
        <meshStandardMaterial {...STEEL} />
      </mesh>
    </group>
  )
}

export default function BenchCell3D({ cellC, oven }: { cellC: number; oven?: OvenView }) {
  const color = colorAt(BENCH_COLORS, cellC)
  const labels = useRef<HTMLDivElement>(null!)
  const box: [number, number, number] = [3.2, CELL_H + 1.1, 2.2]
  const front = box[2] / 2
  const lamp: [number, number, number] = [1.2, -0.32, front + 0.08]
  const sensorY = BASE + CELL_H * 0.55
  return (
    // Fixed label portal, as in the other 3D views (see Scene3D): avoids the removeChild error on tab switches.
    <div ref={labels} className="canvaswrap">
      <Canvas camera={{ position: [2.2, 2.6, 7], fov: 40 }} dpr={[1, 2]}>
        <color attach="background" args={['#0d1117']} />
        <hemisphereLight args={['#ffffff', '#30363d', 0.8]} />
        <directionalLight position={[4, 6, 5]} intensity={1.4} />
        {oven && <pointLight position={[0, box[1] - 0.3, 0.3]} intensity={2} distance={4} color="#fff4e0" />}
        {oven?.alarm && <pointLight position={[lamp[0], lamp[1] + 0.3, lamp[2] + 0.4]} color="#ff3b30" intensity={4} distance={2.5} />}
        <OrbitControls makeDefault enablePan={false} minDistance={3} maxDistance={16} />
        <Bounds fit clip observe margin={window.innerWidth < 600 ? 1.12 : 1.25}>
          <group>
            {!oven && (
              <mesh position={[0, -0.03, 0]}>
                <boxGeometry args={[box[0] + 0.4, 0.05, box[2] + 0.4]} />
                <meshStandardMaterial color="#161b22" />
              </mesh>
            )}
            <Cell18650 color={color} />

            {oven && (
              <>
                {/* chamber: inner faces only, so the near walls stay open like a cutaway */}
                <mesh position={[0, box[1] / 2, 0]}>
                  <boxGeometry args={box} />
                  <meshStandardMaterial {...SHEET} side={THREE.BackSide} />
                </mesh>
                {/* door frame around the opening */}
                {[box[1] + 0.06, -0.06].map((y) => (
                  <mesh key={y} position={[0, y, front]}>
                    <boxGeometry args={[box[0] + 0.24, 0.12, 0.08]} />
                    <meshStandardMaterial {...FRAME} />
                  </mesh>
                ))}
                {[-1, 1].map((s) => (
                  <mesh key={s} position={[s * (box[0] / 2 + 0.06), box[1] / 2, front]}>
                    <boxGeometry args={[0.12, box[1] + 0.24, 0.08]} />
                    <meshStandardMaterial {...FRAME} />
                  </mesh>
                ))}
                {/* control panel below the door, with the alarm lamp */}
                <mesh position={[0, -0.34, front]}>
                  <boxGeometry args={[box[0] + 0.24, 0.44, 0.14]} />
                  <meshStandardMaterial color="#21262d" roughness={0.7} />
                </mesh>
                <mesh position={lamp} rotation={[Math.PI / 2, 0, 0]}>
                  <sphereGeometry args={[0.11, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
                  <meshStandardMaterial color={oven.alarm ? '#ff3b30' : '#6e2a28'} emissive="#ff3b30" emissiveIntensity={oven.alarm ? 2 : 0} />
                </mesh>
                {/* wire rack the cell stands on */}
                {[-0.8, -0.4, 0, 0.4, 0.8].map((z) => (
                  <mesh key={z} position={[0, BASE - 0.02, z]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.02, 0.02, box[0] - 0.1, 8]} />
                    <meshStandardMaterial {...STEEL} />
                  </mesh>
                ))}
                {[-1.2, 1.2].map((x) => (
                  <mesh key={x} position={[x, BASE - 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[0.025, 0.025, box[2] - 0.1, 8]} />
                    <meshStandardMaterial {...STEEL} />
                  </mesh>
                ))}
                {/* fan grille on the back wall */}
                {[0.18, 0.32, 0.46].map((r) => (
                  <mesh key={r} position={[0, box[1] * 0.62, -front + 0.02]}>
                    <torusGeometry args={[r, 0.015, 6, 40]} />
                    <meshStandardMaterial {...STEEL} />
                  </mesh>
                ))}
                {/* sensor on the cell, with its lead to the side wall */}
                <mesh position={[0, sensorY, R + 0.01]}>
                  <boxGeometry args={[0.24, 0.16, 0.04]} />
                  <meshStandardMaterial color="#e6edf3" />
                </mesh>
                <Line points={[[0, sensorY, R + 0.03], [-0.6, sensorY, R + 0.15], [-box[0] / 2 + 0.02, sensorY + 0.4, 0.2]]} color="#e3b341" lineWidth={1.5} />

                <Html portal={labels} position={[-0.95, box[1] - 0.3, front]} center zIndexRange={[10, 0]}>
                  <span className="plabel">Oven: {oven.ovenC.toFixed(1)} °C</span>
                </Html>
                <Html portal={labels} position={[-1.0, sensorY - 0.5, R]} center zIndexRange={[10, 0]}>
                  <span className="plabel">
                    Sensor reads {oven.sensorC.toFixed(1)} °C{oven.delayS ? <><br /><small>{oven.delayS} s late</small></> : null}
                  </span>
                </Html>
                <Html portal={labels} position={[lamp[0] - 0.75, lamp[1], lamp[2]]} center zIndexRange={[10, 0]}>
                  <span className={`plabel${oven.alarm ? ' alarmon' : ''}`}>{oven.alarm ? 'Alarm ON' : 'Alarm off'}</span>
                </Html>
                {oven.runaway && (
                  <Html portal={labels} position={[0.95, BASE + CELL_H * 0.85, R]} center zIndexRange={[10, 0]}>
                    <span className="plabel runawaytag">runaway</span>
                  </Html>
                )}
              </>
            )}
          </group>
        </Bounds>
      </Canvas>
    </div>
  )
}
