import { Trans, useLingui } from "@lingui/react/macro"
import { ClockIcon } from "lucide-react"
import { useState } from "react"
import { useNavigate, useParams } from "react-router"

import { ConfirmButton, DangerCard } from "@/components/SettingsBlocks"
import { CardBody, CardStack, SaveCard, SettingsCard } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { TextField } from "@/features/settings/inputs"
import {
  checkTargets,
  ScopeFields,
  scopeBody,
  scopeOf,
  TargetsFields,
  targetsOf,
  usePolicyText,
} from "@/features/settings/inbox/policyForm"
import { Loaded } from "@/features/settings/Loaded"
import { Note } from "@/features/settings/Note"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type SlaPolicy } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useConfirm } from "@/lib/confirm"
import { useSession } from "@/lib/session"
import { useSlaPolicies } from "@/lib/workspace"
import { useScopeText, NameCard, TargetsCard, ScopeCard, EnabledCard } from "@/features/settings/inbox/PolicyCards"

const LIST = "/settings/sla"

function Editor({ policy, place }: { policy: SlaPolicy; place: number }) {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const { workspaceId: ws } = useSession()
  const text = usePolicyText()
  const scope = useScopeText()
  const [ask, dialog] = useConfirm()
  const remove = useChange(
    () => unwrap(api.DELETE("/v1/sla-policies/{slaPolicyId}", { params: { path: { slaPolicyId: policy.id } } })),
    keys.slaPolicies(ws),
    keys.conversationLists(ws)
  )
  const when = formatDate(policy.updated_at, i18n.locale)
  const removal = {
    title: t`Delete the policy ${policy.name}?`,
    description: (
      <Trans>Conversations that follow it lose their reply-time targets unless another policy matches them.</Trans>
    ),
    confirm: <Trans>Delete</Trans>,
    run: () => remove.mutateAsync().then(() => void navigate(LIST, { replace: true })),
  }
  const targets = text(policy)
  const who = scope(scopeOf(policy))
  return (
    <SettingsPage
      part="sla"
      back={{ label: t`Reply times`, to: LIST }}
      title={policy.name}
      badges={
        <Badge variant="outline">
          <span
            aria-hidden
            className={policy.enabled ? "size-2 rounded-full bg-good" : "size-2 rounded-full bg-muted-foreground"}
          />
          {policy.enabled ? <Trans>On</Trans> : <Trans>Off</Trans>}
        </Badge>
      }
      avatar={
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border bg-muted/40">
          <ClockIcon className="size-4 text-muted-foreground" />
        </span>
      }
      meta={
        <Trans>
          Number {place} in the reply times list · changed {when}
        </Trans>
      }
      menu={[{ label: <Trans>Delete policy…</Trans>, danger: true, onSelect: () => ask(removal) }]}
    >
      <CardStack>
        <SettingsCard>
          <CardBody>
            <p className="text-sm leading-relaxed">
              <Trans>
                {who}: {targets}.
              </Trans>{" "}
              {policy.warn_minutes > 0 && (
                <Trans>A warning goes out {policy.warn_minutes} minutes before a target is due.</Trans>
              )}
            </p>
          </CardBody>
        </SettingsCard>
        <NameCard policy={policy} />
        <TargetsCard policy={policy} />
        <ScopeCard policy={policy} />
        <EnabledCard policy={policy} />
        <DangerCard
          title={<Trans>Delete the policy</Trans>}
          text={removal.description}
          action={
            <ConfirmButton {...removal}>
              <Trans>Delete…</Trans>
            </ConfirmButton>
          }
        />
      </CardStack>
      {dialog}
    </SettingsPage>
  )
}

function NewPolicy() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { workspaceId: ws } = useSession()
  const [name, setName] = useState("")
  const [targets, setTargets] = useState(() => targetsOf())
  const [scope, setScope] = useState(() => scopeOf())
  const c = checkTargets(targets)
  const save = useChange(
    () =>
      unwrap(
        api.POST("/v1/sla-policies", {
          body: {
            name: name.trim(),
            enabled: true,
            ...scopeBody(scope),
            first_reply_minutes: c.first,
            next_reply_minutes: c.next,
            resolution_minutes: c.resolution,
            warn_minutes: c.warn,
          },
        })
      ),
    keys.slaPolicies(ws),
    keys.conversationLists(ws)
  )
  return (
    <SettingsPage part="sla" back={{ label: t`Reply times`, to: LIST }} title={t`New policy`}>
      <CardStack>
        <SaveCard
          title={<Trans>New policy</Trans>}
          text={<Trans>It is added at the end of the list; move it up to apply it before others.</Trans>}
          changed
          ready={!!name.trim() && c.ok}
          saving={save.isPending}
          error={save.error}
          submit={<Trans>Create policy</Trans>}
          onCancel={() => void navigate(LIST)}
          onSave={() =>
            save.mutate(undefined, { onSuccess: (p) => void navigate(`${LIST}/${p.id}`, { replace: true }) })
          }
        >
          <TextField
            id="sla-new-name"
            label={<Trans>Name</Trans>}
            autoFocus
            maxLength={100}
            className="max-w-sm"
            value={name}
            placeholder={t`Priority customers`}
            onChange={setName}
          />
          <TargetsFields value={targets} onChange={setTargets} />
          <ScopeFields value={scope} onChange={setScope} />
        </SaveCard>
      </CardStack>
    </SettingsPage>
  )
}

export function PolicyPage() {
  const { t } = useLingui()
  const { policyId = "" } = useParams()
  const policies = useSlaPolicies()
  if (policyId === "new") return <NewPolicy />
  const rows = (policies.data ?? []).toSorted((a, b) => a.position - b.position)
  const at = rows.findIndex((p) => p.id === policyId)
  if (at < 0)
    return (
      <SettingsPage part="sla" back={{ label: t`Reply times`, to: LIST }}>
        <Loaded query={policies}>
          {() => (
            <Note>
              <Trans>This policy was deleted.</Trans>
            </Note>
          )}
        </Loaded>
      </SettingsPage>
    )
  return <Editor key={policyId} policy={rows[at]} place={at + 1} />
}
