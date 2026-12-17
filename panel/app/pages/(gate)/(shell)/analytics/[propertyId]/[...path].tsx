import { Navigate, useRoute } from "@hamur/adapter-react"

export default function ToOverview() {
  return <Navigate to={`/analytics/${useRoute("analytics-propertyId").params.propertyId}`} replace />
}
