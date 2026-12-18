import { useLocale } from "#app/lib/locale"
import HomeView from "#app/views/HomeView"

export default function Page() {
  return <HomeView locale={useLocale()} />
}
