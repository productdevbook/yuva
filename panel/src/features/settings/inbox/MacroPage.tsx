import { Trans, useLingui } from "@lingui/react/macro"
import { WandSparklesIcon } from "lucide-react"
import { useState } from "react"
import { useNavigate, useParams } from "react-router"

import { ConfirmButton, DangerCard, RadioList } from "@/components/SettingsBlocks"
import { CardBody, CardFoot, CardHeading, CardStack, SaveCard, SettingsCard } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { MacroActionsCard } from "@/features/settings/inbox/MacroActions"
import { Summary, useMacroSummary } from "@/features/settings/inbox/macroSummary"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { Note } from "@/features/settings/Note"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { SHORTCUT } from "@/features/settings/slugify"
import { api, unwrap, type Macro } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useMacros } from "@/lib/workspace"

function usePatch(macro: Macro) {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: { name?: string; shortcut?: string; body?: string | null }) =>
      unwrap(api.PATCH("/v1/macros/{macroId}", { params: { path: { macroId: macro.id } }, body })),
    keys.macros(ws)
  )
}

function NameCard({ macro, others }: { macro: Macro; others: Macro[] }) {
  const [name, setName] = useState(macro.name)
  const [shortcut, setShortcut] = useState(macro.shortcut)
  const patch = usePatch(macro)
  const valid = SHORTCUT.test(shortcut)
  const taken = others.find((m) => m.id !== macro.id && m.shortcut === shortcut)
  const changed = name.trim() !== macro.name || shortcut !== macro.shortcut
  return (
    <SaveCard
      title={<Trans>Name and shortcut</Trans>}
      note={<Trans>Names up to 200 characters; shortcuts in lowercase letters, digits and dashes.</Trans>}
      changed={changed}
      ready={!!name.trim() && valid && !taken}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => {
        setName(macro.name)
        setShortcut(macro.shortcut)
      }}
      onSave={() => patch.mutate({ name: name.trim(), shortcut })}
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
  const patch = usePatch(macro)
  const written = body.trim() ? body : null
  const hasActions = Object.keys(macro.actions).length > 0
  return (
    <SaveCard
      title={<Trans>Reply text</Trans>}
      text={<Trans>Fills the composer when the macro is picked; the agent can change it before sending.</Trans>}
      note={<Trans>Optional; left empty, the macro only applies its actions.</Trans>}
      changed={(written ?? "") !== (macro.body ?? "")}
      ready={!!written || hasActions}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => setBody(macro.body ?? "")}
      onSave={() => patch.mutate({ body: written })}
    >
      <AreaField
        id="macro-body"
        label={<span className="sr-only">{<Trans>Reply text</Trans>}</span>}
        rows={4}
        value={body}
        onChange={setBody}
      />
    </SaveCard>
  )
}

function Editor({ macro, all }: { macro: Macro; all: Macro[] }) {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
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
    run: () => remove.mutateAsync().then(() => void navigate("/settings/macros", { replace: true })),
  }
  return (
    <SettingsPage
      part="macros"
      back={{ label: t`Macros`, to: "/settings/macros" }}
      title={macro.name}
      badges={<Badge variant="outline">{shared ? <Trans>Shared</Trans> : <Trans>Personal</Trans>}</Badge>}
      avatar={
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border bg-muted/40">
          <WandSparklesIcon className="size-4 text-muted-foreground" />
        </span>
      }
      meta={shared ? <Trans>Shared macro · changed {when}</Trans> : <Trans>Personal macro · changed {when}</Trans>}
      menu={
        editable ? [{ label: <Trans>Delete macro…</Trans>, danger: true, onSelect: () => ask(removal) }] : undefined
      }
    >
      <CardStack>
        <SettingsCard>
          <CardBody>
            <p className="text-sm leading-relaxed">
              <Trans>
                An agent types <code className="rounded bg-muted px-1 text-[13px]">/{macro.shortcut}</code> in the
                composer. Sending with it does:
              </Trans>
            </p>
            <Summary parts={summary(macro)} />
          </CardBody>
        </SettingsCard>
        {editable ? (
          <>
            <NameCard macro={macro} others={all} />
            <BodyCard macro={macro} />
            <MacroActionsCard macro={macro} />
            <SettingsCard>
              <CardBody>
                <CardHeading
                  title={<Trans>Who can use it</Trans>}
                  text={<Trans>Chosen when the macro was created.</Trans>}
                />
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
                    { value: "personal", title: <Trans>Only me</Trans>, hint: <Trans>Nobody else sees it.</Trans> },
                  ]}
                />
              </CardBody>
              <CardFoot note={<Trans>Everyone or only me cannot be changed after the macro is created.</Trans>} />
            </SettingsCard>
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
  const { macroId = "" } = useParams()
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
