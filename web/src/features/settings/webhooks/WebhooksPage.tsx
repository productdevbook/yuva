import { useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Navigate } from "react-router"

import type { PrimaryAction } from "@/components/shell/PageHeader"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { WebhookForm, WebhookSecret, type CreatedEndpoint } from "@/features/settings/webhooks/WebhookForm"
import { WebhookTable } from "@/features/settings/webhooks/WebhookList"
import { useSession } from "@/lib/session"

export function WebhooksPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const [adding, setAdding] = useState(false)
  const [created, setCreated] = useState<CreatedEndpoint | null>(null)
  if (!canManage) return <Navigate to="/settings/profile" replace />
  const add: PrimaryAction | undefined = adding
    ? undefined
    : {
        label: t`New webhook endpoint`,
        onClick: () => {
          setCreated(null)
          setAdding(true)
        },
        testId: "webhook-add",
      }
  return (
    <SettingsPage part="webhooks" width="list" primary={add}>
      {adding && (
        <WebhookForm
          onClose={() => setAdding(false)}
          onCreated={(e) => {
            setAdding(false)
            setCreated(e)
          }}
        />
      )}
      {created && <WebhookSecret created={created} onDone={() => setCreated(null)} />}
      <WebhookTable add={add} />
    </SettingsPage>
  )
}
