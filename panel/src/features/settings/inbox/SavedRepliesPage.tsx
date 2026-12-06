import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { SelectList } from "@/components/SelectList"
import { Button } from "@/components/ui/button"
import { LinkForm } from "@/features/linking/LinkForm"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { useAuthorText } from "@/features/settings/rules/authorText"
import { useAuthorityCheck, useAutomationRules } from "@/features/settings/rules/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { SHORTCUT, slugify } from "@/features/settings/slugify"
import { api, unwrap, type CannedReply } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useCannedReplies } from "@/lib/workspace"

function ReplyDialog({ reply, remove, onClose }: { reply?: CannedReply; remove?: Removal; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const others = useCannedReplies().data ?? []
  const [title, setTitle] = useState(reply?.title ?? "")
  const [typed, setTyped] = useState(reply?.shortcut)
  const [body, setBody] = useState(reply?.body ?? "")
  const shortcut = typed ?? slugify(title)
  const valid = SHORTCUT.test(shortcut)
  const taken = others.some((r) => r.shortcut === shortcut && r.id !== reply?.id)
  const save = useChange((): Promise<unknown> => {
    const values = { title, shortcut, body }
    return reply
      ? unwrap(
          api.PATCH("/v1/canned-replies/{cannedReplyId}", {
            params: { path: { cannedReplyId: reply.id } },
            body: values,
          })
        )
      : unwrap(api.POST("/v1/canned-replies", { body: values }))
  }, keys.cannedReplies(ws))
  return (
    <LinkForm
      title={reply ? <Trans>Edit saved reply</Trans> : <Trans>New saved reply</Trans>}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready={!!title.trim() && !!body.trim() && valid && !taken}
      remove={remove && reply && { ...remove, id: reply.id }}
      error={save.error}
      onSubmit={() => save.mutate(undefined, { onSuccess: onClose })}
      onClose={onClose}
    >
      <TextField
        id="reply-title"
        label={<Trans>Title</Trans>}
        autoFocus
        maxLength={200}
        value={title}
        placeholder={t`Thanks for writing`}
        onChange={setTitle}
      />
      <TextField
        id="reply-shortcut"
        label={<Trans>Shortcut</Trans>}
        prefix="/"
        maxLength={64}
        value={shortcut}
        onChange={setTyped}
        hint={<Trans>Lowercase letters, digits and dashes.</Trans>}
        error={
          taken ? (
            <Trans>Another canned reply already uses this shortcut.</Trans>
          ) : (
            shortcut && !valid && <Trans>Use lowercase letters, digits and single dashes.</Trans>
          )
        }
      />
      <AreaField id="reply-body" label={<Trans>Text</Trans>} rows={6} value={body} onChange={setBody} />
    </LinkForm>
  )
}

export function SavedRepliesPage() {
  const { t } = useLingui()
  const { workspaceId: ws, canManage } = useSession()
  const replies = useCannedReplies()
  const authorText = useAuthorText()
  const authority = useAuthorityCheck()
  const rules = useAutomationRules(undefined, canManage).data ?? []
  const [editing, setEditing] = useState<CannedReply | "new" | null>(null)
  const remove = useChange(
    (cannedReplyId: string) =>
      unwrap(api.DELETE("/v1/canned-replies/{cannedReplyId}", { params: { path: { cannedReplyId } } })),
    keys.cannedReplies(ws)
  )
  const removal: Removal | undefined = canManage
    ? { description: <Trans>Nobody can insert them any more.</Trans>, run: remove.mutateAsync }
    : undefined
  const held = (r: CannedReply) =>
    !authority.botsMaySend &&
    !authority.isManager(r.saved_by) &&
    rules.some((x) => x.actions.some((a) => a.type === "send_reply" && a.canned_reply_id === r.id))
  const add = canManage && (
    <Button onClick={() => setEditing("new")}>
      <Trans>New saved reply</Trans>
    </Button>
  )
  return (
    <SettingsPage part="canned-replies" list actions={!!replies.data?.length && add}>
      <Loaded
        query={replies}
        empty={<Trans>Save the answers you write often, then insert them in the composer with a shortcut.</Trans>}
        action={add}
      >
        {(rows) => (
          <SelectList
            label={t`Saved replies`}
            onOpen={canManage ? (id) => setEditing(rows.find((r) => r.id === id) ?? null) : undefined}
            rows={rows.map((r) => {
              const who = authorText(r.saved_by)
              return {
                id: r.id,
                name: r.title,
                text: held(r) ? (
                  <span className="whitespace-normal text-warn">
                    <Trans>
                      An automation rule sends this reply, but it will not go out until an owner or admin saves the
                      text, or bots may send is turned on.
                    </Trans>
                  </span>
                ) : (
                  <span title={t`Text last saved by ${who}`}>{r.body}</span>
                ),
                end: <code className="shrink-0 text-muted-foreground">/{r.shortcut}</code>,
              }
            })}
            remove={removal}
          />
        )}
      </Loaded>
      {editing && (
        <ReplyDialog
          reply={editing === "new" ? undefined : editing}
          remove={removal}
          onClose={() => setEditing(null)}
        />
      )}
    </SettingsPage>
  )
}
