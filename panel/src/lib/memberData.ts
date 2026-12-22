type Store = { flush?: () => boolean; clear: () => void }

const stores = new Set<Store>()
const busy = new Set<Promise<unknown>>()

export function memberStore(store: Store) {
  stores.add(store)
}

export function track<T>(work: Promise<T>) {
  const done: Promise<unknown> = work.then(
    () => busy.delete(done),
    () => busy.delete(done)
  )
  busy.add(done)
  return work
}

export async function settleMemberData(limit = 5_000) {
  const end = Date.now() + limit
  while (Date.now() < end) {
    const started = [...stores].map((s) => s.flush?.()).some(Boolean)
    if (!started && busy.size === 0) return
    await Promise.race([Promise.all(busy), new Promise((done) => setTimeout(done, end - Date.now()))])
  }
}

export function clearMemberData() {
  stores.forEach((s) => s.clear())
}
