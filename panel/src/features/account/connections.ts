const REMEMBERED = "yuva-reader-connections"

export function remembered(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(REMEMBERED) ?? "[]")
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

export function remember(id: string) {
  try {
    localStorage.setItem(REMEMBERED, JSON.stringify([id, ...remembered().filter((x) => x !== id)].slice(0, 50)))
  } catch {
    // Storage can be blocked; the person is then asked again next time.
  }
}

export function forget(id: string) {
  try {
    localStorage.setItem(REMEMBERED, JSON.stringify(remembered().filter((x) => x !== id)))
  } catch {
    // Nothing to forget without storage.
  }
}

export function connectionOrigin(raw: string | null) {
  if (!raw) return ""
  try {
    const u = new URL(raw)
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : ""
  } catch {
    return ""
  }
}
