import { useRoute } from "@hamur/adapter-react"
import { notFound } from "hamur/app"
import { useLocale } from "#app/lib/locale"
import { templates } from "#app/lib/templates"
import TemplateView from "#app/views/TemplateView"

export default function Page() {
  const { slug } = useRoute().params
  return <TemplateView locale={useLocale()} entry={templates().find((entry) => entry.slug === slug) ?? notFound()} />
}
