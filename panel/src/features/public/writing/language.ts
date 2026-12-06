export function languageFor(
  asked: string | null,
  page: { locales: string[]; default_locale: string },
  texts: { locale: string }[]
) {
  const written = (l: string) => texts.some((x) => x.locale === l)
  if (asked && (page.locales.includes(asked) || written(asked))) return asked
  return written(page.default_locale) ? page.default_locale : (texts[0]?.locale ?? page.default_locale)
}
