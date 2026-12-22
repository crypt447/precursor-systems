import type { BenchPart } from './App.tsx'
import type { Tab } from './url.ts'

type Card = { title: string; kind: 'Measured data' | 'Concept' | 'Model estimate'; note?: string; text: string; tab: Tab; part?: BenchPart; button: string }

const CARDS: Card[] = [
  {
    title: 'The problem',
    kind: 'Measured data',
    text: 'A lithium-ion cell can overheat until it heats itself faster and faster: thermal runaway. The Real experiment tab replays one recorded lab test of this on one 46Ah cell.',
    tab: 'real',
    button: 'Open Real experiment',
  },
  {
    title: 'Real data',
    kind: 'Measured data',
    text: 'Replay 23 calorimeter (ARC) tests on small LFP cells at different states of charge, and see where each run’s self-heating part begins. Replay only: no alarm or verdict.',
    tab: 'bench',
    part: 'arc',
    button: 'Open Watch self-heating',
  },
  {
    title: 'Test an alarm',
    kind: 'Measured data',
    note: 'with our alarm rules',
    text: 'Set a temperature limit, a rise limit and a sensor delay, and see when an alarm would have gone off in 12 recorded oven tests, compared with when runaway started.',
    tab: 'bench',
    part: 'oven',
    button: 'Open Test my alarm',
  },
  {
    title: 'Our planned design',
    kind: 'Concept',
    note: 'not measured',
    text: 'An illustrative animation of the guard we plan to build: sensors, a controller, an alarm and a latched charger cutoff. Nothing in it is a test result.',
    tab: 'concept',
    button: 'Open Concept',
  },
  {
    title: 'Model',
    kind: 'Model estimate',
    note: 'assumed values, not measured',
    text: 'A what-if model of a 48-cell scooter pack: where to put temperature sensors, which alarm limits to use, and whether normal use causes false alarms. Not validated: it does not show that a real pack is safe.',
    tab: 'pack',
    button: 'Open Scooter pack (model)',
  },
]

export default function StartMode({ open }: { open: (tab: Tab, part?: BenchPart | null) => void }) {
  return (
    <section className="cards">
      {CARDS.map((c) => (
        <article key={c.title} className={`card ${c.kind === 'Measured data' ? 'measured' : 'concept'}`}>
          <span className="kind">{c.kind}{c.note ? `, ${c.note}` : ''}</span>
          <h2>{c.title}</h2>
          <p>{c.text}</p>
          <button onClick={() => open(c.tab, c.part ?? null)}>{c.button}</button>
        </article>
      ))}
    </section>
  )
}
