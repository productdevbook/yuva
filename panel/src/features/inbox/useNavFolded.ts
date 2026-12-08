import { useState } from "react"

const KEY = "inbox-nav"

function remembered() {
  try {
    return localStorage.getItem(KEY) === "folded"
  } catch {
    return false
  }
}

export function useNavFolded() {
  const [folded, setFolded] = useState(remembered)
  const set = (fold: boolean) => {
    setFolded(fold)
    try {
      if (fold) localStorage.setItem(KEY, "folded")
      else localStorage.removeItem(KEY)
    } catch {
      // Storage can be blocked; the choice then lasts for this page only.
    }
  }
  return [folded, set] as const
}
