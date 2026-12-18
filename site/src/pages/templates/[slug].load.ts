import { defaultLocale } from "#app/lib/routes"
import { available, templates } from "#app/lib/templates"

export const entries = () =>
  templates()
    .filter((template) => available(template, defaultLocale))
    .map((template) => ({ slug: template.slug }))
export const dynamicParams = false
