import { useError } from "@hamur/adapter-react"
import { I18nProvider } from "@lingui/react"

import { RouteError } from "@/app/RouteError"
import { i18n } from "@/i18n"

export default function ErrorPage() {
  return (
    <I18nProvider i18n={i18n}>
      <RouteError error={useError()} />
    </I18nProvider>
  )
}
