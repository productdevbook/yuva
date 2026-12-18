import type { Load } from "hamur/app"
import { releases } from "#app/lib/changelog"
import { localeEntries } from "#app/lib/locale-entries"

export const entries = localeEntries
export const dynamicParams = false

export const load = (async () => ({ all: await releases() })) satisfies Load
