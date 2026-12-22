import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { MessageSquareTextIcon, PaperclipIcon, PlusIcon, TriangleAlertIcon } from "lucide-react"
import { useCallback, useRef, useState } from "react"

import {
  AttentionCard,
  Card,
  CardFoot,
  CardPreview,
  CardRow,
  CardSearch,
  CardStack,
  SaveCard,
} from "@/components/SettingsCard"
import { ConfirmButton, EditorRow, RowButton } from "@/components/SettingsBlocks"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { InboxScopeField, useScopeInboxes, useScopeText } from "@/features/settings/inbox/InboxScope"
import {
  fillVariables,
  insertAt,
  unknownVariables,
  useReplyVariables,
  useSampleValues,
  VariableMenu,
} from "@/features/settings/inbox/replyVariables"
import { SavedFiles } from "@/features/settings/inbox/SavedFiles"
import { useAuthorText } from "@/features/settings/rules/authorText"
import { useAuthorityCheck, useAutomationRules } from "@/features/settings/rules/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { SHORTCUT, slugify } from "@/features/settings/slugify"
import { useReturnFocus } from "@/hooks/use-return-focus"
import { api, unwrap, type CannedReply } from "@/lib/api"
import { changesOf } from "@/lib/changes"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { useCannedReplies } from "@/lib/workspace"

