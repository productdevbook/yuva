const KEEP = 8

export type Opened = { id: string; at: number }

const storageKey = (ws: string) => `recent-conversations:${ws}`

export function recentConversations(ws: string): Opened[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(storageKey(ws)) ?? "[]")
    return Array.isArray(list)
      ? list.filter((x): x is Opened => typeof x?.id === "string" && typeof x?.at === "number")
      : []
  } catch {
    return []
  }
}

function store(ws: string, list: Opened[]) {
  try {
    localStorage.setItem(storageKey(ws), JSON.stringify(list))
  } catch {
    // Storage can be blocked; the list then stays as it was.
  }
}

export function rememberConversation(ws: string, id: string) {
  store(ws, [{ id, at: Date.now() }, ...recentConversations(ws).filter((x) => x.id !== id)].slice(0, KEEP))
}

export function forgetConversation(ws: string, id: string) {
  store(
    ws,
    recentConversations(ws).filter((x) => x.id !== id)
  )
}
