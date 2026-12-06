import { useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"
import { lazy, Suspense, useState } from "react"

import { MenuButton } from "@/components/common/MenuButton"
import type { InboxAddress, InboxView } from "@/features/inbox/address"
import { useCounts, useDrafts, useMentions } from "@/features/inbox/queries"
import { useViewsMenu } from "@/features/inbox/views/ViewsMenu"

const FeedbackFormDialog = lazy(() => import("@/features/feedback/FeedbackFormDialog"))
const load = () => import("@/features/inbox/InboxMenuItems")
const InboxMenuItems = lazy(load)

export function useViewNames(): Record<InboxView, string> {
  const { t } = useLingui()
  return {
    todo: t`To do`,
    waiting: t`Waiting`,
    snoozed: t({ message: "Snoozed", context: "mail folder" }),
    done: t`Done`,
    all: t`All`,
    mentions: t`Mentions`,
    suggested: t`Suggested replies`,
    starred: t({ message: "Starred", context: "mail folder" }),
    sent: t({ message: "Sent", context: "mail folder" }),
    drafts: t`Drafts`,
    scheduled: t({ message: "Scheduled", context: "mail folder" }),
    spam: t`Spam`,
    trash: t`Trash`,
  }
}

export function InboxMenu({ address }: { address: InboxAddress }) {
  const { t } = useLingui()
  const counts = useCounts(undefined, null, address.product).data
  const mentions = Number(useMentions().data?.pages[0]?.unseen ?? 0)
  const suggested = Number(useDrafts({}).data?.pages[0]?.total ?? 0)
  const views = useViewsMenu(address)
  const [form, setForm] = useState(false)
  return (
    <>
      <MenuButton
        load={load}
        menu={
          <InboxMenuItems
            address={address}
            views={views}
            count={{ mentions, suggested, spam: counts?.spam, trash: counts?.trash }}
            onForm={() => setForm(true)}
          />
        }
        variant="plain"
        size="icon-bar"
        className="text-faint"
        aria-label={t`Menu`}
        title={t`Menu`}
        data-testid="inbox-menu"
      >
        <EllipsisIcon aria-hidden />
      </MenuButton>
      {views.dialogs}
      {form && (
        <Suspense fallback={null}>
          <FeedbackFormDialog onClose={() => setForm(false)} />
        </Suspense>
      )}
    </>
  )
}
