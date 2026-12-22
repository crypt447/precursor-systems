// Blind spot map, off the main thread: the fault in each of the 48 cells, for each G in MAP_G.
import { MAP_G, faultInEachCell, type Cell, type PackParams } from './pack.ts'

onmessage = (e: MessageEvent<{ key: string; p: PackParams; sensors: Cell[]; powerW: number }>) => {
  const { key, p, sensors, powerW } = e.data
  const maps = MAP_G.map((g) =>
    faultInEachCell({ ...p, gWPerK: g }, sensors, powerW).map(({ alarm, stop, hottest }) => ({ alarm, stop, hottest })),
  )
  postMessage({ key, maps })
}
