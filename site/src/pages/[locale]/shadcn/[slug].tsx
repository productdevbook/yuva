import { useRoute } from "@hamur/adapter-react"
import { notFound } from "hamur/app"
import { useLocale } from "#app/lib/locale"
import { items } from "#app/lib/shadcn"
import ShadcnItemView from "#app/views/ShadcnItemView"

export default function Page() {
  const { slug } = useRoute().params
  return <ShadcnItemView locale={useLocale()} item={items().find((item) => item.name === slug) ?? notFound()} />
}