function useReplyForm(reply: CannedReply | undefined, others: CannedReply[]) {
  const { workspaceId: ws } = useSession()
  const [title, setTitle] = useState(reply?.title ?? "")
  const [typed, setTyped] = useState(reply?.shortcut)
  const [body, setBody] = useState(reply?.body ?? "")
  const [inboxIds, setInboxIds] = useState(reply?.inbox_ids ?? [])
  const area = useRef<HTMLTextAreaElement>(null)
  const inboxes = useScopeInboxes()
  const variables = useReplyVariables().data
  const sample = useSampleValues(inboxes.find((i) => inboxIds.length === 0 || inboxIds.includes(i.id))?.name)
  const unknown = variables
    ? unknownVariables(
        body,
        variables.map((v) => v.key)
      )
    : []
  const shortcut = typed ?? slugify(title)
  const valid = SHORTCUT.test(shortcut)
  const taken = others.some((r) => r.shortcut === shortcut && r.id !== reply?.id)
  const [from, setFrom] = useState({
    title: reply?.title ?? "",
    shortcut: reply?.shortcut ?? "",
    body: reply?.body ?? "",
    inbox_ids: reply?.inbox_ids ?? [],
  })
  const values = { title: title.trim(), shortcut, body, inbox_ids: inboxIds }
  const save = useChange((): Promise<unknown> => {
    return reply
      ? unwrap(
          api.PATCH("/v1/canned-replies/{cannedReplyId}", {
            params: { path: { cannedReplyId: reply.id } },
            body: changesOf(values, from),
          })
        ).then(() => setFrom(values))
      : unwrap(api.POST("/v1/canned-replies", { body: values }))
  }, keys.cannedReplies(ws))
  const changed = !reply || Object.keys(changesOf(values, from)).length > 0
  const fields = (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id={`${reply?.id ?? "new"}-title`}
          label={<Trans>Title</Trans>}
          autoFocus
          maxLength={200}
          value={title}
          onChange={setTitle}
        />
        <TextField
          id={`${reply?.id ?? "new"}-shortcut`}
          label={<Trans>Shortcut</Trans>}
          prefix="/"
          maxLength={64}
          value={shortcut}
          onChange={setTyped}
          hint={<Trans>Lowercase letters, digits and dashes.</Trans>}
          error={
            taken ? (
              <Trans>Another saved reply already uses this shortcut.</Trans>
            ) : (
              shortcut && !valid && <Trans>Use lowercase letters, digits and single dashes.</Trans>
            )
          }
        />
      </div>
      <div className="flex flex-col gap-1">
        <div className="-mb-1 flex justify-end">
          <VariableMenu onPick={(token) => setBody(insertAt(area.current, body, token))} />
        </div>
        <AreaField
          ref={area}
          id={`${reply?.id ?? "new"}-body`}
          label={<Trans>Text</Trans>}
          rows={5}
          value={body}
          onChange={setBody}
          hint={
            <Trans>Variables are filled with the contact's and the agent's names when the reply is inserted.</Trans>
          }
          error={unknown.length > 0 && <Trans>Unknown variable: {unknown[0]}</Trans>}
        />
      </div>
      <InboxScopeField
        id={`${reply?.id ?? "new"}-inboxes`}
        value={inboxIds}
        onChange={setInboxIds}
        hint={<Trans>The reply is offered only in these inboxes' conversations; left empty, in all of them.</Trans>}
      />
    </>
  )
  const preview = body.trim() && (
    <CardPreview
      icon={<MessageSquareTextIcon />}
      label={<Trans>What lands in the composer when an agent types /{shortcut}</Trans>}
    >
      <div className="flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm">
        <p className="text-[13px] text-muted-foreground">
          <Trans>To</Trans> <span className="text-foreground">{sample["contact.name"]}</span>
        </p>
        <p className="whitespace-pre-wrap" dir="auto">
          {fillVariables(body, sample)}
        </p>
      </div>
    </CardPreview>
  )
  return {
    save,
    changed,
    ready: changed && !!title.trim() && !!body.trim() && valid && !taken && unknown.length === 0,
    fields,
    preview,
  }
}

function NewReply({ others, onClose }: { others: CannedReply[]; onClose: () => void }) {
  useReturnFocus()
  const f = useReplyForm(undefined, others)
  return (
    <SaveCard
      title={<Trans>New saved reply</Trans>}
      changed
      ready={f.ready}
      saving={f.save.isPending}
      error={f.save.error}
      submit={<Trans>Add reply</Trans>}
      note={<Trans>Files can be added once the reply is saved: edit it.</Trans>}
      onCancel={onClose}
      onSave={() => f.save.mutate(undefined, { onSuccess: onClose })}
      preview={f.preview}
    >
      {f.fields}
    </SaveCard>
  )
}

function EditReply({
  reply,
  others,
  uploading,
  onUploading,
  onClose,
}: {
  reply: CannedReply
  others: CannedReply[]
  uploading: boolean
  onUploading: (on: boolean) => void
  onClose: () => void
}) {
  const { t, i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const authorText = useAuthorText()
  const f = useReplyForm(reply, others)
  const remove = useChange(
    () => unwrap(api.DELETE("/v1/canned-replies/{cannedReplyId}", { params: { path: { cannedReplyId: reply.id } } })),
    keys.cannedReplies(ws)
  )
  const who = authorText(reply.saved_by)
  const when = formatDate(reply.updated_at, i18n.locale)
  return (
    <EditorRow
      label={
        <>
          <span className="font-medium">{reply.title}</span>
          <span className="text-xs text-muted-foreground">
            <Trans>
              Text last saved by {who}, {when}
            </Trans>
          </span>
        </>
      }
      changed={f.changed}
      ready={f.ready}
      saving={f.save.isPending}
      error={f.save.error}
      note={uploading && <Trans>Files are still uploading. The editor stays open until they are done.</Trans>}
      onCancel={onClose}
      onSave={() => f.save.mutate(undefined, { onSuccess: onClose })}
      preview={
        <>
          <div className="border-t">
            <SavedFiles
              owner={{ kind: "canned-replies", id: reply.id }}
              files={reply.files}
              onUploading={onUploading}
            />
          </div>
          {f.preview}
        </>
      }
      remove={
        <ConfirmButton
          variant="ghost"
          title={t`Delete the saved reply ${reply.title}?`}
          description={<Trans>Nobody can insert it any more.</Trans>}
          confirm={<Trans>Delete</Trans>}
          run={() => remove.mutateAsync()}
        >
          <Trans>Delete…</Trans>
        </ConfirmButton>
      }
    >
      {f.fields}
    </EditorRow>
  )
}

export function SavedRepliesPage() {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const replies = useCannedReplies()
  const scopeText = useScopeText()
  const authority = useAuthorityCheck()
  const rules = useAutomationRules(undefined, canManage).data ?? []
  const [open, setOpen] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const busy = useRef(false)
  const onUploading = useCallback((on: boolean) => {
    busy.current = on
    setUploading(on)
  }, [])
  const show = (id: string | null) =>
    busy.current ? toast(t`Files are still uploading. The editor stays open until they are done.`) : setOpen(id)
  const [query, setQuery] = useState("")
  const senderOf = (r: CannedReply) =>
    !authority.botsMaySend && !authority.isManager(r.saved_by)
      ? rules.find((x) => x.actions.some((a) => a.type === "send_reply" && a.canned_reply_id === r.id))
      : undefined
  const add = canManage && (
    <Button onClick={() => show("new")}>
      <PlusIcon data-icon="inline-start" />
      <Trans>New saved reply</Trans>
    </Button>
  )
  const total = replies.data?.length
  return (
    <SettingsPage
      part="canned-replies"
      meta={
        total !== undefined && <Badge variant="secondary">{new Intl.NumberFormat(i18n.locale).format(total)}</Badge>
      }
      intro={
        <Trans>Save the answers you write often; agents insert them in the composer with / and the shortcut.</Trans>
      }
      actions={add}
    >
      <Loaded query={replies}>
        {(rows) => {
          const q = query.trim().toLowerCase()
          const shown = rows.filter(
            (r) => r.id === open || !q || `${r.title} ${r.body} ${r.shortcut}`.toLowerCase().includes(q)
          )
          const held = rows.find((r) => senderOf(r))
          const rule = held && senderOf(held)
          return (
            <CardStack>
              {held && rule && (
                <AttentionCard
                  title={<Trans>The reply “{held.title}” is not reaching customers</Trans>}
                  text={
                    <Trans>
                      A rule sends it, but an API key or an agent saved its text last; it is held until an owner or
                      admin saves it.
                    </Trans>
                  }
                  note={
                    <Trans>
                      Sending rule: <span className="font-medium text-primary">{rule.name}</span>
                    </Trans>
                  }
                  action={
                    canManage && (
                      <Button variant="outline" size="sm" className="max-sm:h-10" onClick={() => show(held.id)}>
                        <Trans>Review the text</Trans>
                      </Button>
                    )
                  }
                />
              )}
              {open === "new" && <NewReply others={rows} onClose={() => setOpen(null)} />}
              <Card bare>
                {rows.length > 8 && (
                  <CardSearch
                    label={t`Search title, text or shortcut`}
                    value={query}
                    onChange={setQuery}
                    count={<Plural value={rows.length} one="# reply" other="# replies" />}
                  />
                )}
                {rows.length === 0 && (
                  <div className="px-4 py-6 text-center text-[13px] text-muted-foreground">
                    <Trans>Save the answers you write often, then insert them in the composer with a shortcut.</Trans>
                  </div>
                )}
                {shown.map((r) =>
                  open === r.id ? (
                    <EditReply
                      key={r.id}
                      reply={r}
                      others={rows}
                      uploading={uploading}
                      onUploading={onUploading}
                      onClose={() => show(null)}
                    />
                  ) : (
                    <CardRow key={r.id}>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium" dir="auto">
                          {r.title}
                        </span>
                        {senderOf(r) ? (
                          <span className="flex items-center gap-1 text-[13px] text-warn">
                            <TriangleAlertIcon aria-hidden className="size-3.5 shrink-0" />
                            <Trans>Held until an owner or admin saves it</Trans>
                          </span>
                        ) : (
                          <span className="truncate text-[13px] text-muted-foreground" dir="auto">
                            {r.body}
                          </span>
                        )}
                      </div>
                      {r.files.length > 0 && (
                        <span className="flex shrink-0 items-center gap-1 text-[13px] text-muted-foreground tabular-nums">
                          <PaperclipIcon aria-hidden className="size-3.5" />
                          <Plural value={r.files.length} one="# attachment" other="# attachments" />
                        </span>
                      )}
                      {r.inbox_ids.length > 0 && (
                        <span className="hidden max-w-40 shrink-0 truncate text-[13px] text-muted-foreground md:block">
                          {scopeText(r.inbox_ids)}
                        </span>
                      )}
                      <code className="hidden shrink-0 text-xs text-muted-foreground sm:block">/{r.shortcut}</code>
                      {canManage && (
                        <RowButton aria-label={t`Edit ${r.title}`} onClick={() => show(r.id)}>
                          <Trans>Edit</Trans>
                        </RowButton>
                      )}
                    </CardRow>
                  )
                )}
                {rows.length > 0 && shown.length === 0 && (
                  <CardRow className="justify-center text-muted-foreground">
                    <Trans>No saved reply matches this search.</Trans>
                  </CardRow>
                )}
                <CardFoot
                  note={
                    <Trans>
                      Everyone uses them; owners and admins add, edit and delete them. A deleted reply cannot be
                      inserted any more.
                    </Trans>
                  }
                />
              </Card>
            </CardStack>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
