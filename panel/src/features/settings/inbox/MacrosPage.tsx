import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { Link, useRouter } from "@hamur/adapter-react"

import {
  Card,
  CardBody,
  CardFoot,
  CardHeading,
  CardRow,
  CardStack,
  SaveCard,
  SearchRows,
} from "@/components/SettingsCard"
import { RadioList } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import { Summary, useMacroSummary } from "@/features/settings/inbox/macroSummary"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { SHORTCUT, slugify } from "@/features/settings/slugify"
import { useReturnFocus } from "@/hooks/use-return-focus"
import { api, unwrap, type Macro, type MacroVisibility } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useMacros } from "@/lib/workspace"

export const macroLink = (id: string) => `/settings/macros/${id}`

function NewMacro({ macros, kind, onClose }: { macros: Macro[]; kind: MacroVisibility; onClose: () => void }) {
  useReturnFocus()
  const { t } = useLingui()
  const { navigate } = useRouter()
  const { workspaceId: ws, canManage } = useSession()
  const [visibility, setVisibility] = useState<MacroVisibility>(canManage ? kind : "personal")
  const [name, setName] = useState("")
  const [typed, setTyped] = useState<string>()
  const [body, setBody] = useState("")
  const shortcut = typed ?? slugify(name)
  const valid = SHORTCUT.test(shortcut)
  const taken = macros.some((m) => m.shortcut === shortcut)
  const save = useChange(
    () =>
      unwrap(
        api.POST("/v1/macros", {
          body: { visibility, name: name.trim(), shortcut, body: body.trim() ? body : undefined },
        })
      ),
    keys.macros(ws)
  )
  return (
    <SaveCard
      title={<Trans>New macro</Trans>}
      text={<Trans>Write the reply now; add what happens to the conversation on the macro's page.</Trans>}
      changed
      ready={!!name.trim() && valid && !taken && !!body.trim()}
      saving={save.isPending}
      error={save.error}
      submit={<Trans>Create macro</Trans>}
      note={<Trans>Everyone or only me is chosen when it is created and cannot be changed later.</Trans>}
      onCancel={onClose}
      onSave={() => save.mutate(undefined, { onSuccess: (m) => void navigate(macroLink(m.id)) })}
    >
      {canManage && (
        <RadioList
          id="new-macro-visibility"
          label={t`Who can use it`}
          value={visibility}
          onChange={setVisibility}
          options={[
            {
              value: "shared",
              title: <Trans>Everyone</Trans>,
              hint: <Trans>All members use it; owners and admins change it.</Trans>,
            },
            { value: "personal", title: <Trans>Only me</Trans>, hint: <Trans>Nobody else sees it.</Trans> },
          ]}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="new-macro-name"
          label={<Trans>Name</Trans>}
          autoFocus
          maxLength={200}
          value={name}
          placeholder={t`Refund approved`}
          onChange={setName}
        />
        <TextField
          id="new-macro-shortcut"
          label={<Trans>Shortcut</Trans>}
          prefix="/"
          maxLength={64}
          value={shortcut}
          onChange={setTyped}
          error={
            taken ? (
              <Trans>Another macro already uses this shortcut.</Trans>
            ) : (
              shortcut && !valid && <Trans>Use lowercase letters, digits and single dashes.</Trans>
            )
          }
        />
      </div>
      <AreaField id="new-macro-body" label={<Trans>Reply text</Trans>} rows={4} value={body} onChange={setBody} />
    </SaveCard>
  )
}

function MacroRows({ rows }: { rows: Macro[] }) {
  const { t } = useLingui()
  const summary = useMacroSummary()
  return (
    <SearchRows items={rows} text={(m) => `${m.name} ${m.shortcut}`} label={t`Search macros`}>
      {(shown) =>
        shown.map((m) => (
          <Link key={m.id} to={macroLink(m.id)} className="block hover:bg-muted/40 focus-visible:bg-muted/40">
            <CardRow>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium" dir="auto">
                  {m.name}
                </span>
                <Summary parts={summary(m)} />
              </div>
              <code className="hidden shrink-0 text-xs text-muted-foreground sm:block">/{m.shortcut}</code>
              <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
            </CardRow>
          </Link>
        ))
      }
    </SearchRows>
  )
}

export function MacrosPage() {
  const { canManage } = useSession()
  const macros = useMacros()
  const [adding, setAdding] = useState<MacroVisibility | null>(null)
  const add = (
    <Button onClick={() => setAdding(canManage ? "shared" : "personal")}>
      <PlusIcon data-icon="inline-start" />
      <Trans>New macro</Trans>
    </Button>
  )
  return (
    <SettingsPage
      part="macros"
      meta={
        <Trans>
          One shortcut for a reply and what happens to the conversation when it is sent: labels, assignee, status and
          priority.
        </Trans>
      }
      actions={add}
    >
      <Loaded query={macros}>
        {(rows) => {
          const shared = rows.filter((m) => m.visibility === "shared")
          const mine = rows.filter((m) => m.visibility === "personal")
          return (
            <CardStack>
              {adding && <NewMacro key={adding} macros={rows} kind={adding} onClose={() => setAdding(null)} />}
              <Card bare>
                <CardBody>
                  <CardHeading
                    title={<Trans>Shared macros</Trans>}
                    text={<Trans>Everyone in the workspace uses them; owners and admins change them.</Trans>}
                  />
                </CardBody>
                {shared.length > 0 ? (
                  <MacroRows rows={shared} />
                ) : (
                  <CardRow className="justify-center text-[13px] text-muted-foreground">
                    <Trans>No shared macros yet.</Trans>
                  </CardRow>
                )}
                <CardFoot
                  note={
                    canManage ? (
                      <Trans>
                        Agents use shared macros but cannot change them. Any action can be taken out before sending.
                      </Trans>
                    ) : (
                      <Trans>
                        You use shared macros but cannot change them. Any action can be taken out before sending.
                      </Trans>
                    )
                  }
                />
              </Card>
              <Card bare>
                <CardBody>
                  <CardHeading
                    title={<Trans>Your personal macros</Trans>}
                    text={<Trans>Only you see and use them.</Trans>}
                  />
                </CardBody>
                {mine.length > 0 ? (
                  <MacroRows rows={mine} />
                ) : (
                  <div className="flex flex-col items-center gap-2 border-t px-4 py-6 text-center">
                    <p className="text-sm font-medium">
                      <Trans>No personal macros yet</Trans>
                    </p>
                    <p className="max-w-sm text-[13px] text-muted-foreground">
                      <Trans>Save a reply you write often or the steps you repeat; nobody on the team sees it.</Trans>
                    </p>
                    <Button variant="outline" size="sm" className="max-sm:h-10" onClick={() => setAdding("personal")}>
                      <PlusIcon data-icon="inline-start" />
                      <Trans>Create a personal macro</Trans>
                    </Button>
                  </div>
                )}
              </Card>
            </CardStack>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
