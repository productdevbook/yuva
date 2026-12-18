import { useLocale } from "#app/lib/locale"
import BlogIndexView from "#app/views/BlogIndexView"

export default function Page() {
  return <BlogIndexView locale={useLocale()} />
}
