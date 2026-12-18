import { useRoute } from "@hamur/adapter-react"
import { notFound } from "hamur/app"
import { localeOf, slugOf } from "#app/lib/blog"
import { postFiles } from "#app/lib/content"
import { useLocale } from "#app/lib/locale"
import BlogPostView from "#app/views/BlogPostView"

export default function Page() {
  const locale = useLocale()
  const { slug } = useRoute().params
  const entry = postFiles().find((p) => localeOf(p.id) === locale && slugOf(p.id) === slug) ?? notFound()
  return <BlogPostView entry={entry} locale={locale} />
}
