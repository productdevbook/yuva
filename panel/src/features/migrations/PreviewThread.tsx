import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { PersonAvatar } from "@/components/PersonAvatar"
import { Badge } from "@/components/ui/badge"
import type { MigrationPreviewThread } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatShort } from "@/lib/format"
import { cn } from "@/lib/utils"
import { memberName, useMemberMap } from "@/lib/workspace"

const SHOWN = 3

export function PreviewThread({ thread }: { thread: MigrationPreviewThread }) {
  const { i18n } = useLingui()
  const enums = useEnumText()
  const members = useMemberMap()
  const messages = thread.messages.slice(-SHOWN)
  const hidden = thread.messages_total - messages.length
  const member = thread.assignee_member_id ? members.get(thread.assignee_member_id) : undefined
  const assignee = member ? memberName(member) : thread.assignee ? thread.assignee.name || thread.assignee.address : ""
  return (
    <article className="flex flex-col gap-3 rounded-lg border p-3 text-sm">
      <header className="flex flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-medium">{thread.contact.name || thread.contact.address}</span>
          <Badge variant="outline">{enums.status[thread.status]}</Badge>
        </span>
        <span className="truncate">{thread.subject}</span>
        {assignee && (
          <span className="truncate text-muted-foreground">
            {member ? <Trans>Assigned to {assignee}</Trans> : <Trans>Assigned to {assignee}, kept by name</Trans>}
          </span>
        )}
        {thread.labels.length > 0 && (
          <span className="truncate text-muted-foreground">{thread.labels.join(" · ")}</span>
        )}
      </header>
      {hidden > 0 && (
        <p className="text-muted-foreground">
          <Plural value={hidden} one="# earlier message" other="# earlier messages" />
        </p>
      )}
      <ol className="flex flex-col gap-3">
        {messages.map((msg, i) => {
          const by = msg.member_id ? members.get(msg.member_id) : undefined
          const author = by ? memberName(by) : msg.from.name || msg.from.address
          return (
            <li key={i} className="flex gap-2">
              <PersonAvatar name={author} size="sm" />
              <div className={cn("flex min-w-0 flex-1 flex-col gap-0.5", msg.note && "rounded-md bg-muted p-2")}>
                <span className="flex gap-2">
                  <span className="truncate font-medium">{author}</span>
                  <span className="shrink-0 text-muted-foreground">{formatShort(msg.at, i18n.locale)}</span>
                </span>
                <p className="line-clamp-4 break-words whitespace-pre-line" dir="auto">
                  {msg.text}
                </p>
                {msg.note && (
                  <span className="text-muted-foreground">
                    <Trans>Note, only the team sees it</Trans>
                  </span>
                )}
                {msg.attachments > 0 && (
                  <span className="text-muted-foreground">
                    <Plural value={msg.attachments} one="# attachment" other="# attachments" />
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </article>
  )
}
