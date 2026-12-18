import { defaultLocale, locales, type Locale } from "#app/lib/routes"

export const localeEntry = (locale: Locale) => ({ locale: locale === defaultLocale ? undefined : locale })
export const localeEntries = () => locales.map(localeEntry)
