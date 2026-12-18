import { localeEntry } from "#app/lib/locale-entries"
import { defaultLocale, locales } from "#app/lib/routes"
import { available, templates } from "#app/lib/templates"

export const entries = () =>
  locales.flatMap((locale) =>
    templates()
      .filter((template) => locale !== defaultLocale || available(template, locale))
      .map((template) => ({ ...localeEntry(locale), slug: template.slug }))
  )
export const dynamicParams = false
