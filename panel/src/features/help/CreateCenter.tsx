import { Trans, useLingui } from "@lingui/react/macro"

import { useCreateHelpCenter } from "@/features/help/centerQueries"
import { CreatePage } from "@/features/public/CreatePage"
import type { Inbox } from "@/lib/api"
import { toast } from "@/lib/toast"

export function CreateCenter({ inboxes, onClose }: { inboxes: Inbox[]; onClose: () => void }) {
  const { t } = useLingui()
  const create = useCreateHelpCenter()
  return (
    <CreatePage
      title={<Trans>Create help center</Trans>}
      description={<Trans>Articles your customers read before they write to you. Nothing is public yet.</Trans>}
      inboxes={inboxes}
      busy={create.isPending}
      error={create.error}
      onCreate={(page) =>
        create.mutate(page, {
          onSuccess: () => {
            toast(t`Help center created`)
            onClose()
          },
        })
      }
      onClose={onClose}
    />
  )
}
