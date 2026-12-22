import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Navigate, useRoute, useRouter } from "@hamur/adapter-react"

import { LanguagePicker } from "@/components/LanguagePicker"
import { LinkButton } from "@/components/LinkButton"
import { ConfirmButton, KeyValues } from "@/components/SettingsBlocks"
import { Card, CardStack, DangerCard, SaveCard } from "@/components/SettingsCard"
import { buttonVariants } from "@/components/ui/button"
import { AudienceField } from "@/features/settings/ai/AudienceField"
import { canRetry, hasText, keepsPages, NO_EDIT, unchecked } from "@/features/settings/ai/changes"
import { ReadState, useDocumentReason } from "@/features/settings/ai/DocumentState"
import { FileButton } from "@/features/settings/ai/FileButton"
import { useAiDocument, useAiDocumentMutations } from "@/features/settings/ai/queries"
import { RetryButton } from "@/features/settings/ai/RetryButton"
import { checkLink, knowledgeLink, textLink, useAiError, useMoney } from "@/features/settings/ai/text"
import { TheirVersion, useTextEdit, WholeText } from "@/features/settings/ai/textEdit"
import { AreaField, FieldRow, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import type { AiDocument, Inbox } from "@/lib/api"
import { formatBytes, formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"
import { memberName, useInboxes, useMemberMap } from "@/lib/workspace"

const TITLE_LEAST = 3

function Editor({ inboxId, inbox, saved }: { inboxId: string; inbox?: Inbox; saved?: AiDocument }) {
  const { t } = useLingui()
  const { replace } = useRouter()
  const { params } = useAddress()
  const errorText = useAiError()
  const { create } = useAiDocumentMutations(inboxId, "")
  const edit = useTextEdit(inboxId, saved, {
    title: params.get("title") ?? "",
    locale: inbox?.default_locale ?? "",
    audience: "",
    body: "",
  })
  const [left, setLeft] = useState(false)
  const { values, theirs, update, set } = edit
  const { audience, body, locale } = values
  const title = values.title.trim()
  const named = [...title].length >= TITLE_LEAST
  const written = !saved || hasText(saved)
  const run = saved ? update : create
  const onSave = () => {
    if (!audience || theirs) return
    if (saved) void edit.save().catch(() => {})
    else
      create.mutate(
        { title, body, audience, ...(locale && { locale }) },
        { onSuccess: () => void replace(knowledgeLink(inboxId), { block: false }) }
      )
  }
  return (
    <SaveCard
      submit={saved ? undefined : <Trans>Add text</Trans>}
      changed={edit.changed}
      ready={named && (!written || !!body.trim()) && !!audience}
      saving={run.isPending}
      locked={create.isPending}
      error={theirs ? t`Someone saved this text while you were editing.` : errorText(run.error)}
      extra={theirs && <TheirVersion edit={edit} />}
      onCancel={saved && (() => edit.settle(NO_EDIT))}
      onSave={onSave}
    >
      <TextField
        id="text-title"
        label={<Trans>Title</Trans>}
        error={left && !named && <Trans>Enter a title of at least 3 characters.</Trans>}
        autoFocus={!saved}
        dir="auto"
        maxLength={200}
        value={values.title}
        onBlur={() => setLeft(!!title)}
        onChange={(v) => set({ title: v })}
      />
      <FieldRow id="text-language" label={<Trans>Language</Trans>}>
        <LanguagePicker
          id="text-language"
          label={t`Language`}
          value={locale}
          onChange={(tag) => set({ locale: tag })}
        />
      </FieldRow>
      <AudienceField id="text-audience" value={audience} onChange={(v) => set({ audience: v })} />
      {written && (
        <AreaField
          id="text-body"
          label={<Trans>Text</Trans>}
          rows={14}
          className="max-h-[60vh]"
          dir="auto"
          maxLength={saved && saved.kind !== "text" ? 400_000 : 100_000}
          value={body}
          onChange={(v) => set({ body: v })}
        />
      )}
    </SaveCard>
  )
}

function Reader({ saved }: { saved: AiDocument }) {
  return (
    <Card
      foot={
        <p>
          <Trans>Owners and admins change this setting.</Trans>
        </p>
      }
    >
      <WholeText text={saved} />
    </Card>
  )
}

function StateCard({ inboxId, saved }: { inboxId: string; saved: AiDocument }) {
  const { canManage } = useSession()
  const reason = useDocumentReason()
  if (saved.state === "reading") return <Card text={<Trans>The file is being read.</Trans>} />
  if (saved.state === "failed")
    return (
      <Card
        tone="warn"
        title={<Trans>The file could not be read</Trans>}
        text={reason(saved.error)}
        foot={
          canManage &&
          canRetry(saved) && (
            <>
              <p>{keepsPages(saved) && <Trans>Pages that were read are kept and not paid for again.</Trans>}</p>
              <RetryButton inboxId={inboxId} document={saved} />
            </>
          )
        }
      />
    )
  if (!unchecked(saved)) return null
  return (
    <Card
      tone="warn"
      title={<Trans>Check the text</Trans>}
      text={
        <Trans>
          A model can misread a price, a date or a phone number. Until someone has checked the text, it is used only in
          drafts.
        </Trans>
      }
    >
      {canManage && (
        <LinkButton size="sm" className="self-start max-sm:h-10" to={checkLink(inboxId, saved.id)}>
          <Trans>Check the text</Trans>
        </LinkButton>
      )}
    </Card>
  )
}

function FileCard({ inboxId, saved }: { inboxId: string; saved: AiDocument }) {
  const { t, i18n } = useLingui()
  const { canManage, workspaceId: ws } = useSession()
  const money = useMoney()
  const members = useMemberMap()
  const { filename = "", size_bytes, pages, cost_usd, cost_limit_usd, reviewed_at, reviewed_by_member_id } = saved
  const checker = reviewed_by_member_id && members.get(reviewed_by_member_id)
  const rows: [string, React.ReactNode][] = [
    [
      t`File`,
      <span key="file" dir="auto">
        {filename}
      </span>,
    ],
    [t`Size`, formatBytes(size_bytes ?? 0, i18n.locale)],
  ]
  if (pages) rows.push([t`Pages`, new Intl.NumberFormat(i18n.locale).format(pages)])
  const most = cost_limit_usd !== undefined && money.whole(cost_limit_usd)
  if (cost_usd !== undefined)
    rows.push([t`Cost`, [money.exact(cost_usd), most && t`up to ${most}`].filter(Boolean).join(" · ")])
  if (reviewed_at)
    rows.push([
      t`Checked`,
      [formatDateTime(reviewed_at, i18n.locale), checker && memberName(checker)].filter(Boolean).join(" · "),
    ])
  return (
    <Card
      foot={
        <div className="ms-auto flex flex-wrap gap-2">
          <a
            className={buttonVariants({ variant: "outline", size: "sm", className: "max-sm:h-10" })}
            download={filename}
            href={`/v1/ai/documents/${encodeURIComponent(saved.id)}/file?workspace_id=${encodeURIComponent(ws)}`}
          >
            <Trans>Download</Trans>
          </a>
          {canManage && (
            <FileButton inboxId={inboxId} replaces={saved}>
              <Trans>Replace file</Trans>
            </FileButton>
          )}
        </div>
      }
    >
      <KeyValues rows={rows} />
    </Card>
  )
}

function DeleteText({ inboxId, saved }: { inboxId: string; saved: AiDocument }) {
  const { replace } = useRouter()
  const { remove } = useAiDocumentMutations(inboxId, saved.id)
  const { title } = saved
  return (
    <DangerCard
      title={<Trans>Delete the text</Trans>}
      text={<Trans>The agent stops using it at once.</Trans>}
      action={
        <ConfirmButton
          title={<Trans>Delete “{title}”?</Trans>}
          description={<Trans>The agent stops using it at once.</Trans>}
          confirm={<Trans>Delete</Trans>}
          run={() => remove.mutateAsync().then(() => void replace(knowledgeLink(inboxId), { block: false }))}
        >
          <Trans>Delete…</Trans>
        </ConfirmButton>
      }
    />
  )
}

export function TextPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { inboxId, documentId } = useRoute("settings-ai-inboxId-texts-documentId").params
  const fresh = documentId === "new"
  const inboxes = useInboxes()
  const inbox = inboxes.data?.find((i) => i.id === inboxId)
  const document = useAiDocument(documentId, !fresh)
  const saved = document.data
  if (fresh && !canManage) return <Navigate to={knowledgeLink(inboxId)} replace />
  if (saved && saved.inbox_id !== inboxId) return <Navigate to={textLink(saved.inbox_id, documentId)} replace />
  return (
    <SettingsPage
      part="ai"
      back={{ label: inbox?.name ?? t`AI agent`, to: knowledgeLink(inboxId) }}
      title={fresh ? t`Add text` : (saved?.title ?? t`Text`)}
      meta={saved && <ReadState state={saved.state} />}
    >
      <CardStack>
        {fresh ? (
          <Loaded query={inboxes}>{() => <Editor inboxId={inboxId} inbox={inbox} />}</Loaded>
        ) : (
          <Loaded query={document}>
            {(doc) => (
              <>
                <StateCard inboxId={inboxId} saved={doc} />
                {canManage ? <Editor key={doc.id} inboxId={inboxId} saved={doc} /> : <Reader saved={doc} />}
                {doc.kind !== "text" && <FileCard inboxId={inboxId} saved={doc} />}
                {canManage && <DeleteText inboxId={inboxId} saved={doc} />}
              </>
            )}
          </Loaded>
        )}
      </CardStack>
    </SettingsPage>
  )
}
