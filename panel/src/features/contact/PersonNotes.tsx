import { Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"
import { useState } from "react"

import { Box } from "@/components/Box"
import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Button } from "@/components/ui/button"
import { useAddContactNote, useContactNotes, useDeleteContactNote } from "@/features/contact/queries"
import { MoreButton } from "@/features/inbox/MoreButton"
import type { ContactNote } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatShort } from "@/lib/format"
import { useSession } from "@/lib/session"
import { memberName, useMemberMap } from "@/lib/workspace"

export function PersonNotes({ contactId }: { contactId: string }) {
  const { t, i18n } = useLingui()
  const { membership, canManage } = useSession()
  const members = useMemberMap()
  const notes = useContactNotes(contactId)
  const add = useAddContactNote(contactId)
  const remove = useDeleteContactNote(contactId)
  const [confirm, dialog] = useConfirm()
  const [body, setBody] = useState("")
  const text = body.trim()
  const items = notes.data?.pages.flatMap((p) => p.items) ?? []
  const submit = () => text && !add.isPending && add.mutate(text, { onSuccess: () => setBody("") })
  const author = ({ author: a }: ContactNote) => {
    const m = a.member_id ? members.get(a.member_id) : undefined
    return a.type === "bot" ? a.name || t`Bot` : m ? memberName(m) : t`A former teammate`
  }
  return (
    <Box
      label={t`Notes`}
      title={<Trans>Notes</Trans>}
      note={notes.data ? i18n.number(items.length) : undefined}
      actions={
        <span className="y-s13 y-q">
          <Trans>Only the team sees this</Trans>
        </span>
      }
    >
      {items.map((n) => (
        <div key={n.id} className="y-li items-start">
          <PersonAvatar name={author(n)} size="sm" />
          <span className="y-grow">
            <span className="y-b5">{author(n)}</span>{" "}
            <span className="y-q y-s13">{formatShort(n.created_at, i18n.locale)}</span>
            <span className="block wrap-anywhere whitespace-pre-wrap" dir="auto">
              {n.body}
            </span>
          </span>
          {(canManage || n.author.member_id === membership.member_id) && (
            <IconButton
              size="icon-sm"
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
        </div>
      ))}
      {notes.hasNextPage && (
        <div className="y-cf">
          <MoreButton query={notes} />
        </div>
      )}
      <form
        className="y-li flex-col items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label className="y-fl w-full">
          <span className="y-vh">
            <Trans>Note about this person</Trans>
          </span>
          <textarea
            name="person-note"
            className="y-inp min-h-16"
            value={body}
            maxLength={10000}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return
              e.preventDefault()
              submit()
            }}
            placeholder={t`Something the team should know`}
          />
        </label>
        <Button type="submit" variant="outline" disabled={!text || add.isPending}>
          <Trans>Add note</Trans>
        </Button>
        <ErrorAlert error={notes.error ?? add.error ?? remove.error} />
      </form>
      {dialog}
    </Box>
  )
}
