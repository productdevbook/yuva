import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Navigate, useRoute, useRouter } from "@hamur/adapter-react"

import { LanguagePicker } from "@/components/LanguagePicker"
import { PanelDialog } from "@/components/PanelDialog"
import { ConfirmButton, KeyValues, RadioList } from "@/components/SettingsBlocks"
import { Card, CardStack, DangerCard, SaveCard } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import {
  afterSave,
  changedFields,
  keepMine,
  NO_EDIT,
  openText,
  textUpdate,
  type TextFields,
} from "@/features/settings/ai/changes"
import { AudienceText, ReadState } from "@/features/settings/ai/Knowledge"
import { useAiDocument, useAiDocumentMutations } from "@/features/settings/ai/queries"
import { useAiError } from "@/features/settings/ai/text"
import { AreaField, FieldRow, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import type { AiAudience, AiDocument, Inbox } from "@/lib/api"
import { useLanguageName } from "@/lib/format"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

const TITLE_LEAST = 3

const knowledge = (inboxId: string) => `/settings/ai/${inboxId}?tab=knowledge`

function Editor({ inboxId, inbox, saved }: { inboxId: string; inbox?: Inbox; saved?: AiDocument }) {
  const { t } = useLingui()
  const { replace } = useRouter()
  const { params } = useAddress()
  const errorText = useAiError()
  const { create, update } = useAiDocumentMutations(inboxId, saved?.id ?? "")
  const [edit, setEdit] = useState(NO_EDIT)
  const [looking, setLooking] = useState(false)
  const [left, setLeft] = useState(false)
  const empty: TextFields = {
    title: params.get("title") ?? "",
    locale: inbox?.default_locale ?? "",
    audience: "",
    body: "",
  }
  const { from, base, values, theirs } = openText(saved, edit, empty)
  const set = (change: Partial<TextFields>) => setEdit({ from, draft: changedFields(base, { ...values, ...change }) })
  const title = values.title.trim()
  const { audience, body, locale } = values
  const named = [...title].length >= TITLE_LEAST
  const changes = changedFields(base, { ...values, title })
  const run = saved ? update : create
  const settle = (next: typeof edit) => {
    update.reset()
    setEdit(next)
  }
  const onSave = () => {
    if (!audience || theirs) return
    if (from)
      update.mutate(textUpdate(from, { ...values, title }), {
        onSuccess: (doc) => setEdit((now) => afterSave(base, edit, now, doc)),
      })
    else
      create.mutate(
        { title, body, audience, ...(locale && { locale }) },
        { onSuccess: () => void replace(knowledge(inboxId), { block: false }) }
      )
  }
  return (
    <SaveCard
      submit={saved ? undefined : <Trans>Add text</Trans>}
      changed={Object.keys(changes).length > 0}
      ready={named && !!body.trim() && !!audience}
      saving={run.isPending}
      locked={create.isPending}
      error={theirs ? t`Someone saved this text while you were editing.` : errorText(run.error)}
      extra={
        theirs && (
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setLooking(true)}>
              <Trans>Look at their version</Trans>
            </Button>
            {looking && <TheirText theirs={theirs} onClose={() => setLooking(false)} />}
            <Button type="button" variant="outline" size="sm" onClick={() => settle(NO_EDIT)}>
              <Trans>Use their version</Trans>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => settle(keepMine(edit, theirs))}>
              <Trans>Keep mine</Trans>
            </Button>
          </>
        )
      }
      onCancel={saved && (() => settle(NO_EDIT))}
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
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">
          <Trans>Who may be told</Trans>
        </p>
        <RadioList<AiAudience | "">
          id="text-audience"
          label={t`Who may be told`}
          value={audience}
          options={[
            {
              value: "customers",
              title: <Trans>Customers may be told</Trans>,
              hint: <Trans>The agent may repeat it to anyone who writes to you.</Trans>,
            },
            {
              value: "team",
              title: <Trans>Team only</Trans>,
              hint: <Trans>Used only in drafts that a member reads first.</Trans>,
            },
          ]}
          onChange={(v) => set({ audience: v })}
        />
      </div>
      <AreaField
        id="text-body"
        label={<Trans>Text</Trans>}
        rows={14}
        className="max-h-[60vh]"
        dir="auto"
        maxLength={100_000}
        value={body}
        onChange={(v) => set({ body: v })}
      />
    </SaveCard>
  )
}

function WholeText({ text }: { text: AiDocument }) {
  const { t } = useLingui()
  const language = useLanguageName()
  return (
    <>
      <KeyValues
        rows={[
          [t`Language`, language(text.locale)],
          [t`Who may be told`, <AudienceText key="audience" audience={text.audience} />],
        ]}
      />
      <p className="text-sm break-words whitespace-pre-wrap" dir="auto">
        {text.body}
      </p>
    </>
  )
}

function TheirText({ theirs, onClose }: { theirs: AiDocument; onClose: () => void }) {
  return (
    <PanelDialog title={theirs.title} onClose={onClose} className="sm:max-w-3xl">
      <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
        <WholeText text={theirs} />
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="outline" onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
      </div>
    </PanelDialog>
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
          run={() => remove.mutateAsync().then(() => void replace(knowledge(inboxId), { block: false }))}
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
  if (fresh && !canManage) return <Navigate to={knowledge(inboxId)} replace />
  return (
    <SettingsPage
      part="ai"
      back={{ label: inbox?.name ?? t`AI agent`, to: knowledge(inboxId) }}
      title={fresh ? t`Add text` : (saved?.title ?? t`Text`)}
      meta={saved && <ReadState waiting={saved.state === "waiting"} />}
    >
      <CardStack>
        {fresh ? (
          <Loaded query={inboxes}>{() => <Editor inboxId={inboxId} inbox={inbox} />}</Loaded>
        ) : (
          <Loaded query={document}>
            {(doc) =>
              canManage ? (
                <>
                  <Editor key={doc.id} inboxId={inboxId} saved={doc} />
                  <DeleteText inboxId={inboxId} saved={doc} />
                </>
              ) : (
                <Reader saved={doc} />
              )
            }
          </Loaded>
        )}
      </CardStack>
    </SettingsPage>
  )
}
