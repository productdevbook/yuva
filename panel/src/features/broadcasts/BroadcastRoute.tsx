import { useLingui } from "@lingui/react/macro"
import { Suspense } from "react"
import { useRoute } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { RowSkeletons } from "@/components/RowSkeletons"
import { useBroadcastTrail } from "@/features/broadcasts/BackToList"
import { useBroadcast } from "@/features/broadcasts/broadcastQueries"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"

const BroadcastPage = lazy(() =>
  import("@/features/broadcasts/BroadcastPage").then((m) => ({ default: m.BroadcastPage }))
)
const DraftPage = lazy(() => import("@/features/broadcasts/DraftPage").then((m) => ({ default: m.DraftPage })))
const TriggeredPage = lazy(() =>
  import("@/features/broadcasts/TriggeredPage").then((m) => ({ default: m.TriggeredPage }))
)

export function BroadcastRoute() {
  const { t } = useLingui()
  const { broadcastId } = useRoute("broadcasts-broadcastId").params
  const { canManage } = useSession()
  const { data: b, error, refetch } = useBroadcast(broadcastId)
  const trail = useBroadcastTrail(b)
  const waiting = (
    <Page title={t`Broadcast`} crumbs={{ trail, name: b?.name ?? t`Broadcast` }}>
      {error ? <ErrorAlert error={error} onRetry={() => void refetch()} /> : <RowSkeletons />}
    </Page>
  )
  if (!b) return waiting
  return (
    <Suspense fallback={waiting}>
      {b.kind === "triggered" ? (
        <TriggeredPage key={b.id} b={b} />
      ) : b.state === "draft" ? (
        <DraftPage key={b.id} b={b} readOnly={!canManage} />
      ) : (
        <BroadcastPage key={b.id} b={b} />
      )}
    </Suspense>
  )
}
