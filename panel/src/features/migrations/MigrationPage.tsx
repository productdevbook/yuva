import { Trans } from "@lingui/react/macro"
import { Navigate, useRoute } from "@hamur/adapter-react"

import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Frame } from "@/features/migrations/Frame"
import { useMigration, usePresets } from "@/features/migrations/queries"
import { SourceStep } from "@/features/migrations/SourceStep"
import { currentStep, isFile, reachable, STEPS, type StepKey } from "@/features/migrations/steps"
import { isHelpdesk } from "@/features/migrations/text"
import { useQueryParams } from "@/hooks/use-query"
import { address } from "@/lib/address"
import type { Migration, MigrationPreset } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"

const UploadStep = lazy(() => import("@/features/migrations/UploadStep"))
const TokenStep = lazy(() => import("@/features/migrations/TokenStep"))
const SignInStep = lazy(() => import("@/features/migrations/SignInStep"))
const ImapStep = lazy(() => import("@/features/migrations/ImapStep"))
const ChooseStep = lazy(() => import("@/features/migrations/ChooseStep"))
const MapStep = lazy(() => import("@/features/migrations/MapStep"))
const ReviewStep = lazy(() => import("@/features/migrations/ReviewStep"))
const CopyStep = lazy(() => import("@/features/migrations/CopyStep"))
const SwitchStep = lazy(() => import("@/features/migrations/SwitchStep"))
const DoneStep = lazy(() => import("@/features/migrations/DoneStep"))

function connectStep(m: Migration, preset: MigrationPreset) {
  if (isFile(m)) return UploadStep
  if (preset.auth.includes("token")) return TokenStep
  return isHelpdesk(m.source) || m.preset === "microsoft" ? SignInStep : ImapStep
}

export function NewMigrationPage() {
  const { canManage } = useSession()
  const params = useQueryParams()
  if (!canManage) return <Navigate to="/" replace />
  return <SourceStep inboxId={params.get("inbox") ?? undefined} />
}

export default function MigrationPage() {
  const { canManage } = useSession()
  const { migrationId, step } = useRoute("migrations-migrationId-step").params
  const params = useQueryParams()
  const query = useMigration(migrationId)
  const presets = usePresets()
  if (!canManage) return <Navigate to="/" replace />
  const m = query.data
  const error = query.error ?? presets.error
  if (!m || !presets.data)
    return (
      <Frame step="done" title={<Trans>Import</Trans>}>
        {error ? <ListError error={error} onRetry={() => void query.refetch()} /> : <RowSkeletons count={3} />}
      </Frame>
    )
  const wanted = STEPS.find((s) => s === step)
  const shown: StepKey = wanted && reachable(wanted, m) ? wanted : currentStep(m)
  if (shown !== step) return <Navigate to={address(`/migrations/${m.id}/${shown}`, params)} replace />
  const preset = presets.data.find((p) => p.id === m.preset)!
  if (shown === "source") return <SourceStep migration={m} />
  const Step = {
    connect: connectStep(m, preset),
    choose: ChooseStep,
    map: MapStep,
    review: ReviewStep,
    copy: CopyStep,
    switch: SwitchStep,
    done: DoneStep,
  }[shown]
  return <Step key={m.id} m={m} preset={preset} />
}
