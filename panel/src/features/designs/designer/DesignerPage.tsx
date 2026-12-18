import "@/features/designs/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Navigate, useRoute, useRouter } from "@hamur/adapter-react"

import { BackButton } from "@/components/BackButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { Skeleton } from "@/components/ui/skeleton"
import { bootState } from "@/features/designs/designer/boot"
import { DesignerScreen } from "@/features/designs/designer/DesignerScreen"
import { useDesign } from "@/features/designs/designQueries"
import type { EmailDesign } from "@/lib/api"
import { useSession } from "@/lib/session"

function Opened({ design }: { design: EmailDesign }) {
  const { workspaceId } = useSession()
  const [initial] = useState(design)
  const [boot] = useState(() => bootState(design, workspaceId))
  return <DesignerScreen initial={initial} boot={boot} />
}

export function DesignerPage() {
  const { t } = useLingui()
  const { designId } = useRoute("broadcasts-designs-designId").params
  const { canManage } = useSession()
  const { navigate } = useRouter()
  const design = useDesign(designId)
  if (!canManage) return <Navigate to="/broadcasts/designs" replace />
  if (design.data) return <Opened key={designId} design={design.data} />
  return (
    <Page
      title={t`Design`}
      back={
        <BackButton onClick={() => void navigate("/broadcasts/designs")}>
          <Trans>Designs</Trans>
        </BackButton>
      }
    >
      {design.error ? <ErrorAlert error={design.error} /> : <Skeleton className="h-96 w-full" />}
    </Page>
  )
}
