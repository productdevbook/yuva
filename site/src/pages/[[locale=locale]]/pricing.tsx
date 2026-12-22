import { useLocale } from "#app/lib/locale"
import PricingView from "#app/views/PricingView"

export default function Page() {
  return <PricingView locale={useLocale()} />
}
