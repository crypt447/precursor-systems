import { useEffect, useState } from 'react'

// Playback clock: t advances by (real seconds × rate) while playing, up to end.
export function usePlayback(end: number, rate: number, startT = 0) {
  const [t, setT] = useState(startT)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let id = requestAnimationFrame(function tick(now) {
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.5)) // same clamp as the other tabs
      last = now
      setT((prev) => Math.min(prev + dt * rate, end))
      id = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(id)
  }, [playing, rate, end])
  useEffect(() => {
    if (t >= end) setPlaying(false)
  }, [t, end])
  const toggle = () => {
    if (t >= end) setT(0)
    setPlaying(!playing)
  }
  const seek = (v: number) => {
    setT(v)
    setPlaying(false)
  }
  const reset = () => seek(0)
  return { t, playing, toggle, seek, reset }
}

export type Speed = { label: string; rate: number }
export function Player({ p, end, step, speeds, speed, setSpeed, label }: {
  p: ReturnType<typeof usePlayback>; end: number; step: number; speeds: Speed[]; speed: number; setSpeed: (i: number) => void; label: string
}) {
  return (
    <>
      <div className="scrub">
        <input type="range" min={0} max={end} step={step} value={p.t} onChange={(e) => p.seek(Number(e.target.value))} aria-label={label} />
      </div>
      <div className="controls">
        <button className="primary" onClick={p.toggle}>{p.playing ? 'Pause' : p.t >= end ? 'Replay' : 'Play'}</button>
        <div className="group" role="group" aria-label="Playback speed">
          {speeds.map((s, i) => (
            <button key={s.label} className="seg" aria-pressed={speed === i} onClick={() => setSpeed(i)}>{s.label}</button>
          ))}
        </div>
      </div>
    </>
  )
}
