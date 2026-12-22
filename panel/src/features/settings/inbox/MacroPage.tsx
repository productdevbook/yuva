import { Trans, useLingui } from "@lingui/react/macro"
import { WandSparklesIcon } from "lucide-react"
import { useRef, useState } from "react"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { Card, CardBody, CardStack, DangerCard, SaveCard } from "@/components/SettingsCard"
import { ConfirmButton, RadioList } from "@/components/SettingsBlocks"
import { Badge } from "@/components/ui/badge"
import { InboxScopeField } from "@/features/settings/inbox/InboxScope"
import { insertAt, unknownVariables, useReplyVariables, VariableMenu } from "@/features/settings/inbox/replyVariables"
import { MacroPreview } from "@/features/settings/inbox/MacroPreview"
import { MacroActionsCard } from "@/features/settings/inbox/MacroActions"
import { Summary, useMacroSummary } from "@/features/settings/inbox/macroSummary"
import { SavedFiles } from "@/features/settings/inbox/SavedFiles"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { Note } from "@/features/settings/Note"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { SHORTCUT } from "@/features/settings/slugify"
import { api, unwrap, type Macro } from "@/lib/api"
import { changesOf } from "@/lib/changes"
import { useConfirm } from "@/lib/confirm"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useMacros } from "@/lib/workspace"

function usePatch(macro: Macro) {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: { name?: string; shortcut?: string; body?: string | null; inbox_ids?: string[] }) =>
      unwrap(api.PATCH("/v1/macros/{macroId}", { params: { path: { macroId: macro.id } }, body })),
    keys.macros(ws)
  )
}

function NameCard({ macro, others }: { macro: Macro; others: Macro[] }) {
  const [from, setFrom] = useState({ name: macro.name, shortcut: macro.shortcut })
  const [name, setName] = useState(from.name)
  const [shortcut, setShortcut] = useState(from.shortcut)
  const patch = usePatch(macro)
  const values = { name: name.trim(), shortcut }
  const valid = SHORTCUT.test(shortcut)
  const taken = others.find((m) => m.id !== macro.id && m.shortcut === shortcut)
  const changed = Object.keys(changesOf(values, from)).length > 0
  return (
    <SaveCard
      title={<Trans>Name and shortcut</Trans>}
      note={<Trans>Names up to 200 characters; shortcuts in lowercase letters, digits and dashes.</Trans>}
      changed={changed}
      ready={!!name.trim() && valid && !taken}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => {
        setFrom({ name: macro.name, shortcut: macro.shortcut })
        setName(macro.name)
        setShortcut(macro.shortcut)
      }}
      onSave={() => patch.mutate(changesOf(values, from), { onSuccess: () => setFrom(values) })}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField id="macro-name" label={<Trans>Name</Trans>} maxLength={200} value={name} onChange={setName} />
        <TextField
          id="macro-shortcut"
          label={<Trans>Shortcut</Trans>}
          prefix="/"
          maxLength={64}
          value={shortcut}
          onChange={setShortcut}
          error={
            taken ? (
              <Trans>“{taken.name}” already uses this shortcut.</Trans>
            ) : (
              shortcut && !valid && <Trans>Use lowercase letters, digits and single dashes.</Trans>
            )
          }
        />
      </div>
    </SaveCard>
  )
}

function BodyCard({ macro }: { macro: Macro }) {
  const [body, setBody] = useState(macro.body ?? "")
  const area = useRef<HTMLTextAreaElement>(null)
  const variables = useReplyVariables().data
  const unknown = variables
    ? unknownVariables(
        body,
        variables.map((v) => v.key)
      )
    : []
  const patch = usePatch(macro)
  const written = body.trim() ? body : null
  const hasActions = Object.keys(macro.actions).length > 0
  return (
    <SaveCard
      title={<Trans>Reply text</Trans>}
      text={<Trans>Fills the composer when the macro is picked; the agent can change it before sending.</Trans>}
      note={<Trans>Optional; left empty, the macro only applies its actions.</Trans>}
      changed={(written ?? "") !== (macro.body ?? "")}
      ready={(!!written || hasActions) && unknown.length === 0}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => setBody(macro.body ?? "")}
      onSave={() => patch.mutate({ body: written })}
    >
      <div className="flex flex-col gap-1">
        <div className="-mb-1 flex justify-end">
          <VariableMenu onPick={(token) => setBody(insertAt(area.current, body, token))} />
        </div>
        <AreaField
          ref={area}
          id="macro-body"
          label={<span className="sr-only">{<Trans>Reply text</Trans>}</span>}
          rows={4}
          value={body}
          onChange={setBody}
          error={unknown.length > 0 && <Trans>Unknown variable: {unknown[0]}</Trans>}
        />
      </div>
    </SaveCard>
  )
}

