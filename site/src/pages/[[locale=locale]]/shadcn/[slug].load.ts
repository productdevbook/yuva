import { localeEntries } from "#app/lib/locale-entries"
import { items } from "#app/lib/shadcn"

export const entries = () => localeEntries().flatMap((entry) => items().map((item) => ({ ...entry, slug: item.name })))
export const dynamicParams = false
