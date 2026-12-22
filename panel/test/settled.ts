type Page = { files: () => number; pending: () => number; pause: () => Promise<unknown>; now?: () => number }

export async function settled({ files, pending, pause, now = Date.now }: Page, quiet = 2_000, timeout = 60_000) {
  const start = now()
  let since = start
  let seen = files()
  while (now() - since < quiet) {
    if (now() - start > timeout) throw new Error(`still loading after ${timeout} ms`)
    await pause()
    if (files() === seen && pending() === 0) continue
    seen = files()
    since = now()
  }
}
