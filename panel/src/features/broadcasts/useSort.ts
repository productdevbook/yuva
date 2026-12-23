import { useAddress } from "@/hooks/use-address"

export type Sorters<R> = Record<string, { by: (row: R) => string | number; desc?: boolean }>

export function useSort<R>(rows: R[], sorters: Sorters<R>, param = "sort") {
  const { params, set } = useAddress()
  const raw = params.get(param) ?? ""
  const desc = raw.startsWith("-")
  const key = desc ? raw.slice(1) : raw
  const by = sorters[key]?.by
  const sorted = by
    ? [...rows].sort((a, b) => {
        const x = by(a)
        const y = by(b)
        const c = typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : x < y ? -1 : x > y ? 1 : 0
        return desc ? -c : c
      })
    : rows
  const column = (k: string) =>
    sorters[k]
      ? {
          active: key === k,
          desc: key === k ? desc : undefined,
          onSort: () => set({ [param]: key === k ? (desc ? k : `-${k}`) : sorters[k].desc ? `-${k}` : k }),
        }
      : undefined
  return { rows: sorted, column, key: raw }
}
