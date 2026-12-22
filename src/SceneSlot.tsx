import { Component, Suspense, type ReactNode } from 'react'

const hasWebGL = (() => {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
})()
const force2D = new URLSearchParams(location.search).has('2d') // ?2d forces the fallback, for testing
export const use3D = hasWebGL && !force2D

// Any error while loading or running the 3D scene swaps in the 2D view.
class Fallback3D extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

// The 3D view (lazy-loaded) when WebGL works, otherwise the flat 2D view.
export default function SceneSlot({ three, flat, label, hint }: { three: ReactNode; flat: ReactNode; label: string; hint: string }) {
  return (
    <section className="stage" aria-label={label}>
      {use3D ? (
        <Fallback3D fallback={<>{flat}<p className="note">3D could not load, so this is the 2D view.</p></>}>
          <Suspense fallback={<div className="loading">Loading 3D view…</div>}>{three}</Suspense>
        </Fallback3D>
      ) : (
        flat
      )}
      <p className="hint">{use3D ? 'Drag to rotate, pinch or scroll to zoom. ' : ''}{hint}</p>
    </section>
  )
}
