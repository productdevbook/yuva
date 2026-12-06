import { useLocation, useNavigate } from "react-router"

const SCOPE = ["product"]

export function useGo() {
  const { search } = useLocation()
  const navigate = useNavigate()
  const at = (path: string, extra: Record<string, string> = {}) => {
    const now = new URLSearchParams(search)
    const next = new URLSearchParams()
    for (const key of SCOPE) {
      const value = now.get(key)
      if (value) next.set(key, value)
    }
    for (const [key, value] of Object.entries(extra)) if (value) next.set(key, value)
    const query = next.toString()
    return query ? `${path}?${query}` : path
  }
  return { at, go: (path: string, extra?: Record<string, string>) => void navigate(at(path, extra)) }
}
