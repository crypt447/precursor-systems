import { lazy, Suspense, useState } from 'react'
import ConceptMode from './ConceptMode.tsx'
import RealMode from './RealMode.tsx'
import StartMode from './StartMode.tsx'
import { LINK, type Tab } from './url.ts'

const BenchMode = lazy(() => import('./BenchMode.tsx')) // loads its data only when opened
const PackMode = lazy(() => import('./PackMode.tsx'))

const MODES: Record<Tab, string> = { start: 'Start here', real: 'Real experiment', concept: 'Concept (illustrative)', bench: 'Test bench', pack: 'Scooter pack (model)' }
const BUILT = `${__BUILD_TIME__.slice(0, 16).replace('T', ' ')} UTC`

export type BenchPart = 'oven' | 'arc'

export default function App() {
  const [mode, setMode] = useState<Tab>(LINK.tab ?? 'start')
  const [benchPart, setBenchPart] = useState<BenchPart | null>(null) // set by a Start here card
  const open = (tab: Tab, part: BenchPart | null = null) => {
    setBenchPart(part)
    setMode(tab)
  }
  return (
    <>
      <header>
        <div>
          <h1>Precursor Systems</h1>
          <p className="tagline">Early warning for battery thermal runaway</p>
        </div>
        {mode === 'concept' && <span className="badge">Concept demo: planned design</span>}
      </header>
      <nav className="modes" role="tablist" aria-label="Mode">
        {(Object.keys(MODES) as Tab[]).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => open(m)}>
            {MODES[m]}
          </button>
        ))}
      </nav>
      {LINK.notUsed.length > 0 && <p className="linknote">Link values not used: {LINK.notUsed.join('; ')}</p>}
      {mode === 'start' ? (
        <StartMode open={open} />
      ) : mode === 'real' ? (
        <RealMode />
      ) : mode === 'concept' ? (
        <ConceptMode />
      ) : mode === 'pack' ? (
        <Suspense fallback={<p className="loading">Loading pack model…</p>}>
          <PackMode />
        </Suspense>
      ) : (
        <Suspense fallback={<p className="loading">Loading test bench…</p>}>
          <BenchMode key={benchPart ?? 'tab'} part={benchPart} />
        </Suspense>
      )}
      <footer className="build">Build: {BUILT}</footer>
    </>
  )
}
