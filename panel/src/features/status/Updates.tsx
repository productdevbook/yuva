import { Trans, useLingui } from "@lingui/react/macro"
import { PencilIcon } from "lucide-react"
import { useState } from "react"

import { IconButton } from "@/components/IconButton"
import { Textarea } from "@/components/ui/textarea"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { useIncidentMutations } from "@/features/status/queries"
import { useStatusText } from "@/features/status/text"
import type { StatusIncident, StatusIncidentUpdate } from "@/lib/api"
import { formatDateTime, formatShort } from "@/lib/format"
import { memberName, useMemberMap } from "@/lib/workspace"

function EditUpdate({
  incident,
  update,
  onClose,
}: {
  incident: StatusIncident
  update: StatusIncidentUpdate
  onClose: () => void
}) {
  const { editUpdate } = useIncidentMutations(incident.page_id)
  const [typed, setBody] = useState(update.body)
  const body = typed.trim()
  return (
    <LinkForm
      title={<Trans>Edit this update</Trans>}
      submit={<Trans>Save</Trans>}
      busy={editUpdate.isPending}
      ready={!!body && body !== update.body}
      error={editUpdate.error}
      onSubmit={() => editUpdate.mutate({ id: incident.id, updateId: update.id, body }, { onSuccess: onClose })}
      onClose={onClose}
    >
      <LinkField id="update-body" label={<Trans>Update text</Trans>}>
        <Textarea
          id="update-body"
          maxLength={5000}
          className="max-h-80"
          value={typed}
          onChange={(e) => setBody(e.target.value)}
        />
      </LinkField>
    </LinkForm>
  )
}

const URL_RE = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g

export function Updates({ incident }: { incident: StatusIncident }) {
  const { t, i18n } = useLingui()
  const text = useStatusText()
  const members = useMemberMap()
  const [editing, setEditing] = useState<StatusIncidentUpdate>()
  return (
    <section aria-label={t`Updates`}>
      <ol className="flex flex-col gap-6">
        {incident.updates
          .toSorted((a, b) => b.created_at.localeCompare(a.created_at))
          .map((u) => {
            const member = u.author_member_id ? members.get(u.author_member_id) : undefined
            const author = member ? memberName(member) : u.author_api_key_id ? t`API key` : t`Automatic`
            return (
              <li key={u.id} className="flex flex-col gap-1">
                <p className="flex min-h-7 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{text.incident[u.state]}</span>
                  <time dateTime={u.created_at} title={formatDateTime(u.created_at, i18n.locale)}>
                    {formatShort(u.created_at, i18n.locale)}
                  </time>
                  <span>{author}</span>
                  {u.edited_at && (
                    <span title={formatDateTime(u.edited_at, i18n.locale)}>
                      <Trans>edited</Trans>
                    </span>
                  )}
                  {u.body && (
                    <IconButton size="icon-xs" label={t`Edit this update`} onClick={() => setEditing(u)}>
                      <PencilIcon />
                    </IconButton>
                  )}
                </p>
                {u.body && (
                  <p dir="auto" className="leading-relaxed wrap-anywhere whitespace-pre-wrap">
                    {u.body.split(URL_RE).map((part, n) =>
                      n % 2 === 1 ? (
                        <a
                          key={n}
                          href={part}
                          target="_blank"
                          rel="noreferrer"
                          className="underline underline-offset-4"
                        >
                          {part}
                        </a>
                      ) : (
                        part
                      )
                    )}
                  </p>
                )}
              </li>
            )
          })}
      </ol>
      {editing && <EditUpdate incident={incident} update={editing} onClose={() => setEditing(undefined)} />}
    </section>
  )
}
