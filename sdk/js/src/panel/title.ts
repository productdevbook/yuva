const counts = new Map<object, number>()
let page = ""
let own: string | null = null

function sync(): void {
  const count = document.visibilityState === "hidden" ? Math.max(0, ...counts.values()) : 0
  const kept = own !== null && document.title === own
  if (count === 0) {
    if (kept) document.title = page
    own = null
    return
  }
  if (!kept) page = document.title
  document.title = `(${count}) ${page}`
  own = document.title
}

export function setTitleCount(owner: object, count: number): void {
  if (counts.size === 0) document.addEventListener("visibilitychange", sync)
  counts.set(owner, count)
  sync()
}

export function dropTitleCount(owner: object): void {
  if (!counts.delete(owner)) return
  sync()
  if (counts.size === 0) document.removeEventListener("visibilitychange", sync)
}
