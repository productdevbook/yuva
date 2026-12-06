import { lazy, type ComponentType } from "react"

export function page<M, K extends keyof M>(load: () => Promise<M>, name: K) {
  type Page = Extract<M[K], ComponentType<never>> & ComponentType
  return lazy(() => load().then((m) => ({ default: m[name] as Page })))
}
