import { lazy as reactLazy } from "react"

const RELOADED_AT = "chunk-reload"
const SETTLE = 10_000

export class LoadError extends Error {
  constructor(cause: unknown) {
    super("a part of the panel could not be loaded", { cause })
    this.name = "LoadError"
  }
}

function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_AT))
    if (last && Date.now() - last < SETTLE) return false
    sessionStorage.setItem(RELOADED_AT, String(Date.now()))
  } catch {
    return false
  }
  location.reload()
  return true
}

export const lazy: typeof reactLazy = (load) =>
  reactLazy(() =>
    load().catch((err: unknown) => {
      if (reloadOnce()) return new Promise<never>(() => {})
      throw new LoadError(err)
    })
  )
