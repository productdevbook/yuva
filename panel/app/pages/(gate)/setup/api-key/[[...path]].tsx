import { Navigate } from "@hamur/adapter-react"

export default function Page() {
  return <Navigate to="/settings/api-keys?new=1" replace />
}
