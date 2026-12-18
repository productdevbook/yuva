import { useData } from "@hamur/adapter-react"
import { useLocale } from "#app/lib/locale"
import ContactView from "#app/views/ContactView"

export default function Page() {
  return <ContactView locale={useLocale()} releases={useData<{ count: number; latest: string }>()} />
}
