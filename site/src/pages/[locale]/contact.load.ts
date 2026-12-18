import type { Load } from "hamur/app"
import { releases } from "#app/lib/changelog"
import { localeEntries } from "#app/lib/locale-entries"

export const entries = localeEntries
export const dynamicParams = false

export const load = (async () => {
  const all = await releases()
  return { count: all.length, latest: all[0]?.version ?? "" }
}) satisfies Load
