import { useLocale } from "#app/lib/locale"
import DocsHomeView from "#app/views/docs/DocsHomeView"

export default function Page() {
  return <DocsHomeView locale={useLocale()} />
}
