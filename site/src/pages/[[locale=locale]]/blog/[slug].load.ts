import { localeOf, slugOf } from "#app/lib/blog"
import { postFiles } from "#app/lib/content"
import { localeEntry } from "#app/lib/locale-entries"

export const entries = () => postFiles().map(({ id }) => ({ ...localeEntry(localeOf(id)), slug: slugOf(id) }))
export const dynamicParams = false
