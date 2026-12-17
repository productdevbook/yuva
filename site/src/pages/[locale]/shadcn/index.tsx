import { useLocale } from "#app/lib/locale"
import ShadcnHomeView from "#app/views/ShadcnHomeView"

export default function Page() {
  return <ShadcnHomeView locale={useLocale()} />
}
