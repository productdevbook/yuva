import { useLocale } from "#app/lib/locale"
import BrandView from "#app/views/BrandView"

export default function Page() {
  return <BrandView locale={useLocale()} />
}
