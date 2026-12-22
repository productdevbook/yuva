import { useConversations } from "@/features/inbox/queries"

export function searchedNumber(q: string) {
  return /^#(\d+)$/.exec(q.trim())?.[1]
}

export function awaitsNumber(text: string, q: string) {
  return !!searchedNumber(text) && text.trim() !== q
}

export function useNumberLookup(q: string, enabled = true) {
  const number = searchedNumber(q)
  const lookup = useConversations({ q: q.trim() }, enabled && !!number)
  return { number, lookup, id: lookup.data?.pages[0]?.items[0]?.id }
}
