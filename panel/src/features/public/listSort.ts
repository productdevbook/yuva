import { useAddress } from "@/hooks/use-address"

export function useListSort<K extends string>(keys: readonly K[], first: Partial<Record<K, "asc" | "desc">> = {}) {
  const { params, set } = useAddress()
  const raw = params.get("sort") ?? ""
  const key = keys.find((k) => k === raw.replace(/^-/, ""))
  const desc = raw.startsWith("-")
  const head = (k: K) => {
    const down = first[k] === "desc"
    return {
      active: key === k,
      desc: key === k && desc,
      onSort: () => set({ sort: key !== k ? (down ? `-${k}` : k) : desc !== down ? "" : down ? k : `-${k}` }),
    }
  }
  return { key, desc, head }
}
