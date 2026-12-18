import { useLocale } from "#app/lib/locale"
import TemplatesView from "#app/views/TemplatesView"

export default function Page() {
  return <TemplatesView locale={useLocale()} />
}
