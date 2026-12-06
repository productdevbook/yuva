import { Trans, useLingui } from "@lingui/react/macro"

import { CreatePage } from "@/features/public/CreatePage"
import { useCreateStatusPage } from "@/features/status/queries"
import type { Inbox } from "@/lib/api"
import { toast } from "@/lib/toast"

export function CreateStatusPage({ inboxes, onClose }: { inboxes: Inbox[]; onClose: () => void }) {
  const { t } = useLingui()
  const create = useCreateStatusPage()
  return (
    <CreatePage
      title={<Trans>Create status page</Trans>}
      description={<Trans>It tells your customers whether the product works. Nothing is public yet.</Trans>}
      inboxes={inboxes}
      busy={create.isPending}
      error={create.error}
      onCreate={(page) =>
        create.mutate(page, {
          onSuccess: () => {
            toast(t`Status page created`)
            onClose()
          },
        })
      }
      onClose={onClose}
    />
  )
}
