import { defaultLocale, locales } from "#app/lib/routes"

export const otherLocales = locales.filter((l) => l !== defaultLocale)
export const localeEntries = () => otherLocales.map((locale) => ({ locale }))
