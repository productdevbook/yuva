import { Navigate, useRoute } from "@hamur/adapter-react"

import { useSettingsAreas } from "@/features/settings/pages"
import { SettingsIndex } from "@/features/settings/SettingsPage"
import { useIsMobile } from "@/hooks/use-mobile"

export function AreaStart() {
  const { area: key } = useRoute().params as { area?: string }
  const narrow = useIsMobile()
  const area = useSettingsAreas().find((a) => a.key === key)
  if (narrow) return <SettingsIndex />
  return <Navigate to={area?.parts[0]?.to ?? "/settings/products"} replace />
}
