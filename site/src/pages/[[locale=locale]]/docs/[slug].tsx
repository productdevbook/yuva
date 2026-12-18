import { useRoute } from "@hamur/adapter-react"
import { notFound } from "hamur/app"
import { docs } from "#app/lib/docs"
import { useLocale } from "#app/lib/locale"
import DocPageView from "#app/views/docs/DocPageView"

export default function Page() {
  const locale = useLocale()
  const entry = docs(locale).get(useRoute().params.slug as string) ?? notFound()
  return <DocPageView entry={entry} locale={locale} />
}
