const KEY = "yuva-last-sign-in"

export function lastMethod(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function noteMethod(method: "passkey" | "code") {
  try {
    localStorage.setItem(KEY, method)
  } catch {
    // Storage can be blocked; the hint is then not shown.
  }
}
