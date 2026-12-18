import { useRoute } from "@hamur/adapter-react"
import { notFound } from "hamur/app"
import { defaultLocale, locales, type Locale } from "./routes"

export function useLocale() {
  const locale = (useRoute().params.locale ?? defaultLocale) as Locale
  if (!locales.includes(locale)) notFound()
  return locale
}
