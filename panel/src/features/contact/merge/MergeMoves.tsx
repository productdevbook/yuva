import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { EyeIcon, FingerprintIcon, MailIcon, MessageSquareIcon, PencilIcon, Trash2Icon } from "lucide-react"

import { Spinner } from "@/components/ui/spinner"
import { usePersonName } from "@/features/contact/name"
import { useContactConversationCount, useContactNotes, useContactVisits } from "@/features/contact/queries"
import type { Contact } from "@/lib/api"
import { cn } from "@/lib/utils"

function Move({
  icon,
  title,
  detail,
  count,
  danger,
}: {
  icon: React.ReactNode
  title: React.ReactNode
  detail: React.ReactNode
  count?: React.ReactNode
  danger?: boolean
}) {
  return (
    <li className="flex items-center gap-3 border-t px-4 py-3 text-sm">
      <span
        aria-hidden
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4",
          danger && "bg-destructive/10 text-destructive"
        )}
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground">{detail}</span>
      </span>
      {count !== undefined && (
        <span className={cn("shrink-0 tabular-nums", danger && "text-destructive")}>{count}</span>
      )}
    </li>
  )
}

export function MergeMoves({ keep, gone }: { keep: Contact; gone: Contact }) {
  const { i18n } = useLingui()
  const name = usePersonName()
  const kept = name(keep)
  const left = name(gone)
  const conversations = useContactConversationCount(gone.id)
  const notes = useContactNotes(gone.id)
  const visits = useContactVisits(gone.id)
  const count = conversations.data?.count ?? 0
  const noteCount = notes.data?.pages.reduce((n, p) => n + p.items.length, 0) ?? 0
  const visitCount = visits.data?.pages.reduce((n, p) => n + p.items.length, 0) ?? 0
  const emails = gone.emails.filter((e) => !keep.emails.includes(e))
  const list = new Intl.ListFormat(i18n.locale, { type: "conjunction" })
  const shown = (n: number, more: boolean | undefined, pending: boolean) => (pending ? <Spinner /> : more ? `${n}+` : n)
  return (
    <section className="overflow-hidden rounded-lg border">
      <div className="flex flex-col gap-1 px-4 py-3">
        <h2 className="font-medium">
          <Trans>What moves where</Trans>
        </h2>
        <p className="text-sm text-muted-foreground">
          <Trans>
            Everything of {left} goes to {kept}. Nobody has to write again; open conversations carry on as they are.
          </Trans>
        </p>
      </div>
      <ul>
        <Move
          icon={<MessageSquareIcon />}
          title={<Trans>Conversations and messages</Trans>}
          detail={<Trans>With their notes, labels and files</Trans>}
          count={shown(count, conversations.data?.more, conversations.isPending)}
        />
        {emails.length > 0 && (
          <Move
            icon={<MailIcon />}
            title={<Plural value={emails.length} one="E-mail address" other="E-mail addresses" />}
            detail={<Trans>Mail to {list.format(emails)} now reaches this person</Trans>}
            count={emails.length}
          />
        )}
        {gone.external_ids.length > 0 && (
          <Move
            icon={<FingerprintIcon />}
            title={<Trans>Ids and signed-in devices</Trans>}
            detail={<Trans>Signing in with these ids finds {kept}</Trans>}
            count={gone.external_ids.length}
          />
        )}
        {noteCount > 0 && (
          <Move
            icon={<PencilIcon />}
            title={<Trans>Notes</Trans>}
            detail={<Trans>The team’s notes about this person</Trans>}
            count={shown(noteCount, notes.hasNextPage, false)}
          />
        )}
        {visitCount > 0 && (
          <Move
            icon={<EyeIcon />}
            title={<Trans>Visits and other history</Trans>}
            detail={<Trans>Analytics visits, app events and webhook deliveries</Trans>}
          />
        )}
        <Move
          danger
          icon={<Trash2Icon />}
          title={<Trans>Deleted: the entry {left}</Trans>}
          detail={
            <Trans>
              With its sessions and visitor ids. Connected apps get the contact.deleted webhook with merged_into_id.
            </Trans>
          }
          count={<Trans>1 entry</Trans>}
        />
      </ul>
    </section>
  )
}
