import { useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { Bounds, Html, OrbitControls, RoundedBox } from '@react-three/drei'
import { CELL } from './config.ts'
import { tempColor } from './sim.ts'

const MM = 0.01 // scene units per mm

// The pouch cell alone, coloured by the measured T_1.
export default function RealCell3D({ temp }: { temp: number }) {
  const W = CELL.widthMm * MM
  const H = CELL.heightMm * MM
  const T = CELL.thicknessMm * MM
  const color = tempColor(temp)
  const labels = useRef<HTMLDivElement>(null!)
  return (
    // Labels mount into this div. Without a fixed portal, drei picks its target from events.connected, which is set
    // one render late; the label then remounts onto a second React root and tab switches throw removeChild.
    <div ref={labels} className="canvaswrap">
    <Canvas camera={{ position: [1.2, 1.6, 4.5], fov: 40 }} dpr={[1, 2]}>
      <color attach="background" args={['#0d1117']} />
      <ambientLight intensity={0.7} />
      <directionalLight position={[4, 6, 5]} intensity={1.4} />
      <OrbitControls makeDefault enablePan={false} minDistance={2} maxDistance={12} />
      <Bounds fit clip observe margin={window.innerWidth < 600 ? 1.05 : 1.4}>
        <group>
          <mesh position={[0, -0.03, 0]}>
            <boxGeometry args={[W + 1, 0.05, 1.2]} />
            <meshStandardMaterial color="#161b22" />
          </mesh>
          <RoundedBox args={[W, H, T]} radius={Math.min(0.03, T / 2.1)} position={[0, H / 2, 0]}>
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.15} />
          </RoundedBox>
          {[W * 0.25, -W * 0.25].map((x) => (
            <mesh key={x} position={[x, H + 0.12, 0]}>
              <boxGeometry args={[0.3, 0.24, 0.02]} />
              <meshStandardMaterial color="#c9d1d9" metalness={0.8} roughness={0.3} />
            </mesh>
          ))}
          <mesh position={[0, H * 0.55, T / 2 + 0.02]}>
            <boxGeometry args={[0.2, 0.12, 0.03]} />
            <meshStandardMaterial color="#e6edf3" />
          </mesh>
          <Html portal={labels} position={[0, H * 0.55 + 0.25, T / 2 + 0.05]} center zIndexRange={[10, 0]}>
            <span className="plabel">T_1 sensor: {temp.toFixed(1)} °C<br /><small>sensor position is illustrative</small></span>
          </Html>
          <Html portal={labels} position={[0, H * 0.12, T / 2 + 0.05]} center zIndexRange={[10, 0]}>
            <span className="plabel">46Ah pouch cell{CELL.verified ? '' : ' (not to scale)'}</span>
          </Html>
        </group>
      </Bounds>
    </Canvas>
    </div>
  )
}
