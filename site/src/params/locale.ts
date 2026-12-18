import { defaultLocale, locales } from "#app/lib/routes"

export const match = (param: string) => param !== defaultLocale && locales.some((locale) => locale === param)
