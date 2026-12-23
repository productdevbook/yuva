import { Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useAddContactNote, useContactNotes, useDeleteContactNote } from "@/features/contact/queries"
import { Side } from "@/features/contact/Side"
import { MoreButton } from "@/features/inbox/MoreButton"
import type { ContactNote } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatShort } from "@/lib/format"
import { useSession } from "@/lib/session"
import { memberName, useMemberMap } from "@/lib/workspace"

export function PersonNotes({ contactId, boxed }: { contactId: string; boxed?: boolean }) {
  const { t, i18n } = useLingui()
  const { membership, canManage } = useSession()
  const members = useMemberMap()
  const notes = useContactNotes(contactId)
  const add = useAddContactNote(contactId)
  const remove = useDeleteContactNote(contactId)
  const [confirm, dialog] = useConfirm()
  const [body, setBody] = useState("")
  const text = body.trim()
  const submit = () => text && !add.isPending && add.mutate(text, { onSuccess: () => setBody("") })
  const author = ({ author: a }: ContactNote) => {
    const m = a.member_id ? members.get(a.member_id) : undefined
    return a.type === "bot" ? a.name || t`Bot` : m ? memberName(m) : t`A former teammate`
  }
  return (
    <Side boxed={boxed} title={<Trans>Notes</Trans>}>
      <ul className="flex flex-col gap-2 empty:hidden">
        {(notes.data?.pages.flatMap((p) => p.items) ?? []).map((n) => (
          <li key={n.id} className="flex gap-2 rounded-lg bg-note p-2.5">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-muted-foreground">
                {author(n)} · {formatShort(n.created_at, i18n.locale)}
              </span>
              <span className="wrap-anywhere whitespace-pre-wrap" dir="auto">
                {n.body}
              </span>
            </span>
            {(canManage || n.author.member_id === membership.member_id) && (
              <IconButton
                size="icon-xs"
                label={t`Delete this note`}
                disabled={remove.isPending}
                onClick={() =>
                  confirm({
                    title: <Trans>Delete this note?</Trans>,
                    description: <Trans>It is deleted for the whole team.</Trans>,
                    confirm: <Trans>Delete</Trans>,
                    run: () => remove.mutate(n.id),
                  })
                }
              >
                <Trash2Icon />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      <MoreButton query={notes} />
      <form
        className="flex flex-col items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Textarea
          name="person-note"
          value={body}
          maxLength={10000}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return
            e.preventDefault()
            submit()
          }}
          placeholder={t`Something the team should know`}
          aria-label={t`Note about this person`}
        />
        {text && (
          <Button type="submit" variant="outline" size="sm" disabled={add.isPending}>
            <Trans>Add note</Trans>
          </Button>
        )}
      </form>
      <ErrorAlert error={notes.error ?? add.error ?? remove.error} />
      {dialog}
    </Side>
  )
}
