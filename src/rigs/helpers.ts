import type { Tower } from './types'

/**
 * Adjacency for towers laid out on a (possibly irregular) grid: each tower pairs with the
 * next tower along its row and the next tower along its column.
 */
export function gridAdjacency(towers: Tower[], tolFt = 1): [string, string][] {
  const pairs: [string, string][] = []
  const link = (along: 'x' | 'y', across: 'x' | 'y') => {
    const lines = new Map<number, Tower[]>()
    for (const t of towers) {
      const key = [...lines.keys()].find((k) => Math.abs(k - t[across]) <= tolFt) ?? t[across]
      lines.set(key, [...(lines.get(key) ?? []), t])
    }
    for (const line of lines.values()) {
      line.sort((p, q) => p[along] - q[along])
      for (let i = 0; i + 1 < line.length; i++) pairs.push([line[i].id, line[i + 1].id])
    }
  }
  link('x', 'y')
  link('y', 'x')
  return pairs
}