function ScopeCard({ macro }: { macro: Macro }) {
  const { t } = useLingui()
  const [inboxIds, setInboxIds] = useState(macro.inbox_ids)
  const patch = usePatch(macro)
  return (
    <SaveCard
      title={<Trans>Who can use it and where</Trans>}
      note={<Trans>Everyone or only me is chosen when the macro is created and cannot be changed.</Trans>}
      changed={inboxIds.join() !== macro.inbox_ids.join()}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => setInboxIds(macro.inbox_ids)}
      onSave={() => patch.mutate({ inbox_ids: inboxIds })}
    >
      <RadioList
        id="macro-visibility"
        label={t`Who can use it`}
        value={macro.visibility}
        disabled
        onChange={() => undefined}
        options={[
          {
            value: "shared",
            title: <Trans>Everyone</Trans>,
            hint: <Trans>All members use it; owners and admins change it.</Trans>,
          },
          {
            value: "personal",
            title: <Trans>Only me</Trans>,
            hint: <Trans>A shared macro cannot be made personal later.</Trans>,
          },
        ]}
      />
      <InboxScopeField
        id="macro-inboxes"
        value={inboxIds}
        onChange={setInboxIds}
        hint={<Trans>The macro is offered only in these inboxes' conversations; left empty, in all of them.</Trans>}
      />
    </SaveCard>
  )
}

function Editor({ macro, all }: { macro: Macro; all: Macro[] }) {
  const { t, i18n } = useLingui()
  const { replace } = useRouter()
  const { workspaceId: ws, canManage } = useSession()
  const summary = useMacroSummary()
  const [ask, dialog] = useConfirm()
  const editable = macro.visibility === "personal" || canManage
  const remove = useChange(
    () => unwrap(api.DELETE("/v1/macros/{macroId}", { params: { path: { macroId: macro.id } } })),
    keys.macros(ws)
  )
  const shared = macro.visibility === "shared"
  const when = formatDate(macro.updated_at, i18n.locale)
  const removal = {
    title: t`Delete the macro ${macro.name}?`,
    description: shared ? (
      <Trans>It is deleted for everyone. Replies sent with it and the changes it made stay in conversations.</Trans>
    ) : (
      <Trans>Replies sent with it and the changes it made stay in conversations.</Trans>
    ),
    confirm: <Trans>Delete</Trans>,
    run: () => remove.mutateAsync().then(() => void replace("/settings/macros", { block: false })),
  }
  return (
    <SettingsPage
      part="macros"
      back={{ label: t`Macros`, to: "/settings/macros" }}
      title={macro.name}
      meta={<Badge variant="outline">{shared ? <Trans>Shared</Trans> : <Trans>Personal</Trans>}</Badge>}
      icon={
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border bg-muted/40">
          <WandSparklesIcon className="size-4 text-muted-foreground" />
        </span>
      }
      intro={shared ? <Trans>Shared macro · changed {when}</Trans> : <Trans>Personal macro · changed {when}</Trans>}
      menu={
        editable ? [{ label: <Trans>Delete macro…</Trans>, danger: true, onSelect: () => ask(removal) }] : undefined
      }
    >
      <CardStack>
        <Card bare>
          <CardBody>
            <p className="text-sm leading-relaxed">
              <Trans>
                An agent types <code className="rounded bg-muted px-1 text-[13px]">/{macro.shortcut}</code> in the
                composer. Sending with it does:
              </Trans>
            </p>
            <Summary parts={summary(macro)} />
          </CardBody>
          <MacroPreview macro={macro} />
        </Card>
        {editable ? (
          <>
            <NameCard macro={macro} others={all} />
            <BodyCard macro={macro} />
            <Card bare>
              <SavedFiles owner={{ kind: "macros", id: macro.id }} files={macro.files} />
            </Card>
            <MacroActionsCard macro={macro} />
            <ScopeCard macro={macro} />
            <DangerCard
              title={<Trans>Delete the macro</Trans>}
              text={removal.description}
              action={
                <ConfirmButton {...removal}>
                  <Trans>Delete…</Trans>
                </ConfirmButton>
              }
            />
          </>
        ) : (
          <Note>
            <Trans>Owners and admins change shared macros. You can use it in any conversation.</Trans>
          </Note>
        )}
      </CardStack>
      {dialog}
    </SettingsPage>
  )
}

export function MacroPage() {
  const { t } = useLingui()
  const { macroId } = useRoute("settings-macros-macroId").params
  const macros = useMacros()
  const macro = macros.data?.find((m) => m.id === macroId)
  if (!macro)
    return (
      <SettingsPage part="macros" back={{ label: t`Macros`, to: "/settings/macros" }}>
        <Loaded query={macros}>
          {() => (
            <Note>
              <Trans>This macro was deleted or is not yours.</Trans>
            </Note>
          )}
        </Loaded>
      </SettingsPage>
    )
  return <Editor key={macro.id} macro={macro} all={macros.data ?? []} />
}
