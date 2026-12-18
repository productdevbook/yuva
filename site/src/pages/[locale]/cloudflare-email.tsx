import { useLocale } from "#app/lib/locale"
import CloudflareEmailView from "#app/views/CloudflareEmailView"

export default function Page() {
  return <CloudflareEmailView locale={useLocale()} />
}
