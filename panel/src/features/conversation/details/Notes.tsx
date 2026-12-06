import { Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemGroup } from "@/components/ui/item"
import { Textarea } from "@/components/ui/textarea"
import { useAddContactNote, useContactNotes, useDeleteContactNote } from "@/features/contact/queries"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import type { ContactNote } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatShort } from "@/lib/format"
import { useSession } from "@/lib/session"
import { memberName, useMemberMap } from "@/lib/workspace"

export function Notes() {
  const { t, i18n } = useLingui()
  const { c } = useCurrent()
  const { membership, canManage } = useSession()
  const members = useMemberMap()
  const notes = useContactNotes(c.contact_id)
  const add = useAddContactNote(c.contact_id)
  const remove = useDeleteContactNote(c.contact_id)
  const [confirm, dialog] = useConfirm()
  const [body, setBody] = useState("")
  const text = body.trim()
  const authorOf = ({ author: a }: ContactNote) => {
    const m = a.member_id ? members.get(a.member_id) : undefined
    return a.type === "bot" ? a.name || t`Bot` : m ? memberName(m) : t`A former teammate`
  }
  const submit = () => text && !add.isPending && add.mutate(text, { onSuccess: () => setBody("") })
  return (
    <Section title={<Trans>Notes about this person</Trans>}>
      <ItemGroup className="gap-2!">
        {(notes.data?.pages.flatMap((p) => p.items) ?? []).map((n) => (
          <Item key={n.id} variant="muted" size="xs" role="listitem">
            <ItemContent className="min-w-0">
              <span className="text-muted-foreground">
                {authorOf(n)} · {formatShort(n.created_at, i18n.locale)}
              </span>
              <p className="break-words whitespace-pre-wrap" dir="auto">
                {n.body}
              </p>
            </ItemContent>
            {(canManage || n.author.member_id === membership.member_id) && (
              <ItemActions>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t`Delete this note`}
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
                </Button>
              </ItemActions>
            )}
          </Item>
        ))}
      </ItemGroup>
      {notes.hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void notes.fetchNextPage()}
          disabled={notes.isFetchingNextPage}
        >
          <Trans>Load more</Trans>
        </Button>
      )}
      <form
        className="flex flex-col items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Textarea
          name="contact-note"
          value={body}
          maxLength={10000}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return
            e.preventDefault()
            submit()
          }}
          placeholder={t`Something the team should know…`}
          aria-label={t`Note about this contact`}
        />
        {text && (
          <Button type="submit" variant="outline" size="sm" disabled={add.isPending}>
            <Trans>Add note</Trans>
          </Button>
        )}
      </form>
      <ErrorAlert error={notes.error ?? add.error ?? remove.error} />
      {dialog}
    </Section>
  )
}
