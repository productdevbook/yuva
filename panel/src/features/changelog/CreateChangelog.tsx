import { Trans, useLingui } from "@lingui/react/macro"

import { useCreateChangelog } from "@/features/changelog/queries"
import { CreatePage } from "@/features/public/CreatePage"
import type { Inbox } from "@/lib/api"
import { toast } from "@/lib/toast"

export function CreateChangelog({ inboxes, onClose }: { inboxes: Inbox[]; onClose: () => void }) {
  const { t } = useLingui()
  const create = useCreateChangelog()
  return (
    <CreatePage
      title={<Trans>Create changelog</Trans>}
      description={
        <Trans>A public page, a feed and the widget tell customers what is new. Nothing is public yet.</Trans>
      }
      inboxes={inboxes}
      busy={create.isPending}
      error={create.error}
      onCreate={(page) =>
        create.mutate(page, {
          onSuccess: () => {
            toast(t`Changelog created`)
            onClose()
          },
        })
      }
      onClose={onClose}
    />
  )
}
