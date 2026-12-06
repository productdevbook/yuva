import type { HelpCollection } from "@/lib/api"

export type Moves = { id: string; position: number; parent_id?: string | null }[]

export function siblings(all: HelpCollection[], parent: string | undefined) {
  return all.filter((c) => c.parent_id === parent).sort((a, b) => a.position - b.position || a.number - b.number)
}

function renumber(list: HelpCollection[], parent?: string | null): Moves {
  return list.flatMap((c, i) =>
    c.position !== i || (parent !== undefined && (c.parent_id ?? null) !== parent)
      ? [{ id: c.id, position: i, ...(parent !== undefined ? { parent_id: parent } : {}) }]
      : []
  )
}

export function stepMoves(all: HelpCollection[], c: HelpCollection, dir: -1 | 1): Moves {
  const next = siblings(all, c.parent_id)
  const from = next.findIndex((x) => x.id === c.id)
  const to = from + dir
  if (to < 0 || to >= next.length) return []
  next.splice(to, 0, next.splice(from, 1)[0])
  return renumber(next)
}

export function dropMoves(all: HelpCollection[], activeId: string, overId: string): Moves {
  const a = all.find((c) => c.id === activeId)
  const o = all.find((c) => c.id === overId)
  if (!a || !o || a === o) return []
  if ((a.parent_id ?? null) === (o.parent_id ?? null)) {
    const next = siblings(all, a.parent_id)
    const to = next.findIndex((x) => x.id === o.id)
    const from = next.findIndex((x) => x.id === a.id)
    next.splice(to, 0, next.splice(from, 1)[0])
    return renumber(next)
  }
  if (siblings(all, a.id).length > 0) return []
  const parent = o.parent_id ?? o.id
  const next = siblings(all, parent).filter((x) => x.id !== a.id)
  next.splice(o.parent_id ? next.findIndex((x) => x.id === o.id) : next.length, 0, a)
  return [...renumber(next, parent), ...renumber(siblings(all, a.parent_id).filter((x) => x.id !== a.id))]
}
