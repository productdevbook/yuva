import { Navigate, useRoute } from "@hamur/adapter-react"

export default function ToInstall() {
  return (
    <Navigate
      to={`/analytics/${useRoute("analytics-new-propertyId").params.propertyId}/settings?tab=install`}
      replace
    />
  )
}
