import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, InboxIcon, SearchXIcon } from "lucide-react"

import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import type { InboxAddress, InboxView } from "@/features/inbox/address"
import { TodoDone } from "@/features/inbox/TodoDone"

export function EmptyList({ address }: { address: InboxAddress }) {
  const { t } = useLingui()
  const { view, saved, q, narrowed, href, cleared } = address
  const texts: Partial<Record<InboxView, string>> = {
    snoozed: t`Nothing is snoozed.`,
    done: t`Nothing is closed yet.`,
    automatic: t`No automatic mail is open.`,
    spam: t`No spam here.`,
    trash: t`The Trash is empty.`,
  }
  if (q || narrowed)
    return (
      <EmptyPage
        icon={<SearchXIcon />}
        title={q ? t`Nothing matches your search here.` : t`Nothing matches these filters.`}
        action={
          <>
            {q && (view !== "all" || saved) && (
              <LinkButton variant="outline" to={href({ view: "all" })}>
                <Trans>Search all conversations</Trans>
              </LinkButton>
            )}
            <LinkButton variant={q ? "ghost" : "outline"} to={href(cleared)}>
              <Trans>Clear search and filters</Trans>
            </LinkButton>
          </>
        }
      />
    )
  if (view === "todo" && !saved && !address.assignee) return <TodoDone address={address} />
  if (view === "todo")
    return <EmptyPage icon={<CheckIcon />} title={t`All done`} text={t`Nobody is waiting for your reply.`} />
  return <EmptyPage icon={<InboxIcon />} title={texts[view] ?? t`No conversations yet.`} />
}
