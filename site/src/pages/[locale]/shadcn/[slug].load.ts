import { otherLocales } from "#app/lib/locale-entries"
import { items } from "#app/lib/shadcn"

export const entries = () => otherLocales.flatMap((locale) => items().map((item) => ({ locale, slug: item.name })))
export const dynamicParams = false
