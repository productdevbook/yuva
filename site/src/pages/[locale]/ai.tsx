import { useLocale } from "#app/lib/locale"
import AiView from "#app/views/AiView"

export default function Page() {
  return <AiView locale={useLocale()} />
}
