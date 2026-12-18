import { useLocale } from "#app/lib/locale"
import ApiReferenceView from "#app/views/docs/ApiReferenceView"

export default function Page() {
  return <ApiReferenceView locale={useLocale()} />
}
