import { Navigate, useRoute } from "@hamur/adapter-react"

import { PropertyPage } from "@/features/analytics/PropertyPage"
import { useScopedProperties, viewLink, VIEWS, type ViewKey } from "@/features/analytics/views"
import { useQueryString } from "@/hooks/use-query"

function FirstPropertyView({ view }: { view: ViewKey }) {
  const search = useQueryString()
  const { items, ready, list } = useScopedProperties()
  if (!ready && !list.error) return null
  return <Navigate to={items[0] ? viewLink(items[0].id, view, search) : `/analytics${search}`} replace />
}

export function PropertyRoute() {
  const { propertyId } = useRoute("analytics-propertyId").params
  const view = VIEWS.find((v) => v === propertyId)
  return view ? <FirstPropertyView view={view} /> : <PropertyPage />
}
