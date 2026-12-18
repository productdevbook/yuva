import { useLocale } from "#app/lib/locale"
import StatusView from "#app/views/StatusView"

export default function Page() {
  return <StatusView locale={useLocale()} />
}
